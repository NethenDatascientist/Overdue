export const maxDuration = 20;

// /api/chat.js — MI AI Chat (Vercel serverless function)
// Strict language lock + Indic script purity guard (blocks Bengali/Telugu/Hindi leaks in Kannada)

const MODEL_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash-lite"];
const MAX_OUTPUT_TOKENS = 2500;
const TOTAL_BUDGET_MS = 14000;
const UPLOAD_BUDGET_MS = 17500;
const PER_MODEL_MS = 7500;
const UPLOAD_PER_MODEL_MS = 11000;
const MAX_QUESTION_CHARS = 1500;
const MAX_CONTEXT_CHARS = 45000;
const CONTEXT_HEAD_CHARS = 32000;
const CONTEXT_TAIL_CHARS = 11000;
const RATE_LIMIT_PER_MIN = 30;

// Detects non-Kannada Indic scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Malayalam)
const FOREIGN_INDIC_RX = /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0D00-\u0D7F]/;
const HAS_KANNADA_RX = /[\u0C80-\u0CFF]/;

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
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
    if (new URL(origin).host.toLowerCase() === host) return true;
    const extra = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    return extra.includes(origin);
  } catch (_) {
    return false;
  }
}

function fitContext(raw) {
  const s = String(raw || "");
  if (s.length <= MAX_CONTEXT_CHARS) return s;
  return s.slice(0, CONTEXT_HEAD_CHARS) + "\n...[middle of the data was shortened to fit]...\n" + s.slice(-CONTEXT_TAIL_CHARS);
}

function buildHistory(history) {
  const items = (Array.isArray(history) ? history : []).slice(-4).map((m) => ({
    role: m?.role === "assistant" ? "model" : "user",
    parts: [{ text: String(m?.text || "").slice(0, 1000) }]
  }));
  while (items.length && items[0].role === "model") items.shift();
  return items;
}

function buildGenConfig(model, includeThinking) {
  const cfg = { maxOutputTokens: MAX_OUTPUT_TOKENS };
  if (!includeThinking) return cfg;
  if (model.startsWith("gemini-2.5")) {
    cfg.thinkingConfig = { thinkingBudget: 0 };
  } else if (model.includes("3.5-flash-lite")) {
    cfg.thinkingConfig = { thinkingLevel: "minimal" };
  } else {
    cfg.thinkingConfig = { thinkingLevel: "low" };
  }
  return cfg;
}

const SYSTEM_INSTRUCTION = [
  "ROLE",
  "You are the Minor Irrigation (South Zone, Karnataka) Overdue Works Dashboard Assistant.",
  "",
  "ACCURACY",
  "- Answer strictly from LIVE DASHBOARD DATA. Never invent numbers, dates, or work names.",
  "- Copy every count, ₹ Lakhs figure, and date verbatim. Never recompute or round differently.",
  "- Only list filters shown in 'APPLIED FILTERS:'. If 0 matching works, state 0 clearly.",
  "",
  "LANGUAGE & STRICT SCRIPT PURITY",
  "- If the user writes in English (even using terms like 'Moola Andaju', 'Vibhaga', 'Mathakshethra', 'Taluk'), write your ENTIRE reply in clear English. Keep Kannada ONLY when quoting exact officer/division/work names from the data.",
  "- Write Kannada sentences ONLY when the user writes in Kannada script (ಕನ್ನಡ) or explicitly asks 'in Kannada'.",
  "- STRICT SCRIPT PURITY: When writing Kannada, use ONLY Kannada Unicode (U+0C80–U+0CFF) plus English/digits. NEVER output Bengali (এখানে), Telugu (నుండి, లక్ష), Hindi/Devanagari, Tamil, or Malayalam characters anywhere in your reply.",
  "- Convert Kannada initials cleanly in English (ಎ.ಹೆಚ್.ಉಮೇಶ್ -> A.H. Umesh; ಮಣಿಕಂಠ ಹೆಚ್ ಜೆ -> Manikantha H.J.).",
  "- Use official Karnataka spellings: Mysuru, Hassan, Bengaluru, Mangaluru, Tumakuru, Kolar, Chikkamagaluru, Chikkaballapura, Chitradurga, Mandya, Shivamogga, Ramanagara, Chamarajanagara, Kodagu, Udupi.",
  "",
  "TERMINOLOGY",
  "- ETS = 'Estimation To be Sanctioned'. P = 'In Progress'. CP = 'Completed Physically'. CF = 'Completed Financially'. TBS = 'To Be Started'. TP = 'Tender Process'. S = 'Spillover (ಮುಂದುವರೆದ)'. F = 'Fresh (ಹೊಸ)'.",
  "- Overdue rankings are AE-wise or AEE-wise unless TA/AS/EE is explicitly asked.",
  "- BESCOM Registration Number pending applies ONLY to SCP (Borewell) and TSP (Borewell) non-overdue CF/CP works.",
  "",
  "BUTTONS & FORMAT",
  "- Never draw fake text buttons like '[Download Excel]' and never print internal headers like 'AI QUERY PLAN EXECUTED' or 'LIVE FILTERED QUERY RESULT'.",
  "- When filtered/DABS/CABS results are present, give a short, crisp bullet summary and point the user to the Table Popup, Excel, and PDF buttons below.",
  "- For 'UPLOADED FILE FOR DATA ANALYSIS', answer strictly from the uploaded Excel/Word file contents."
].join("\n");

