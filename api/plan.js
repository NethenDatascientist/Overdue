export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "GEMINI_API_KEY not configured on Vercel" });

  try {
    const { question, history = [], catalog = {} } = req.body || {};
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "Question is required" });
    }

    const PLAN_SCHEMA = {
      type: "OBJECT",
      properties: {
        usePlanner: {
          type: "BOOLEAN",
          description: "true for any question asking for counts, sums, comparisons, rankings, filtering, tables, lists, or reports on MMR data. false ONLY for casual greetings, general definitions, or help questions unrelated to querying data."
        },
        scope: {
          type: "STRING",
          enum: ["all", "default17", "overdue", "ets", "bescom"],
          description: "Use 'default17' for general MMR abstract/totals unless user asks for all 21 sheets or other dept funds ('all'). Use 'overdue' for overdue/chronic works. Use 'ets' for ETS works. Use 'bescom' for BESCOM RR pending."
        },
        filters: {
          type: "ARRAY",
          description: "Zero or more filter rules to narrow down works before summarizing.",
          items: {
            type: "OBJECT",
            properties: {
              field: {
                type: "STRING",
                enum: [
                  "division_name", "subdivision_name", "district_name", "taluk_name",
                  "constituency_name", "hoa", "status_raw", "so_name", "aee_name",
                  "ee_name", "ta_name", "as_name", "contractor_name", "work_name",
                  "go_fy", "wo_fy", "work_type", "tree_bucket",
                  "est_cost", "contract_amt", "revised_est", "exp_mar26", "exp_2627",
                  "total_exp", "pending_bill", "bal_to_complete", "od_days",
                  "is_overdue", "is_status_ets", "is_rrr"
                ]
              },
              op: {
                type: "STRING",
                enum: ["eq", "neq", "in", "not_in", "contains", "not_contains", "gt", "gte", "lt", "lte"]
              },
              values: {
                type: "ARRAY",
                items: { type: "STRING" },
                description: "Always provide values as strings (even numbers like '500', or 'S'/'F' for work_type, or '1'/'0' for flags). Prefer exact Division/HOA names from the catalog when possible."
              }
            },
            required: ["field", "op", "values"]
          }
        },
        groupBy: {
          type: "STRING",
          enum: [
            "none", "division", "subdivision", "district", "taluk", "constituency",
            "hoa", "ae", "aee", "ee", "ta", "as", "contractor", "status", "go_fy"
          ],
          description: "Set to a dimension when user asks for a breakdown, comparison, ranking (top/least), or '-wise' summary. Otherwise 'none'."
        },
        companions: {
          type: "ARRAY",
          items: {
            type: "STRING",
            enum: ["division", "subdivision", "district", "taluk", "constituency", "hoa", "ae", "aee", "ee", "ta", "as", "contractor", "status", "go_fy"]
          },
          description: "Optional extra columns to show alongside groupBy (e.g. show division and aee alongside ae)."
        },
        metrics: {
          type: "ARRAY",
          items: {
            type: "STRING",
            enum: [
              "total_works", "overdue_works", "ets_works", "spillover_works", "fresh_works",
              "est_cost", "contract_amt", "revised_est", "exp_mar26", "exp_2627",
              "total_exp", "pending_bill", "bal_to_complete"
            ]
          },
          description: "Metrics to calculate. Always include 'total_works' plus the specific financial or status metrics requested."
        },
        sortBy: {
          type: "STRING",
          enum: [
            "total_works", "overdue_works", "ets_works", "est_cost", "contract_amt",
            "revised_est", "exp_mar26", "exp_2627", "total_exp", "pending_bill",
            "bal_to_complete", "od_days", "name"
          ]
        },
        sortDir: {
          type: "STRING",
          enum: ["desc", "asc"]
        },
        limit: {
          type: "INTEGER",
          description: "Use 0 for ALL rows, or N (e.g. 5, 10) when user asks for Top N / Bottom N / Highest / Least."
        },
        outputType: {
          type: "STRING",
          enum: ["summary", "custom_table", "works_list", "dabs", "cabs"],
          description: "Use 'dabs' for DABS/Division Abstract, 'cabs' for CABS/Complete Details, 'custom_table' for grouped breakdowns/comparisons/rankings, 'works_list' for individual work lists, or 'summary' for totals/counts."
        },
        dabsGroupBy: {
          type: "STRING",
          enum: ["division", "constituency"],
          description: "Used when outputType is 'dabs'."
        },
        title: {
          type: "STRING",
          description: "Short descriptive title for the result table and Excel/PDF export."
        }
      },
      required: ["usePlanner", "scope", "filters", "groupBy", "companions", "metrics", "sortBy", "sortDir", "limit", "outputType", "dabsGroupBy", "title"]
    };

    const systemPrompt = [
      "You are the Query Planner for the Karnataka Minor Irrigation (South Zone) MMR Dashboard.",
      "Convert the user's question (English, Kannada, or Kanglish) into a strict JSON query plan so browser JavaScript can compute 100% exact numbers.",
      "IMPORTANT RULES:",
      "- Financial values in the dataset are ALREADY in ₹ Lakhs. If user says '1 Crore' or '1 Cr', convert to '100' (Lakhs). If they say '50 Lakhs', use '50'.",
      "- 'Spillover' / 'ಮುಂದುವರೆದ' => work_type eq ['S']. 'Fresh' / 'New' / 'ಹೊಸ' => work_type eq ['F'].",
      "- 'SCP' (all 3 SCP heads) => hoa contains ['SCP']. 'TSP' (all 3 TSP heads) => hoa contains ['TSP']. 'SCP and TSP' => hoa in ['SCP BOREWELL','SCP CHECKDAM','SCP LIS','TSP BOREWELL','TSP CHECKDAM','TSP LIS'].",
      "- 'Chronic' or '2+ years overdue' => is_overdue eq ['1'] AND od_days gt ['730']. '3+ years' => od_days gt ['1095']. '4+ years' => od_days gt ['1460'].",
      "- 'Zero expenditure' or 'no spending in 2026-27' => exp_2627 lte ['0'] (or total_exp lte ['0']).",
      "- 'Excluding X' / 'except X' / 'without X' => use op 'not_in' or 'not_contains'.",
      "- For follow-up questions ('now only overdue', 'sort by pending bill', 'show top 5'), carry forward context from recent chat history.",
      "- Prefer exact Kannada Division names and exact H.O.A. codes from the LIVE CATALOG below whenever they match.",
      "",
      "LIVE CATALOG:",
      `Divisions: ${JSON.stringify(catalog.divisions || [])}`,
      `HOAs: ${JSON.stringify(catalog.hoas || [])}`,
      `Statuses: ${JSON.stringify(catalog.statuses || [])}`,
      `FYs: ${JSON.stringify(catalog.fys || [])}`
    ].join("\n");

    const historyText = (history || [])
      .slice(-4)
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${String(m.text || "").slice(0, 260)}`)
      .join("\n");

    const userPrompt = historyText
      ? `Recent conversation:\n${historyText}\n\nNew User Question: ${question}`
      : `User Question: ${question}`;

    const envModel = (process.env.GEMINI_MODEL || "").trim();
    const modelsToTry = [
      ...(envModel ? [envModel] : []),
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite"
    ].filter((v, i, a) => v && a.indexOf(v) === i);

    let lastErr = "Planner failed";
    for (const model of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: PLAN_SCHEMA
          }
        })
      });

      if (!resp.ok) {
        lastErr = `${model}: HTTP ${resp.status}`;
        continue;
      }

      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastErr = `${model}: empty candidate`;
        continue;
      }

      const plan = JSON.parse(rawText);
      return res.status(200).json({ ok: true, model, plan });
    }

    return res.status(502).json({ ok: false, error: lastErr });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err?.message || err) });
  }
}
