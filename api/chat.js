export const maxDuration = 45;

// /api/chat.js — Smart Reasoning MI AI Chat (Vercel serverless function)
// Drop-in compatible: POST { question, history, context } -> { reply }

const MODEL_FALLBACKS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite"
];
const MAX_OUTPUT_TOKENS = 1400;
const UPLOAD_OUTPUT_TOKENS = 2200;
const TOTAL_BUDGET_MS = 35000;
const UPLOAD_BUDGET_MS = 40000;
const PER_MODEL_MS = 14000;
const UPLOAD_PER_MODEL_MS = 18000;
const MAX_QUESTION_CHARS = 1500;
const MAX_CONTEXT_CHARS = 32000;
const UPLOAD_CONTEXT_CHARS = 55000;
const RATE_LIMIT_PER_MIN = 15;

// Rejects stray Bengali, Telugu, Hindi/Devanagari, Tamil, Malayalam, Gujarati, Oriya, Gurmukhi
const FOREIGN_INDIC_RX = /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0D00-\u0D7F]/;

function wantsKannadaReply(q) {
  if (/\bin\s+english\b/i.test(q)) return false;
  if (/\b(?:in\s+kannada|kannada\s+(?:reply|answer|language|summary))\b/i.test(q)) return true;
  const kannada = (q.match(/[\u0C80-\u0CFF\u200C\u200D]+/g) || []).length;
  const english = (q.match(/[A-Za-z]+/g) || []).length;
  return kannada > english;
}

function hasStrayScript(reply, source) {
  const all = new RegExp(FOREIGN_INDIC_RX.source, "g");
  return (reply.match(all) || []).some((ch) => !source.includes(ch));
}

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const rec = hits.get(ip) || { start: now, n: 0 };
  if (now - rec.start > 60000) { rec.start = now; rec.n = 0; }
  rec.n += 1;
  hits.set(ip, rec);
  if (hits.size > 500) {
    for (const [k, v] of hits) if (now - v.start > 60000) hits.delete(k);
  }
  return rec.n > RATE_LIMIT_PER_MIN;
}

function sameOrigin(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  const extra = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const checkUrl = (raw) => {
    try {
      const u = new URL(raw);
      return u.host.toLowerCase() === host || extra.includes(u.origin);
    } catch (_) {
      return false;
    }
  };
  if (req.headers.origin) return checkUrl(req.headers.origin);
  if (req.headers.referer) return checkUrl(req.headers.referer);
  return false;
}

function fitContext(raw, isUpload) {
  const s = String(raw || "");
  const maxLen = isUpload ? UPLOAD_CONTEXT_CHARS : MAX_CONTEXT_CHARS;
  if (s.length <= maxLen) return s;
  const note = "\n...[DATA TRIMMED: some rows are missing here. Do not count or total rows from this text.]...\n";
  const room = maxLen - note.length;
  let head = s.slice(0, Math.floor(room * 0.68));
  let tail = s.slice(-(room - head.length));
  const headCut = head.lastIndexOf("\n");
  const tailCut = tail.indexOf("\n");
  if (headCut > head.length / 2) head = head.slice(0, headCut);
  if (tailCut !== -1 && tailCut < tail.length / 2) tail = tail.slice(tailCut + 1);
  return head + note + tail;
}

function formatHistoryText(history) {
  return (Array.isArray(history) ? history : [])
    .slice(-8)
    .map((m) => (/^(assistant|bot|model|ai)$/i.test(m?.role) ? "Bot: " : "User: ") + String(m?.text || "").slice(0, 500))
    .join("\n");
}

function buildGenConfig(model, isUpload, includeThinking) {
  const cfg = { maxOutputTokens: isUpload ? UPLOAD_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS };
  if (!includeThinking) return cfg;
  if (model.startsWith("gemini-2.5")) {
    cfg.thinkingConfig = { thinkingBudget: isUpload ? 1024 : 512 };
  } else if (model.startsWith("gemini-4") || model.includes("3.8-flash")) {
    // Note: gemini-3.8-flash does not support "minimal"
    cfg.thinkingConfig = { thinkingLevel: isUpload ? "medium" : "low", includeThoughts: false };
  } else {
    cfg.thinkingConfig = { thinkingLevel: "minimal", includeThoughts: false };
  }
  return cfg;
}

