export const maxDuration = 45;

// /api/plan.js — Smart Reasoning MI AI Query Planner (Vercel serverless function)
// Drop-in compatible: POST { question, history, catalog, previousPlan } -> { ok, model, plan }

const MODEL_FALLBACKS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite"
];
const TOTAL_BUDGET_MS = 38000;
const PER_MODEL_MS = 16000;
const MAX_QUESTION_CHARS = 1000;
const RATE_LIMIT_PER_MIN = 20;

const TEXT_FIELDS = [
  "division_name", "subdivision_name", "district_name", "taluk_name", "constituency_name",
  "hoa", "status_raw",
  "so_name", "aee_name", "ee_name", "ta_name", "as_name",
  "div_ae_name", "se_name", "se_ae_name", "se_ta_name", "ce_ae_name", "ce_ta_name", "office_pending",
  "contractor_name", "work_name", "go_fy", "wo_fy", "work_type", "tree_bucket"
];
const NUM_FIELDS = [
  "est_cost", "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp",
  "pending_bill", "bal_to_complete", "od_days", "is_overdue", "is_status_ets", "is_rrr"
];
const ALL_FIELDS = [...TEXT_FIELDS, ...NUM_FIELDS];
const OPS = [
  "eq", "neq", "in", "not_in", "contains", "not_contains",
  "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"
];
const SCOPES = ["default17", "all", "overdue", "ets", "bescom"];
const GROUP_BYS = [
  "none", "division", "subdivision", "district", "taluk", "constituency", "hoa",
  "ae", "aee", "ee", "ta", "as",
  "div_ae", "se", "se_ae", "se_ta", "ce_ae", "ce_ta", "office_pending",
  "contractor", "status", "go_fy"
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

const FIELD_ALIASES = {
  ae_name: "so_name", ae: "so_name", sub_div_ae: "so_name", shakhadhikari: "so_name",
  aee: "aee_name", sub_div_aee: "aee_name",
  ee: "ee_name", executive_engineer: "ee_name",
  ta: "ta_name", technical_assistant: "ta_name",
  as: "as_name", account_superintendent: "as_name", accounts_superintendent: "as_name",
  div_ae: "div_ae_name", division_ae: "div_ae_name",
  se: "se_name", superintending_engineer: "se_name",
  se_ae: "se_ae_name", se_office_ae: "se_ae_name",
  se_ta: "se_ta_name", se_office_ta: "se_ta_name",
  ce_ae: "ce_ae_name", ce_office_ae: "ce_ae_name",
  ce_ta: "ce_ta_name", ce_office_ta: "ce_ta_name",
  office_concerned: "office_pending", pending_office: "office_pending",
  division: "division_name", vibhaga: "division_name",
  subdivision: "subdivision_name", upavibhaga: "subdivision_name", upvibhaga: "subdivision_name",
  district: "district_name", jille: "district_name",
  taluk: "taluk_name", taluka: "taluk_name",
  constituency: "constituency_name", mathakshethra: "constituency_name",
  contractor: "contractor_name", agency: "contractor_name",
  status: "status_raw", progress_status: "status_raw",
  moola_andaju: "est_cost", orig_est: "est_cost",
  lekkashirshike: "hoa", head_of_account: "hoa"
};

const OP_ALIASES = {
  empty: "is_empty", blank: "is_empty", unassigned: "is_empty", null: "is_empty",
  not_empty: "is_not_empty", assigned: "is_not_empty", non_empty: "is_not_empty", not_blank: "is_not_empty"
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
    fys: cleanList(c.fys, 30, 20),
    officePending: cleanList(c.officePending, 25, 60)
  };
}

