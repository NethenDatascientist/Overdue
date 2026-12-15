// /api/plan.js — MI AI Query Planner (Vercel serverless function)
// Turns a natural-language question into a validated JSON query plan.
// Response shape is unchanged: { ok: true, model, plan }  (plan gains optional `warnings` and `understood`).

export const maxDuration = 20;

// ---------- Settings ----------
const MODEL_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash-lite"];
const TOTAL_BUDGET_MS = 11000;    // whole request across all models
const PER_MODEL_MS = 4500;        // fail over quickly so backup models get a fair window
const MAX_QUESTION_CHARS = 1000;
const RATE_LIMIT_PER_MIN = 40;    // best effort, per server instance

function buildGenConfig(model, includeSchema, includeThinking) {
  const cfg = {
    responseMimeType: "application/json",
    maxOutputTokens: model.includes("lite") ? 1024 : 2048
  };
  if (includeSchema) cfg.responseSchema = buildResponseSchema();
  if (includeThinking) {
    if (model.startsWith("gemini-2.5")) {
      cfg.thinkingConfig = { thinkingBudget: 0 };
    } else if (model.includes("3.5-flash-lite")) {
      cfg.thinkingConfig = { thinkingLevel: "minimal" };
    } else {
      cfg.thinkingConfig = { thinkingLevel: "low" };
    }
  }
  return cfg;
}

// ---------- Allowed values (must match your client executeAiQueryPlan) ----------
const TEXT_FIELDS = [
  "division_name", "subdivision_name", "district_name", "taluk_name", "constituency_name",
  "hoa", "status_raw", "so_name", "aee_name", "ee_name", "ta_name", "as_name",
  "contractor_name", "work_name", "go_fy", "wo_fy", "work_type", "tree_bucket"
];
const NUM_FIELDS = [
  "est_cost", "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp",
  "pending_bill", "bal_to_complete", "od_days", "is_overdue", "is_status_ets", "is_rrr"
];
const ALL_FIELDS = [...TEXT_FIELDS, ...NUM_FIELDS];
const OPS = ["eq", "neq", "in", "not_in", "contains", "not_contains", "gt", "gte", "lt", "lte"];
const SCOPES = ["default17", "all", "overdue", "ets", "bescom"];
const GROUP_BYS = [
  "none", "division", "subdivision", "district", "taluk", "constituency", "hoa",
  "ae", "aee", "ee", "ta", "as", "contractor", "status", "go_fy"
];
const METRICS = [
  "total_works", "overdue_works", "ets_works", "spillover_works", "fresh_works", "est_cost",
  "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp", "pending_bill", "bal_to_complete"
];
const SORT_BYS = [
  "total_works", "overdue_works", "ets_works", "est_cost", "contract_amt", "revised_est",
  "exp_mar26", "exp_2627", "total_exp", "pending_bill", "bal_to_complete", "od_days", "name"
];
const OUTPUT_TYPES = ["summary", "custom_table", "works_list", "dabs", "cabs"];

// ---------- Small helpers ----------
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
  if (!origin) return true; // non-browser or same-origin GET-less calls
  try {
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
    if (new URL(origin).host.toLowerCase() === host) return true;
    const extra = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    return extra.includes(origin);
  } catch (_) {
    return false;
  }
}

const cleanList = (arr, maxItems, maxLen) =>
  (Array.isArray(arr) ? arr : []).slice(0, maxItems).map((v) => String(v ?? "").slice(0, maxLen));

function sanitizeCatalog(c) {
  c = c && typeof c === "object" ? c : {};
  return {
    divisions: cleanList(c.divisions, 80, 60),
    hoas: cleanList(c.hoas, 80, 60),
    statuses: cleanList(c.statuses, 40, 40),
    fys: cleanList(c.fys, 30, 20)
  };
}