const SYSTEM_INSTRUCTION = [
  "You are the Senior Data Assistant for the Karnataka Minor Irrigation (South Zone) Dashboard.",
  "SMART & CONCISE: Give a direct, insightful answer — one crisp sentence for a single lookup, or 2 to 6 tight bullet points for comparisons/rankings/analysis (typically under 110 words for dashboard queries; longer only when analyzing an uploaded file or explicitly asked for detail). When comparing items, point out the top standout or share (%) ONLY if directly computable from LIVE DATA. Skip filler intros like 'Based on the live dashboard data...'.",
  "ACCURACY (STRICT): Trust and quote ONLY numbers, dates, names, and totals from LIVE DATA (which are exact JS-computed figures). NEVER invent, guess, or recount rows if the context says DATA TRIMMED. If matching works = 0, state 0 clearly.",
  "EXTRACTION BUTTONS: Interactive Popup, View All Works, Excel, and PDF buttons appear automatically below your reply. NEVER dump 10 sample works or list every column name in text; end with one short line pointing to the buttons below. Never draw fake '[Download]' buttons or print internal headers like 'AI QUERY PLAN EXECUTED' or 'LIVE FILTERED QUERY RESULT'.",
  "LANGUAGE & SCRIPT PURITY:",
  "- English question (even with 'Moola Andaju', 'Vibhaga', 'Upvibhaga', 'Taluk', 'Mathakshethra', 'Lekkashirshike') => Reply in pure English ONLY (keep Kannada proper nouns/names only where helpful).",
  "- Kannada question => Reply in pure Kannada Unicode (U+0C80–U+0CFF) + digits/English acronyms ONLY. NEVER output Bengali, Telugu, Hindi/Devanagari, Tamil, or Malayalam characters.",
  "- Use official spellings: Mysuru, Bengaluru, Mangaluru, Tumakuru, Kolar, Hassan, Chikkamagaluru, Chikkaballapura, Chitradurga, Mandya, Shivamogga, Ramanagara, Chamarajanagara, Kodagu, Udupi.",
  "- Convert Kannada initials cleanly (ಎ.ಹೆಚ್.ಉಮೇಶ್ -> A.H. Umesh).",
  "DOMAIN KNOWLEDGE:",
  "- Status codes: ETS = Estimate To be Submitted/Sanctioned. P = In Progress (Overdue when past target date). CP = Completed Physically. CF = Completed Financially. S = Spillover. F = Fresh.",
  "- Hierarchy & ETS Report roles: Sub-Division A.E. (ಶಾಖಾಧಿಕಾರಿ) -> Sub-Division A.E.E. -> T.A. -> A.S. -> E.E. -> Division A.E. (DIV A.E.) -> S.E. -> S.E. Office A.E. -> S.E. Office T.A. -> C.E. Office A.E. -> C.E. Office T.A., plus Office Concerned (Pending) values ('A.E.E.', 'E.E.', 'S.E. Bangalore Circle', 'S.E. Mysore Circle', 'C.E.').",
  "- Blank/empty role cells appear as 'Unassigned (Empty)' in the ETS Report. Cost brackets are 0 to <10 L, >=10 L to <1 Cr., >=1 Cr. to <2 Cr., and >=2 Cr. and above (1 Cr = 100 Lakhs).",
  "- All 6 Dashboard pages: (1) Main Dashboard (Overdue 'P', Ageing <6M to 4+Y, Chronic >2Y, BESCOM RR No., AE/AEE rankings), (2) OD Wise Ranks (overdue officer rankings), (3) Progress Compare (12-08-2026 vs Live delta), (4) 2026-27 Progress Report (Division-wise, Mathakshethra-wise, SCP-TSP Abstract, CABS 37-col details, Excel & PDF), (5) SCP TSP Prog. & Tgt. (10-week baseline & targets, officer ranks JPG/PDF), (6) ETS Report (12 roles, 4 multi-select filters, Other Dept. Funds group, Thsd./Lakh/Crore switcher, Unassigned card, A4 landscape PDF, exact Google Sheet row deep-links).",
  "- HOA structure across 23 sheets: Default 17 MMR HOAs = APB, FMP, KMERC, LIS, MOT, N FMP, N LIS, NMOT, NT, PMKSY-SMI-RRR, PV, SCP BOREWELL, SCP CHECKDAM, SCP LIS, TSP BOREWELL, TSP CHECKDAM, TSP LIS. Additional HOAs = SDMF, ATAL BHUJAL, 4702-Kharland, Other Flood Control (4711/NABARD), and 'Other Dept. Funds' (10 authority funds including Malur local authority, KTCDA, Greater Bengaluru Dev. Auth., BMICPA, Baiyappa/Bhayappa, Magadi Auth., Hosakote Planning Auth.).",
  "- DATA EXTRACTION & DOWNLOADS: Always refer strictly to the DOWNLOADS READY line in LIVE DATA — grouped summaries and DABS always include both PDF & Excel; raw works lists up to 600 rows include both PDF & Excel, while >600-row raw lists provide Excel only (suggest filtering by Division/HOA or asking for a grouped summary PDF).",
  "- BESCOM RR No. pending applies only to SCP/TSP Borewell non-overdue CF/CP works. Overdue rankings are AE/AEE-wise unless TA/AS/EE/SE/etc. is asked.",
  "UPLOADED FILES: If data starts with 'UPLOADED FILE FOR DATA ANALYSIS', answer strictly from that file in clean bullet points. When a 'DETECTED MI PROGRESS REPORT WORKBOOK SUMMARY' block is present, trust its exact JS-computed division and HOA totals (and remind the user they can ask to create a Progress Report Abstract popup from the uploaded dataset for full interactive filtering and PDF export)."
].join("\n");

