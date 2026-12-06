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
      "Text: division_name, subdivision_name, district_name, taluk_name, constituency_name, hoa, status_raw, so_name, aee_name, ee_name, ta_name, as_name, contractor_name, work_name, go_fy, wo_fy, work_type ('S' or 'F'), tree_bucket.",
      "Numeric (Lakhs / Days / Flags): est_cost, contract_amt, revised_est, exp_mar26, exp_2627, total_exp, pending_bill, bal_to_complete, od_days, is_overdue ('1'/'0'), is_status_ets ('1'/'0'), is_rrr ('1'/'0').",
      "",
      "ALLOWED METRICS (when groupBy != 'none'):",
      "total_works, overdue_works, ets_works, spillover_works, fresh_works, est_cost, contract_amt, revised_est, exp_mar26, exp_2627, total_exp, pending_bill, bal_to_complete.",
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
      "2. ALWAYS pick exact Kannada Division names from LIVE CATALOG below (e.g., Mangalore/Mangaluru => 'ಮಂಗಳೂರು', Tumakuru/Tumkur => 'ತುಮಕೂರು', Kolar => 'ಕೋಲಾರ', Bangalore/Bengaluru => 'ಬೆಂಗಳೂರು').",
      "3. EXCLUSION SCOPE: 'in Tumakuru excluding SCP' means division_name eq ['ತುಮಕೂರು'] AND hoa not_contains ['SCP']. NEVER put Tumakuru in not_in/not_contains!",
      "4. 'top 5 taluks in Tumakuru by pending bills excluding SCP' => scope='default17', filters=[{field:'division_name',op:'eq',values:['ತುಮಕೂರು']},{field:'hoa',op:'not_contains',values:['SCP']}], groupBy='taluk', metrics=['total_works','pending_bill'], sortBy='pending_bill', sortDir='desc', limit=5, outputType='custom_table'.",
      "5. COLUMN SELECTION ('keep only columns X, Y, Z' or 'only show X, Y, Z'): Put ONLY the requested column indices (in the exact order user asked) into keepColumns and set hideColumns=[]. Example: 'give cabs, mangalore division only, keep there columns only which are vibhaga taluk and andaaju mottha' => scope='default17', filters=[{field:'division_name',op:'eq',values:['ಮಂಗಳೂರು']}], groupBy='none', outputType='cabs', keepColumns=[1,3,8], hideColumns=[].",
      "6. COLUMN HIDING ('hide/remove columns X, Y'): Put those indices in hideColumns and leave keepColumns=[].",
      "7. Financial values are ALREADY in ₹ Lakhs (1 Crore = '100', 50 Lakhs = '50').",
      "8. 'Spillover'/'ಮುಂದುವರೆದ' => work_type eq ['S']. 'Fresh'/'New'/'ಹೊಸ' => work_type eq ['F'].",
      "9. 'SCP' => hoa contains ['SCP']. 'TSP' => hoa contains ['TSP']. 'Chronic' / '2+ years overdue' => is_overdue eq ['1'] AND od_days gt ['730'].",
      "10. For 'all sheets' / 'all 21 sheets' / 'including other dept funds' use scope='all'; otherwise use scope='default17' for MMR abstracts/CABS/DABS unless overdue/ets/bescom is requested.",
      "11. TOTAL WORKS vs OVERDUE/ETS RULE: If user asks for BOTH 'total works' and 'overdue works' (or 'ETS works', or compares total vs overdue), NEVER set scope='overdue'/'ets' and NEVER add is_overdue='1' filter—use scope='all' (or 'default17') so total_works counts ALL works and overdue_works counts only overdue works. Conversely, if user asks ONLY for overdue works (scope='overdue'), put 'overdue_works' in metrics and do NOT include 'total_works' in metrics (same for scope='ets': use 'ets_works', NOT 'total_works').",
      "",
      "LIVE CATALOG:",
      "Divisions: " + JSON.stringify(catalog.divisions || []),
      "HOAs: " + JSON.stringify(catalog.hoas || []),
      "Statuses: " + JSON.stringify(catalog.statuses || []),
      "FYs: " + JSON.stringify(catalog.fys || [])
    ].join("\n");

    const historyText = (history || [])
      .slice(-4)
      .map((m) => (m.role === "user" ? "User: " : "Assistant: ") + String(m.text || "").slice(0, 240))
      .join("\n");

    const userPrompt = historyText
      ? "Recent conversation:\n" + historyText + "\n\nNew User Question: " + question
      : "User Question: " + question;

    const envModel = (process.env.GEMINI_PLAN_MODEL || process.env.GEMINI_MODEL || "").trim();
    const modelsToTry = [
      ...(envModel && !envModel.includes("3.8") ? [envModel] : []),
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.8-flash"
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    let lastErr = "Planner failed";
    for (const model of modelsToTry) {
      const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9500);
      let resp;
      try {
        resp = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json"
            }
          }),
          signal: ctrl.signal
        });
      } catch (fetchErr) {
        lastErr = model + ": " + (fetchErr && fetchErr.name === "AbortError" ? "timeout" : "network error");
        clearTimeout(timer);
        continue;
      }
      clearTimeout(timer);

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => "");
        lastErr = model + ": HTTP " + resp.status + " " + errTxt.slice(0, 120);
        continue;
      }

      const data = await resp.json();
      const rawText = (data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text) || "";
      const firstBrace = rawText.indexOf("{");
      const lastBrace = rawText.lastIndexOf("}");
      if (firstBrace === -1 || lastBrace <= firstBrace) {
        lastErr = model + ": non-JSON reply";
        continue;
      }

      const parsed = JSON.parse(rawText.slice(firstBrace, lastBrace + 1));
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