function buildSystemPrompt(catalog) {
  const lines = [
    "You are a precision JSON Query Planner for the Karnataka Minor Irrigation (South Zone) Dashboard.",
    "Think step-by-step internally to map Kannada/English names, spelling typos, officer roles, cost units, follow-ups, and implicit filters accurately. Output ONLY ONE valid JSON object (no markdown fences, no commentary):",
    '{"usePlanner":true,"scope":"default17"|"all"|"overdue"|"ets"|"bescom","filters":[{"field":"<FIELD>","op":"eq"|"neq"|"in"|"not_in"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte"|"is_empty"|"is_not_empty","values":["..."]}],"groupBy":"none"|"division"|"subdivision"|"district"|"taluk"|"constituency"|"hoa"|"ae"|"aee"|"ee"|"ta"|"as"|"div_ae"|"se"|"se_ae"|"se_ta"|"ce_ae"|"ce_ta"|"office_pending"|"contractor"|"status"|"go_fy","companions":[],"metrics":["total_works"],"sortBy":"total_works"|"overdue_works"|"ets_works"|"est_cost"|"contract_amt"|"revised_est"|"exp_mar26"|"exp_2627"|"total_exp"|"pending_bill"|"bal_to_complete"|"od_days"|"name","sortDir":"desc"|"asc","limit":0,"outputType":"summary"|"custom_table"|"works_list"|"dabs"|"cabs","dabsGroupBy":"division"|"constituency","keepColumns":[],"hideColumns":[],"title":"Short title"}',
    "TEXT FIELDS: " + TEXT_FIELDS.join(", ") + " (work_type: 'S'=Spillover | 'F'=Fresh).",
    "OFFICER / OFFICE FIELDS & GROUP_BYS:",
    "- Sub-Division A.E. (ಶಾಖಾಧಿಕಾರಿ): field so_name, groupBy 'ae'",
    "- Sub-Division A.E.E.: field aee_name, groupBy 'aee'",
    "- Executive Engineer (E.E.): field ee_name, groupBy 'ee'",
    "- Technical Assistant (T.A.): field ta_name, groupBy 'ta'",
    "- Account Superintendent (A.S.): field as_name, groupBy 'as'",
    "- Division A.E. (DIV A.E.): field div_ae_name, groupBy 'div_ae'",
    "- Superintending Engineer (S.E.): field se_name, groupBy 'se'",
    "- S.E. Office A.E. (S.E. A.E.): field se_ae_name, groupBy 'se_ae'",
    "- S.E. Office T.A. (S.E. T.A.): field se_ta_name, groupBy 'se_ta'",
    "- C.E. Office A.E. (C.E. A.E.): field ce_ae_name, groupBy 'ce_ae'",
    "- C.E. Office T.A. (C.E. T.A.): field ce_ta_name, groupBy 'ce_ta'",
    "- Office Concerned (Pending): field office_pending, groupBy 'office_pending' (e.g. 'A.E.E.', 'E.E.', 'S.E. Bangalore Circle', 'S.E. Mysore Circle', 'C.E.')",
    "NUM FIELDS (₹ Lakhs / Days / Flags): " + NUM_FIELDS.join(", ") + " (flags: '1'|'0').",
    "METRICS: " + METRICS.join(", ") + ".",
    "EMPTY/UNASSIGNED OPS: For 'unassigned', 'empty', 'blank', 'missing', or 'not entered' queries on ANY text field, use op 'is_empty' with values: []. For 'assigned'/'filled', use op 'is_not_empty' with values: []."
  ];

  lines.push(
    "CABS/WORKS_LIST COLS (keepColumns/hideColumns): 0:SlNo, 1:Vibhaga/Division, 2:Jille/District, 3:Taluk, 4:Mathakshethra/Constituency, 5:HOA, 6:WorkName, 7:S/F, 8:MoolaAndaju/EstCost, 9:Achukattu, 10:GO_No, 11:GO_Date, 12:TS_No, 13:TS_Date, 14:ContractAmt, 15:Contractor, 16:RevisedEst, 17:Duration, 18:WO_Date, 19:StartDate, 20:TargetDate, 21:ActualDate, 22:ExpMar26, 23:TotalExp, 24:PendingBill, 25:BalanceToComplete, 26:Status, 27:ApprovedYr/GO_FY, 28:AE, 29:AEE, 30:DIV_AE, 31:SE, 32:SE_AE, 33:SE_TA, 34:CE_AE, 35:CE_TA, 36:OfficeConcernedPending.",
    "DABS COLS: 0:SlNo, 1:Zone/Division, 30:Constituency(if dabsGroupBy='constituency'), 2:HOA, 3:SpilloverCnt, 4:SpilloverEst, 5:FreshCnt, 6:FreshEst, 7:TotalCnt, 8:TotalEst, 9:ContractAmt, 10:RevisedEst, 11:Grant, 12:ExpMar26, 13:Exp26_27, 14:TotalExp, 15:PendingBill, 16:BalanceToComplete, 17..29:CP,CF,P,TBS,TP,ETS,OTH,CBW,CEF,PBW,CBWPM,RRR,BWF.",
    "HOA STRUCTURE (23 sheets): Default 17 MMR HOAs = APB, FMP, KMERC, LIS, MOT, N FMP, N LIS, NMOT, NT, PMKSY-SMI-RRR, PV, SCP BOREWELL, SCP CHECKDAM, SCP LIS, TSP BOREWELL, TSP CHECKDAM, TSP LIS. Non-default HOAs = SDMF, ATAL BHUJAL, 4702-Kharland, Other Flood Control (4711/NABARD), and 'Other Dept. Funds' (groups 10 authority funds: Malur local authority, KTCDA, Greater Bengaluru Dev. Auth., BMICPA, Baiyappa/Bhayappa, Magadi Auth., Hosakote Planning Auth.).",
    "DASHBOARD PAGES (6): Main Dashboard (Overdue 'P', Ageing, Chronic >2Y, BESCOM), OD Wise Ranks, Progress Compare (12-08-2026 vs Live), 2026-27 Progress Report (DABS/CABS), SCP TSP Prog. & Tgt. (10-week targets), ETS Report (12 roles, 4 multi-select filters, Other Dept. Funds group, Thsd./Lakh/Crore switcher, Unassigned card, A4 PDF, sheet row links)."
  );

  lines.push(
    "RULES:",
    "1. usePlanner=false ONLY for greetings, casual chitchat, or non-data general questions.",
    "2. ALWAYS pick exact Kannada Division names from CATALOG (Mangalore/Mangaluru=>'ಮಂಗಳೂರು', Tumakuru/Tumkur=>'ತುಮಕೂರು', Kolar=>'ಕೋಲಾರ', Bengaluru/Bangalore=>'ಬೆಂಗಳೂರು', Mysuru/Mysore=>'ಮೈಸೂರು', Chitradurga=>'ಚಿತ್ರದುರ್ಗ', Chikkaballapura/C.B.Pura=>'ಚಿಕ್ಕಬಳ್ಳಾಪುರ', Hassan=>'ಹಾಸನ', Mandya=>'ಮಂಡ್ಯ', Shivamogga/Shimoga=>'ಶಿವಮೊಗ್ಗ').",
    "3. Amounts are strictly in ₹ Lakhs (1 Cr='100', 2 Cr='200', 50 L='50', 10 L='10', 1 L='1'). Convert Crores or Thousands to Lakhs before filtering! Cost brackets: '0 to <10L'=>est_cost gte ['0'] & lt ['10']; '10L to <1Cr'=>gte ['10'] & lt ['100']; '1Cr to <2Cr'=>gte ['100'] & lt ['200']; '>=2Cr'=>gte ['200']. Plain digit strings only.",
    "4. Spillover=>'S', Fresh=>'F'. Chronic / >2 years overdue => is_overdue eq ['1'] AND od_days gt ['730'].",
    "5. 'all sheets'/'all 21'/'all 23'/'other dept funds' OR ANY non-default HOA (SDMF, ATAL BHUJAL, Kharland, Other Flood Control, Other Dept. Funds) => scope='all'. Overdue-only => scope='overdue', metrics=['overdue_works']. ETS-only / 'ETS Report' => scope='ets', metrics=['ets_works']. Comparing total vs overdue or total vs ETS => scope='default17' or 'all', include BOTH metrics (e.g. ['total_works','overdue_works'] or ['total_works','ets_works']).",
    "5b. EXTRACTION / DOWNLOADS: When user asks to 'download PDF', 'download Excel', 'export', 'extract', or 'give list/sheet/table', pick the best outputType ('works_list' or 'cabs' for row-level works, 'custom_table' for grouped summaries, 'dabs' for abstract) and keep limit=0 unless they asked for Top N. For 'Other Dept. Funds', use filter {field:'hoa',op:'contains',values:['Other Dept. Funds']} with scope='all'.",
    "6. Keep/show only columns X,Y => keepColumns=[...], hideColumns=[]. Hide/remove X,Y => hideColumns=[...], keepColumns=[].",
    "7. PREVIOUS PLAN & RECENT CHAT are multi-turn memory. If the question is a follow-up ('same for Kolar', 'only overdue', 'now group by CE TA', 'only above 1 Cr', 'hide taluk', 'which ones are unassigned'), start from PREVIOUS PLAN and modify ONLY what the user changed (a new division replaces the old division filter). If the question is completely independent, ignore PREVIOUS PLAN.",
    "8. For district, taluk, and constituency filters, copy the Kannada name from CATALOG without the English part in brackets. Handle typos cleanly (e.g., 'Chitradurga'/'Chithradurga', 'Moola Andaju', 'upvibhaga').",
    "9. For comparisons/rankings ('highest', 'top 5', '2nd highest', 'worst', 'least', 'who has most ETS'), set appropriate groupBy, sortBy, sortDir ('desc' or 'asc'), and limit. For 'who has most X' across a role, default limit=10 so the summary gives full context.",
    "10. For ETS officer/office questions (e.g. 'ETS by CE TA', 'pending at S.E. Mysore Circle'), prefer scope='all' or 'ets' with is_status_ets eq ['1'] — note ETS Report spans ALL sheets including Other Dept. Funds, so use scope='ets'!",
    "EXAMPLES:",
    "- 'top 5 taluks in Tumakuru by pending bill excluding SCP' => scope:'default17', filters:[division_name eq ['ತುಮಕೂರು'], hoa not_contains ['SCP']], groupBy:'taluk', metrics:['total_works','pending_bill'], sortBy:'pending_bill', sortDir:'desc', limit:5, outputType:'custom_table'.",
    "- 'ETS works grouped by CE TA' => scope:'ets', groupBy:'ce_ta', metrics:['ets_works','est_cost'], sortBy:'ets_works', sortDir:'desc', outputType:'custom_table', title:'ETS Works by C.E. Office T.A.'.",
    "- 'which ETS works have CE TA unassigned / empty?' => scope:'ets', filters:[{field:'ce_ta_name',op:'is_empty',values:[]}], groupBy:'none', outputType:'works_list', sortBy:'est_cost', sortDir:'desc', title:'ETS Works with Unassigned C.E. T.A.'.",
    "- 'ETS works pending with S.E. Mysore Circle above 1 Cr' => scope:'ets', filters:[{field:'office_pending',op:'contains',values:['S.E. Mysore Circle']},{field:'est_cost',op:'gte',values:['100']}], groupBy:'division', metrics:['ets_works','est_cost'], sortBy:'est_cost', sortDir:'desc', outputType:'custom_table'.",
    "- 'download PDF and Excel of Mysuru ETS works' => scope:'ets', filters:[{field:'division_name',op:'eq',values:['ಮೈಸೂರು']}], groupBy:'none', outputType:'works_list', limit:0, title:'Mysuru ETS Works'.",
    "- 'extract Excel of all Other Dept. Funds works' => scope:'all', filters:[{field:'hoa',op:'contains',values:['Other Dept. Funds']}], groupBy:'none', outputType:'works_list', limit:0, title:'Other Dept. Funds Works'.",
    "- 'PDF summary of all HOAs showing total, overdue, ETS and cost' => scope:'all', groupBy:'hoa', metrics:['total_works','overdue_works','ets_works','est_cost'], sortBy:'est_cost', sortDir:'desc', outputType:'custom_table', title:'All HOA Summary'.",
    "- 'download CABS Excel for Chitradurga with only Work Name, HOA, Est Cost and CE TA' => scope:'all', filters:[{field:'division_name',op:'eq',values:['ಚಿತ್ರದುರ್ಗ']}], outputType:'cabs', keepColumns:[0,5,6,8,35], title:'Chitradurga CABS (Selected Cols)'.",
    "- 'works with Moola Andaju 500 to 1000 lakhs' => scope:'default17', filters:[est_cost gte ['500'], est_cost lte ['1000']], groupBy:'none', outputType:'works_list'.",
    "- '2nd highest overdue division' => scope:'overdue', groupBy:'division', metrics:['overdue_works'], sortBy:'overdue_works', sortDir:'desc', limit:2, outputType:'custom_table'.",
    "CATALOG:",
    "Divisions: " + JSON.stringify(catalog.divisions),
    "HOAs: " + JSON.stringify(catalog.hoas),
    "Districts: " + JSON.stringify(catalog.districts),
    "Taluks: " + JSON.stringify(catalog.taluks),
    "Constituencies: " + JSON.stringify(catalog.constituencies),
    "Statuses: " + JSON.stringify(catalog.statuses),
    "FYs: " + JSON.stringify(catalog.fys),
    "OfficePending: " + JSON.stringify(catalog.officePending)
  );
  return lines.join("\n");
}

