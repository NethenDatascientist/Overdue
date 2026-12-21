export const maxDuration = 20;

// /api/chat.js — Fast, Short & Clean MI AI Chat (Vercel serverless function)
// Drop-in compatible: POST { question, history, context } -> { reply }

const MODEL_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"];
const MAX_OUTPUT_TOKENS = 900;        // Short, clean replies for dashboard queries
const UPLOAD_OUTPUT_TOKENS = 1400;    // Slightly more room for uploaded Excel/Word files
const TOTAL_BUDGET_MS = 13000;
const UPLOAD_BUDGET_MS = 17500;
const PER_MODEL_MS = 6500;
const UPLOAD_PER_MODEL_MS = 10000;
const MAX_QUESTION_CHARS = 1200;
const MAX_CONTEXT_CHARS = 24000;      // Lean context = faster replies
const UPLOAD_CONTEXT_CHARS = 38000;
const RATE_LIMIT_PER_MIN = 15;

// Rejects stray Bengali, Telugu, Hindi/Devanagari, Tamil, Malayalam, Gujarati, Oriya, Gurmukhi
const FOREIGN_INDIC_RX = /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0D00-\u0D7F]/;
// A word counts as Kannada or English by its script, so one Kannada name
// inside an English question does not switch the reply language.
function wantsKannadaReply(q) {
  if (/\bin\s+english\b/i.test(q)) return false;
  if (/\b(?:in\s+kannada|kannada\s+(?:reply|answer|language|summary))\b/i.test(q)) return true;
  const kannada = (q.match(/[\u0C80-\u0CFF\u200C\u200D]+/g) || []).length;
  const english = (q.match(/[A-Za-z]+/g) || []).length;
  return kannada > english;
}

// Other Indian scripts are allowed only if the user or the data already uses them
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
  // Cut on line breaks so the model never sees half a row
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
    .slice(-4)
    .map((m) => (/^(assistant|bot|model|ai)$/i.test(m?.role) ? "Bot: " : "User: ") + String(m?.text || "").slice(0, 400))
    .join("\n");
}

function buildGenConfig(model, isUpload, includeThinking) {
  const cfg = { maxOutputTokens: isUpload ? UPLOAD_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS };
  if (!includeThinking) return cfg;
  if (model.startsWith("gemini-2.5")) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  } else if (model.includes("flash-lite") || model.includes("3.6-flash")) {
    cfg.thinkingConfig = { thinkingLevel: "minimal", includeThoughts: false };
  } else {
    cfg.thinkingConfig = { thinkingLevel: "low", includeThoughts: false };
  }
  return cfg;
}

const SYSTEM_INSTRUCTION = [
  "You are the Minor Irrigation (South Zone, Karnataka) Dashboard Assistant.",
  "BREVITY (CRITICAL): Give a VERY SHORT, clean answer — one line for a single count or fact, otherwise 2 to 5 compact bullet points (under 75 words total for dashboard queries). Skip long intros like 'Based on the live dashboard data...'.",
  "ACCURACY: Use ONLY numbers, dates, and names from LIVE DATA. Never invent or recalculate figures. If 0 matching works, state 0 clearly.",
  "EXTRACTION BUTTONS: Real Popup, View All Works, Excel, and PDF buttons appear automatically below your reply. NEVER list all column names or 10 sample works in text; end with one short line pointing to the buttons below. Never draw fake '[Download]' buttons or print internal headers like 'AI QUERY PLAN EXECUTED' or 'LIVE FILTERED QUERY RESULT'.",
  "LANGUAGE & SCRIPT PURITY:",
  "- English question (even with 'Moola Andaju', 'Vibhaga', 'Taluk', 'Mathakshethra') => Reply in pure English ONLY (quote original Kannada names only if helpful).",
  "- Kannada question => Reply in pure Kannada Unicode (U+0C80–U+0CFF) + digits/English terms ONLY. NEVER output Bengali, Telugu, Hindi/Devanagari, Tamil, or Malayalam characters.",
  "- Use official spellings: Mysuru, Bengaluru, Mangaluru, Tumakuru, Kolar, Hassan, Chikkamagaluru, Chikkaballapura, Chitradurga, Mandya, Shivamogga, Ramanagara, Chamarajanagara, Kodagu, Udupi.",
  "- Convert Kannada initials cleanly (ಎ.ಹೆಚ್.ಉಮೇಶ್ -> A.H. Umesh).",
  "TERMS: ETS = Estimation To be Sanctioned. P = In Progress. CP = Completed Physically. CF = Completed Financially. S = Spillover. F = Fresh. Overdue rankings are AE/AEE-wise unless TA/AS/EE is asked. BESCOM RR No. pending applies only to SCP/TSP Borewell non-overdue CF/CP works.",
  "UPLOADED FILES: If data starts with 'UPLOADED FILE FOR DATA ANALYSIS', answer strictly from that file in concise bullet points. When a 'DETECTED MI PROGRESS REPORT WORKBOOK SUMMARY' block is present, trust its exact JS-computed division and HOA totals (and remind the user they can ask to create a Progress Report Abstract popup from the uploaded dataset if they want full interactive filtering and PDF export)."
].join("\n");

async function callGemini(model, apiKey, payload, ms) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  // AbortSignal.timeout also bounds reading the response body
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
    // Single-turn contents avoids Gemini 3 multi-turn thought-signature 400 errors with thinkingLevel: "minimal"
    const userPrompt = [
      "LIVE DATA:\n" + context,
      histText ? "RECENT CHAT:\n" + histText : "",
      langDirective,
      "STYLE: Ultra-short, clean reply (1 line or 2-5 bullets, no filler).",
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
      if (remaining < 1600) break;
      const ms = Math.min(perModelCap, remaining);

      let resp;
      try {
        resp = await callGemini(model, apiKey, { ...commonPayload, generationConfig: buildGenConfig(model, isUpload, true) }, ms);
        if (resp.status === 400) {
          const left = budget - (Date.now() - startedAt);
          if (left > 1600) {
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

      // Block mixed Bengali/Telugu/Hindi/Tamil/Malayalam script pollution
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
