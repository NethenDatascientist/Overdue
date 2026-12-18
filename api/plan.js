export const maxDuration = 20;

// /api/plan.js — Fast, Clean MI AI Extraction Planner
// Drop-in compatible: POST { question, history, catalog, previousPlan } -> { ok, model, plan }

const MODEL_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash"];
const TOTAL_BUDGET_MS = 14000;
const PER_MODEL_MS = 6000;
const MAX_QUESTION_CHARS = 800;
const RATE_LIMIT_PER_MIN = 20;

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

// Names the model is likely to use that differ from the dashboard's field names
const FIELD_ALIASES = {
  ae_name: "so_name", ae: "so_name", aee: "aee_name", ee: "ee_name", ta: "ta_name", as: "as_name",
  division: "division_name", subdivision: "subdivision_name", district: "district_name",
  taluk: "taluk_name", constituency: "constituency_name", contractor: "contractor_name",
  status: "status_raw"
};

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

const cleanList = (arr, maxItems, maxLen) =>
  (Array.isArray(arr) ? arr : []).slice(0, maxItems).map((v) => String(v ?? "").slice(0, maxLen));

function sanitizeCatalog(c) {
  c = c && typeof c === "object" ? c : {};
  return {
    divisions: cleanList(c.divisions, 80, 60),
    hoas: cleanList(c.hoas, 80, 60),
    districts: cleanList(c.districts, 40, 60),
    taluks: cleanList(c.taluks, 150, 60),
    constituencies: cleanList(c.constituencies, 150, 60),
    statuses: cleanList(c.statuses, 40, 40),
    fys: cleanList(c.fys, 30, 20)
  };
}

