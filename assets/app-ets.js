/* ==========================================================================
   ETS REPORT MODULE (assets/app-ets.js)
   Independent page & full-size animated modal for inspecting ETS works
   across all 12 standardized officer / office columns.
   ========================================================================== */
(function () {
  "use strict";

  const ETS_ROLES = [
    {
      key: "so_name",
      tier: "Sub-Division",
      label: "Sub-Division Assistant Engineer",
      shortLabel: "Sub-Div. A.E.",
      sourceHint: "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು",
      icon: "user"
    },
    {
      key: "aee_name",
      tier: "Sub-Division",
      label: "Sub-Division Assistant Executive Engineer",
      shortLabel: "Sub-Div. A.E.E.",
      sourceHint: "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು",
      icon: "users"
    },
    {
      key: "ta_name",
      tier: "Division",
      label: "Division Technical Assistant",
      shortLabel: "Div. T.A.",
      sourceHint: "Technical Assistant",
      icon: "clipboard"
    },
    {
      key: "as_name",
      tier: "Division",
      label: "Division Account Superintendent",
      shortLabel: "Div. A.S.",
      sourceHint: "Account Superintendent",
      icon: "ledger"
    },
    {
      key: "ee_name",
      tier: "Division",
      label: "Division Executive Engineer",
      shortLabel: "Div. E.E.",
      sourceHint: "Executive Engineer",
      icon: "shield"
    },
    {
      key: "div_ae_name",
      tier: "Division",
      label: "Division Assistant Engineer",
      shortLabel: "Div. A.E.",
      sourceHint: "DIV A.E.",
      icon: "user",
      isNewCol: true
    },
    {
      key: "se_name",
      tier: "S.E. Office",
      label: "Superintending Engineer",
      shortLabel: "S.E.",
      sourceHint: "S.E.",
      icon: "award",
      isNewCol: true
    },
    {
      key: "se_ae_name",
      tier: "S.E. Office",
      label: "S.E. Office Assistant Engineer",
      shortLabel: "S.E. Office A.E.",
      sourceHint: "S.E. A.E.",
      icon: "user",
      isNewCol: true
    },
    {
      key: "se_ta_name",
      tier: "S.E. Office",
      label: "S.E. Office Technical Assistant",
      shortLabel: "S.E. Office T.A.",
      sourceHint: "S.E. T.A.",
      icon: "clipboard",
      isNewCol: true
    },
    {
      key: "ce_ae_name",
      tier: "C.E. Office",
      label: "C.E. Office Assistant Engineer",
      shortLabel: "C.E. Office A.E.",
      sourceHint: "C.E. A.E.",
      icon: "building",
      isNewCol: true
    },
    {
      key: "ce_ta_name",
      tier: "C.E. Office",
      label: "C.E. Office Technical Assistant",
      shortLabel: "C.E. Office T.A.",
      sourceHint: "C.E. T.A.",
      icon: "clipboard",
      isNewCol: true
    },
    {
      key: "office_pending",
      tier: "Pending Office",
      label: "Office Concerned (Pending)",
      shortLabel: "Pending Office",
      sourceHint: "Office Concerned (Pending)",
      icon: "flag",
      isNewCol: true
    }
  ];

  const COST_RANGES = [
    { id: "ALL", label: "All Amounts" },
    { id: "0-10", label: "0 to <10 L" },
    { id: "10-100", label: ">=10 L to < 1 Cr." },
    { id: "100-200", label: ">=1 Cr. to < 2 Cr." },
    { id: "200+", label: ">= 2 Cr. and above" }
  ];

  const HEADER_NOISE = new Set([
    "",
    "-",
    "--",
    "---",
    "NAN",
    "NONE",
    "NIL",
    "NA",
    "N/A",
    "0",
    "ಇಲ್ಲ",
    "ಖಾಲಿ",
    "DIV A.E.",
    "DIV AE",
    "S.E. A.E.",
    "SE AE",
    "S.E. T.A.",
    "SE TA",
    "C.E. A.E.",
    "CE AE",
    "C.E. T.A.",
    "CE TA",
    "OFFICE CONCERNED (PENDING)",
    "OFFICE CONCERNED",
    "EXECUTIVE ENGINEER",
    "TECHNICAL ASSISTANT",
    "ACCOUNT SUPERINTENDENT",
    "ACCOUNTS SUPERINTENDENT",
    "NOT SPECIFIED (EMPTY)",
    "UNASSIGNED (EMPTY)"
  ]);

  const etsState = {
    roleKey: "so_name",
    vibhaga: [],
    upvibhaga: [],
    hoa: [],
    costRange: [],
    searchName: "",
    onlyWithEts: true,
    sortBy: "ets_desc",
    unit: "L", // "K" (Thousands), "L" (Lakhs), "Cr" (Crores)
    modalOpen: false,
    modalRoleKey: "",
    modalName: "",
    modalRows: [],
    modalFilteredRows: [],
    modalSearch: "",
    modalDiv: [],
    modalSubdiv: [],
    modalHoa: [],
    modalCost: [],
    shellBuilt: false,
    rolesAnimated: false
  };

  const kpiAnimHandles = {};
  const lastKpiValues = {
    names: 0,
    works: 0,
    amt: 0,
    modalCount: 0,
    modalTotal: 0
  };
  let scrollTopBtnEl = null;

  function prefersReducedMotion() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      return false;
    }
  }

  function animateValue(el, key, targetVal, formatFn, durationMs = 420) {
    if (!el) return;
    if (kpiAnimHandles[key]) {
      cancelAnimationFrame(kpiAnimHandles[key]);
      kpiAnimHandles[key] = 0;
    }
    const startVal = Number.isFinite(lastKpiValues[key]) ? lastKpiValues[key] : 0;
    lastKpiValues[key] = targetVal;
    if (prefersReducedMotion() || Math.abs(targetVal - startVal) < 0.001) {
      el.textContent = formatFn(targetVal);
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = formatFn(startVal + (targetVal - startVal) * eased);
      if (p < 1) {
        kpiAnimHandles[key] = requestAnimationFrame(step);
      } else {
        el.textContent = formatFn(targetVal);
        kpiAnimHandles[key] = 0;
      }
    };
    kpiAnimHandles[key] = requestAnimationFrame(step);
  }

  let modalEl = null;
  let lastTriggerEl = null;
  let prevBodyOverflow = "";

  function getRoleMeta(key) {
    return ETS_ROLES.find((r) => r.key === key) || ETS_ROLES[0];
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normName(val) {
    return String(val ?? "")
      .normalize("NFC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  const NAME_ALIASES = {
    "ದೀಪಾ ಡಿ.ಬಿ": "ದೀಪಾ",
    "ದೀಪಾ ಡಿ.ಬಿ.": "ದೀಪಾ"
  };

  const ETS_UNASSIGNED_KEY = "__ets_unassigned__";
  const ETS_UNASSIGNED_LABEL = "Unassigned (Empty)";

  function canonicalName(val) {
    const cleaned = normName(val);
    return NAME_ALIASES[cleaned] || cleaned;
  }

  function isValidDisplayValue(val, roleKey) {
    const cleaned = normName(val);
    if (!cleaned) return false;
    const upper = cleaned.toUpperCase();
    if (HEADER_NOISE.has(upper)) return false;
    if (typeof UNSPECIFIED_LABEL === "string" && upper === UNSPECIFIED_LABEL.toUpperCase()) return false;
    if (typeof UNASSIGNED_LABEL === "string" && upper === UNASSIGNED_LABEL.toUpperCase()) return false;
    // Block header self-label "S.E." on S.E. name column, while allowing "S.E." in Office Concerned (Pending)
    if (roleKey !== "office_pending" && (upper === "S.E." || upper === "SE")) return false;
    return true;
  }

  function isValidFilterValue(val) {
    const cleaned = normName(val);
    if (!cleaned) return false;
    const upper = cleaned.toUpperCase();
    if (upper === "-" || upper === "--" || upper === "---" || upper === "NA" || upper === "N/A" || upper === "NIL") return false;
    if (typeof UNSPECIFIED_LABEL === "string" && upper === UNSPECIFIED_LABEL.toUpperCase()) return false;
    if (typeof UNASSIGNED_LABEL === "string" && upper === UNASSIGNED_LABEL.toUpperCase()) return false;
    return true;
  }

  function parseCostLakhs(val) {
    if (val === null || val === undefined) return NaN;
    const raw = String(val).replace(/,/g, "").replace(/[^\d.\-]/g, "").trim();
    if (!raw || raw === "-" || raw === ".") return NaN;
    const n = Number(raw);
    return Number.isFinite(n) ? n : NaN;
  }

  function matchesCostRange(row, rangeIds) {
    if (!Array.isArray(rangeIds) || rangeIds.length === 0) return true;
    const cost = parseCostLakhs(row.est_cost);
    if (Number.isNaN(cost)) return false;
    for (let i = 0; i < rangeIds.length; i++) {
      const id = rangeIds[i];
      if (id === "0-10" && cost >= 0 && cost < 10) return true;
      if (id === "10-100" && cost >= 10 && cost < 100) return true;
      if (id === "100-200" && cost >= 100 && cost < 200) return true;
      if (id === "200+" && cost >= 200) return true;
    }
    return false;
  }

  function isEtsRow(row) {
    if (!row) return false;
    if (row.is_status_ets === 1 || row.is_status_ets === true) return true;
    return String(row.status_raw ?? "").trim().toUpperCase() === "ETS";
  }

  function isEstNotSubRow(row) {
    if (!row) return false;
    if (row.is_est_not_sub === 1 || row.is_est_not_sub === true) return true;
    return String(row.sheet_name ?? "").trim().toUpperCase() === "EST NOT SUBMITTED";
  }

  function fmtLakhs(num) {
    const n = Number(num);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function convertFromLakhs(lakhsVal, unit) {
    const n = Number(lakhsVal);
    if (!Number.isFinite(n)) return 0;
    if (unit === "K") return n * 100;
    if (unit === "Cr") return n / 100;
    return n;
  }

  function unitSuffix(unit) {
    if (unit === "K") return "K";
    if (unit === "Cr") return "Cr.";
    return "L";
  }

  function unitKannadaHeader(unit) {
    if (unit === "K") return "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (₹ ಸಾವಿರಗಳಲ್ಲಿ)";
    if (unit === "Cr") return "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (₹ ಕೋಟಿಗಳಲ್ಲಿ)";
    return "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (₹ ಲಕ್ಷಗಳಲ್ಲಿ)";
  }

  function fmtMoney(lakhsVal, unit = etsState.unit) {
    return fmtLakhs(convertFromLakhs(lakhsVal, unit));
  }

  function fmtMoneyCell(rawLakhsVal, unit = etsState.unit) {
    const n = parseCostLakhs(rawLakhsVal);
    if (Number.isNaN(n)) return "—";
    return fmtMoney(n, unit);
  }

  function fmtLakhsCell(val) {
    const n = parseCostLakhs(val);
    if (Number.isNaN(n)) return "—";
    return fmtLakhs(n);
  }

  function getMasterRows() {
    if (typeof STATE !== "undefined" && STATE && Array.isArray(STATE.masterRows)) {
      return STATE.masterRows;
    }
    return [];
  }

  function iconSvg(kind) {
    switch (kind) {
      case "users":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
      case "clipboard":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h4"/></svg>';
      case "ledger":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h4"/></svg>';
      case "shield":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>';
      case "award":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>';
      case "building":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/></svg>';
      case "flag":
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>';
      default:
        return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
    }
  }

  function compareAlpha(a, b) {
    return a.localeCompare(b, "kn", { sensitivity: "base", numeric: true });
  }

  function getUniqueDivisions(rows) {
    const map = new Map();
    for (let i = 0; i < rows.length; i++) {
      const div = normName(rows[i].division_name);
      if (!isValidFilterValue(div)) continue;
      const k = div.toLowerCase();
      if (!map.has(k)) map.set(k, div);
    }
    return Array.from(map.values()).sort(compareAlpha);
  }

  function getUniqueSubdivisions(rows, vibhagas) {
    const wantDivs = Array.isArray(vibhagas) && vibhagas.length
      ? new Set(vibhagas.map((v) => normName(v).toLowerCase()))
      : null;
    const map = new Map();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (wantDivs && !wantDivs.has(normName(r.division_name).toLowerCase())) continue;
      const sub = normName(r.subdivision_name);
      if (!isValidFilterValue(sub)) continue;
      const k = sub.toLowerCase();
      if (!map.has(k)) map.set(k, sub);
    }
    return Array.from(map.values()).sort(compareAlpha);
  }

  const OTHER_DEPT_HOAS = [
    "8443-00-117-0-27-542 (ಮಾಲೂರು ಸ್ಥಳೀಯ ಪ್ರಾಧಿಕಾರದ ಕೆರೆ ಪುನರುಜ್ಜೀವನ ಶುಲ್ಕದ ನಿಧಿಯ ಅನುದಾನ)",
    "ಕರ್ನಾಟಕ ಕೆರೆ ಸಂರಕ್ಷಣೆ ಮತ್ತು ಅಭಿವೃದ್ಧಿ ಪ್ರಾಧಿಕಾರ",
    "ಗ್ರೇಟರ್ ಬೆಂಗಳೂರು ಅಭಿವೃದ್ಧಿ ಪ್ರಾಧಿಕಾರ",
    "ಗ್ರೇಟರ್ ಬೆಂಗಳೂರ ಅಭಿವೃದ್ಧಿ ಪ್ರಾಧಿಕಾರ",
    "ಬೆಂಗಳೂರು ಮೈಸೂರು ಇನ್ ಫ್ರಾಸ್ಟ್ರಕ್ಚರ್ ಕಾರಿಡಾರ್ ಪ್ರದೇಶ ಯೋಜನಾ ಪ್ರಾಧಿಕಾರ",
    "ಬೈಯಪ್ಪ",
    "ಭೈಯಪ್ಪ",
    "ಮಾಗಡಿ ಪ್ರಾಧಿಕಾರ",
    "ಮಾಗಡಿ ಪ್ರಾಧಿಕಾರ (ಕೆರೆ ಸಂರಕ್ಷಣಾ ಶುಲ್ಕ)",
    "ಹೊಸಕೋಟೆ ಯೋಜನಾ ಪ್ರಾಧಿಕಾರ"
  ];
  const OTHER_DEPT_HOA_KEYS = new Set(OTHER_DEPT_HOAS.map((h) => normName(h).toLowerCase()));

  function getHoaDropdownLabel(row) {
    const raw = normName(row.hoa || row.sheet_name);
    if (!raw) return "";
    if (OTHER_DEPT_HOA_KEYS.has(raw.toLowerCase())) return "Other Dept. Funds";
    return raw;
  }

  function getUniqueHoas(rows, vibhagas, upvibhagas) {
    const wantDivs = Array.isArray(vibhagas) && vibhagas.length
      ? new Set(vibhagas.map((v) => normName(v).toLowerCase()))
      : null;
    const wantSubs = Array.isArray(upvibhagas) && upvibhagas.length
      ? new Set(upvibhagas.map((v) => normName(v).toLowerCase()))
      : null;
    const map = new Map();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (wantDivs && !wantDivs.has(normName(r.division_name).toLowerCase())) continue;
      if (wantSubs && !wantSubs.has(normName(r.subdivision_name).toLowerCase())) continue;
      const hoa = getHoaDropdownLabel(r);
      if (!isValidFilterValue(hoa)) continue;
      const k = hoa.toLowerCase();
      if (!map.has(k)) map.set(k, hoa);
    }
    return Array.from(map.values()).sort(compareAlpha);
  }

  function roleHasAnyDataInSnapshot(rows, roleKey) {
    for (let i = 0; i < rows.length; i++) {
      if (isValidDisplayValue(rows[i][roleKey], roleKey)) return true;
    }
    return false;
  }

  function getFilteredRows(rows) {
    const wantDivs = etsState.vibhaga.length
      ? new Set(etsState.vibhaga.map((v) => normName(v).toLowerCase()))
      : null;
    const wantSubs = etsState.upvibhaga.length
      ? new Set(etsState.upvibhaga.map((v) => normName(v).toLowerCase()))
      : null;
    const wantHoas = etsState.hoa.length
      ? new Set(etsState.hoa.map((v) => normName(v).toLowerCase()))
      : null;
    const costIds = etsState.costRange;

    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (wantDivs && !wantDivs.has(normName(r.division_name).toLowerCase())) continue;
      if (wantSubs && !wantSubs.has(normName(r.subdivision_name).toLowerCase())) continue;
      if (wantHoas && !wantHoas.has(getHoaDropdownLabel(r).toLowerCase())) continue;
      if (!matchesCostRange(r, costIds)) continue;
      out.push(r);
    }
    return out;
  }

  function formatSelectionText(selected, allLabel, totalCount, labelMap) {
    if (!Array.isArray(selected) || selected.length === 0) {
      return totalCount !== undefined ? `${allLabel} (${totalCount})` : allLabel;
    }
    const getLbl = (v) => (labelMap && labelMap[v]) ? labelMap[v] : v;
    if (selected.length === 1) return getLbl(selected[0]);
    return `${selected.length} selected`;
  }

  function getCostLabelMap() {
    const m = {};
    COST_RANGES.forEach((c) => { m[c.id] = c.label; });
    return m;
  }

  function renderMultiSelect(id, options, selectedArr, allLabel) {
    const root = document.getElementById(id);
    if (!root) return;
    const trigger = root.querySelector(".ets-ms-trigger");
    const menu = root.querySelector(".ets-ms-menu");
    if (!trigger || !menu) return;

    const labelMap = {};
    options.forEach((o) => { labelMap[o.value] = o.label; });

    trigger.querySelector(".ets-ms-text").textContent =
      formatSelectionText(selectedArr, allLabel, options.length, labelMap);

    const selSet = new Set(selectedArr);
    const allChecked = selectedArr.length === 0;
    menu.innerHTML =
      `<label class="ets-ms-opt is-all">` +
        `<input type="checkbox" data-ms-all="1"${allChecked ? " checked" : ""} />` +
        `<span>${esc(allLabel)} (${options.length})</span>` +
      `</label>` +
      options.map((opt) => {
        const checked = selSet.has(opt.value);
        return (
          `<label class="ets-ms-opt">` +
            `<input type="checkbox" value="${esc(opt.value)}"${checked ? " checked" : ""} />` +
            `<span>${esc(opt.label)}</span>` +
          `</label>`
        );
      }).join("");
  }

  function buildMultiSelectShell(id, allLabel) {
    return (
      `<div class="ets-ms" id="${id}">` +
        `<button type="button" class="ets-ms-trigger" aria-haspopup="listbox" aria-expanded="false">` +
          `<span class="ets-ms-text">${esc(allLabel)}</span>` +
          `<span class="ets-ms-caret" aria-hidden="true">▾</span>` +
        `</button>` +
        `<div class="ets-ms-menu" role="listbox"></div>` +
      `</div>`
    );
  }

  function buildRoleSummary(filteredRows, roleKey, includeUnassigned = true) {
    const groups = new Map();
    let totalEtsWorks = 0;
    let totalEtsAmt = 0;
    let totalNonSubWorks = 0;
    let totalNonSubAmt = 0;

    for (let i = 0; i < filteredRows.length; i++) {
      const r = filteredRows[i];
      const rawName = r[roleKey];
      const isValid = isValidDisplayValue(rawName, roleKey);
      if (!isValid && !includeUnassigned) continue;

      const displayName = isValid ? canonicalName(rawName) : ETS_UNASSIGNED_LABEL;
      const mapKey = isValid ? displayName.toLowerCase() : ETS_UNASSIGNED_KEY;

      let entry = groups.get(mapKey);
      if (!entry) {
        entry = {
          key: mapKey,
          name: displayName,
          isUnassigned: !isValid,
          totalWorks: 0,
          etsCount: 0,
          etsAmt: 0,
          nonSubCount: 0,
          nonSubAmt: 0,
          divisions: new Set()
        };
        groups.set(mapKey, entry);
      }

      const div = normName(r.division_name);
      if (isValidFilterValue(div)) entry.divisions.add(div);

      if (isEstNotSubRow(r)) {
        entry.nonSubCount += 1;
        const c = parseCostLakhs(r.est_cost);
        if (!Number.isNaN(c)) entry.nonSubAmt += c;
      } else {
        entry.totalWorks += 1;
        if (isEtsRow(r)) {
          entry.etsCount += 1;
          const c = parseCostLakhs(r.est_cost);
          if (!Number.isNaN(c)) entry.etsAmt += c;
        }
      }
    }

    const searchQ = normName(etsState.searchName).toLowerCase();
    const list = [];
    groups.forEach((entry) => {
      if (etsState.onlyWithEts && (entry.etsCount + entry.nonSubCount) === 0) return;
      if (searchQ && !entry.name.toLowerCase().includes(searchQ)) {
        let divMatch = false;
        entry.divisions.forEach((d) => {
          if (d.toLowerCase().includes(searchQ)) divMatch = true;
        });
        if (!divMatch) return;
      }
      totalEtsWorks += entry.etsCount;
      totalEtsAmt += entry.etsAmt;
      totalNonSubWorks += entry.nonSubCount;
      totalNonSubAmt += entry.nonSubAmt;
      list.push(entry);
    });

    list.sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      const aCombCnt = a.etsCount + a.nonSubCount;
      const bCombCnt = b.etsCount + b.nonSubCount;
      const aCombAmt = a.etsAmt + a.nonSubAmt;
      const bCombAmt = b.etsAmt + b.nonSubAmt;
      if (etsState.sortBy === "amt_desc") {
        if (bCombAmt !== aCombAmt) return bCombAmt - aCombAmt;
        if (bCombCnt !== aCombCnt) return bCombCnt - aCombCnt;
        return compareAlpha(a.name, b.name);
      }
      if (bCombCnt !== aCombCnt) return bCombCnt - aCombCnt;
      if (bCombAmt !== aCombAmt) return bCombAmt - aCombAmt;
      return compareAlpha(a.name, b.name);
    });

    return { list, totalNames: list.length, totalEtsWorks, totalEtsAmt, totalNonSubWorks, totalNonSubAmt };
  }

  function ensureShell(container) {
    if (etsState.shellBuilt && document.getElementById("ets-role-grid")) return;

    const roleButtonsHtml = ETS_ROLES.map((role) => {
      return (
        `<button type="button" class="ets-role-card" data-ets-role="${esc(role.key)}" aria-pressed="false">` +
          `<span class="ets-role-tier">${esc(role.tier)}</span>` +
          `<span class="ets-role-main">` +
            `<span class="ets-role-icon">${iconSvg(role.icon)}</span>` +
            `<span class="ets-role-text">` +
              `<span class="ets-role-title">${esc(role.label)}</span>` +
              `<span class="ets-role-sub">${esc(role.sourceHint)} (Gsheet col. name)</span>` +
            `</span>` +
          `</span>` +
        `</button>`
      );
    }).join("");

    const costOptionsHtml = COST_RANGES.map(
      (c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`
    ).join("");

    container.innerHTML =
      `<div class="ets-shell">` +
        `<div class="ets-hero">` +
          `<div class="ets-hero-copy">` +
            `<span class="ets-eyebrow">ETS Tracking Hub</span>` +
            `<h2 class="ets-hero-title">Estimate To Be Submitted (ETS) Report</h2>` +
            `<p class="ets-hero-sub">Select an office role below to list all names under the active filters. Click any name to open its full-screen ETS works statement with Grand Total.</p>` +
          `</div>` +
          `<div class="ets-hero-right">` +
            `<div class="ets-unit-wrap">` +
              `<span class="ets-unit-lbl">Values in</span>` +
              `<div class="ets-unit-switch" role="group" aria-label="Currency display unit">` +
                `<button type="button" class="ets-unit-btn" data-ets-unit="K" aria-pressed="false" title="Show values in Thousands (₹ K)">Thsd.</button>` +
                `<button type="button" class="ets-unit-btn is-active" data-ets-unit="L" aria-pressed="true" title="Show values in Lakhs (₹ L)">Lakh</button>` +
                `<button type="button" class="ets-unit-btn" data-ets-unit="Cr" aria-pressed="false" title="Show values in Crores (₹ Cr.)">Crore</button>` +
              `</div>` +
            `</div>` +
            `<div class="ets-hero-kpis">` +
              `<div class="ets-kpi-chip">` +
                `<span class="ets-kpi-lbl">Listed Names</span>` +
                `<span class="ets-kpi-val" id="ets-kpi-names">0</span>` +
              `</div>` +
              `<div class="ets-kpi-chip is-amber">` +
                `<span class="ets-kpi-lbl">ETS Works</span>` +
                `<span class="ets-kpi-val" id="ets-kpi-works">0</span>` +
              `</div>` +
              `<div class="ets-kpi-chip is-emerald">` +
                `<span class="ets-kpi-lbl">ETS Est. Cost</span>` +
                `<span class="ets-kpi-val" id="ets-kpi-amt">₹ 0.00L</span>` +
              `</div>` +
            `</div>` +
          `</div>` +
        `</div>` +

        `<div class="ets-section-head">` +
          `<span class="ets-section-title">Select Role / Office Column</span>` +
          `<span class="ets-section-hint" id="ets-active-role-hint"></span>` +
        `</div>` +
        `<div class="ets-role-grid" id="ets-role-grid">${roleButtonsHtml}</div>` +

        `<div class="ets-filter-bar">` +
          `<div class="ets-filter-field">` +
            `<label>ವಿಭಾಗ (Division)</label>` +
            buildMultiSelectShell("ets-ms-div", "All Division") +
          `</div>` +
          `<div class="ets-filter-field">` +
            `<label>ಉಪವಿಭಾಗ (Sub-Division)</label>` +
            buildMultiSelectShell("ets-ms-subdiv", "All Sub-Division") +
          `</div>` +
          `<div class="ets-filter-field">` +
            `<label>ಲೆಕ್ಕಶೀರ್ಷಿಕೆ (H.O.A.)</label>` +
            buildMultiSelectShell("ets-ms-hoa", "All H.O.A") +
          `</div>` +
          `<div class="ets-filter-field">` +
            `<label>ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (Estimated Cost)</label>` +
            buildMultiSelectShell("ets-ms-cost", "All Amounts") +
          `</div>` +
          `<div class="ets-filter-field ets-filter-search">` +
            `<label for="ets-f-search">ಹೆಸರು ಹುಡುಕಿ (Search Name)</label>` +
            `<input type="search" id="ets-f-search" class="ets-input" placeholder="Type officer or office name…" autocomplete="off" />` +
          `</div>` +
          `<div class="ets-filter-actions">` +
            `<label class="ets-toggle-chip" title="Show only entries that have at least 1 ETS work">` +
              `<input type="checkbox" id="ets-only-ets-chk" checked />` +
              `<span>Only ETS &gt; 0</span>` +
            `</label>` +
            `<button type="button" id="ets-reset-btn" class="ets-reset-btn">Reset</button>` +
          `</div>` +
        `</div>` +

        `<div id="ets-active-chips" class="ets-active-chips" style="display:none;"></div>` +

        `<div id="ets-banner-slot"></div>` +

        `<div class="ets-results-head">` +
          `<div class="ets-results-title-wrap">` +
            `<h3 id="ets-results-heading" class="ets-results-heading"></h3>` +
            `<span id="ets-results-meta" class="ets-results-meta"></span>` +
          `</div>` +
          `<div class="ets-results-controls">` +
            `<div class="ets-sort-pills" role="group" aria-label="Sort bars">` +
              `<button type="button" class="ets-sort-btn is-active" data-ets-sort="ets_desc">ETS ↓</button>` +
              `<button type="button" class="ets-sort-btn" data-ets-sort="amt_desc">Cost ↓</button>` +
            `</div>` +
            `<span class="ets-click-tip">Click any bar to view ETS works</span>` +
          `</div>` +
        `</div>` +

        `<div class="chart-box" style="margin-top:0.2rem;">` +
          `<div class="odm-chart-topbar" id="ets-chart-topbar" style="margin-bottom:6px;">` +
            `<div class="odm-click-hint tip-eye-catch">💡 Tip: Click any bar below to view their full ETS works list</div>` +
            `<div class="odm-custom-legend" id="ets-chart-legend">` +
              `<span class="odm-legend-item"><span class="odm-legend-swatch" style="background:#059669;border:none;"></span><span>ETS Works (Subm.)</span></span>` +
              `<span class="odm-legend-item" id="ets-legend-nonsub" style="display:none;"><span class="odm-legend-swatch" style="background:#0284C7;border:none;"></span><span>EST Not Subm.</span></span>` +
              `<span class="odm-legend-item"><span class="odm-legend-swatch" style="background:#CBD5E1;border:1.5px solid #64748B;"></span><span>Rest of Works (Other Statuses)</span></span>` +
            `</div>` +
          `</div>` +
          `<div id="ets-names-grid" style="width:100%;min-height:0;"></div>` +
        `</div>` +
      `</div>`;

    // Bind events once
    document.getElementById("ets-role-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ets-role]");
      if (!btn) return;
      const roleKey = btn.getAttribute("data-ets-role");
      if (!roleKey || roleKey === etsState.roleKey) return;
      etsState.roleKey = roleKey;
      renderNamesSection(true);
    });

    function bindMultiSelect(id, stateKey, onChange) {
      const root = document.getElementById(id);
      if (!root) return;
      const trigger = root.querySelector(".ets-ms-trigger");
      const menu = root.querySelector(".ets-ms-menu");
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !root.classList.contains("is-open");
        document.querySelectorAll(".ets-ms.is-open").forEach((el) => {
          el.classList.remove("is-open");
          el.querySelector(".ets-ms-trigger")?.setAttribute("aria-expanded", "false");
        });
        if (willOpen) {
          root.classList.add("is-open");
          trigger.setAttribute("aria-expanded", "true");
        }
      });
      menu.addEventListener("change", (e) => {
        const chk = e.target;
        if (!chk || chk.tagName !== "INPUT") return;
        if (chk.hasAttribute("data-ms-all")) {
          etsState[stateKey] = [];
        } else {
          const val = chk.value;
          const set = new Set(etsState[stateKey]);
          if (chk.checked) set.add(val);
          else set.delete(val);
          etsState[stateKey] = Array.from(set);
        }
        onChange();
      });
      menu.addEventListener("click", (e) => e.stopPropagation());
    }

    bindMultiSelect("ets-ms-div", "vibhaga", () => {
      syncDivisionOptions();
      renderNamesSection(true);
    });
    bindMultiSelect("ets-ms-subdiv", "upvibhaga", () => {
      syncSubdivisionOptions();
      renderNamesSection(true);
    });
    bindMultiSelect("ets-ms-hoa", "hoa", () => {
      syncHoaOptions();
      renderNamesSection(true);
    });
    bindMultiSelect("ets-ms-cost", "costRange", () => {
      syncCostOptions();
      renderNamesSection(true);
    });

    document.addEventListener("click", () => {
      const pageEl = document.getElementById("page-ets");
      if (!etsState.modalOpen && (!pageEl || pageEl.style.display === "none")) return;
      document.querySelectorAll(".ets-ms.is-open").forEach((el) => {
        el.classList.remove("is-open");
        el.querySelector(".ets-ms-trigger")?.setAttribute("aria-expanded", "false");
      });
    });

    let searchTimer = 0;
    document.getElementById("ets-f-search").addEventListener("input", (e) => {
      const val = e.target.value || "";
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        etsState.searchName = val;
        renderNamesSection(false);
      }, 90);
    });

    document.getElementById("ets-only-ets-chk").addEventListener("change", (e) => {
      etsState.onlyWithEts = !!e.target.checked;
      renderNamesSection(true);
    });

    document.getElementById("ets-reset-btn").addEventListener("click", () => {
      etsState.vibhaga = [];
      etsState.upvibhaga = [];
      etsState.hoa = [];
      etsState.costRange = [];
      etsState.searchName = "";
      etsState.onlyWithEts = true;
      const searchEl = document.getElementById("ets-f-search");
      const chkEl = document.getElementById("ets-only-ets-chk");
      if (searchEl) searchEl.value = "";
      if (chkEl) chkEl.checked = true;
      syncDivisionOptions();
      syncCostOptions();
      renderNamesSection(true);
    });

    document.getElementById("ets-names-grid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-ets-name]");
      if (!card) return;
      lastTriggerEl = card;
      const clickedName = card.getAttribute("data-ets-name") || "";
      const isUnassigned = card.getAttribute("data-ets-unassigned") === "1";
      openEtsModal(etsState.roleKey, clickedName, isUnassigned);
    });

    const unitSwitch = container.querySelector(".ets-unit-switch");
    if (unitSwitch) {
      unitSwitch.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ets-unit]");
        if (!btn) return;
        const u = btn.getAttribute("data-ets-unit");
        if (!u || u === etsState.unit) return;
        etsState.unit = u;
        unitSwitch.querySelectorAll(".ets-unit-btn").forEach((b) => {
          const active = b.getAttribute("data-ets-unit") === u;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", active ? "true" : "false");
        });
        renderNamesSection(false);
        if (etsState.modalOpen) renderModalRows();
      });
    }

    const sortGroup = container.querySelector(".ets-sort-pills");
    if (sortGroup) {
      sortGroup.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ets-sort]");
        if (!btn) return;
        const sortKey = btn.getAttribute("data-ets-sort");
        if (!sortKey || sortKey === etsState.sortBy) return;
        etsState.sortBy = sortKey;
        sortGroup.querySelectorAll(".ets-sort-btn").forEach((b) => {
          b.classList.toggle("is-active", b.getAttribute("data-ets-sort") === sortKey);
        });
        renderNamesSection(true);
      });
    }

    const activeChipsEl = document.getElementById("ets-active-chips");
    if (activeChipsEl) {
      activeChipsEl.addEventListener("click", (e) => {
        if (e.target.closest("[data-ets-clear-all]")) {
          document.getElementById("ets-reset-btn")?.click();
          return;
        }
        const rmBtn = e.target.closest("[data-ets-rm-type]");
        if (!rmBtn) return;
        const type = rmBtn.getAttribute("data-ets-rm-type");
        const val = rmBtn.getAttribute("data-ets-rm-val") || "";
        if (type === "search") {
          etsState.searchName = "";
          const sEl = document.getElementById("ets-f-search");
          if (sEl) sEl.value = "";
        } else if (Array.isArray(etsState[type])) {
          etsState[type] = etsState[type].filter((item) => item !== val);
        }
        syncDivisionOptions();
        renderNamesSection(true);
      });
    }

    if (!scrollTopBtnEl) {
      scrollTopBtnEl = document.createElement("button");
      scrollTopBtnEl.type = "button";
      scrollTopBtnEl.id = "ets-scroll-top";
      scrollTopBtnEl.className = "ets-scroll-top";
      scrollTopBtnEl.setAttribute("aria-label", "Back to top");
      scrollTopBtnEl.title = "Back to top";
      scrollTopBtnEl.innerHTML =
        `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>` +
        `<span>Top</span>`;
      scrollTopBtnEl.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      });
      document.body.appendChild(scrollTopBtnEl);

      let scrollTick = false;
      window.addEventListener("scroll", () => {
        if (scrollTick) return;
        scrollTick = true;
        requestAnimationFrame(() => {
          scrollTick = false;
          const pageEl = document.getElementById("page-ets");
          const onEts = pageEl && pageEl.style.display !== "none";
          if (scrollTopBtnEl) {
            scrollTopBtnEl.classList.toggle("is-visible", !!(onEts && window.scrollY > 420));
          }
        });
      }, { passive: true });
    }

    etsState.shellBuilt = true;
  }

  function syncDivisionOptions() {
    const rows = getMasterRows();
    const divs = getUniqueDivisions(rows);
    const validSet = new Set(divs);
    etsState.vibhaga = etsState.vibhaga.filter((d) => validSet.has(d));
    renderMultiSelect(
      "ets-ms-div",
      divs.map((d) => ({ value: d, label: d })),
      etsState.vibhaga,
      "All Division"
    );
    syncSubdivisionOptions();
    syncCostOptions();
  }

  function syncSubdivisionOptions() {
    const rows = getMasterRows();
    const subs = getUniqueSubdivisions(rows, etsState.vibhaga);
    const validSet = new Set(subs);
    etsState.upvibhaga = etsState.upvibhaga.filter((s) => validSet.has(s));
    renderMultiSelect(
      "ets-ms-subdiv",
      subs.map((s) => ({ value: s, label: s })),
      etsState.upvibhaga,
      "All Sub-Division"
    );
    syncHoaOptions();
  }

  function syncHoaOptions() {
    const rows = getMasterRows();
    const hoas = getUniqueHoas(rows, etsState.vibhaga, etsState.upvibhaga);
    const validSet = new Set(hoas);
    etsState.hoa = etsState.hoa.filter((h) => validSet.has(h));
    renderMultiSelect(
      "ets-ms-hoa",
      hoas.map((h) => ({ value: h, label: h })),
      etsState.hoa,
      "All H.O.A"
    );
  }

  function syncCostOptions() {
    const opts = COST_RANGES.filter((c) => c.id !== "ALL").map((c) => ({ value: c.id, label: c.label }));
    renderMultiSelect("ets-ms-cost", opts, etsState.costRange, "All Amounts");
  }

  function renderActiveFilterChips() {
    const slot = document.getElementById("ets-active-chips");
    if (!slot) return;
    const costMap = getCostLabelMap();
    const pills = [];

    etsState.vibhaga.forEach((v) => {
      pills.push({ type: "vibhaga", val: v, label: `Division: ${v}` });
    });
    etsState.upvibhaga.forEach((v) => {
      pills.push({ type: "upvibhaga", val: v, label: `Sub-Division: ${v}` });
    });
    etsState.hoa.forEach((v) => {
      pills.push({ type: "hoa", val: v, label: `H.O.A.: ${v}` });
    });
    etsState.costRange.forEach((v) => {
      pills.push({ type: "costRange", val: v, label: `Cost: ${costMap[v] || v}` });
    });
    const q = normName(etsState.searchName);
    if (q) {
      pills.push({ type: "search", val: q, label: `Search: "${q}"` });
    }

    if (!pills.length) {
      slot.style.display = "none";
      slot.innerHTML = "";
      return;
    }

    slot.style.display = "flex";
    slot.innerHTML =
      pills.map((p) =>
        `<span class="ets-active-chip">` +
          `<span>${esc(p.label)}</span>` +
          `<button type="button" class="ets-chip-x" data-ets-rm-type="${esc(p.type)}" data-ets-rm-val="${esc(p.val)}" aria-label="Remove ${esc(p.label)}">×</button>` +
        `</span>`
      ).join("") +
      (pills.length > 1 ? `<button type="button" class="ets-clear-all-link" data-ets-clear-all="1">Clear all</button>` : "");
  }

  function renderNamesSection(animateCards) {
    const rows = getMasterRows();
    const roleMeta = getRoleMeta(etsState.roleKey);

    renderActiveFilterChips();

    // Highlight active role button
    const roleBtns = document.querySelectorAll("#ets-role-grid [data-ets-role]");
    roleBtns.forEach((btn) => {
      const active = btn.getAttribute("data-ets-role") === roleMeta.key;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const roleHintEl = document.getElementById("ets-active-role-hint");
    if (roleHintEl) {
      roleHintEl.textContent = `Active: ${roleMeta.label}`;
    }

    const headingEl = document.getElementById("ets-results-heading");
    if (headingEl) {
      headingEl.textContent = roleMeta.label;
    }

    const bannerSlot = document.getElementById("ets-banner-slot");
    const gridEl = document.getElementById("ets-names-grid");
    const metaEl = document.getElementById("ets-results-meta");
    const kpiNamesEl = document.getElementById("ets-kpi-names");
    const kpiWorksEl = document.getElementById("ets-kpi-works");
    const kpiAmtEl = document.getElementById("ets-kpi-amt");

    if (!gridEl) return;

    if (!rows.length) {
      if (bannerSlot) bannerSlot.innerHTML = "";
      if (kpiNamesEl) kpiNamesEl.textContent = "0";
      if (kpiWorksEl) kpiWorksEl.textContent = "0";
      if (kpiAmtEl) kpiAmtEl.textContent = "₹ 0.00L";
      if (metaEl) metaEl.textContent = "Loading dataset…";
      gridEl.innerHTML =
        `<div class="ets-empty-state">` +
          `<div class="ets-empty-title">Data is still loading</div>` +
          `<p>Please wait a moment while the latest works data loads from the server.</p>` +
        `</div>`;
      return;
    }

    const hasSnapshotColData = roleHasAnyDataInSnapshot(rows, roleMeta.key);
    if (bannerSlot) {
      if (!hasSnapshotColData && roleMeta.isNewCol) {
        bannerSlot.innerHTML =
          `<div class="ets-info-banner" role="status">` +
            `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>` +
            `<span>No data has been entered for this column in the spreadsheet.</span>` +
          `</div>`;
      } else {
        bannerSlot.innerHTML = "";
      }
    }

    const filteredRows = getFilteredRows(rows);
    const { list, totalNames, totalEtsWorks, totalEtsAmt, totalNonSubWorks, totalNonSubAmt } = buildRoleSummary(filteredRows, roleMeta.key, hasSnapshotColData);

    const curUnit = etsState.unit;
    const curSfx = unitSuffix(curUnit);
    animateValue(kpiNamesEl, "names", totalNames, (v) => Math.round(v).toLocaleString("en-IN"), 400);
    animateValue(kpiWorksEl, "works", totalEtsWorks + totalNonSubWorks, (v) => Math.round(v).toLocaleString("en-IN"), 420);
    animateValue(kpiAmtEl, "amt", convertFromLakhs(totalEtsAmt + totalNonSubAmt, curUnit), (v) => `₹ ${fmtLakhs(v)} ${curSfx}`, 460);

    const nsLegend = document.getElementById("ets-legend-nonsub");
    if (nsLegend) nsLegend.style.display = totalNonSubWorks > 0 ? "" : "none";

    const hasUnassignedCard = list.some((e) => e.isUnassigned);
    const namedCount = hasUnassignedCard ? totalNames - 1 : totalNames;
    const costMap = getCostLabelMap();
    const parts = [
      hasUnassignedCard
        ? `${namedCount} name${namedCount === 1 ? "" : "s"} + Unassigned`
        : `${totalNames} name${totalNames === 1 ? "" : "s"}`
    ];
    if (totalNonSubWorks > 0) parts.push(`${totalEtsWorks} Subm. + ${totalNonSubWorks} Non-Subm.`);
    if (etsState.vibhaga.length) parts.push(etsState.vibhaga.join(", "));
    if (etsState.upvibhaga.length) parts.push(etsState.upvibhaga.join(", "));
    if (etsState.hoa.length) parts.push(etsState.hoa.join(", "));
    if (etsState.costRange.length) parts.push(etsState.costRange.map((id) => costMap[id] || id).join(", "));
    if (metaEl) metaEl.textContent = parts.join(" • ");

    if (!list.length) {
      gridEl.style.height = "auto";
      gridEl.innerHTML =
        `<div class="ets-empty-state">` +
          `<div class="ets-empty-title">No matching names found</div>` +
          `<p>${hasSnapshotColData ? "Try clearing or adjusting the Vibhaga, Upvibhaga, Moola Andaju Mottha, or search filters." : "Run Force Sync to load this column from the live Google Sheet."}</p>` +
        `</div>`;
      return;
    }

    // Build Plotly horizontal stacked/overlay bar chart (same design as Main Page)
    const isPhone = document.documentElement.classList.contains("is-mobile-phone");
    const plotArr = list.slice().reverse();
    const yNames = plotArr.map((e) => e.name);
    const yMaxChars = isPhone ? 15 : 36;
    const yShort = plotArr.map((e) =>
      (e.name.length <= yMaxChars ? e.name : e.name.slice(0, yMaxChars - 1) + "…") +
      (isPhone ? "\u00A0" : "\u00A0\u00A0\u00A0")
    );

    const hasAnyNonSub = plotArr.some((e) => e.nonSubCount > 0);
    const barLabels = plotArr.map((e) => {
      const combTot = e.totalWorks + e.nonSubCount;
      const totAmt = e.etsAmt + e.nonSubAmt;
      if (isPhone) {
        return hasAnyNonSub && e.nonSubCount > 0
          ? ` <b>${e.etsCount} ETS</b> + ${e.nonSubCount} NS | ₹${fmtMoney(totAmt, curUnit)}${curSfx}`
          : ` <b>${e.etsCount} ETS</b> / ${e.totalWorks} | ₹${fmtMoney(totAmt, curUnit)}${curSfx}`;
      }
      if (hasAnyNonSub && e.nonSubCount > 0) {
        return `  <b>${e.etsCount} ETS</b> | <b style="color:#0369A1;">${e.nonSubCount} Non-Subm.</b> / ${combTot} Total • <b>₹${fmtMoney(totAmt, curUnit)} ${curSfx}</b>`;
      }
      return `  <b>${e.etsCount} ETS</b> / ${e.totalWorks} Total • <b>₹${fmtMoney(e.etsAmt, curUnit)} ${curSfx}</b>`;
    });

    const hoverHtml = plotArr.map((e) => {
      const divList = Array.from(e.divisions);
      const divStr = divList.length ? divList.slice(0, 3).join(", ") + (divList.length > 3 ? ` +${divList.length - 3}` : "") : "-";
      const rest = Math.max(0, e.totalWorks - e.etsCount);
      return (
        `<b>${esc(e.name)}</b><br>` +
        `Division: ${esc(divStr)}<br>` +
        `<span style="color:#6EE7B7;">ETS (Subm.):</span> <b>${e.etsCount}</b> (₹${fmtMoney(e.etsAmt, curUnit)} ${curSfx})<br>` +
        (e.nonSubCount > 0 ? `<span style="color:#38BDF8;">EST Not Subm.:</span> <b>${e.nonSubCount}</b> (₹${fmtMoney(e.nonSubAmt, curUnit)} ${curSfx})<br>` : "") +
        `Rest of Works: <b>${rest}</b> | Total HOA: <b>${e.totalWorks}</b><br>` +
        `<span style="color:#93C5FD;">Click bar to view full ETS works list</span>`
      );
    });

    const customData = plotArr.map((e, i) => [e.name, e.isUnassigned ? 1 : 0, hoverHtml[i]]);
    const hoverTpl = "%{customdata[2]}<extra></extra>";
    const hoverLbl = {
      bgcolor: "#0F172A",
      bordercolor: "#334155",
      align: "left",
      namelength: 0,
      font: { color: "#FFFFFF", size: 12, family: "Inter, 'Noto Sans Kannada', sans-serif" }
    };

    const visTot = plotArr.map((e) => e.totalWorks + e.nonSubCount);
    const visNon = plotArr.map((e) => e.etsCount + e.nonSubCount);
    const visEts = plotArr.map((e) => e.etsCount);
    const maxX = Math.max(...visTot, 1) * (isPhone ? 1.5 : 1.32);

    const traces = [
      {
        type: "bar", orientation: "h", y: yNames, x: visTot,
        name: "Rest of Works (Other Statuses)",
        marker: { color: "rgba(100, 116, 139, 0.28)", line: { color: "#64748B", width: 1 } },
        text: barLabels, textposition: "outside", cliponaxis: false,
        customdata: customData, hovertemplate: hoverTpl, hoverlabel: hoverLbl
      }
    ];
    if (hasAnyNonSub) {
      traces.push({
        type: "bar", orientation: "h", y: yNames, x: visNon,
        name: "EST Not Subm.",
        marker: { color: "#0284C7" },
        customdata: customData, hovertemplate: hoverTpl, hoverlabel: hoverLbl
      });
    }
    traces.push({
      type: "bar", orientation: "h", y: yNames, x: visEts,
      name: "ETS Works (Subm.)",
      marker: { color: "#059669" },
      customdata: customData, hovertemplate: hoverTpl, hoverlabel: hoverLbl
    });

    const isWarm = document.documentElement.classList.contains("theme-warm-paper");
    const chartHeight = plotArr.length ? (plotArr.length * (isPhone ? 38 : 36) + (isPhone ? 62 : 76)) : 160;
    gridEl.style.minHeight = "0";
    gridEl.style.height = chartHeight + "px";

    // Build #1, #2, #3... rank badges on the far left (Red -> Yellow -> Green)
    const namedEntries = list.filter((e) => !e.isUnassigned);
    const totalNamed = namedEntries.length;
    const rankIndexMap = new Map();
    namedEntries.forEach((e, i) => rankIndexMap.set(e.key, i));

    const rankAnnotations = plotArr.map((e) => {
      const isUn = !!e.isUnassigned;
      const rankIdx = rankIndexMap.has(e.key) ? rankIndexMap.get(e.key) : 0;
      const ratio = totalNamed <= 1 ? 0 : rankIdx / (totalNamed - 1);
      const hue = Math.round(4 + ratio * 136); // 4° (red) -> 72° (yellow) -> 140° (green)
      const bgColor = isUn ? "#64748B" : `hsl(${hue}, 78%, 42%)`;
      const txt = isUn ? " — " : ` #${rankIdx + 1} `;
      return {
        xref: "paper",
        x: 0,
        xshift: isPhone ? -136 : -248,
        yref: "y",
        y: e.name,
        xanchor: "center",
        yanchor: "middle",
        showarrow: false,
        text: `<b>${txt}</b>`,
        bgcolor: bgColor,
        bordercolor: bgColor,
        borderwidth: 1,
        borderpad: isPhone ? 2 : 3,
        font: {
          color: "#FFFFFF",
          size: isPhone ? 9.5 : 11,
          family: "Inter, sans-serif"
        }
      };
    });

    if (typeof window.Plotly !== "undefined" && typeof window.Plotly.newPlot === "function") {
      if (!gridEl.classList.contains("js-plotly-plot")) gridEl.innerHTML = "";
      window.Plotly.newPlot(gridEl, traces, {
        barmode: "overlay",
        dragmode: false,
        hovermode: document.documentElement.classList.contains("is-mobile-device") ? false : "closest",
        height: chartHeight,
        bargap: 0.22,
        paper_bgcolor: isWarm ? "#EFECE3" : "#E8EEF5",
        plot_bgcolor: isWarm ? "#F7F4EC" : "#EDF2F7",
        font: { color: "#0F172A", family: "Inter, 'Noto Sans Kannada', sans-serif" },
        annotations: rankAnnotations,
        xaxis: { title: "Number of Works", range: [0, maxX], gridcolor: "#CBD5E1", fixedrange: true },
        yaxis: {
          fixedrange: true,
          tickmode: "array",
          tickvals: yNames,
          ticktext: yShort,
          ticks: "outside",
          ticklen: isPhone ? 5 : 14,
          tickcolor: isWarm ? "#EFECE3" : "#E8EEF5",
          tickfont: { size: isPhone ? 10.5 : 12, color: "#0F172A" }
        },
        showlegend: false,
        margin: isPhone ? { l: 158, r: 10, t: 8, b: 44 } : { l: 278, r: 24, t: 8, b: 54 }
      }, {
        responsive: true,
        scrollZoom: false,
        displayModeBar: !document.documentElement.classList.contains("is-mobile-device")
      }).then(() => {
        if (gridEl.__etsClickBound && typeof gridEl.removeListener === "function") {
          gridEl.removeListener("plotly_click", gridEl.__etsClickBound);
        }
        gridEl.__etsClickBound = (ev) => {
          const pt = ev && ev.points && ev.points[0];
          const cd = pt && pt.customdata;
          if (!Array.isArray(cd) || !cd[0]) return;
          openEtsModal(etsState.roleKey, String(cd[0]), Boolean(cd[1]));
        };
        gridEl.on("plotly_click", gridEl.__etsClickBound);
      }).catch(() => {});

      if (document.documentElement.classList.contains("is-mobile-device") && !gridEl._etsMobileTapReady) {
        gridEl._etsMobileTapReady = true;
        let tX = 0, tY = 0, tStart = 0, tMoved = false;
        gridEl.addEventListener("touchstart", (e) => {
          if (e.touches.length !== 1) { tMoved = true; return; }
          tX = e.touches[0].clientX; tY = e.touches[0].clientY; tStart = Date.now(); tMoved = false;
        }, { passive: true });
        gridEl.addEventListener("touchmove", (e) => {
          if (tMoved || e.touches.length !== 1) { tMoved = true; return; }
          if (Math.abs(e.touches[0].clientX - tX) > 10 || Math.abs(e.touches[0].clientY - tY) > 10) tMoved = true;
        }, { passive: true });
        gridEl.addEventListener("touchend", () => {
          if (tMoved || Date.now() - tStart > 450) return;
          const fl = gridEl._fullLayout;
          const ya = fl && fl.yaxis;
          if (!ya || !ya._length) return;
          const rect = gridEl.getBoundingClientRect();
          const scaleY = (fl.height || rect.height) / (rect.height || 1);
          const plotY = (tY - rect.top) * scaleY - ya._offset;
          if (plotY < 0 || plotY > ya._length) return;
          const tr = (gridEl.data && gridEl.data[0]) || {};
          const cats = (ya._categories && ya._categories.length) ? ya._categories : (tr.y || []);
          const rawIdx = typeof ya.p2l === "function" ? Math.round(ya.p2l(plotY)) : Math.floor((1 - plotY / ya._length) * cats.length);
          const idx = Math.max(0, Math.min(cats.length - 1, rawIdx));
          const cd = tr.customdata ? tr.customdata[idx] : null;
          if (Array.isArray(cd) && cd[0]) openEtsModal(etsState.roleKey, String(cd[0]), Boolean(cd[1]));
        }, { passive: true });
      }
    } else {
      gridEl.innerHTML = `<div style="padding:28px;text-align:center;font-weight:700;color:#475569;">Loading interactive chart...</div>`;
      if (!window.__etsPlotlyRetryBound) {
        window.__etsPlotlyRetryBound = true;
        window.addEventListener("load", () => {
          if (typeof window.Plotly !== "undefined") renderNamesSection(false);
        }, { once: true });
      }
    }
  }

  function ensureModal() {
    if (modalEl && document.body.contains(modalEl)) return modalEl;

    modalEl = document.createElement("div");
    modalEl.id = "ets-detail-modal";
    modalEl.className = "ets-modal-overlay";
    modalEl.setAttribute("aria-hidden", "true");
    modalEl.innerHTML =
      `<div class="ets-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="ets-modal-title">` +
        `<div class="ets-modal-header">` +
          `<div class="ets-modal-title-group">` +
            `<span class="ets-modal-role-pill" id="ets-modal-role-pill"></span>` +
            `<h2 class="ets-modal-title" id="ets-modal-title"></h2>` +
            `<div class="ets-modal-filters" id="ets-modal-filters"></div>` +
          `</div>` +
          `<div class="ets-modal-actions">` +
            `<button type="button" class="ets-modal-btn" id="ets-modal-export-btn" title="Download this ETS statement as a formatted PDF">` +
              `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 18 15 15"/></svg>` +
              `<span>PDF</span>` +
            `</button>` +
            `<button type="button" class="ets-modal-close" id="ets-modal-close-btn" aria-label="Close popup" title="Close (Esc)">✕</button>` +
          `</div>` +
        `</div>` +

        `<div class="ets-modal-subbar">` +
          `<div class="ets-modal-filters-bar">` +
            buildMultiSelectShell("ets-modal-ms-div", "All Division") +
            buildMultiSelectShell("ets-modal-ms-subdiv", "All Sub-Division") +
            buildMultiSelectShell("ets-modal-ms-hoa", "All H.O.A") +
            buildMultiSelectShell("ets-modal-ms-cost", "All Amounts") +
          `</div>` +
          `<input type="search" id="ets-modal-search" class="ets-modal-search" placeholder="Filter works inside popup…" autocomplete="off" />` +
        `</div>` +

        `<div class="ets-modal-body">` +
          `<div class="ets-table-wrap">` +
            `<table class="ets-table">` +
              `<thead>` +
                `<tr>` +
                  `<th class="col-sl">ಕ್ರ.ಸಂ.</th>` +
                  `<th class="col-div">ವಿಭಾಗ</th>` +
                  `<th class="col-sub">ಉಪವಿಭಾಗ</th>` +
                  `<th class="col-hoa">ಲೆಕ್ಕಶೀರ್ಷಿಕೆ</th>` +
                  `<th class="col-work">ಕಾಮಗಾರಿಯ ಹೆಸರು</th>` +
                  `<th class="col-cost" id="ets-modal-cost-th">ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (₹ ಲಕ್ಷಗಳಲ್ಲಿ)</th>` +
                `</tr>` +
              `</thead>` +
              `<tbody id="ets-modal-tbody"></tbody>` +
              `<tfoot id="ets-modal-tfoot"></tfoot>` +
            `</table>` +
          `</div>` +
        `</div>` +
      `</div>`;

    document.body.appendChild(modalEl);

    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) {
        closeEtsModal();
        return;
      }
      if (!e.target.closest(".ets-ms")) {
        modalEl.querySelectorAll(".ets-ms.is-open").forEach((el) => {
          el.classList.remove("is-open");
          el.querySelector(".ets-ms-trigger")?.setAttribute("aria-expanded", "false");
        });
      }
    });
    document.getElementById("ets-modal-close-btn").addEventListener("click", closeEtsModal);
    document.getElementById("ets-modal-export-btn").addEventListener("click", exportModalPdf);

    function bindModalMultiSelect(id, stateKey, onChange) {
      const root = document.getElementById(id);
      if (!root) return;
      const trigger = root.querySelector(".ets-ms-trigger");
      const menu = root.querySelector(".ets-ms-menu");
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !root.classList.contains("is-open");
        modalEl.querySelectorAll(".ets-ms.is-open").forEach((el) => {
          el.classList.remove("is-open");
          el.querySelector(".ets-ms-trigger")?.setAttribute("aria-expanded", "false");
        });
        if (willOpen) {
          root.classList.add("is-open");
          trigger.setAttribute("aria-expanded", "true");
        }
      });
      menu.addEventListener("change", (e) => {
        const chk = e.target;
        if (!chk || chk.tagName !== "INPUT") return;
        if (chk.hasAttribute("data-ms-all")) {
          etsState[stateKey] = [];
        } else {
          const val = chk.value;
          const set = new Set(etsState[stateKey]);
          if (chk.checked) set.add(val);
          else set.delete(val);
          etsState[stateKey] = Array.from(set);
        }
        onChange();
      });
      menu.addEventListener("click", (e) => e.stopPropagation());
    }

    bindModalMultiSelect("ets-modal-ms-div", "modalDiv", () => {
      syncModalFilterOptions();
      renderModalRows();
    });
    bindModalMultiSelect("ets-modal-ms-subdiv", "modalSubdiv", () => {
      syncModalFilterOptions();
      renderModalRows();
    });
    bindModalMultiSelect("ets-modal-ms-hoa", "modalHoa", () => {
      syncModalFilterOptions();
      renderModalRows();
    });
    bindModalMultiSelect("ets-modal-ms-cost", "modalCost", () => {
      syncModalFilterOptions();
      renderModalRows();
    });

    let modalSearchTimer = 0;
    document.getElementById("ets-modal-search").addEventListener("input", (e) => {
      const q = e.target.value || "";
      clearTimeout(modalSearchTimer);
      modalSearchTimer = setTimeout(() => {
        etsState.modalSearch = q;
        renderModalRows();
      }, 80);
    });

    return modalEl;
  }

  function openEtsModal(roleKey, clickedName, isUnassigned = false) {
    const overlay = ensureModal();
    const roleMeta = getRoleMeta(roleKey);
    const wantUnassigned = isUnassigned || clickedName === ETS_UNASSIGNED_LABEL;
    const wantKey = canonicalName(clickedName).toLowerCase();

    const baseRows = getFilteredRows(getMasterRows());
    const etsMatches = [];
    for (let i = 0; i < baseRows.length; i++) {
      const r = baseRows[i];
      if (!isEtsRow(r) && !isEstNotSubRow(r)) continue;
      if (wantUnassigned) {
        if (isValidDisplayValue(r[roleKey], roleKey)) continue;
      } else {
        if (canonicalName(r[roleKey]).toLowerCase() !== wantKey) continue;
      }
      etsMatches.push(r);
    }

    etsMatches.sort((a, b) => {
      const dCmp = compareAlpha(normName(a.division_name), normName(b.division_name));
      if (dCmp !== 0) return dCmp;
      const sCmp = compareAlpha(normName(a.subdivision_name), normName(b.subdivision_name));
      if (sCmp !== 0) return sCmp;
      const hCmp = compareAlpha(normName(a.hoa), normName(b.hoa));
      if (hCmp !== 0) return hCmp;
      const ca = parseCostLakhs(a.est_cost);
      const cb = parseCostLakhs(b.est_cost);
      return (Number.isNaN(cb) ? -1 : cb) - (Number.isNaN(ca) ? -1 : ca);
    });

    etsState.modalOpen = true;
    etsState.modalRoleKey = roleKey;
    etsState.modalName = clickedName;
    etsState.modalRows = etsMatches;
    etsState.modalSearch = "";
    etsState.modalDiv = [];
    etsState.modalSubdiv = [];
    etsState.modalHoa = [];
    etsState.modalCost = [];

    document.getElementById("ets-modal-role-pill").textContent = roleMeta.label;
    document.getElementById("ets-modal-title").textContent = clickedName;

    const costMap = getCostLabelMap();
    const chips = [
      `Status: ETS Only`,
      `Division: ${etsState.vibhaga.length ? etsState.vibhaga.join(", ") : "All"}`,
      `Sub-Division: ${etsState.upvibhaga.length ? etsState.upvibhaga.join(", ") : "All"}`,
      `H.O.A.: ${etsState.hoa.length ? etsState.hoa.join(", ") : "All"}`,
      `Amount: ${etsState.costRange.length ? etsState.costRange.map((id) => costMap[id] || id).join(", ") : "All"}`,
      `Mouse wheel scroll only`
    ];
    document.getElementById("ets-modal-filters").innerHTML = chips
      .map((c) => `<span class="ets-filter-pill">${esc(c)}</span>`)
      .join("");

    const searchInput = document.getElementById("ets-modal-search");
    if (searchInput) searchInput.value = "";

    syncModalFilterOptions();
    renderModalRows();

    prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    overlay.setAttribute("aria-hidden", "false");
    overlay.classList.remove("is-closing");
    // Trigger reflow before adding .is-open so Chrome always animates smoothly
    void overlay.offsetWidth;
    overlay.classList.add("is-open");

    const closeBtn = document.getElementById("ets-modal-close-btn");
    if (closeBtn) {
      setTimeout(() => {
        try { closeBtn.focus({ preventScroll: true }); } catch (_) {}
      }, 60);
    }
  }

  function syncModalFilterOptions() {
    const base = etsState.modalRows || [];
    const divs = getUniqueDivisions(base);
    const validDivSet = new Set(divs);
    etsState.modalDiv = etsState.modalDiv.filter((d) => validDivSet.has(d));
    renderMultiSelect(
      "ets-modal-ms-div",
      divs.map((d) => ({ value: d, label: d })),
      etsState.modalDiv,
      "All Division"
    );

    const subs = getUniqueSubdivisions(base, etsState.modalDiv);
    const validSubSet = new Set(subs);
    etsState.modalSubdiv = etsState.modalSubdiv.filter((s) => validSubSet.has(s));
    renderMultiSelect(
      "ets-modal-ms-subdiv",
      subs.map((s) => ({ value: s, label: s })),
      etsState.modalSubdiv,
      "All Sub-Division"
    );

    const hoas = getUniqueHoas(base, etsState.modalDiv, etsState.modalSubdiv);
    const validHoaSet = new Set(hoas);
    etsState.modalHoa = etsState.modalHoa.filter((h) => validHoaSet.has(h));
    renderMultiSelect(
      "ets-modal-ms-hoa",
      hoas.map((h) => ({ value: h, label: h })),
      etsState.modalHoa,
      "All H.O.A"
    );

    const costOpts = COST_RANGES.filter((c) => c.id !== "ALL").map((c) => ({ value: c.id, label: c.label }));
    renderMultiSelect("ets-modal-ms-cost", costOpts, etsState.modalCost, "All Amounts");
  }

  const SOUTH_SS_ID = "13W04z-fdU3RhuVJ5vQFRpK4BBSQRJWfscPqpr7Oj2Y8";
  const SHEET_GID_MAP = {
    "4702-new tanks": 630926002,
    "4702_mot": 270221191,
    "4702_a&p": 896434223,
    "sdmf": 653259021,
    "pmksy-smi-rrr": 285664095,
    "4702_paschima vahini": 827401766,
    "4711__other flood control": 1475909455,
    "4702-lis": 760222655,
    "nabard - new tank": 1645864311,
    "kmerc": 1472119270,
    "other dept funds": 502063697,
    "4702-kharland": 1055199869,
    "nabard - a&p": 1311298112,
    "nabard - lis": 1620259859,
    "atal bhujal": 1762100203,
    "nabard_mot": 2097090714,
    "nabard - other flood control": 672743696,
    "scp (checkdam)": 94881673,
    "scp (borewell)": 1307310781,
    "scp (lis)": 122503970,
    "tsp (lis)": 1756668719,
    "tsp (borewell)": 866360517,
    "tsp (checkdam)": 714855800,
    "est not submitted": 118390710
  };

  function getSheetRowUrl(row) {
    if (!row) return "";
    const key = normName(row.sheet_name).toLowerCase();
    const gid = SHEET_GID_MAP[key];
    if (gid === undefined) return "";
    const rowNo = Number(row.sheet_row) || 0;
    if (rowNo > 0) {
      return `https://docs.google.com/spreadsheets/d/${SOUTH_SS_ID}/edit#gid=${gid}&range=${rowNo}:${rowNo}`;
    }
    return `https://docs.google.com/spreadsheets/d/${SOUTH_SS_ID}/edit#gid=${gid}`;
  }

  function renderModalRows() {
    const tbody = document.getElementById("ets-modal-tbody");
    const tfoot = document.getElementById("ets-modal-tfoot");
    const exportBtn = document.getElementById("ets-modal-export-btn");
    if (!tbody || !tfoot) return;

    const wantDivs = etsState.modalDiv.length ? new Set(etsState.modalDiv.map((v) => normName(v).toLowerCase())) : null;
    const wantSubs = etsState.modalSubdiv.length ? new Set(etsState.modalSubdiv.map((v) => normName(v).toLowerCase())) : null;
    const wantHoas = etsState.modalHoa.length ? new Set(etsState.modalHoa.map((v) => normName(v).toLowerCase())) : null;
    const costIds = etsState.modalCost;

    const q = normName(etsState.modalSearch).toLowerCase();
    const visible = etsState.modalRows.filter((r) => {
      if (wantDivs && !wantDivs.has(normName(r.division_name).toLowerCase())) return false;
      if (wantSubs && !wantSubs.has(normName(r.subdivision_name).toLowerCase())) return false;
      if (wantHoas && !wantHoas.has(getHoaDropdownLabel(r).toLowerCase())) return false;
      if (!matchesCostRange(r, costIds)) return false;
      if (!q) return true;
      return (
        normName(r.division_name).toLowerCase().includes(q) ||
        normName(r.subdivision_name).toLowerCase().includes(q) ||
        normName(r.hoa).toLowerCase().includes(q) ||
        normName(r.work_name).toLowerCase().includes(q)
      );
    });

    etsState.modalFilteredRows = visible;

    const costTh = document.getElementById("ets-modal-cost-th");
    if (costTh) costTh.textContent = unitKannadaHeader(etsState.unit);

    let grandTotal = 0;
    for (let i = 0; i < visible.length; i++) {
      const n = parseCostLakhs(visible[i].est_cost);
      if (!Number.isNaN(n)) grandTotal += n;
    }

    if (exportBtn) exportBtn.disabled = visible.length === 0;

    if (!visible.length) {
      tbody.innerHTML =
        `<tr><td colspan="6" class="ets-table-empty">` +
          (q
            ? "No ETS works match your search text."
            : "No ETS works (Progress Status = ETS) found for this name under the selected filters.") +
        `</td></tr>`;
      tfoot.innerHTML =
        `<tr class="ets-grand-total-row">` +
          `<td colspan="5">Grand Total (0 ETS Works)</td>` +
          `<td class="col-cost">0.00</td>` +
        `</tr>`;
      return;
    }

    tbody.innerHTML = visible.map((r, idx) => {
      const div = normName(r.division_name) || "—";
      const subRaw = normName(r.subdivision_name);
      const sub = isValidFilterValue(subRaw) ? subRaw : "—";
      const hoa = normName(r.hoa || r.sheet_name) || "—";
      const work = normName(r.work_name) || "—";
      const sheetUrl = getSheetRowUrl(r);
      const rowNo = Number(r.sheet_row) || 0;
      const sheetTitle = rowNo > 0 ? `Open row ${rowNo} in Google Sheets (${normName(r.sheet_name)})` : `Open sheet tab (${normName(r.sheet_name)})`;
      const sheetBtn = sheetUrl
        ? ` <a class="ets-sheet-link" href="${esc(sheetUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(sheetTitle)}">SHOW EXACT WORK ROW IN SPREADSHEET ↗</a>`
        : "";
      return (
        `<tr>` +
          `<td class="col-sl">${idx + 1}</td>` +
          `<td class="col-div">${esc(div)}</td>` +
          `<td class="col-sub">${esc(sub)}</td>` +
          `<td class="col-hoa"><span class="ets-hoa-chip">${esc(hoa)}</span></td>` +
          `<td class="col-work">${esc(work)}${sheetBtn}</td>` +
          `<td class="col-cost">${fmtMoneyCell(r.est_cost, etsState.unit)}</td>` +
        `</tr>`
      );
    }).join("");

    tfoot.innerHTML =
      `<tr class="ets-grand-total-row">` +
        `<td colspan="5">Grand Total (${visible.length.toLocaleString("en-IN")} ETS Work${visible.length === 1 ? "" : "s"})</td>` +
        `<td class="col-cost">${fmtMoney(grandTotal, etsState.unit)}</td>` +
      `</tr>`;
  }

  function closeEtsModal() {
    if (!modalEl || !etsState.modalOpen) return;
    etsState.modalOpen = false;
    modalEl.classList.remove("is-open");
    modalEl.classList.add("is-closing");
    modalEl.setAttribute("aria-hidden", "true");
    document.body.style.overflow = prevBodyOverflow || "";
    const restoreEl = lastTriggerEl;
    setTimeout(() => {
      if (modalEl && !etsState.modalOpen) {
        modalEl.classList.remove("is-closing");
      }
      if (restoreEl && typeof restoreEl.focus === "function") {
        try { restoreEl.focus({ preventScroll: true }); } catch (_) {}
      }
    }, 220);
  }

  function exportModalPdf() {
    const rows = etsState.modalFilteredRows || [];
    if (!rows.length) return;
    const roleMeta = getRoleMeta(etsState.modalRoleKey);
    const costMap = getCostLabelMap();

    const pdfUnit = etsState.unit;
    const pdfSfx = unitSuffix(pdfUnit);
    const pdfCostHdr = unitKannadaHeader(pdfUnit);

    let grandTotal = 0;
    const tbodyHtml = rows.map((r, idx) => {
      const n = parseCostLakhs(r.est_cost);
      if (!Number.isNaN(n)) grandTotal += n;
      const div = normName(r.division_name) || "—";
      const subRaw = normName(r.subdivision_name);
      const sub = isValidFilterValue(subRaw) ? subRaw : "—";
      const hoa = normName(r.hoa || r.sheet_name) || "—";
      const work = normName(r.work_name) || "—";
      return (
        `<tr>` +
          `<td class="c-sl">${idx + 1}</td>` +
          `<td class="c-div">${esc(div)}</td>` +
          `<td class="c-sub">${esc(sub)}</td>` +
          `<td class="c-hoa">${esc(hoa)}</td>` +
          `<td class="c-work">${esc(work)}</td>` +
          `<td class="c-cost">${Number.isNaN(n) ? "—" : fmtMoney(n, pdfUnit)}</td>` +
        `</tr>`
      );
    }).join("");

    const generatedAt = new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const filterChips = [
      `Status: ETS Only`,
      `Division: ${etsState.vibhaga.length ? etsState.vibhaga.join(", ") : "All"}`,
      `Sub-Division: ${etsState.upvibhaga.length ? etsState.upvibhaga.join(", ") : "All"}`,
      `H.O.A.: ${etsState.hoa.length ? etsState.hoa.join(", ") : "All"}`,
      `Amount: ${etsState.costRange.length ? etsState.costRange.map((id) => costMap[id] || id).join(", ") : "All"}`
    ].map((c) => `<span class="chip">${esc(c)}</span>`).join("");

    const safeFileName = `ETS_Report_${String(etsState.modalName || "Officer").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 50)}`;

    const printDocHtml =
`<!DOCTYPE html>
<html lang="kn">
<head>
<meta charset="UTF-8" />
<title>${esc(safeFileName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800&family=Noto+Sans+Kannada:wght@400;600;700;800&display=swap" rel="stylesheet" />
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body {
    margin: 0;
    font-family: 'Noto Sans Kannada', 'Inter', 'Nirmala UI', sans-serif;
    color: #0F172A;
    font-size: 9pt;
    line-height: 1.38;
  }
  .hdr {
    background: linear-gradient(125deg, #0F172A 0%, #1E3A8A 65%, #1D4ED8 100%);
    color: #FFFFFF;
    padding: 12px 16px;
    border-radius: 8px;
    margin-bottom: 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 14px;
  }
  .eyebrow {
    font-size: 7.2pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #DBEAFE;
    margin-bottom: 2px;
  }
  h1 { margin: 0 0 3px 0; font-size: 14pt; font-weight: 800; color: #FFFFFF; }
  .role { font-size: 8.5pt; font-weight: 600; color: #E2E8F0; margin-bottom: 5px; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 7.2pt;
    font-weight: 600;
    background: rgba(255,255,255,0.16);
    border: 1px solid rgba(255,255,255,0.28);
    color: #FFFFFF;
  }
  .kpis { text-align: right; flex-shrink: 0; }
  .kpi-box {
    display: inline-block;
    margin-left: 8px;
    padding: 6px 10px;
    border-radius: 6px;
    background: rgba(255,255,255,0.14);
    border: 1px solid rgba(255,255,255,0.28);
    text-align: center;
  }
  .kpi-lbl { font-size: 6.5pt; text-transform: uppercase; letter-spacing: 0.05em; color: #DBEAFE; }
  .kpi-val { font-size: 11pt; font-weight: 800; color: #FDE68A; }
  .meta-line {
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    color: #475569;
    margin-bottom: 6px;
    font-weight: 600;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 8.2pt;
  }
  thead { display: table-header-group; }
  tfoot { display: table-row-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  th {
    background: #1E293B;
    color: #FFFFFF;
    font-weight: 700;
    padding: 7px 6px;
    border: 1px solid #0F172A;
    text-align: center;
    vertical-align: middle;
  }
  td {
    padding: 6px 6px;
    border: 1px solid #CBD5E1;
    text-align: center;
    vertical-align: middle;
    word-wrap: break-word;
  }
  tbody tr:nth-child(even) td { background: #F8FAFC; }
  .c-sl { width: 6%; }
  .c-div { width: 13%; font-weight: 600; }
  .c-sub { width: 14%; }
  .c-hoa { width: 14%; font-weight: 700; color: #1E40AF; }
  .c-work { width: 39%; }
  .c-cost { width: 14%; font-weight: 700; font-variant-numeric: tabular-nums; }
  tfoot td {
    background: #0F172A;
    color: #FFFFFF;
    font-weight: 800;
    font-size: 9pt;
    padding: 8px 6px;
    border: 1px solid #0F172A;
  }
  tfoot td.c-cost { color: #FDE68A; font-size: 9.6pt; }
</style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="eyebrow">Estimate To Be Submitted (ETS) Report</div>
      <h1>${esc(etsState.modalName)}</h1>
      <div class="role">${esc(roleMeta.label)}</div>
      <div class="chips">${filterChips}</div>
    </div>
    <div class="kpis">
      <div class="kpi-box">
        <div class="kpi-lbl">ETS Works</div>
        <div class="kpi-val">${rows.length.toLocaleString("en-IN")}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-lbl">Grand Total (₹ ${esc(pdfSfx)})</div>
        <div class="kpi-val">${fmtMoney(grandTotal, pdfUnit)}</div>
      </div>
    </div>
  </div>
  <div class="meta-line">
    <span>ETS Works Statement (${rows.length.toLocaleString("en-IN")} works)</span>
    <span>Generated: ${esc(generatedAt)} IST</span>
  </div>
  <table>
    <thead>
      <tr>
        <th class="c-sl">ಕ್ರ.ಸಂ.</th>
        <th class="c-div">ವಿಭಾಗ</th>
        <th class="c-sub">ಉಪವಿಭಾಗ</th>
        <th class="c-hoa">ಲೆಕ್ಕಶೀರ್ಷಿಕೆ</th>
        <th class="c-work">ಕಾಮಗಾರಿಯ ಹೆಸರು</th>
        <th class="c-cost">${esc(pdfCostHdr)}</th>
      </tr>
    </thead>
    <tbody>${tbodyHtml}</tbody>
    <tfoot>
      <tr>
        <td colspan="5">Grand Total (${rows.length.toLocaleString("en-IN")} ETS Work${rows.length === 1 ? "" : "s"})</td>
        <td class="c-cost">${fmtMoney(grandTotal, pdfUnit)}</td>
      </tr>
    </tfoot>
  </table>
</body>
</html>`;

    if (typeof miPrintHtmlAsPdf === "function") {
      miPrintHtmlAsPdf(printDocHtml, safeFileName, "ets-pdf-print-frame");
      return;
    }
    const w = window.open("", "_blank");
    if (w) {
      w.document.open();
      w.document.write(printDocHtml);
      w.document.close();
      setTimeout(() => {
        try { w.focus(); w.print(); } catch (_) {}
      }, 450);
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && etsState.modalOpen) {
      e.stopPropagation();
      closeEtsModal();
    }
  }, true);

  window.renderEtsReportPage = function renderEtsReportPage() {
    const container = document.getElementById("page-ets");
    if (!container) return;
    ensureShell(container);
    syncDivisionOptions();
    renderNamesSection(true);
  };
})();
