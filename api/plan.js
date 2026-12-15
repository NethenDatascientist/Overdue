export const maxDuration = 25;

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY not configured on Vercel" });

  try {
    const { question, history = [], catalog = {} } = req.body || {};
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Question is required" });
    }

    const systemPrompt = [
      "You are a fast, strict JSON Data Extraction & Query Planner for Karnataka Minor Irrigation (South Zone) MMR Dashboard.",
      "Return ONLY ONE valid JSON object (no markdown, no explanation) matching:",
      '{"usePlanner":true,"scope":"default17"|"all"|"overdue"|"ets"|"bescom","filters":[{"field":"<FIELD>","op":"eq"|"neq"|"in"|"not_in"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte","values":["..."]}],"groupBy":"none"|"division"|"subdivision"|"district"|"taluk"|"constituency"|"hoa"|"ae"|"aee"|"ee"|"ta"|"as"|"contractor"|"status"|"go_fy","companions":[],"metrics":["total_works"],"sortBy":"total_works"|"overdue_works"|"ets_works"|"est_cost"|"contract_amt"|"revised_est"|"exp_mar26"|"exp_2627"|"total_exp"|"pending_bill"|"bal_to_complete"|"od_days"|"name","sortDir":"desc"|"asc","limit":0,"outputType":"summary"|"custom_table"|"works_list"|"dabs"|"cabs","dabsGroupBy":"division"|"constituency","keepColumns":[],"hideColumns":[],"title":"Short title"}',
      "TEXT FIELDS: division_name, subdivision_name, district_name, taluk_name, constituency_name, hoa, status_raw, so_name, aee_name, ee_name, ta_name, as_name, contractor_name, work_name, go_fy, wo_fy, work_type ('S'|'F'), tree_bucket.",
      "NUM FIELDS (Lakhs/Days/Flags): est_cost, contract_amt, revised_est, exp_mar26, exp_2627, total_exp, pending_bill, bal_to_complete, od_days, is_overdue ('1'/'0'), is_status_ets ('1'/'0'), is_rrr ('1'/'0').",
      "METRICS (groupBy!='none'): total_works, overdue_works, ets_works, spillover_works, fresh_works, est_cost, contract_amt, revised_est, exp_mar26, exp_2627, total_exp, pending_bill, bal_to_complete.",
      "CABS/WORKS_LIST COL INDICES (keepColumns/hideColumns): 0:SlNo, 1:Vibhaga/Division, 2:Jille/District, 3:Taluk, 4:Mathakshethra/Constituency, 5:HOA/Lekkashirshike, 6:WorkName/Kamagari, 7:S/F, 8:MoolaAndaju/EstCost, 9:Achukattu, 10:GO_No, 11:GO_Date, 12:TS_No, 13:TS_Date, 14:ContractAmt/Guttige, 15:Contractor, 16:RevisedEst, 17:Duration, 18:WO_Date, 19:StartDate, 20:TargetDate, 21:ActualDate, 22:ExpMar26, 23:TotalExp/Vechha, 24:PendingBill/BakiBill, 25:Status(CP/CF/P/ETS), 26:ApprovedYr/GO_FY, 27:AE/SO, 28:AEE.",
      "DABS COL INDICES: 0:SlNo, 1:Zone/Division, 30:Constituency(only if dabsGroupBy='constituency'), 2:HOA, 3:SpilloverCnt, 4:SpilloverEst, 5:FreshCnt, 6:FreshEst, 7:TotalCnt, 8:TotalEst, 9:ContractAmt, 10:RevisedEst, 11:Grant, 12:ExpMar26, 13:Exp26_27, 14:TotalExp, 15:PendingBill, 16:BalanceToComplete, 17..29:CP,CF,P,TBS,TP,ETS,OTH,CBW,CEF,PBW,CBWPM,RRR,BWF.",
      "RULES:",
      "1. usePlanner=false ONLY for plain greetings ('hi','hello','thanks') or non-data questions.",
      "2. ALWAYS pick exact Kannada Division names from LIVE CATALOG (Mangalore=>'ಮಂಗಳೂರು', Tumakuru/Tumkur=>'ತುಮಕೂರು', Kolar=>'ಕೋಲಾರ', Bangalore/Bengaluru=>'ಬೆಂಗಳೂರು', Mysore/Mysuru=>'ಮೈಸೂರು').",
      "3. EXCLUSION: 'in Tumakuru excluding SCP' => division_name eq ['ತುಮಕೂರು'] AND hoa not_contains ['SCP']. NEVER put Tumakuru in not_in/not_contains.",
      "4. Example: 'top 5 taluks in Tumakuru by pending bills excluding SCP' => scope='default17', filters=[{field:'division_name',op:'eq',values:['ತುಮಕೂರು']},{field:'hoa',op:'not_contains',values:['SCP']}], groupBy='taluk', metrics=['total_works','pending_bill'], sortBy='pending_bill', sortDir='desc', limit=5, outputType='custom_table'.",
      "5. COLUMN SELECTION ('keep/show only X,Y,Z'): put ONLY requested indices in exact user order into keepColumns, hideColumns=[]. Example: 'cabs mangalore only vibhaga taluk andaaju mottha' => outputType='cabs', keepColumns=[1,3,8], hideColumns=[].",
      "6. COLUMN HIDING ('hide/remove X,Y'): put indices in hideColumns, keepColumns=[].",
      "7. Amounts are in ₹ Lakhs (1 Cr='100', 50 L='50'). Spillover/ಮುಂದುವರೆದ=>work_type eq ['S']; Fresh/New/ಹೊಸ=>work_type eq ['F'].",
      "8. SCP=>hoa contains ['SCP']; TSP=>hoa contains ['TSP']; Chronic/2+ yrs overdue=>is_overdue eq ['1'] AND od_days gt ['730'].",
      "9. Use scope='all' for 'all sheets'/'all 21 sheets'/'other dept funds'; else 'default17' unless overdue/ets/bescom requested.",
      "10. TOTAL vs OVERDUE/ETS: If asking for BOTH total works and overdue/ETS works, NEVER set scope='overdue'/'ets' or is_overdue='1'; use scope='all' (or 'default17'). If asking ONLY overdue works (scope='overdue'), use metric 'overdue_works' (NOT 'total_works'); same for 'ets' => 'ets_works'.",
      "LIVE CATALOG:",
      "Divisions: " + JSON.stringify(catalog.divisions || []),
      "HOAs: " + JSON.stringify(catalog.hoas || []),
      "Statuses: " + JSON.stringify(catalog.statuses || []),
      "FYs: " + JSON.stringify(catalog.fys || [])
    ].join("\n");

    const historyText = (history || [])
      .slice(-2)
      .map((m) => (m.role === "user" ? "User: " : "Assistant: ") + String(m.text || "").slice(0, 220))
      .join("\n");

    const userPrompt = historyText
      ? "Recent conversation:\n" + historyText + "\n\nNew User Question: " + question
      : "User Question: " + question;

    // Only GEMINI_PLAN_MODEL overrides the fast planner chain (don't let a slower chat GEMINI_MODEL stall planning)
    const planEnvModel = (process.env.GEMINI_PLAN_MODEL || "").trim();
    const modelsToTry = [
      ...(planEnvModel ? [planEnvModel] : []),
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.8-flash"
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    const callModel = async (model, timeoutMs, disableThinking) => {
      const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const generationConfig = {
        responseMimeType: "application/json",
        temperature: 0,
        maxOutputTokens: 512
      };
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      try {
        const resp = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig
          }),
          signal: ctrl.signal
        });
        return resp;
      } finally {
        clearTimeout(timer);
      }
    };

    const startedAt = Date.now();
    const OVERALL_BUDGET_MS = 18000;
    let lastErr = "Planner failed";

    for (let i = 0; i < modelsToTry.length; i++) {
      const remaining = OVERALL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining < 2500) break;

      const model = modelsToTry[i];
      const perModelTimeout = Math.min(i === 0 ? 6000 : 5500, remaining);

      let resp;
      try {
        resp = await callModel(model, perModelTimeout, true);
        // If a specific model doesn't accept thinkingConfig, retry immediately without it
        if (resp.status === 400) {
          const err400 = await resp.text().catch(() => "");
          if (/thinking/i.test(err400)) {
            const rem2 = OVERALL_BUDGET_MS - (Date.now() - startedAt);
            if (rem2 >= 2500) {
              resp = await callModel(model, Math.min(5500, rem2), false);
            } else {
              lastErr = model + ": budget exhausted";
              break;
            }
          } else {
            lastErr = model + ": HTTP 400 " + err400.slice(0, 120);
            continue;
          }
        }
      } catch (fetchErr) {
        lastErr = model + ": " + (fetchErr && fetchErr.name === "AbortError" ? "timeout" : "network error");
        continue;
      }

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => "");
        lastErr = model + ": HTTP " + resp.status + " " + errTxt.slice(0, 120);
        continue;
      }

      let data;
      try {
        data = await resp.json();
      } catch (_) {
        lastErr = model + ": invalid response JSON";
        continue;
      }

      const parts = (data && data.candidates && data.candidates[0] && data.candidates[0].content && Array.isArray(data.candidates[0].content.parts))
        ? data.candidates[0].content.parts
        : [];
      const nonThoughtText = parts.filter((p) => p && !p.thought && typeof p.text === "string").map((p) => p.text).join("");
      const rawText = nonThoughtText || parts.map((p) => (p && typeof p.text === "string" ? p.text : "")).join("");

      const firstBrace = rawText.indexOf("{");
      const lastBrace = rawText.lastIndexOf("}");
      if (firstBrace === -1 || lastBrace <= firstBrace) {
        lastErr = model + ": non-JSON reply";
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(rawText.slice(firstBrace, lastBrace + 1));
      } catch (_) {
        lastErr = model + ": malformed JSON";
        continue;
      }

      const plan = {
        usePlanner: Boolean(parsed.usePlanner),
        scope: ["all", "default17", "overdue", "ets", "bescom"].includes(parsed.scope) ? parsed.scope : "default17",
        filters: Array.isArray(parsed.filters) ? parsed.filters : [],
        groupBy: typeof parsed.groupBy === "string" ? parsed.groupBy : "none",
        companions: Array.isArray(parsed.companions) ? parsed.companions : [],
        metrics: Array.isArray(parsed.metrics) ? parsed.metrics : ["total_works"],
        sortBy: typeof parsed.sortBy === "string" ? parsed.sortBy : "total_works",
        sortDir: parsed.sortDir === "asc" ? "asc" : "desc",
        limit: Number.isFinite(Number(parsed.limit)) ? Math.max(0, Math.round(Number(parsed.limit))) : 0,
        outputType: ["summary", "custom_table", "works_list", "dabs", "cabs"].includes(parsed.outputType) ? parsed.outputType : "summary",
        dabsGroupBy: parsed.dabsGroupBy === "constituency" ? "constituency" : "division",
        keepColumns: Array.isArray(parsed.keepColumns) ? parsed.keepColumns.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0 && n <= 30) : [],
        hideColumns: Array.isArray(parsed.hideColumns) ? parsed.hideColumns.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 0 && n <= 30) : [],
        title: String(parsed.title || "MI AI Query Result").slice(0, 120)
      };

      return res.status(200).json({ ok: true, model, plan });
    }

    return res.status(502).json({ ok: false, error: lastErr });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