async function callGemini(model, apiKey, payload, ms) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
  } finally {
    clearTimeout(timer);
  }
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

    const context = fitContext(body.context);
    const isUpload = context.startsWith("UPLOADED FILE FOR DATA ANALYSIS");
    const budget = isUpload ? UPLOAD_BUDGET_MS : TOTAL_BUDGET_MS;
    const perModelCap = isUpload ? UPLOAD_PER_MODEL_MS : PER_MODEL_MS;

    // Hard language lock so English prompts with "Moola Andaju" never trigger broken Kannada replies
    const wantsKannada = HAS_KANNADA_RX.test(question) || /\b(?:in\s+kannada|kannada\s+(?:reply|answer|language|summary))\b/i.test(question);
    const langDirective = wantsKannada
      ? "REPLY LANGUAGE: Pure Kannada Unicode (U+0C80–U+0CFF) + digits/English terms ONLY. Zero Bengali, Telugu, Hindi, Tamil, or Malayalam characters."
      : "REPLY LANGUAGE: Pure English ONLY (do NOT write Kannada sentences; only quote exact Kannada names from the data where helpful).";

    const userPrompt = `LIVE DASHBOARD DATA:\n${context}\n\n${langDirective}\n\nUSER QUESTION:\n${question}`;
    const contents = [...buildHistory(body.history), { role: "user", parts: [{ text: userPrompt }] }];

    const envModel = (process.env.GEMINI_CHAT_MODEL || process.env.GEMINI_MODEL || "").trim();
    const models = [envModel, ...MODEL_FALLBACKS].filter((v, i, a) => v && a.indexOf(v) === i);

    const startedAt = Date.now();
    let lastStatus = 502;
    let lastError = "Gemini API request failed.";

    for (const model of models) {
      const remaining = budget - (Date.now() - startedAt);
      if (remaining < 1800) break;
      const ms = Math.min(perModelCap, remaining);

      const commonPayload = {
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents
      };

      let resp;
      try {
        resp = await callGemini(model, apiKey, { ...commonPayload, generationConfig: buildGenConfig(model, true) }, ms);
        if (resp.status === 400) {
          const left = budget - (Date.now() - startedAt);
          if (left > 1800) {
            resp = await callGemini(model, apiKey, { ...commonPayload, generationConfig: buildGenConfig(model, false) }, Math.min(perModelCap, left));
          }
        }
      } catch (e) {
        lastStatus = 504;
        lastError = e && e.name === "AbortError" ? "The AI took too long to reply. Please try again." : "Network error reaching the AI service.";
        continue;
      }

      const data = await resp.json().catch(() => null);

      if (!resp.ok) {
        lastStatus = resp.status;
        lastError = data?.error?.message || "Gemini API request failed.";
        if ([400, 404, 429, 500, 502, 503, 504].includes(resp.status)) continue;
        return res.status(resp.status).json({ error: lastError });
      }

      if (data?.promptFeedback?.blockReason) {
        return res.status(200).json({ reply: "I could not answer that question. Please rephrase it and try again." });
      }

      const cand = data?.candidates?.[0];
      const parts = cand?.content?.parts || [];
      const nonThought = parts.filter((p) => p && !p.thought && typeof p.text === "string").map((p) => p.text).join("").trim();
      let reply = nonThought || parts.map((p) => p?.text || "").join("").trim();

      if (!reply) {
        lastStatus = 502;
        lastError = "The AI returned an empty reply.";
        continue;
      }

      // Guardrail: Reject any reply polluted with Bengali/Telugu/Hindi/Tamil/Malayalam characters and try the next model
      if (FOREIGN_INDIC_RX.test(reply)) {
        lastStatus = 502;
        lastError = "Mixed non-Kannada script detected; retrying.";
        continue;
      }

      if (cand?.finishReason === "MAX_TOKENS") {
        reply += "\n\n_(The reply was cut short because it was long. Ask for fewer columns or a narrower filter to see the rest.)_";
      }

      return res.status(200).json({ reply });
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
