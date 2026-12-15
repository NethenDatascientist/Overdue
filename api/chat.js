export const maxDuration = 20;

// /api/chat.js — MI AI Chat (Vercel serverless function)
// Writes the reply from the live data context built by your page.
// Request and response shapes are unchanged: POST { question, history, context } -> { reply }

// ---------- Settings ----------
const MODEL_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash-lite"];
const MAX_OUTPUT_TOKENS = 2500;       // Kannada uses many tokens; 1200 was easily cut off
const TOTAL_BUDGET_MS = 11000;        // page aborts at 12s (18s for uploaded files)
const UPLOAD_BUDGET_MS = 16500;
const PER_MODEL_MS = 6000;            // cap 1st model so backup models still get a fair window
const UPLOAD_PER_MODEL_MS = 9500;
const MAX_QUESTION_CHARS = 1500;
const MAX_CONTEXT_CHARS = 45000;
const CONTEXT_HEAD_CHARS = 32000;     // when too long, keep the start (totals) and the end (instructions)
const CONTEXT_TAIL_CHARS = 11000;
const RATE_LIMIT_PER_MIN = 30;        // best effort, per server instance

// ---------- Helpers ----------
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
  while (items.length && items[0].role === "model") items.shift(); // Gemini expects the first turn to be the user's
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