function buildSystemPrompt(catalog) {
  const lines = [
    "Strict JSON Query Planner for Karnataka Minor Irrigation (South Zone) MMR Dashboard. Output ONLY ONE valid JSON object:",
    '{"usePlanner":true,"scope":"default17"|"all"|"overdue"|"ets"|"bescom","filters":[{"field":"<FIELD>","op":"eq"|"neq"|"in"|"not_in"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte","values":["..."]}],"groupBy":"none"|"division"|"subdivision"|"district"|"taluk"|"constituency"|"hoa"|"ae"|"aee"|"ee"|"ta"|"as"|"contractor"|"status"|"go_fy","companions":[],"metrics":["total_works"],"sortBy":"total_works"|"overdue_works"|"ets_works"|"est_cost"|"contract_amt"|"revised_est"|"exp_mar26"|"exp_2627"|"total_exp"|"pending_bill"|"bal_to_complete"|"od_days"|"name","sortDir":"desc"|"asc","limit":0,"outputType":"summary"|"custom_table"|"works_list"|"dabs"|"cabs","dabsGroupBy":"division"|"constituency","keepColumns":[],"hideColumns":[],"title":"Short title"}',
    "TEXT FIELDS: " + TEXT_FIELDS.join(", ") + " (work_type:'S'|'F').",
    "OFFICERS: AE is field so_name (groupBy 'ae'), AEE is aee_name, EE is ee_name.",
    "NUM FIELDS (Lakhs/Days/Flags): " + NUM_FIELDS.join(", ") + " (flags:'1'|'0').",
    "METRICS: " + METRICS.join(", ") + "."
  ];

  lines.push(
    "CABS/WORKS_LIST COLS (keepColumns/hideColumns): 0:SlNo, 1:Vibhaga/Division, 2:Jille/District, 3:Taluk, 4:Mathakshethra/Constituency, 5:HOA, 6:WorkName, 7:S/F, 8:MoolaAndaju/EstCost, 9:Achukattu, 10:GO_No, 11:GO_Date, 12:TS_No, 13:TS_Date, 14:ContractAmt, 15:Contractor, 16:RevisedEst, 17:Duration, 18:WO_Date, 19:StartDate, 20:TargetDate, 21:ActualDate, 22:ExpMar26, 23:TotalExp, 24:PendingBill, 25:BalanceToComplete, 26:Status, 27:ApprovedYr/GO_FY, 28:AE, 29:AEE.",
    "DABS COLS: 0:SlNo, 1:Zone/Division, 30:Constituency(if dabsGroupBy='constituency'), 2:HOA, 3:SpilloverCnt, 4:SpilloverEst, 5:FreshCnt, 6:FreshEst, 7:TotalCnt, 8:TotalEst, 9:ContractAmt, 10:RevisedEst, 11:Grant, 12:ExpMar26, 13:Exp26_27, 14:TotalExp, 15:PendingBill, 16:BalanceToComplete, 17..29:CP,CF,P,TBS,TP,ETS,OTH,CBW,CEF,PBW,CBWPM,RRR,BWF."
  );

  lines.push(
    "RULES:",
    "1. usePlanner=false ONLY for greetings or general non-data questions.",
    "2. ALWAYS pick exact Kannada Division names from CATALOG (Mangalore=>'ಮಂಗಳೂರು', Tumakuru=>'ತುಮಕೂರು', Kolar=>'ಕೋಲಾರ', Bengaluru=>'ಬೆಂಗಳೂರು', Mysuru=>'ಮೈಸೂರು').",
    "3. Amounts are in ₹ Lakhs (1 Cr='100', 50 Lakhs='50'). Plain digit strings only. Spillover=>'S', Fresh=>'F'. Chronic/2+ yrs overdue => is_overdue eq ['1'] AND od_days gt ['730'].",
    "4. 'all 21 sheets'/'other dept funds' => scope='all'. Overdue-only => scope='overdue', metrics=['overdue_works']. Comparing total vs overdue => scope='default17' or 'all', metrics=['total_works','overdue_works'].",
    "5. Keep/show only columns X,Y => keepColumns=[...], hideColumns=[]. Hide/remove X,Y => hideColumns=[...], keepColumns=[].",
    "6. PREVIOUS PLAN is context only. If the question depends on it ('same for Kolar', 'only overdue', 'hide taluk'), start from it and change only what was asked (a new division replaces the old one). If the question stands on its own, ignore it.",
    "7. For district, taluk and constituency filters, copy the Kannada name from CATALOG without the English part in brackets.",
    "EXAMPLES:",
    "- 'top 5 taluks in Tumakuru by pending bill excluding SCP' => scope:'default17', filters:[division_name eq ['ತುಮಕೂರು'], hoa not_contains ['SCP']], groupBy:'taluk', metrics:['total_works','pending_bill'], sortBy:'pending_bill', sortDir:'desc', limit:5, outputType:'custom_table'.",
    "- 'works with Moola Andaju 500 to 1000 lakhs' => scope:'default17', filters:[est_cost gte ['500'], est_cost lte ['1000']], groupBy:'none', outputType:'works_list'.",
    "- '2nd highest overdue division' => scope:'overdue', groupBy:'division', metrics:['overdue_works'], sortBy:'overdue_works', sortDir:'desc', limit:2, outputType:'custom_table'.",
    "CATALOG:",
    "Divisions: " + JSON.stringify(catalog.divisions),
    "HOAs: " + JSON.stringify(catalog.hoas),
    "Districts: " + JSON.stringify(catalog.districts),
    "Taluks: " + JSON.stringify(catalog.taluks),
    "Constituencies: " + JSON.stringify(catalog.constituencies),
    "Statuses: " + JSON.stringify(catalog.statuses),
    "FYs: " + JSON.stringify(catalog.fys)
  );
  return lines.join("\n");
}