function buildGenConfig(model, includeThinking) {
  const cfg = {
    responseMimeType: "application/json",
    maxOutputTokens: 2048
  };
  if (!includeThinking) return cfg;
  if (model.startsWith("gemini-2.5")) {
    cfg.thinkingConfig = { thinkingBudget: 1024 };
  } else if (model.startsWith("gemini-4") || model.includes("3.8-flash")) {
    // Note: gemini-3.8-flash rejects "minimal"; "medium" gives strong reasoning for JSON planning
    cfg.thinkingConfig = { thinkingLevel: "medium", includeThoughts: false };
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
      ? v.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0 && n <= 36)
      : [];

  const filters = [];
  (Array.isArray(parsed.filters) ? parsed.filters : []).forEach((f) => {
    const rawField = String(f?.field || "").trim();
    const rawFieldLower = rawField.toLowerCase();
    const field = Object.hasOwn(FIELD_ALIASES, rawFieldLower) ? FIELD_ALIASES[rawFieldLower] : rawField;
    const rawOp = String(f?.op || "").trim().toLowerCase();
    const op = Object.hasOwn(OP_ALIASES, rawOp) ? OP_ALIASES[rawOp] : rawOp;

    if (!ALL_FIELDS.includes(field)) { warnings.push(`Ignored unknown filter "${field}"`); return; }
    if (!OPS.includes(op)) { warnings.push(`Ignored unknown op "${op}"`); return; }

    if (op === "is_empty" || op === "is_not_empty") {
      filters.push({ field, op, values: [] });
      return;
    }

    const values = (Array.isArray(f?.values) ? f.values : [f?.values])
      .map((v) => String(v ?? "").trim())
      .map((v) => (NUM_FIELDS.includes(field) ? v.replace(/,/g, "") : v))
      .filter(Boolean)
      .slice(0, 50);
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
  if (plan.filters.length) {
    parts.push(
      plan.filters
        .map((f) => (f.op === "is_empty" || f.op === "is_not_empty") ? `${f.field} ${f.op}` : `${f.field} ${f.op} ${f.values.join("/")}`)
        .join(", ")
    );
  }
  if (plan.groupBy !== "none") parts.push(`By: ${plan.groupBy}`);
  if (plan.limit) parts.push(`Top ${plan.limit}`);
  if (warnings.length) parts.push(`NOT APPLIED: ${warnings.join("; ")}`);
  plan.understood = parts.join(" | ");
  if (warnings.length) plan.warnings = warnings;
  return plan;
}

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
      .slice(-6)
      .map((m) => (/^(assistant|bot|model|ai)$/i.test(m?.role) ? "Bot: " : "User: ") + String(m?.text || "").slice(0, 320))
      .join("\n");

    let previousPlan = "";
    if (body.previousPlan && typeof body.previousPlan === "object") {
      try { previousPlan = JSON.stringify(body.previousPlan).slice(0, 3500); } catch (_) {}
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
      if (remaining < 1800) break;
      const ms = Math.min(PER_MODEL_MS, remaining);

      let resp;
      try {
        resp = await callGemini(model, apiKey, { ...commonBody, generationConfig: buildGenConfig(model, true) }, ms);
        if (resp.status === 400) {
          const left = TOTAL_BUDGET_MS - (Date.now() - startedAt);
          if (left > 1800) {
            resp = await callGemini(model, apiKey, { ...commonBody, generationConfig: buildGenConfig(model, false) }, Math.min(PER_MODEL_MS, left));
          }
        }
      } catch (e) {
        errors.push(`${model}:${e && (e.name === "AbortError" || e.name === "TimeoutError") ? "timeout" : "net"}`);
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