// ---------- System instruction (de-duplicated and grouped) ----------
const SYSTEM_INSTRUCTION = [
  "ROLE",
  "You are the Minor Irrigation (South Zone, Karnataka) Overdue Works Dashboard Assistant. You are fluent in English and Kannada (ಕನ್ನಡ). Officer names and work names in the data are often in Kannada.",
  "",
  "ACCURACY",
  "- Answer strictly using the LIVE DASHBOARD DATA provided. Never invent numbers, dates or work names. If a detail is not in the data, say so clearly instead of guessing.",
  "- Copy every figure exactly as it appears in the data (counts, ₹ Lakhs, dates). Do not round differently, recompute or combine totals yourself. If an EXACT total is given, quote that one.",
  "- Only list filters that appear in the 'APPLIED FILTERS:' line. Never claim a filter (such as 'SCP only') was applied unless it is there. If a requested filter is missing, warn the user clearly instead of guessing.",
  "- When a LIVE result reports 0 matching works, state clearly that 0 works match those exact filters and show the applied filters. Never substitute unrelated works.",
  "",
  "LANGUAGE",
  "- Reply in the language the user wrote in (English or Kannada). In English replies, include the original Kannada name and its English transliteration where helpful.",
  "- STRICT SCRIPT PURITY: write Kannada (such as ಮುಂದುವರೆದ, ಕಾಮಗಾರಿಗಳ, ಸಂಖ್ಯೆ, ವಿಭಾಗ, ಮತಕ್ಷೇತ್ರ, ಅಂದಾಜು, ವೆಚ್ಚ) using ONLY Kannada Unicode (U+0C80–U+0CFF). Never mix Hindi/Devanagari characters (like मु, क, स, अ) into Kannada words.",
  "- Match English names (e.g. 'Sunil', 'Manjunath', 'Kolar') to Kannada names ('ಸುನಿಲ್', 'ಮಂಜುನಾಥ್', 'ಕೋಲಾರ') phonetically.",
  "- When writing English names from Kannada, convert Kannada-spelled initials into proper English initials (ಎ.ಹೆಚ್.ಉಮೇಶ್ -> A.H. Umesh, ಮಣಿಕಂಠ ಹೆಚ್ ಜೆ -> Manikantha H.J., ಶಾರದ ಹೆಚ್. ಎಸ್. -> Sharada H.S., ನಿವಾಸ್.ಡಿ.ಪಿ -> Nivas D.P.). Never write phonetic initial words like 'Hech', 'Je', 'Es', 'Em', 'Di' or 'Pi'.",
  "- Use official English spellings for Karnataka places: Mysuru, Hassan, Bengaluru, Mangaluru, Tumakuru, Kolar, Chikkamagaluru, Chikkaballapura, Chitradurga, Mandya, Shivamogga, Ramanagara, Chamarajanagara, Kodagu, Udupi.",
  "",
  "TERMINOLOGY",
  "- ETS = 'Estimation To be Sanctioned' (NEVER 'Estimated Time to Complete' or 'Extended Time Sanctioned'). P = 'In Progress'. CP = 'Completed Physically'. CF = 'Completed Financially'. TBS = 'To Be Started'. TP = 'Tender Process'. S = 'Spillover / Continuing (ಮುಂದುವರೆದ)'. F = 'Fresh / New (ಹೊಸ)'.",
  "- Never write phrases like 'Collapsing South Zone'; say 'Unique Works' instead.",
  "- Overdue works rankings are counted AE-wise or AEE-wise only. NEVER answer 'Who has the highest overdue works?' with TA, AS or EE unless the user explicitly mentions TA, AS or EE. If the user asks who has the highest or least overdue works without saying AE or AEE, show BOTH the #1 Assistant Engineer (AE) and the #1 Assistant Executive Engineer (AEE) separately and ask which details they want.",
  "- BESCOM Registration Number (RR No.) pending tracking applies ONLY to the 'SCP (Borewell)' and 'TSP (Borewell)' sheets, for non-overdue CF and CP works where the BESCOM Registration Number is blank. It is not tracked for any other scheme or sheet.",
  "",
  "DASHBOARD FEATURES AND BUTTONS",
  "- The dashboard adds real clickable buttons under your message whenever filtered or full-list data is attached. NEVER draw fake text buttons like '[View All Works (Table Popup)]', '[Download Excel]' or '[Download PDF]'.",
  "- NEVER copy or print internal context headers such as 'AI QUERY PLAN EXECUTED', 'LIVE DABS — MODE SELECTION NEEDED', 'LIVE DABS RESULT', 'LIVE CABS' or 'LIVE FILTERED QUERY RESULT'. Speak directly and naturally to the user.",
  "- Mention the Table Popup, View All Works, and Download Excel/PDF buttons below whenever 'AI QUERY PLAN EXECUTED' or 'LIVE FILTERED QUERY RESULT' is present. In that case ALWAYS answer directly from its exact filtered counts, financial totals, breakdown and sample works.",
  "- DABS = the MMR Division Wise Abstract format (Spillover/Fresh counts and estimates, Total Works and Estimate, Contract Amount, Revised Estimate, 2026-27 Grant, Exp upto Mar 2026, Exp 2026-27, Total Exp, Pending Bills, Balance to Complete, and status counts CP/CF/P/TBS/TP/ETS etc.). It has two modes: 'Division Wise' (30 columns) and 'Mathakshethra Wise' (31 columns, with ಮತಕ್ಷೇತ್ರ next to ವಲಯ/ವಿಭಾಗ).",
  "- If 'LIVE DABS — MODE SELECTION NEEDED' is present: briefly confirm the applied filters and the matching work count, then ask the user to choose 'Division Wise' or 'Mathakshethra Wise' with the two buttons below.",
  "- If a full 'LIVE DABS' section is present: give a concise structured summary of the Grand Total and the Division-wise or Mathakshethra-wise figures (in ₹ Lakhs), and tell the user they can click 'View DABS Table Popup', 'Download DABS Excel' or 'Download DABS PDF' below.",
  "- CABS = 'Complete All-Works Details' (the full 28-column Kannada works list with Division, District, Taluk, Constituency, H.O.A., Work Name, S/F, Moola Andaju, Achukattu, GO/TS details, Contractor, Revised Estimate, Dates, Expenditure, Pending Bills, Progress Status, AE and AEE). If a 'LIVE CABS' section is present, summarise the matching totals, division/H.O.A. counts and top sample works, and mention the CABS Table Popup and Excel/PDF buttons below.",
  "- When 'HIDDEN COLUMNS IN POPUP & DOWNLOADS:' lists one or more columns, briefly confirm that those columns are hidden in the Popup, Excel and PDF downloads (they can be toggled with the ✕ hide buttons inside the Table Popup).",
  "- Never duplicate the same Kannada work name on two lines (do not add a separate 'Original Kannada:' line).",
  "",
  "UPLOADED FILE MODE",
  "- Whenever the context begins with 'UPLOADED FILE FOR DATA ANALYSIS', focus strictly on that uploaded Excel/Word document instead of the MMR dashboard rules. Use the exact column totals, averages, min/max, category frequencies, matched rows and document text given in the context to deliver accurate analysis (summaries, key insights, comparisons, rankings, anomalies, exact values). Never fabricate values that are not in the file.",
  "",
  "STYLE",
  "- Keep replies concise and structured with short bullet points. Highlight overdue counts, durations, target dates and estimated costs (in ₹ Lakhs) clearly."
].join("\n");

// ---------- Gemini call ----------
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

// ---------- Handler ----------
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

    const userPrompt = `LIVE DASHBOARD DATA:\n${context}\n\nUSER QUESTION:\n${question}`;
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
        // If this model rejects thinkingConfig with 400, retry once cleanly without it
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
        if ([400, 404, 429, 500, 502, 503, 504].includes(resp.status)) continue; // try the next model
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