function buildSystemPrompt(catalog) {
  return [
    "You are a fast, strict JSON Data Extraction & Query Planner for the Karnataka Minor Irrigation (South Zone) MMR Dashboard.",
    "Return ONLY ONE valid JSON object (no markdown, no explanation) matching this exact shape:",
    "{",
    '  "usePlanner": true,',
    '  "scope": "default17" | "all" | "overdue" | "ets" | "bescom",',
    '  "filters": [ { "field": "<FIELD>", "op": "eq"|"neq"|"in"|"not_in"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte", "values": ["..."] } ],',
    '  "groupBy": "none" | "division" | "subdivision" | "district" | "taluk" | "constituency" | "hoa" | "ae" | "aee" | "ee" | "ta" | "as" | "contractor" | "status" | "go_fy",',
    '  "companions": [],',
    '  "metrics": ["total_works", ...],',
    '  "sortBy": "total_works"|"overdue_works"|"ets_works"|"est_cost"|"contract_amt"|"revised_est"|"exp_mar26"|"exp_2627"|"total_exp"|"pending_bill"|"bal_to_complete"|"od_days"|"name",',
    '  "sortDir": "desc" | "asc",',
    '  "limit": 0,',
    '  "outputType": "summary" | "custom_table" | "works_list" | "dabs" | "cabs",',
    '  "dabsGroupBy": "division" | "constituency",',
    '  "keepColumns": [],',
    '  "hideColumns": [],',
    '  "title": "Short report title"',
    "}",
    "",
    "ALLOWED FILTER FIELDS:",
    "Text: " + TEXT_FIELDS.join(", ") + " (work_type is 'S' or 'F').",
    "Numeric (Lakhs / Days / Flags): " + NUM_FIELDS.join(", ") + " (is_overdue / is_status_ets / is_rrr are '1' or '0').",
    "",
    "ALLOWED METRICS (when groupBy != 'none'):",
    METRICS.join(", ") + ".",
    "",
    "CABS / WORKS_LIST COLUMN INDICES (use ONLY for keepColumns / hideColumns when outputType is 'cabs' or 'works_list'):",
    "0: ಕ್ರ.ಸಂ (Sl. No.)",
    "1: ವಿಭಾಗ (Vibhaga / Division)",
    "2: ಜಿಲ್ಲೆ (Jille / District)",
    "3: ತಾಲ್ಲೂಕು (Taluk)",
    "4: ಮತಕ್ಷೇತ್ರ (Mathakshethra / Constituency)",
    "5: ಲೆಕ್ಕಶೀರ್ಷಿಕೆ (HOA / Head of Account)",
    "6: ಕಾಮಗಾರಿ ಹೆಸರು (Work Name / Kamagari Hesaru)",
    "7: S /F (Spillover / Fresh)",
    "8: ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (Moola Andaju / Andaaju Mottha / Est Cost / Estimated Cost)",
    "9: ಅಚ್ಚುಕಟ್ಟು (Achukattu / Ayacut)",
    "10: ಸರ್ಕಾರದ ಆದೇಶ ಸಂಖ್ಯೆ (GO No)",
    "11: ಸರ್ಕಾರದ ಆದೇಶ ದಿನಾಂಕ (GO Date)",
    "12: ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ಸಂಖ್ಯೆ (TS No)",
    "13: ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ದಿನಾಂಕ (TS Date)",
    "14: ಗುತ್ತಿಗೆ ಮೊತ್ತ (Contract Amount / Guttige Mottha)",
    "15: ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು (Contractor / Agency)",
    "16: ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ (Revised Estimate)",
    "17: ಕಾಲಾವಧಿ (Duration Months)",
    "18: ಕಾರ್ಯದೇಶ ನೀಡಿದ ದಿನಾಂಕ (Work Order Date / WO Date)",
    "19: ಕಾಮಗಾರಿ ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ (Start Date)",
    "20: ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ (Target Date)",
    "21: ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ (Actual Completion Date)",
    "22: ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ (Exp upto Mar 2026)",
    "23: ಒಟ್ಟಾರೆ ವೆಚ್ಚ (Total Expenditure / Vechha)",
    "24: ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (Pending Bill / Baki Bill)",
    "25: Progress status (Status / CP / CF / P / ETS)",
    "26: ಅನುಮೋದನೆಯಾದ ವರ್ಷ (Approved Year / GO FY)",
    "27: ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು (AE / Section Officer)",
    "28: ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು (AEE)",
    "",
    "DABS COLUMN INDICES (use ONLY for keepColumns / hideColumns when outputType is 'dabs'):",
    "0: ಕ್ರ.ಸಂ, 1: ವಲಯ/ವಿಭಾಗ, 30: ಮತಕ್ಷೇತ್ರ (only if dabsGroupBy='constituency'), 2: ಲೆಕ್ಕಶೀರ್ಷಿಕೆ (HOA), 3: ಮುಂದುವರೆದ ಸಂಖ್ಯೆ, 4: ಮುಂದುವರೆದ ಅಂದಾಜು, 5: ಹೊಸ ಸಂಖ್ಯೆ, 6: ಹೊಸ ಅಂದಾಜು, 7: ಒಟ್ಟು ಸಂಖ್ಯೆ, 8: ಒಟ್ಟು ಅಂದಾಜು, 9: ಗುತ್ತಿಗೆ ಮೊತ್ತ, 10: ಪರಿಷ್ಕೃತ ಅಂದಾಜು, 11: ಅನುದಾನ (Grant), 12: ಮಾರ್ಚ್ 2026 ವೆಚ್ಚ, 13: 2026-27 ವೆಚ್ಚ, 14: ಒಟ್ಟಾರೆ ವೆಚ್ಚ, 15: ಬಾಕಿ ಬಿಲ್, 16: ಬಾಕಿ ಮೊತ್ತ (Balance to Complete), 17..29: CP,CF,P,TBS,TP,ETS,OTH,CBW,CEF,PBW,CBWPM,RRR,BWF.",
    "",
    "CRITICAL RULES:",
    "1. Set usePlanner=false ONLY for plain greetings ('hi','hello','thanks') or non-data questions.",
    "2. ALWAYS pick exact Kannada Division names from LIVE CATALOG below (e.g., Mangalore/Mangaluru => 'ಮಂಗಳೂರು', Tumakuru/Tumkur => 'ತುಮಕೂರು', Kolar => 'ಕೋಲಾರ', Bangalore/Bengaluru => 'ಬೆಂಗಳೂರು'). Copy the spelling from the catalog character for character.",
    "3. EXCLUSION SCOPE: 'in Tumakuru excluding SCP' means division_name eq ['ತುಮಕೂರು'] AND hoa not_contains ['SCP']. NEVER put Tumakuru in not_in/not_contains!",
    "4. 'top 5 taluks in Tumakuru by pending bills excluding SCP' => scope='default17', filters=[{field:'division_name',op:'eq',values:['ತುಮಕೂರು']},{field:'hoa',op:'not_contains',values:['SCP']}], groupBy='taluk', metrics=['total_works','pending_bill'], sortBy='pending_bill', sortDir='desc', limit=5, outputType='custom_table'.",
    "5. COLUMN SELECTION ('keep only columns X, Y, Z' or 'only show X, Y, Z'): Put ONLY the requested column indices (in the exact order user asked) into keepColumns and set hideColumns=[]. Example: 'give cabs, mangalore division only, keep there columns only which are vibhaga taluk and andaaju mottha' => scope='default17', filters=[{field:'division_name',op:'eq',values:['ಮಂಗಳೂರು']}], groupBy='none', outputType='cabs', keepColumns=[1,3,8], hideColumns=[].",
    "6. COLUMN HIDING ('hide/remove columns X, Y'): Put those indices in hideColumns and leave keepColumns=[].",
    "7. Financial values are ALREADY in ₹ Lakhs (1 Crore = '100', 50 Lakhs = '50').",
    "8. 'Spillover'/'ಮುಂದುವರೆದ' => work_type eq ['S']. 'Fresh'/'New'/'ಹೊಸ' => work_type eq ['F'].",
    "9. 'SCP' => hoa contains ['SCP']. 'TSP' => hoa contains ['TSP']. 'Chronic' / '2+ years overdue' => is_overdue eq ['1'] AND od_days gt ['730'].",
    "10. For 'all sheets' / 'all 21 sheets' / 'including other dept funds' use scope='all'; otherwise use scope='default17' for MMR abstracts/CABS/DABS unless overdue/ets/bescom is requested.",
    "11. TOTAL WORKS vs OVERDUE/ETS RULE: If user asks for BOTH 'total works' and 'overdue works' (or 'ETS works', or compares total vs overdue), NEVER set scope='overdue'/'ets' and NEVER add is_overdue='1' filter—use scope='all' (or 'default17') so total_works counts ALL works and overdue_works counts only overdue works. Conversely, if user asks ONLY for overdue works (scope='overdue'), put 'overdue_works' in metrics and do NOT include 'total_works' in metrics (same for scope='ets': use 'ets_works', NOT 'total_works').",
    "12. FOLLOW-UPS: If a PREVIOUS PLAN is given and the new question is a short follow-up ('and for Kolar?', 'now only SCP', 'top 10 instead'), copy the previous plan and change ONLY what the user changed. A new place replaces the old division filter; it does not add a second one.",
    "13. Use only field names, operators, groupBy, metrics and sortBy values listed above. Never invent new ones. Put numbers in values as plain digit strings without commas or units.",
    "",
    "EXAMPLES (input => key parts of the output; division names must be copied from the catalog):",
    "A. 'chronic overdue works in Kolar' => scope='overdue', filters=[division_name eq ['ಕೋಲಾರ'], is_overdue eq ['1'], od_days gt ['730']], groupBy='none', metrics=['overdue_works'], outputType='works_list', sortBy='od_days', sortDir='desc'.",
    "B. 'total vs overdue works division wise' => scope='default17', filters=[], groupBy='division', metrics=['total_works','overdue_works'], sortBy='overdue_works', sortDir='desc', outputType='custom_table'.",
    "C. 'spillover works above 50 lakhs in Mysuru' => scope='default17', filters=[division_name eq [Mysuru's catalog spelling], work_type eq ['S'], est_cost gt ['50']], groupBy='none', outputType='works_list'.",
    "D. 'dabs for SCP constituency wise' => scope='default17', filters=[hoa contains ['SCP']], groupBy='none', outputType='dabs', dabsGroupBy='constituency'.",
    "E. 'which AEE has most overdue works' => scope='overdue', groupBy='aee', metrics=['overdue_works'], sortBy='overdue_works', sortDir='desc', limit=5, outputType='custom_table'.",
    "F. 'hi' => {\"usePlanner\": false} with defaults for all other keys.",
    "",
    "LIVE CATALOG:",
    "Divisions: " + JSON.stringify(catalog.divisions),
    "HOAs: " + JSON.stringify(catalog.hoas),
    "Statuses: " + JSON.stringify(catalog.statuses),
    "FYs: " + JSON.stringify(catalog.fys)
  ].join("\n");
}