function buildGenConfig(model, includeThinking) {
  const cfg = {
    responseMimeType: "application/json",
    maxOutputTokens: 1024
  };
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
    const rawField = String(f?.field || "");
    const field = Object.hasOwn(FIELD_ALIASES, rawField) ? FIELD_ALIASES[rawField] : rawField;
    const op = String(f?.op || "");
    const values = (Array.isArray(f?.values) ? f.values : [f?.values])
      .map((v) => String(v ?? "").trim())
      .map((v) => (NUM_FIELDS.includes(field) ? v.replace(/,/g, "") : v))
      .filter(Boolean)
      .slice(0, 50);
    if (!ALL_FIELDS.includes(field)) { warnings.push(`Ignored unknown filter "${field}"`); return; }
    if (!OPS.includes(op)) { warnings.push(`Ignored unknown op "${op}"`); return; }
    if (!values.length) return;
    filters.push({ field, op, values });
  });

  const scope = SCOPES.includes(parsed.scope) ? parsed.scope : "default17";
  const outputType = OUTPUT_TYPES.includes(parsed.outputType) ? parsed.outputType : "summary";
  const groupBy = (outputType === "cabs" || outputType === "dabs")
    ? "none"
    : (GROUP_BYS.includes(parsed.groupBy) ? parsed.groupBy : "none");

  let metrics = (Array.isArray(parsed.metrics) ? parsed.metrics : []).filter((m) => METRICS.includes(m));
  if (!metrics.length) {
    metrics = scope === "overdue" ? ["overdue_works"] : (scope === "ets" ? ["ets_works"] : ["total_works"]);
  } else if (scope === "overdue" && metrics.length === 1 && metrics[0] === "total_works") {
    metrics = ["overdue_works"];
  } else if (scope === "ets" && metrics.length === 1 && metrics[0] === "total_works") {
    metrics = ["ets_works"];
  }

  let sortBy = SORT_BYS.includes(parsed.sortBy) ? parsed.sortBy : metrics[0];
  if (scope === "overdue" && sortBy === "total_works") sortBy = "overdue_works";
  if (scope === "ets" && sortBy === "total_works") sortBy = "ets_works";

  const keepColumns = cols(parsed.keepColumns);
  const hideColumns = keepColumns.length ? [] : cols(parsed.hideColumns);

  const plan = {
    usePlanner: Boolean(parsed.usePlanner),
    scope,
    filters,
    groupBy,
    companions: (Array.isArray(parsed.companions) ? parsed.companions : []).filter((c) => typeof c === "string").slice(0, 10),
    metrics,
    sortBy,
    sortDir: parsed.sortDir === "asc" ? "asc" : "desc",
    limit: Number.isFinite(Number(parsed.limit)) ? Math.min(500, Math.max(0, Math.round(Number(parsed.limit)))) : 0,
    outputType,
    dabsGroupBy: parsed.dabsGroupBy === "constituency" ? "constituency" : "division",
    keepColumns,
    hideColumns,
    title: String(parsed.title || "MI AI Query Result").slice(0, 100)
  };

  const parts = [`Scope: ${plan.scope}`];
  if (plan.filters.length) parts.push(plan.filters.map((f) => `${f.field} ${f.op} ${f.values.join("/")}`).join(", "));
  if (plan.groupBy !== "none") parts.push(`By: ${plan.groupBy}`);
  if (plan.limit) parts.push(`Top ${plan.limit}`);
  if (warnings.length) parts.push(`NOT APPLIED: ${warnings.join("; ")}`);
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

export default async function handler(req, res) {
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
      .map((m) => (/^(assistant|bot|model|ai)$/i.test(m?.role) ? "Bot: " : "User: ") + String(m?.text || "").slice(0, 160))
      .join("\n");

    let previousPlan = "";
    if (body.previousPlan && typeof body.previousPlan === "object") {
      try { previousPlan = JSON.stringify(body.previousPlan).slice(0, 2000); } catch (_) {}
    }

    const userPrompt = [
      history ? "Recent:\n" + history : "",
      previousPlan ? "PREVIOUS PLAN:\n" + previousPlan : "",
      "Question: " + question
    ].filter(Boolean).join("\n\n");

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
      if (remaining < 1600) break;
      const ms = Math.min(PER_MODEL_MS, remaining);

      let resp;
      try {
        resp = await callGemini(model, apiKey, { ...commonBody, generationConfig: buildGenConfig(model, true) }, ms);
        if (resp.status === 400) {
          const left = TOTAL_BUDGET_MS - (Date.now() - startedAt);
          if (left > 1600) {
            resp = await callGemini(model, apiKey, { ...commonBody, generationConfig: buildGenConfig(model, false) }, Math.min(PER_MODEL_MS, left));
          }
        }
      } catch (e) {
        errors.push(`${model}:${e && e.name === "AbortError" ? "timeout" : "net"}`);
        continue;
      }

      if (!resp.ok) {
        errors.push(`${model}:${resp.status}`);
        console.error("plan:", model, resp.status, (await resp.text().catch(() => "")).slice(0, 300));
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