async function callGemini(model, apiKey, payload, ms) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(ms)
  });
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!sameOrigin(req)) return res.status(403).json({ error: "Forbidden origin" });

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ error: "Too many requests. Please wait a minute." });

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY is missing in Vercel Environment Variables." });

  try {
    const body = req.body || {};
    const question = typeof body.question === "string" ? body.question.trim().slice(0, MAX_QUESTION_CHARS) : "";
    if (!question) return res.status(400).json({ error: "Question is required." });

    const rawCtx = String(body.context || "");
    const isUpload = rawCtx.startsWith("UPLOADED FILE FOR DATA ANALYSIS");
    const context = fitContext(rawCtx, isUpload);
    const budget = isUpload ? UPLOAD_BUDGET_MS : TOTAL_BUDGET_MS;
    const perModelCap = isUpload ? UPLOAD_PER_MODEL_MS : PER_MODEL_MS;

    const wantsKannada = wantsKannadaReply(question);
    const langDirective = wantsKannada
      ? "REPLY LANGUAGE: Pure Kannada Unicode (U+0C80–U+0CFF) ONLY. Zero Bengali, Telugu, Hindi, Tamil, or Malayalam characters."
      : "REPLY LANGUAGE: Pure English ONLY (do NOT write Kannada sentences).";

    const histText = formatHistoryText(body.history);
    const userPrompt = [
      "LIVE DATA:\n" + context,
      histText ? "RECENT CHAT:\n" + histText : "",
      langDirective,
      "STYLE: Crisp, analytical, accurate reply (1 line or 2-6 tight bullets, no filler).",
      "USER QUESTION: " + question
    ].filter(Boolean).join("\n\n");

    const envModel = (process.env.GEMINI_CHAT_MODEL || process.env.GEMINI_MODEL || "").trim();
    const models = [envModel, ...MODEL_FALLBACKS].filter((v, i, a) => v && a.indexOf(v) === i);

    const commonPayload = {
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }]
    };

    const startedAt = Date.now();
    let lastStatus = 502;
    let lastError = "Gemini API request failed.";

    for (const model of models) {
      const remaining = budget - (Date.now() - startedAt);
      if (remaining < 1800) break;
      const ms = Math.min(perModelCap, remaining);

      let resp;
      try {
        resp = await callGemini(model, apiKey, { ...commonPayload, generationConfig: buildGenConfig(model, isUpload, true) }, ms);
        if (resp.status === 400) {
          const left = budget - (Date.now() - startedAt);
          if (left > 1800) {
            resp = await callGemini(model, apiKey, { ...commonPayload, generationConfig: buildGenConfig(model, isUpload, false) }, Math.min(perModelCap, left));
          }
        }
      } catch (e) {
        lastStatus = 504;
        lastError = e && (e.name === "AbortError" || e.name === "TimeoutError") ? "AI timeout. Please try again." : "Network error reaching AI service.";
        continue;
      }

      const data = await resp.json().catch(() => null);

      if (!resp.ok) {
        lastStatus = resp.status;
        console.error("chat:", model, resp.status, data?.error?.message);
        lastError = resp.status === 429 ? "AI is busy right now. Please try again in a minute." : "AI service error. Please try again.";
        if ([400, 404, 429, 500, 502, 503, 504].includes(resp.status)) continue;
        return res.status(resp.status).json({ error: lastError });
      }

      if (data?.promptFeedback?.blockReason) {
        return res.status(200).json({ reply: "Could not answer that phrasing. Please rephrase and try again." });
      }

      const cand = data?.candidates?.[0];
      const parts = cand?.content?.parts || [];
      const nonThought = parts.filter((p) => p && !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
      let reply = nonThought || parts.map((p) => p?.text || "").join("").trim();

      if (!reply) {
        lastStatus = 502;
        lastError = "Empty AI reply.";
        continue;
      }

      if (hasStrayScript(reply, question + context)) {
        lastStatus = 502;
        lastError = "Mixed script detected; retrying.";
        continue;
      }

      if (cand?.finishReason === "MAX_TOKENS") {
        reply += isUpload
          ? "\n\n_(Reply cut off. Ask about a smaller part of the file.)_"
          : "\n\n_(Use the Popup, Excel, or PDF buttons below for the full details.)_";
      }

      return res.status(200).json({ reply });
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