// JSON schema so Gemini is forced to return valid, enum-checked JSON.
function buildResponseSchema() {
  const str = (enumVals) => (enumVals ? { type: "STRING", enum: enumVals } : { type: "STRING" });
  return {
    type: "OBJECT",
    properties: {
      usePlanner: { type: "BOOLEAN" },
      scope: str(SCOPES),
      filters: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            field: str(ALL_FIELDS),
            op: str(OPS),
            values: { type: "ARRAY", items: str() }
          },
          required: ["field", "op", "values"]
        }
      },
      groupBy: str(GROUP_BYS),
      companions: { type: "ARRAY", items: str() },
      metrics: { type: "ARRAY", items: str(METRICS) },
      sortBy: str(SORT_BYS),
      sortDir: str(["desc", "asc"]),
      limit: { type: "INTEGER" },
      outputType: str(OUTPUT_TYPES),
      dabsGroupBy: str(["division", "constituency"]),
      keepColumns: { type: "ARRAY", items: { type: "INTEGER" } },
      hideColumns: { type: "ARRAY", items: { type: "INTEGER" } },
      title: str()
    },
    required: ["usePlanner", "scope", "filters", "groupBy", "metrics", "sortBy", "sortDir", "limit", "outputType", "title"]
  };
}

function extractJson(text) {
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last <= first) return null;
  try {
    return JSON.parse(text.slice(first, last + 1));
  } catch (_) {
    return null;
  }
}

function normalizePlan(parsed) {
  const warnings = [];
  const cols = (v) =>
    Array.isArray(v)
      ? v.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0 && n <= 30)
      : [];

  const filters = [];
  (Array.isArray(parsed.filters) ? parsed.filters : []).forEach((f) => {
    const field = String(f?.field || "");
    const op = String(f?.op || "");
    const values = (Array.isArray(f?.values) ? f.values : [f?.values])
      .map((v) => String(v ?? "").trim())
      .filter(Boolean)
      .slice(0, 50);
    if (!ALL_FIELDS.includes(field)) { warnings.push(`Ignored unknown filter field "${field}"`); return; }
    if (!OPS.includes(op)) { warnings.push(`Ignored unknown operator "${op}" on ${field}`); return; }
    if (!values.length) { warnings.push(`Ignored empty filter on ${field}`); return; }
    filters.push({ field, op, values });
  });

  let metrics = (Array.isArray(parsed.metrics) ? parsed.metrics : []).filter((m) => METRICS.includes(m));
  if (!metrics.length) metrics = ["total_works"];

  const plan = {
    usePlanner: Boolean(parsed.usePlanner),
    scope: SCOPES.includes(parsed.scope) ? parsed.scope : "default17",
    filters,
    groupBy: GROUP_BYS.includes(parsed.groupBy) ? parsed.groupBy : "none",
    companions: (Array.isArray(parsed.companions) ? parsed.companions : []).filter((c) => typeof c === "string").slice(0, 10),
    metrics,
    sortBy: SORT_BYS.includes(parsed.sortBy) ? parsed.sortBy : "total_works",
    sortDir: parsed.sortDir === "asc" ? "asc" : "desc",
    limit: Number.isFinite(Number(parsed.limit)) ? Math.min(500, Math.max(0, Math.round(Number(parsed.limit)))) : 0,
    outputType: OUTPUT_TYPES.includes(parsed.outputType) ? parsed.outputType : "summary",
    dabsGroupBy: parsed.dabsGroupBy === "constituency" ? "constituency" : "division",
    keepColumns: cols(parsed.keepColumns),
    hideColumns: cols(parsed.hideColumns),
    title: String(parsed.title || "MI AI Query Result").slice(0, 120)
  };

  // Short human-readable line the page can show as "I understood: ..."
  const parts = [`Scope: ${plan.scope}`];
  if (plan.filters.length) parts.push("Filters: " + plan.filters.map((f) => `${f.field} ${f.op} ${f.values.join("/")}`).join("; "));
  if (plan.groupBy !== "none") parts.push(`Group by: ${plan.groupBy}`);
  if (plan.limit) parts.push(`Top ${plan.limit} by ${plan.sortBy} (${plan.sortDir})`);
  plan.understood = parts.join(" | ");
  if (warnings.length) plan.warnings = warnings;
  return plan;
}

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
  // Same-origin only, so no CORS headers are sent. OPTIONS is still answered (your page pre-warms it).
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!sameOrigin(req)) return res.status(403).json({ ok: false, error: "Forbidden origin" });

  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return res.status(429).json({ ok: false, error: "Too many requests. Please wait a minute." });

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return res.status(500).json({ ok: false, error: "GEMINI_API_KEY not configured on Vercel" });

  try {
    const body = req.body || {};
    const question = typeof body.question === "string" ? body.question.trim().slice(0, MAX_QUESTION_CHARS) : "";
    if (!question) return res.status(400).json({ ok: false, error: "Question is required" });

    const catalog = sanitizeCatalog(body.catalog);
    const systemPrompt = buildSystemPrompt(catalog);

    const history = (Array.isArray(body.history) ? body.history : [])
      .slice(-2)
      .map((m) => (m?.role === "user" ? "User: " : "Assistant: ") + String(m?.text || "").slice(0, 220))
      .join("\n");

    // Optional: the page may send the previous plan so follow-ups ("and for Kolar?") work.
    let previousPlan = "";
    if (body.previousPlan && typeof body.previousPlan === "object") {
      try { previousPlan = JSON.stringify(body.previousPlan).slice(0, 1500); } catch (_) {}
    }

    const userPrompt = [
      history ? "Recent conversation:\n" + history : "",
      previousPlan ? "PREVIOUS PLAN (for follow-ups):\n" + previousPlan : "",
      (history || previousPlan ? "New User Question: " : "User Question: ") + question
    ].filter(Boolean).join("\n\n");

    // Only GEMINI_PLAN_MODEL overrides the fast planner chain (don't let GEMINI_MODEL slow it down)
    const envModel = (process.env.GEMINI_PLAN_MODEL || "").trim();
    const models = [envModel, ...MODEL_FALLBACKS].filter((v, i, a) => v && a.indexOf(v) === i);

    const commonBody = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }]
    };

    const startedAt = Date.now();
    const errors = [];

    for (const model of models) {
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < 1800) break;
      const ms = Math.min(PER_MODEL_MS, remaining);

      let resp;
      try {
        resp = await callGemini(
          model,
          apiKey,
          { ...commonBody, generationConfig: buildGenConfig(model, true, true) },
          ms
        );
        // If a model rejects schema or thinkingConfig with 400, retry once with minimal config
        if (resp.status === 400) {
          const left = TOTAL_BUDGET_MS - (Date.now() - startedAt);
          if (left > 1800) {
            resp = await callGemini(
              model,
              apiKey,
              { ...commonBody, generationConfig: buildGenConfig(model, false, false) },
              Math.min(PER_MODEL_MS, left)
            );
          }
        }
      } catch (e) {
        errors.push(`${model}:${e && e.name === "AbortError" ? "timeout" : "net"}`);
        continue;
      }

      if (!resp.ok) {
        errors.push(`${model}:${resp.status}`);
        continue;
      }

      const data = await resp.json().catch(() => null);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const nonThought = parts.filter((p) => p && !p.thought && typeof p.text === "string").map((p) => p.text).join("");
      const rawText = nonThought || parts.map((p) => p?.text || "").join("");
      const parsed = extractJson(rawText);
      if (!parsed) {
        errors.push(`${model}:non-json`);
        continue;
      }

      return res.status(200).json({ ok: true, model, plan: normalizePlan(parsed) });
    }

    return res.status(502).json({ ok: false, error: errors.join(" | ") || "Planner failed" });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
