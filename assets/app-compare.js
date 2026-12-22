/* =========================================================================
   PROGRESS COMPARISON PAGE (12-08-2026 BASELINE vs LIVE)
   Stacked-Cell Delta Table • Strict Read-Only • Non-Copyable • Zero Exports
   ========================================================================= */
(function initProgressCompareModule() {
  "use strict";

  const BASELINE_URL = "assets/baseline-2026-08-12.json?v=20261222c";
  const BASELINE_DATE_LABEL = "12-08-2026";
  const CMP_STATUS_COLS = ["CP", "CF", "P", "TBS", "TP", "ETS", "OTH", "CBW", "CEF", "PBW", "CBWPM", "RRR", "BWF"];

  const CMP_STATE = {
    loading: false,
    loaded: false,
    loadError: "",
    baselineMeta: null,
    baselineBuckets: [],
    groupBy: "div_summary", // "div_summary" | "division" | "constituency" | "scptsp"
    colMode: "key",         // "key" | "financial" | "status" | "all"
    changedOnly: false,
    filtersHidden: false,
    mobViewMode: "cards",   // "cards" | "table" (phones only)
    hoaDefaultApplied: false,
    filters: {
      div: [],
      district: [],
      constituency: [],
      taluk: [],
      hoa: []
    }
  };

  let toastTimer = null;
  function showReadOnlyToast(msg) {
    let el = document.getElementById("cmp-ro-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "cmp-ro-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg || "🔒 Read-Only View — Copying & downloads are disabled.";
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  function cleanKnText(val) {
    return String(val ?? "")
      .normalize("NFC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\u0CC6\u0CD5/g, "\u0CC7")
      .replace(/\u0CBF\u0CD5/g, "\u0CC0")
      .replace(/\u0CCA\u0CD5/g, "\u0CCB")
      .replace(/\s+/g, " ")
      .trim();
  }

  function canonicalizeCompareHoa(rawHoa, sheetName) {
    const s = cleanKnText(rawHoa) || cleanKnText(sheetName);
    if (!s) return "-";
    const u = s.toUpperCase().replace(/[\s\-_()]+/g, " ").trim();
    const compact = u.replace(/\s+/g, "");
    if (compact === "NT" || compact === "NEWTANKS" || compact === "NEWTANK") return "NT";
    if (compact === "MOT") return "MOT";
    if (compact === "APB" || compact === "A&P") return "APB";
    if (compact === "LIS") return "LIS";
    if (compact === "FMP") return "FMP";
    if (compact === "PV") return "PV";
    if (u.startsWith("PMKSY")) return "PMKSY-SMI";
    if (compact === "KMERC" || compact === "K.M.E.R.C." || compact === "K.M.E.R.C") return "KMERC";
    if (compact === "SCPBOREWELL") return "SCP BOREWELL";
    if (compact === "SCPCHECKDAM") return "SCP CHECKDAM";
    if (compact === "SCPLIS") return "SCP LIS";
    if (compact === "TSPBOREWELL") return "TSP BOREWELL";
    if (compact === "TSPCHECKDAM") return "TSP CHECKDAM";
    if (compact === "TSPLIS") return "TSP LIS";
    if (compact === "NMOT" || compact === "NABARDMOT") return "NMOT";
    if (compact === "NFMP" || compact === "NABARDFMP") return "N FMP";
    if (compact === "NLIS" || compact === "NABARDLIS") return "N LIS";
    if (compact === "NNT" || compact === "NABARDNT") return "NNT";
    if (compact === "NAPB" || compact === "NABARDAPB") return "NAPB";
    if (compact.includes("KHARLAND")) return "KHARLAND";
    return s;
  }

  function isDefaultCmpHoa(hoaVal) {
    if (typeof isDefaultAwHoa === "function") return isDefaultAwHoa(hoaVal);
    return true;
  }

  function classifyCmpScpTspSlot(hoa, sheet) {
    const h = String(hoa || "").toUpperCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    const sh = String(sheet || "").toUpperCase().replace(/[-_()]+/g, " ").replace(/\s+/g, " ").trim();
    const txt = `${h} ${sh}`;
    const isScp = h.startsWith("SCP") || sh.startsWith("SCP");
    const isTsp = h.startsWith("TSP") || sh.startsWith("TSP");
    if (!isScp && !isTsp) return "";
    const prefix = isScp ? "SCP" : "TSP";
    if (txt.includes("BOREWELL") || txt.includes("BORE WELL")) return `${prefix}_BOREWELL`;
    if (txt.includes("CHECKDAM") || txt.includes("CHECK DAM")) return `${prefix}_CHECKDAM`;
    if (/\bLIS\b/.test(txt)) return `${prefix}_LIS`;
    return "";
  }

  function cmpHoaOrder(a, b) {
    if (typeof compareHoaOrder === "function") return compareHoaOrder(a, b);
    return String(a || "").localeCompare(String(b || ""));
  }

  function esc(v) {
    return typeof escapeHtml === "function"
      ? escapeHtml(v)
      : String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  async function ensureBaselineLoaded() {
    if (CMP_STATE.loaded) return true;
    if (CMP_STATE.loading) return false;
    CMP_STATE.loading = true;
    CMP_STATE.loadError = "";

    try {
      const resp = await fetch(BASELINE_URL, { cache: "force-cache" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      if (!json || !Array.isArray(json.s) || !Array.isArray(json.b)) {
        throw new Error("Invalid baseline dataset format.");
      }
      const s = json.s;
      CMP_STATE.baselineMeta = {
        date: json.date || BASELINE_DATE_LABEL,
        totalWorks: json.totalWorks || 0,
        sheetCount: json.sheetCount || 21
      };
      CMP_STATE.baselineBuckets = json.b.map((arr) => ({
        div: cleanKnText(s[arr[0]]),
        dist: cleanKnText(s[arr[1]]) || UNSPECIFIED_LABEL,
        tal: cleanKnText(s[arr[2]]) || UNSPECIFIED_LABEL,
        cons: cleanKnText(s[arr[3]]) || UNSPECIFIED_LABEL,
        hoa: canonicalizeCompareHoa(s[arr[4]], s[arr[5]]),
        sheet: s[arr[5]] || "",
        isNew: arr[6] ? 1 : 0,
        status: String(s[arr[7]] || "").toUpperCase().trim(),
        cnt: Number(arr[8]) || 0,
        est: Number(arr[9]) || 0,
        contract: Number(arr[10]) || 0,
        revised: Number(arr[11]) || 0,
        expMar26: Number(arr[12]) || 0,
        exp2627: Number(arr[13]) || 0,
        totExp: Number(arr[14]) || 0,
        pendingBill: Number(arr[15]) || 0,
        bal: Number(arr[16]) || 0
      }));
      CMP_STATE.loaded = true;
      return true;
    } catch (err) {
      CMP_STATE.loadError = String(err && err.message ? err.message : err);
      return false;
    } finally {
      CMP_STATE.loading = false;
    }
  }

  let _liveBucketsCache = { ref: null, buckets: [] };
  function getLiveCanonicalBuckets() {
    const master = (typeof STATE !== "undefined" && Array.isArray(STATE.masterRows)) ? STATE.masterRows : [];
    if (_liveBucketsCache.ref === master) return _liveBucketsCache.buckets;

    const collapsed = (typeof collapsePackageRows === "function") ? collapsePackageRows(master) : master;
    const buckets = [];
    for (let i = 0; i < collapsed.length; i++) {
      const r = collapsed[i];
      if (!r) continue;
      const div = cleanKnText(r.division_name);
      if (!div || div.length <= 2) continue;
      buckets.push({
        div,
        dist: cleanKnText(r.district_name) || UNSPECIFIED_LABEL,
        tal: cleanKnText(r.taluk_name) || UNSPECIFIED_LABEL,
        cons: cleanKnText(r.constituency_name) || UNSPECIFIED_LABEL,
        hoa: canonicalizeCompareHoa(r.hoa, r.sheet_name),
        sheet: r.sheet_name || "",
        isNew: r.is_new_work ? 1 : 0,
        status: String(r.status_raw || "").toUpperCase().trim(),
        cnt: 1,
        est: parseFloat(r.est_cost) || 0,
        contract: Number(r.contract_amt) || 0,
        revised: Number(r.revised_est) || 0,
        expMar26: Number(r.exp_mar26) || 0,
        exp2627: Number(r.exp_2627) || 0,
        totExp: Number(r.total_exp) || 0,
        pendingBill: Number(r.pending_bill) || 0,
        bal: Number(r.bal_to_complete) || 0
      });
    }
    _liveBucketsCache = { ref: master, buckets };
    return buckets;
  }

  function makeEmptyAgg() {
    const status = {};
    for (let i = 0; i < CMP_STATUS_COLS.length; i++) status[CMP_STATUS_COLS[i]] = 0;
    return {
      cont_cnt: 0, cont_est: 0,
      new_cnt: 0, new_est: 0,
      tot_cnt: 0, tot_est: 0,
      contract_amt: 0, revised_est: 0,
      exp_mar26: 0, exp_2627: 0, total_exp: 0,
      pending_bill: 0, bal_to_complete: 0,
      status
    };
  }

  function addBucketToAgg(agg, b) {
    const c = b.cnt || 0;
    if (b.isNew) {
      agg.new_cnt += c;
      agg.new_est += b.est;
    } else {
      agg.cont_cnt += c;
      agg.cont_est += b.est;
    }
    agg.tot_cnt += c;
    agg.tot_est += b.est;
    agg.contract_amt += b.contract;
    agg.revised_est += b.revised;
    agg.exp_mar26 += b.expMar26;
    agg.exp_2627 += b.exp2627;
    agg.total_exp += b.totExp;
    agg.pending_bill += b.pendingBill;
    agg.bal_to_complete += b.bal;
    if (agg.status[b.status] !== undefined) {
      agg.status[b.status] += c;
    }
  }

  function getAggMetricVal(agg, colId) {
    if (!agg) return 0;
    if (colId === "comp_cnt") return (agg.status.CP || 0) + (agg.status.CF || 0);
    if (colId === "other_st") {
      return (agg.status.TBS || 0) + (agg.status.TP || 0) + (agg.status.OTH || 0) +
        (agg.status.CBW || 0) + (agg.status.CEF || 0) + (agg.status.PBW || 0) +
        (agg.status.CBWPM || 0) + (agg.status.RRR || 0) + (agg.status.BWF || 0);
    }
    if (colId.startsWith("st_")) {
      return agg.status[colId.slice(3)] || 0;
    }
    return Number(agg[colId]) || 0;
  }

  // Column catalogue (Polarity: "good_up" = higher is green, "good_down" = lower is green, "neutral" = blue/slate)
  const CMP_METRIC_DEFS = {
    cont_cnt:        { label: "ಮುಂದುವರೆದ ಸಂಖ್ಯೆ",        sub: "Spillover",        type: "int", pol: "neutral" },
    cont_est:        { label: "ಮುಂದುವರೆದ ಅಂದಾಜು",        sub: "Spillover ₹ L",    type: "amt", pol: "neutral" },
    new_cnt:         { label: "ಹೊಸ ಸಂಖ್ಯೆ",              sub: "New Works",        type: "int", pol: "neutral" },
    new_est:         { label: "ಹೊಸ ಅಂದಾಜು",              sub: "New ₹ L",          type: "amt", pol: "neutral" },
    tot_cnt:         { label: "ಒಟ್ಟು ಕಾಮಗಾರಿಗಳು",         sub: "Total Works",      type: "int", pol: "neutral" },
    tot_est:         { label: "ಒಟ್ಟು ಅಂದಾಜು ಮೊತ್ತ",       sub: "Est. Cost ₹ L",    type: "amt", pol: "neutral" },
    contract_amt:    { label: "ಗುತ್ತಿಗೆ ಮೊತ್ತ",           sub: "Contract ₹ L",     type: "amt", pol: "neutral" },
    revised_est:     { label: "ಪರಿಷ್ಕೃತ ಅಂದಾಜು",         sub: "Revised ₹ L",      type: "amt", pol: "neutral" },
    exp_mar26:       { label: "ಮಾರ್ಚ್ 2026 ವೆಚ್ಚ",       sub: "Up to Mar-26 ₹ L", type: "amt", pol: "good_up" },
    exp_2627:        { label: "2026-27ನೇ ಸಾಲಿನ ವೆಚ್ಚ",    sub: "2026-27 Exp ₹ L",  type: "amt", pol: "good_up" },
    total_exp:       { label: "ಒಟ್ಟಾರೆ ವೆಚ್ಚ",            sub: "Total Exp ₹ L",    type: "amt", pol: "good_up" },
    pending_bill:    { label: "ಬಾಕಿ ಬಿಲ್ ಮೊತ್ತ",         sub: "Pending Bill ₹ L", type: "amt", pol: "good_down" },
    bal_to_complete: { label: "ಪೂರ್ಣಗೊಳಿಸಲು ಬಾಕಿ",        sub: "Bal. Needed ₹ L",  type: "amt", pol: "good_down" },
    comp_cnt:        { label: "ಪೂರ್ಣ (CP+CF)",            sub: "Completed",        type: "int", pol: "good_up" },
    other_st:        { label: "ಇತರೆ ಹಂತಗಳು",              sub: "Other Status",     type: "int", pol: "neutral" },
    st_CP:           { label: "CP",    sub: "Comp. Phys", type: "int", pol: "good_up" },
    st_CF:           { label: "CF",    sub: "Comp. Fin",  type: "int", pol: "good_up" },
    st_P:            { label: "P",     sub: "Progress",   type: "int", pol: "good_down" },
    st_TBS:          { label: "TBS",   sub: "To Be St.",  type: "int", pol: "good_down" },
    st_TP:           { label: "TP",    sub: "Tender",     type: "int", pol: "good_down" },
    st_ETS:          { label: "ETS",   sub: "Est. Sanc.", type: "int", pol: "good_down" },
    st_OTH:          { label: "OTH",   sub: "Others",     type: "int", pol: "neutral" },
    st_CBW:          { label: "CBW",   sub: "Borewell",   type: "int", pol: "neutral" },
    st_CEF:          { label: "CEF",   sub: "Electrif.",  type: "int", pol: "neutral" },
    st_PBW:          { label: "PBW",   sub: "Pend. BW",   type: "int", pol: "good_down" },
    st_CBWPM:        { label: "CBWPM", sub: "Pump/Mot.",  type: "int", pol: "neutral" },
    st_RRR:          { label: "RRR",   sub: "RR Recd.",   type: "int", pol: "good_up" },
    st_BWF:          { label: "BWF",   sub: "BW Failed",  type: "int", pol: "neutral" }
  };

  function getActiveMetricIds() {
    if (CMP_STATE.colMode === "financial") {
      return ["cont_cnt", "cont_est", "new_cnt", "new_est", "tot_cnt", "tot_est", "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp", "pending_bill", "bal_to_complete"];
    }
    if (CMP_STATE.colMode === "status") {
      return ["tot_cnt", ...CMP_STATUS_COLS.map((c) => `st_${c}`)];
    }
    if (CMP_STATE.colMode === "all") {
      return [
        "cont_cnt", "cont_est", "new_cnt", "new_est", "tot_cnt", "tot_est",
        "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp",
        "pending_bill", "bal_to_complete",
        ...CMP_STATUS_COLS.map((c) => `st_${c}`)
      ];
    }
    // "key" — balanced executive set (fits wide screen cleanly!)
    return [
      "tot_cnt", "tot_est", "exp_2627", "total_exp", "pending_bill", "bal_to_complete",
      "st_CP", "st_CF", "st_P", "st_ETS", "other_st"
    ];
  }

  function fmtInt(n) {
    return Math.round(Number(n) || 0).toLocaleString("en-IN");
  }

  function fmtAmt(n) {
    return Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDeltaCellHtml(liveVal, baseVal, def) {
    const isAmt = def.type === "amt";
    const eps = isAmt ? 0.005 : 0.5;
    const diff = liveVal - baseVal;
    const fmt = isAmt ? fmtAmt : fmtInt;

    if (Math.abs(diff) < eps) {
      return `<div class="cmp-cell-same"><span class="cmp-val-muted">${fmt(liveVal)}</span><span class="cmp-eq-dot" title="No change since ${BASELINE_DATE_LABEL}">=</span></div>`;
    }

    const isUp = diff > 0;
    const arrow = isUp ? "▲" : "▼";
    const sign = isUp ? "+" : "-";
    let cls = "info";
    if (def.pol === "good_up") cls = isUp ? "good" : "bad";
    else if (def.pol === "good_down") cls = isUp ? "bad" : "good";
    else cls = isUp ? "info-up" : "info-dn";

    return `
      <div class="cmp-cell-stack">
        <div class="cmp-val-live">${fmt(liveVal)}</div>
        <div class="cmp-delta-pill ${cls}">${arrow} ${sign}${fmt(Math.abs(diff))}</div>
        <div class="cmp-val-base">${BASELINE_DATE_LABEL.slice(0, 5)}: ${fmt(baseVal)}</div>
      </div>
    `;
  }

  function hasRowChanged(rowObj, metricIds) {
    if (!rowObj || rowObj.rowType === "divider" || rowObj.rowType === "scptsp-head") return true;
    for (let i = 0; i < metricIds.length; i++) {
      const id = metricIds[i];
      const def = CMP_METRIC_DEFS[id];
      const eps = def.type === "amt" ? 0.005 : 0.5;
      if (Math.abs(getAggMetricVal(rowObj.live, id) - getAggMetricVal(rowObj.base, id)) >= eps) {
        return true;
      }
    }
    return false;
  }

  // Dedicated multiselect widget (mirrors app-core.js syncMultiSelect cleanly for CMP_STATE)
  function syncCmpMultiSelect(nativeSelect, rawOptions, stateKey, extraConfig) {
    if (!nativeSelect) return;
    let wrapper = nativeSelect.parentElement;
    if (!wrapper) return;

    const normalizedOpts = rawOptions
      .filter((o) => o && o !== ALL_OPTION)
      .map((o) => (typeof o === "string" ? { value: o, label: o } : o));

    const validSet = new Set(normalizedOpts.map((o) => o.value));
    if (!Array.isArray(CMP_STATE.filters[stateKey])) CMP_STATE.filters[stateKey] = [];
    CMP_STATE.filters[stateKey] = CMP_STATE.filters[stateKey].filter((v) => validSet.has(v));

    if (!wrapper.classList.contains("custom-select-container")) {
      const newWrap = document.createElement("div");
      newWrap.className = "custom-select-container";
      wrapper.insertBefore(newWrap, nativeSelect);
      newWrap.appendChild(nativeSelect);
      wrapper = newWrap;

      const trigger = document.createElement("div");
      trigger.className = "custom-select-trigger";
      wrapper.appendChild(trigger);

      const optionsContainer = document.createElement("div");
      optionsContainer.className = "custom-select-options";
      wrapper.appendChild(optionsContainer);

      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = optionsContainer.classList.contains("open");
        document.querySelectorAll(".custom-select-options.open").forEach((el) => {
          el.classList.remove("open");
          if (el.previousElementSibling) el.previousElementSibling.classList.remove("open");
          el.closest(".filter-card")?.classList.remove("dropdown-active");
        });
        if (!isOpen) {
          optionsContainer.classList.add("open");
          trigger.classList.add("open");
          wrapper.closest(".filter-card")?.classList.add("dropdown-active");
        }
      });
    }

    const trigger = wrapper.querySelector(".custom-select-trigger");
    const optionsContainer = wrapper.querySelector(".custom-select-options");
    if (!trigger || !optionsContainer) return;

    const prevScroll = optionsContainer.scrollTop;
    const selectedSet = new Set(CMP_STATE.filters[stateKey]);
    const valToLabel = new Map(normalizedOpts.map((o) => [o.value, o.label]));

    const refreshLabel = () => {
      if (!selectedSet.size) trigger.textContent = "ALL";
      else if (selectedSet.size === 1) {
        const only = Array.from(selectedSet)[0];
        trigger.textContent = valToLabel.get(only) || only;
      } else {
        trigger.textContent = `${selectedSet.size} ${(extraConfig && extraConfig.pluralLabel) || "Selected"}`;
      }
    };

    refreshLabel();
    optionsContainer.innerHTML = "";

    const allDiv = document.createElement("div");
    const isAll = selectedSet.size === 0;
    allDiv.className = "custom-option multi-opt" + (isAll ? " checked-row" : "");
    allDiv.innerHTML = `<input type="checkbox" ${isAll ? "checked" : ""} /><span>ALL</span>`;
    allDiv.addEventListener("click", (e) => {
      e.stopPropagation();
      CMP_STATE.filters[stateKey] = [];
      optionsContainer.classList.remove("open");
      trigger.classList.remove("open");
      wrapper.closest(".filter-card")?.classList.remove("dropdown-active");
      renderProgressComparePage();
    });
    optionsContainer.appendChild(allDiv);

    if (extraConfig && typeof extraConfig.onResetDefaults === "function") {
      const defDiv = document.createElement("div");
      defDiv.className = "custom-option";
      defDiv.style.cssText = "background:#DBEAFE;color:#1E40AF;font-size:0.74rem;text-align:center;";
      defDiv.textContent = "↺ Reset to Default 17 H.O.A.";
      defDiv.addEventListener("click", (e) => {
        e.stopPropagation();
        extraConfig.onResetDefaults();
      });
      optionsContainer.appendChild(defDiv);
    }

    normalizedOpts.forEach(({ value, label }) => {
      const checked = selectedSet.has(value);
      const optDiv = document.createElement("div");
      optDiv.className = "custom-option multi-opt" + (checked ? " checked-row" : "");
      optDiv.innerHTML = `<input type="checkbox" ${checked ? "checked" : ""} /><span>${esc(label)}</span>`;
      optDiv.addEventListener("click", (e) => {
        e.stopPropagation();
        if (selectedSet.has(value)) selectedSet.delete(value);
        else selectedSet.add(value);
        CMP_STATE.filters[stateKey] = Array.from(selectedSet);
        refreshLabel();
        const cb = optDiv.querySelector('input[type="checkbox"]');
        if (cb) cb.checked = selectedSet.has(value);
        optDiv.classList.toggle("checked-row", selectedSet.has(value));
        const allCb = allDiv.querySelector('input[type="checkbox"]');
        const nowAll = selectedSet.size === 0;
        if (allCb) allCb.checked = nowAll;
        allDiv.classList.toggle("checked-row", nowAll);
        renderProgressComparePage();
      });
      optionsContainer.appendChild(optDiv);
    });

    optionsContainer.scrollTop = prevScroll;
  }

  function buildDistinctSorted(poolA, poolB, key, sortFn) {
    const set = new Set();
    let hasUnspec = false;
    const scan = (arr) => {
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i][key];
        if (!v || v === "-") continue;
        if (v === UNSPECIFIED_LABEL) hasUnspec = true;
        else set.add(v);
      }
    };
    scan(poolA);
    scan(poolB);
    const sorted = Array.from(set).sort(sortFn || ((a, b) => a.localeCompare(b)));
    if (hasUnspec) sorted.push(UNSPECIFIED_LABEL);
    return sorted;
  }

  function filterBuckets(buckets, f) {
    return buckets.filter((b) => {
      if (f.div.length && !f.div.includes(b.div)) return false;
      if (f.district.length && !f.district.includes(b.dist)) return false;
      if (f.constituency.length && !f.constituency.includes(b.cons)) return false;
      if (f.taluk.length && !f.taluk.includes(b.tal)) return false;
      if (f.hoa.length && !f.hoa.includes(b.hoa)) return false;
      return true;
    });
  }

  function buildComparisonRows(baseRows, liveRows, f) {
    const mode = CMP_STATE.groupBy;
    const tableRows = [];

    const allDivs = Array.from(new Set([...baseRows.map((r) => r.div), ...liveRows.map((r) => r.div)]))
      .filter((d) => d && d !== "-")
      .sort((a, b) => a.localeCompare(b));

    const zoneBase = makeEmptyAgg();
    const zoneLive = makeEmptyAgg();
    baseRows.forEach((b) => addBucketToAgg(zoneBase, b));
    liveRows.forEach((b) => addBucketToAgg(zoneLive, b));

    // MODE 1: DIVISION SUMMARY (1 crisp row per division + South Zone Total)
    if (mode === "div_summary") {
      const divBaseMap = new Map();
      const divLiveMap = new Map();
      allDivs.forEach((d) => { divBaseMap.set(d, makeEmptyAgg()); divLiveMap.set(d, makeEmptyAgg()); });
      baseRows.forEach((b) => { if (divBaseMap.has(b.div)) addBucketToAgg(divBaseMap.get(b.div), b); });
      liveRows.forEach((b) => { if (divLiveMap.has(b.div)) addBucketToAgg(divLiveMap.get(b.div), b); });

      allDivs.forEach((d, idx) => {
        tableRows.push({
          rowType: "data",
          slNo: idx + 1,
          divLabel: d,
          constLabel: "-",
          hoaLabel: "ಎಲ್ಲಾ ಲೆಕ್ಕಶೀರ್ಷಿಕೆ",
          typeLabel: "",
          base: divBaseMap.get(d),
          live: divLiveMap.get(d)
        });
      });

      if (allDivs.length > 0) {
        tableRows.push({
          rowType: "zone-total",
          slNo: "",
          divLabel: "ದಕ್ಷಿಣ ವಲಯ ಒಟ್ಟು",
          constLabel: "-",
          hoaLabel: "South Zone Total",
          typeLabel: "",
          base: zoneBase,
          live: zoneLive
        });
      }
      return { tableRows, zoneBase, zoneLive, divCount: allDivs.length };
    }

    // MODE 4: SCP - TSP ABSTRACT (6 slots)
    if (mode === "scptsp") {
      const SCP_SLOTS = [
        { key: "SCP_BOREWELL", letter: "a", knLabel: "ಬೋರ್‌ವೆಲ್" },
        { key: "SCP_CHECKDAM", letter: "b", knLabel: "ಚೆಕ್‌ಡ್ಯಾಂ" },
        { key: "SCP_LIS",      letter: "c", knLabel: "ಏತ ನೀರಾವರಿ" }
      ];
      const TSP_SLOTS = [
        { key: "TSP_BOREWELL", letter: "a", knLabel: "ಬೋರ್‌ವೆಲ್" },
        { key: "TSP_CHECKDAM", letter: "b", knLabel: "ಚೆಕ್‌ಡ್ಯಾಂ" },
        { key: "TSP_LIS",      letter: "c", knLabel: "ಏತ ನೀರಾವರಿ" }
      ];

      const allowed = new Set();
      if (!f.hoa.length) {
        [...SCP_SLOTS, ...TSP_SLOTS].forEach((s) => allowed.add(s.key));
      } else {
        f.hoa.forEach((h) => {
          const k = classifyCmpScpTspSlot(h, "");
          if (k) allowed.add(k);
        });
      }
      const scpActive = SCP_SLOTS.filter((s) => allowed.has(s.key));
      const tspActive = TSP_SLOTS.filter((s) => allowed.has(s.key));

      const bScpTsp = baseRows.filter((r) => allowed.has(classifyCmpScpTspSlot(r.hoa, r.sheet)));
      const lScpTsp = liveRows.filter((r) => allowed.has(classifyCmpScpTspSlot(r.hoa, r.sheet)));

      const zB = makeEmptyAgg();
      const zL = makeEmptyAgg();
      bScpTsp.forEach((r) => addBucketToAgg(zB, r));
      lScpTsp.forEach((r) => addBucketToAgg(zL, r));

      const activeDivs = Array.from(new Set([...bScpTsp.map((r) => r.div), ...lScpTsp.map((r) => r.div)]))
        .sort((a, b) => a.localeCompare(b));

      const appendSec = (bPool, lPool, divLabel, isZone) => {
        const bSlots = new Map();
        const lSlots = new Map();
        [...scpActive, ...tspActive].forEach((s) => { bSlots.set(s.key, makeEmptyAgg()); lSlots.set(s.key, makeEmptyAgg()); });
        const bScpSub = makeEmptyAgg(), lScpSub = makeEmptyAgg();
        const bTspSub = makeEmptyAgg(), lTspSub = makeEmptyAgg();
        const bTot = makeEmptyAgg(), lTot = makeEmptyAgg();

        bPool.forEach((r) => {
          const k = classifyCmpScpTspSlot(r.hoa, r.sheet);
          if (!bSlots.has(k)) return;
          addBucketToAgg(bSlots.get(k), r);
          addBucketToAgg(k.startsWith("SCP_") ? bScpSub : bTspSub, r);
          addBucketToAgg(bTot, r);
        });
        lPool.forEach((r) => {
          const k = classifyCmpScpTspSlot(r.hoa, r.sheet);
          if (!lSlots.has(k)) return;
          addBucketToAgg(lSlots.get(k), r);
          addBucketToAgg(k.startsWith("SCP_") ? lScpSub : lTspSub, r);
          addBucketToAgg(lTot, r);
        });

        let grpSl = 1;
        if (scpActive.length) {
          tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", hoaLabel: "", typeLabel: "4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ (SCP)" });
          scpActive.forEach((slot) => {
            tableRows.push({
              rowType: "data", slNo: slot.letter, divLabel, hoaLabel: "ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ", typeLabel: slot.knLabel,
              base: bSlots.get(slot.key), live: lSlots.get(slot.key)
            });
          });
          tableRows.push({
            rowType: "scptsp-sub", slNo: "", divLabel: "", hoaLabel: "", typeLabel: "ಒಟ್ಟಾರೆ (ವಿ.ಘ.ಯೋ)",
            base: bScpSub, live: lScpSub
          });
        }
        if (tspActive.length) {
          tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", hoaLabel: "", typeLabel: "4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ (TSP)" });
          tspActive.forEach((slot) => {
            tableRows.push({
              rowType: "data", slNo: slot.letter, divLabel, hoaLabel: "ಗಿರಿಜನ ಉಪಯೋಜನೆ", typeLabel: slot.knLabel,
              base: bSlots.get(slot.key), live: lSlots.get(slot.key)
            });
          });
          tableRows.push({
            rowType: "scptsp-sub", slNo: "", divLabel: "", hoaLabel: "", typeLabel: "ಒಟ್ಟಾರೆ (ಗಿ.ಉ.ಯೋ)",
            base: bTspSub, live: lTspSub
          });
        }
        tableRows.push({
          rowType: isZone ? "zone-total" : "div-total",
          slNo: "", divLabel: isZone ? "" : divLabel, hoaLabel: "",
          typeLabel: isZone ? "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು" : `${divLabel} ಒಟ್ಟು`,
          base: bTot, live: lTot
        });
      };

      if (f.div.length !== 1 && (bScpTsp.length || lScpTsp.length)) {
        tableRows.push({ rowType: "divider", label: "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ವಲಯ (South Zone Summary)" });
        appendSec(bScpTsp, lScpTsp, "ದಕ್ಷಿಣ ವಲಯ", true);
        tableRows.push({ rowType: "divider", label: "ವಿಭಾಗವಾರು (Division Wise)" });
      }
      activeDivs.forEach((d) => {
        appendSec(bScpTsp.filter((r) => r.div === d), lScpTsp.filter((r) => r.div === d), d, false);
      });

      return { tableRows, zoneBase: zB, zoneLive: zL, divCount: activeDivs.length };
    }

    // MODE 2 (division = Division x HOA) & MODE 3 (constituency = Mathakshethra Wise)
    const isConst = mode === "constituency";

    // Zone-Wise HOA Summary at top (when ALL or multiple divisions selected)
    if (f.div.length !== 1 && (baseRows.length || liveRows.length)) {
      const zHoas = Array.from(new Set([...baseRows.map((r) => r.hoa), ...liveRows.map((r) => r.hoa)])).sort(cmpHoaOrder);
      const zBMap = new Map(), zLMap = new Map();
      zHoas.forEach((h) => { zBMap.set(h, makeEmptyAgg()); zLMap.set(h, makeEmptyAgg()); });
      baseRows.forEach((r) => addBucketToAgg(zBMap.get(r.hoa), r));
      liveRows.forEach((r) => addBucketToAgg(zLMap.get(r.hoa), r));

      zHoas.forEach((h, idx) => {
        tableRows.push({
          rowType: "data", slNo: idx + 1, divLabel: "ದಕ್ಷಿಣ ವಲಯ", constLabel: "ಎಲ್ಲಾ", hoaLabel: h, typeLabel: "",
          base: zBMap.get(h), live: zLMap.get(h)
        });
      });
      tableRows.push({
        rowType: "zone-total", slNo: "", divLabel: "ದಕ್ಷಿಣ ವಲಯ", constLabel: "-", hoaLabel: "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು", typeLabel: "",
        base: zoneBase, live: zoneLive
      });
      tableRows.push({ rowType: "divider", label: isConst ? "ವಿಭಾಗ ಮತ್ತು ಮತಕ್ಷೇತ್ರವಾರು" : "ವಿಭಾಗವಾರು (Division × H.O.A.)" });
    }

    // Per-division sections
    allDivs.forEach((divName) => {
      const dBase = baseRows.filter((r) => r.div === divName);
      const dLive = liveRows.filter((r) => r.div === divName);
      const dTotB = makeEmptyAgg(), dTotL = makeEmptyAgg();
      dBase.forEach((r) => addBucketToAgg(dTotB, r));
      dLive.forEach((r) => addBucketToAgg(dTotL, r));

      if (!isConst) {
        const dHoas = Array.from(new Set([...dBase.map((r) => r.hoa), ...dLive.map((r) => r.hoa)])).sort(cmpHoaOrder);
        const bMap = new Map(), lMap = new Map();
        dHoas.forEach((h) => { bMap.set(h, makeEmptyAgg()); lMap.set(h, makeEmptyAgg()); });
        dBase.forEach((r) => addBucketToAgg(bMap.get(r.hoa), r));
        dLive.forEach((r) => addBucketToAgg(lMap.get(r.hoa), r));
        dHoas.forEach((h, idx) => {
          tableRows.push({
            rowType: "data", slNo: idx + 1, divLabel: divName, constLabel: "-", hoaLabel: h, typeLabel: "",
            base: bMap.get(h), live: lMap.get(h)
          });
        });
      } else {
        const cleanC = (v) => (!v || v === UNSPECIFIED_LABEL) ? "-" : v;
        const cList = Array.from(new Set([...dBase.map((r) => cleanC(r.cons)), ...dLive.map((r) => cleanC(r.cons))]))
          .sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b)));
        let sl = 1;
        cList.forEach((cName) => {
          const cb = dBase.filter((r) => cleanC(r.cons) === cName);
          const cl = dLive.filter((r) => cleanC(r.cons) === cName);
          const hoas = Array.from(new Set([...cb.map((r) => r.hoa), ...cl.map((r) => r.hoa)])).sort(cmpHoaOrder);
          const bMap = new Map(), lMap = new Map();
          hoas.forEach((h) => { bMap.set(h, makeEmptyAgg()); lMap.set(h, makeEmptyAgg()); });
          cb.forEach((r) => addBucketToAgg(bMap.get(r.hoa), r));
          cl.forEach((r) => addBucketToAgg(lMap.get(r.hoa), r));
          hoas.forEach((h) => {
            tableRows.push({
              rowType: "data", slNo: sl++, divLabel: divName, constLabel: cName, hoaLabel: h, typeLabel: "",
              base: bMap.get(h), live: lMap.get(h)
            });
          });
        });
      }

      tableRows.push({
        rowType: "div-total", slNo: "", divLabel: divName, constLabel: "-", hoaLabel: `${divName} ಒಟ್ಟು`, typeLabel: "",
        base: dTotB, live: dTotL
      });
    });

    return { tableRows, zoneBase, zoneLive, divCount: allDivs.length };
  }

  function renderKpiStrip(zoneBase, zoneLive) {
    const kpiEl = document.getElementById("p3-cmp-kpi-grid");
    if (!kpiEl) return;

    const cards = [
      { title: "Total Works", id: "tot_cnt", cls: "kpi-sky", unit: "" },
      { title: "Total Est. Cost", id: "tot_est", cls: "kpi-lavender", unit: "₹ ", sfx: " L" },
      { title: "2026-27 Expenditure", id: "exp_2627", cls: "kpi-teal", unit: "₹ ", sfx: " L" },
      { title: "Total Expenditure", id: "total_exp", cls: "kpi-sage", unit: "₹ ", sfx: " L" },
      { title: "Balance to Complete", id: "bal_to_complete", cls: "kpi-amber", unit: "₹ ", sfx: " L" },
      { title: "Completed (CP + CF)", id: "comp_cnt", cls: "kpi-pink", unit: "" }
    ];

    kpiEl.innerHTML = cards.map((c) => {
      const def = CMP_METRIC_DEFS[c.id];
      const isAmt = def.type === "amt";
      const fmt = isAmt ? fmtAmt : fmtInt;
      const lv = getAggMetricVal(zoneLive, c.id);
      const bv = getAggMetricVal(zoneBase, c.id);
      const diff = lv - bv;
      const eps = isAmt ? 0.005 : 0.5;
      const pct = Math.abs(bv) > 0.005 ? ((diff / bv) * 100) : null;

      let pillHtml = `<span class="cmp-kpi-pill neutral">No Change</span>`;
      if (Math.abs(diff) >= eps) {
        const isUp = diff > 0;
        const arrow = isUp ? "▲" : "▼";
        const sign = isUp ? "+" : "-";
        let pCls = isUp ? "info-up" : "info-dn";
        if (def.pol === "good_up") pCls = isUp ? "good" : "bad";
        else if (def.pol === "good_down") pCls = isUp ? "bad" : "good";
        const pctTxt = pct !== null && isFinite(pct) ? ` (${sign}${Math.abs(pct).toFixed(1)}%)` : "";
        pillHtml = `<span class="cmp-kpi-pill ${pCls}">${arrow} ${sign}${c.unit || ""}${fmt(Math.abs(diff))}${c.sfx || ""}${pctTxt}</span>`;
      }

      return `
        <div class="kpi-card ${c.cls} cmp-kpi-card">
          <div class="kpi-label">${esc(c.title)}</div>
          <div class="kpi-val cmp-kpi-val">${c.unit || ""}${fmt(lv)}${c.sfx || ""}</div>
          <div class="cmp-kpi-delta-row">${pillHtml}</div>
          <div class="cmp-kpi-base-row">12-08-2026: <b>${c.unit || ""}${fmt(bv)}${c.sfx || ""}</b></div>
        </div>
      `;
    }).join("");
  }

  function renderMobileCardsHtml(rows, metricIds) {
    const mobileMetrics = [
      "tot_cnt", "tot_est", "exp_2627", "total_exp",
      "pending_bill", "bal_to_complete", "comp_cnt", "st_P"
    ];

    return `<div class="cmp-mob-cards">${rows.map((r) => {
      if (r.rowType === "divider") {
        return `<div class="cmp-mob-divider">${esc(r.label)}</div>`;
      }
      if (r.rowType === "scptsp-head") {
        return `<div class="cmp-mob-scptsp-head">${esc(r.slNo)}. ${esc(r.typeLabel)}</div>`;
      }
      const cardCls = r.rowType === "zone-total" ? "is-zone-total"
        : (r.rowType === "div-total" ? "is-div-total"
        : (r.rowType === "scptsp-sub" ? "is-scptsp-sub" : ""));

      const titleMain = CMP_STATE.groupBy === "div_summary"
        ? r.divLabel
        : (CMP_STATE.groupBy === "scptsp"
          ? `${r.divLabel ? r.divLabel + " — " : ""}${r.typeLabel}`
          : `${r.divLabel}${r.constLabel && r.constLabel !== "-" && r.constLabel !== "ಎಲ್ಲಾ" ? " • " + r.constLabel : ""}`);

      const subLine = CMP_STATE.groupBy === "div_summary"
        ? (r.rowType === "zone-total" ? "All Filtered Divisions" : "All Filtered H.O.A.")
        : (CMP_STATE.groupBy === "scptsp" ? (r.hoaLabel || "") : r.hoaLabel);

      const gridHtml = mobileMetrics.map((mId) => {
        const def = CMP_METRIC_DEFS[mId];
        const lv = getAggMetricVal(r.live, mId);
        const bv = getAggMetricVal(r.base, mId);
        return `
          <div class="cmp-mob-metric">
            <div class="cmp-mob-m-lbl">${esc(def.sub || def.label)}</div>
            ${formatDeltaCellHtml(lv, bv, def)}
          </div>
        `;
      }).join("");

      return `
        <div class="cmp-mob-card ${cardCls}">
          <div class="cmp-mob-card-head">
            <div>
              <div class="cmp-mob-title">${r.slNo !== "" ? `<span class="cmp-mob-sl">#${esc(r.slNo)}</span> ` : ""}${esc(titleMain)}</div>
              ${subLine ? `<div class="cmp-mob-sub">${esc(subLine)}</div>` : ""}
            </div>
          </div>
          <div class="cmp-mob-grid">${gridHtml}</div>
        </div>
      `;
    }).join("")}</div>`;
  }

  function renderDesktopTableHtml(rows, metricIds) {
    const mode = CMP_STATE.groupBy;
    const isDivSummary = mode === "div_summary";
    const isConst = mode === "constituency";
    const isScpTsp = mode === "scptsp";

    // Fixed identity columns
    const idCols = [{ key: "sl", label: "ಕ್ರ.ಸಂ", sub: "Sl.", cls: "cmp-col-sl cmp-sticky-1" }];
    if (isDivSummary) {
      idCols.push({ key: "div", label: "ವಲಯ / ವಿಭಾಗ", sub: "Division", cls: "cmp-col-div cmp-sticky-2" });
    } else if (isScpTsp) {
      idCols.push({ key: "div", label: "ವಲಯ / ವಿಭಾಗ", sub: "Division", cls: "cmp-col-div cmp-sticky-2" });
      idCols.push({ key: "type", label: "ಬೋರ್‌ವೆಲ್ / ಚೆಕ್‌ಡ್ಯಾಂ / ಏತ ನೀರಾವರಿ", sub: "Scheme Type", cls: "cmp-col-hoa cmp-sticky-3" });
    } else {
      idCols.push({ key: "div", label: "ವಲಯ / ವಿಭಾಗ", sub: "Division", cls: "cmp-col-div cmp-sticky-2" });
      if (isConst) {
        idCols.push({ key: "const", label: "ಮತಕ್ಷೇತ್ರ", sub: "Constituency", cls: "cmp-col-const" });
      }
      idCols.push({ key: "hoa", label: "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ", sub: "H.O.A.", cls: "cmp-col-hoa" });
    }

    const totalCols = idCols.length + metricIds.length;
    const unitRow = `<tr class="aw-unit-row cmp-unit-row"><th colspan="${totalCols}">(ಮೊತ್ತ: ರೂ. ಲಕ್ಷಗಳಲ್ಲಿ &nbsp;|&nbsp; Top: Live &nbsp;•&nbsp; Pill: Change vs 12-08-2026 &nbsp;•&nbsp; Bottom: 12-08-2026)</th></tr>`;

    const hdrRow = `<tr>${idCols.map((c) => `
      <th class="${c.cls}">
        <div>${esc(c.label)}</div>
        <div class="cmp-th-sub">${esc(c.sub)}</div>
      </th>
    `).join("")}${metricIds.map((mId) => {
      const def = CMP_METRIC_DEFS[mId];
      const stCls = mId.startsWith("st_") ? "cmp-col-stat" : "cmp-col-num";
      return `
        <th class="${stCls}">
          <div>${esc(def.label)}</div>
          <div class="cmp-th-sub">${esc(def.sub)}</div>
        </th>
      `;
    }).join("")}</tr>`;

    const numRow = `<tr class="aw-colnum-row">${Array.from({ length: totalCols }, (_, i) => `<th>${i + 1}</th>`).join("")}</tr>`;

    const bodyHtml = rows.map((r) => {
      if (r.rowType === "divider") {
        return `<tr class="aw-section-divider"><td colspan="${totalCols}">${esc(r.label)}</td></tr>`;
      }
      if (r.rowType === "scptsp-head") {
        return `<tr class="aw-scptsp-head-row"><td class="cmp-col-sl cmp-sticky-1">${esc(r.slNo)}</td><td colspan="${totalCols - 1}" style="text-align:left;padding-left:12px;">${esc(r.typeLabel)}</td></tr>`;
      }

      const trCls = r.rowType === "zone-total" ? "aw-zone-total-row"
        : (r.rowType === "div-total" ? "aw-div-total-row"
        : (r.rowType === "scptsp-sub" ? "aw-scptsp-sub-row" : ""));

      const idCells = idCols.map((c) => {
        if (c.key === "sl") return `<td class="${c.cls}">${esc(r.slNo)}</td>`;
        if (c.key === "div") return `<td class="${c.cls} aw-wrap-td">${esc(r.divLabel)}</td>`;
        if (c.key === "const") return `<td class="${c.cls} aw-wrap-td">${esc(r.constLabel || "-")}</td>`;
        if (c.key === "hoa") return `<td class="${c.cls} aw-wrap-td">${esc(r.hoaLabel)}</td>`;
        if (c.key === "type") return `<td class="${c.cls} aw-wrap-td">${esc(r.typeLabel)}</td>`;
        return "<td>-</td>";
      }).join("");

      const valCells = metricIds.map((mId) => {
        const def = CMP_METRIC_DEFS[mId];
        const lv = getAggMetricVal(r.live, mId);
        const bv = getAggMetricVal(r.base, mId);
        return `<td class="cmp-delta-td">${formatDeltaCellHtml(lv, bv, def)}</td>`;
      }).join("");

      return `<tr class="${trCls}">${idCells}${valCells}</tr>`;
    }).join("");

    return `
      <div class="ce-table-wrapper cmp-table-wrapper">
        <table class="aw-abstract-table cmp-delta-table">
          <thead>
            ${unitRow}
            ${hdrRow}
            ${numRow}
          </thead>
          <tbody>${bodyHtml}</tbody>
        </table>
      </div>
    `;
  }

  function syncToolbarButtonStates() {
    document.querySelectorAll("[data-cmp-group]").forEach((btn) => {
      btn.className = "aw-mode-btn" + (btn.getAttribute("data-cmp-group") === CMP_STATE.groupBy ? " active-all" : "");
    });
    document.querySelectorAll("[data-cmp-colmode]").forEach((btn) => {
      btn.className = "aw-mode-btn" + (btn.getAttribute("data-cmp-colmode") === CMP_STATE.colMode ? " active-all" : "");
    });
    const allRowsBtn = document.getElementById("cmp-rows-all-btn");
    const chgRowsBtn = document.getElementById("cmp-rows-changed-btn");
    if (allRowsBtn) allRowsBtn.className = "aw-mode-btn" + (!CMP_STATE.changedOnly ? " active-all" : "");
    if (chgRowsBtn) chgRowsBtn.className = "aw-mode-btn" + (CMP_STATE.changedOnly ? " active-od" : "");

    const sec = document.getElementById("page-abstract");
    const fBtn = document.getElementById("cmp-toggle-filters-btn");
    if (sec) sec.classList.toggle("cmp-filters-hidden", CMP_STATE.filtersHidden);
    if (fBtn) {
      fBtn.classList.toggle("is-hidden-mode", CMP_STATE.filtersHidden);
      fBtn.textContent = CMP_STATE.filtersHidden ? "▼ Show Filters" : "▲ Hide Filters";
    }
  }

  async function renderProgressComparePage() {
    const sec = document.getElementById("page-abstract");
    const wrap = document.getElementById("p3-compare-table-wrap");
    if (!sec || !wrap) return;

    bindCompareControlsOnce();
    syncToolbarButtonStates();

    const liveDateEl = document.getElementById("cmp-live-date-lbl");
    if (liveDateEl) {
      const td = (typeof STATE !== "undefined" && STATE.todayStr) ? STATE.todayStr : "Live";
      const sy = (typeof STATE !== "undefined" && STATE.lastSynced && STATE.lastSynced !== "-") ? ` • ${STATE.lastSynced}` : "";
      liveDateEl.textContent = `${td}${sy}`;
    }

    if (!CMP_STATE.loaded) {
      wrap.innerHTML = `<div class="filter-card" style="padding:26px;text-align:center;font-weight:700;color:#1E3A8A;">Loading 12-08-2026 baseline dataset (21 H.O.A.s)...</div>`;
      const ok = await ensureBaselineLoaded();
      if (!ok) {
        wrap.innerHTML = `<div class="filter-card" style="padding:18px;text-align:center;font-weight:700;color:#B91C1C;">Could not load 12-08-2026 baseline dataset (${esc(CMP_STATE.loadError)}). Please refresh and try again.</div>`;
        return;
      }
    }

    const baseAll = CMP_STATE.baselineBuckets;
    const liveAll = getLiveCanonicalBuckets();
    const f = CMP_STATE.filters;

    // Cascading Filter Options (union of Baseline + Live so nothing is ever lost)
    const divOpts = buildDistinctSorted(baseAll, liveAll, "div");
    const bAfterDiv = f.div.length ? baseAll.filter((r) => f.div.includes(r.div)) : baseAll;
    const lAfterDiv = f.div.length ? liveAll.filter((r) => f.div.includes(r.div)) : liveAll;

    const distOpts = buildDistinctSorted(bAfterDiv, lAfterDiv, "dist");
    const bAfterDist = f.district.length ? bAfterDiv.filter((r) => f.district.includes(r.dist)) : bAfterDiv;
    const lAfterDist = f.district.length ? lAfterDiv.filter((r) => f.district.includes(r.dist)) : lAfterDiv;

    const talOpts = buildDistinctSorted(bAfterDist, lAfterDist, "tal");
    const bAfterTal = f.taluk.length ? bAfterDist.filter((r) => f.taluk.includes(r.tal)) : bAfterDist;
    const lAfterTal = f.taluk.length ? lAfterDist.filter((r) => f.taluk.includes(r.tal)) : lAfterDist;

    const constOpts = buildDistinctSorted(bAfterTal, lAfterTal, "cons");
    const hoaOpts = buildDistinctSorted(baseAll, liveAll, "hoa", cmpHoaOrder);

    if (!CMP_STATE.hoaDefaultApplied && hoaOpts.length > 0) {
      f.hoa = hoaOpts.filter((h) => isDefaultCmpHoa(h));
      CMP_STATE.hoaDefaultApplied = true;
    }

    syncCmpMultiSelect(document.getElementById("f-cmp-div"), divOpts, "div", { pluralLabel: "Divisions" });
    syncCmpMultiSelect(document.getElementById("f-cmp-district"), distOpts, "district", { pluralLabel: "Districts" });
    syncCmpMultiSelect(document.getElementById("f-cmp-constituency"), constOpts, "constituency", { pluralLabel: "Constituencies" });
    syncCmpMultiSelect(document.getElementById("f-cmp-taluk"), talOpts, "taluk", { pluralLabel: "Taluks" });
    syncCmpMultiSelect(document.getElementById("f-cmp-hoa"), hoaOpts, "hoa", {
      pluralLabel: "H.O.A. Selected",
      onResetDefaults: () => {
        f.hoa = hoaOpts.filter((h) => isDefaultCmpHoa(h));
        renderProgressComparePage();
      }
    });

    const filteredBase = filterBuckets(baseAll, f);
    const filteredLive = filterBuckets(liveAll, f);

    const { tableRows, zoneBase, zoneLive, divCount } = buildComparisonRows(filteredBase, filteredLive, f);
    renderKpiStrip(zoneBase, zoneLive);

    const metricIds = getActiveMetricIds();
    let displayRows = tableRows;
    if (CMP_STATE.changedOnly) {
      displayRows = tableRows.filter((r) =>
        r.rowType === "zone-total" || r.rowType === "div-total" || r.rowType === "divider" || r.rowType === "scptsp-head"
          ? true
          : hasRowChanged(r, metricIds)
      );
    }

    const badgeEl = document.getElementById("p3-scope-badge");
    if (badgeEl) {
      const grpName = CMP_STATE.groupBy === "div_summary" ? "Division Summary"
        : (CMP_STATE.groupBy === "scptsp" ? "SCP - TSP Abs."
        : (CMP_STATE.groupBy === "constituency" ? "Mathakshethra Wise" : "Division × H.O.A."));
      const fmtF = (arr) => (!arr.length ? "ALL" : (arr.length <= 2 ? arr.join(", ") : `${arr.length} Selected`));
      badgeEl.textContent = `${grpName} | Divisions: ${fmtF(f.div)} (${divCount}) | H.O.A.: ${CMP_STATE.groupBy === "scptsp" ? "SCP & TSP (6 HOAs)" : fmtF(f.hoa)}`;
    }

    if (!displayRows.length) {
      wrap.innerHTML = `<div class="filter-card" style="padding:18px;text-align:center;font-weight:700;color:#475569;">No comparison rows match the current filter criteria.</div>`;
      return;
    }

    const isMobilePhone = document.documentElement.classList.contains("is-mobile-phone");
    if (isMobilePhone) {
      const mobSwitchHtml = `
        <div class="mob-aw-mode-bar">
          <span>View Mode (Read-Only):</span>
          <div class="mob-aw-switch">
            <button type="button" data-cmp-mobview="cards" class="${CMP_STATE.mobViewMode === "cards" ? "active" : ""}">Cards</button>
            <button type="button" data-cmp-mobview="table" class="${CMP_STATE.mobViewMode === "table" ? "active" : ""}">Table</button>
          </div>
        </div>
      `;
      wrap.innerHTML = mobSwitchHtml + (
        CMP_STATE.mobViewMode === "cards"
          ? renderMobileCardsHtml(displayRows, metricIds)
          : renderDesktopTableHtml(displayRows, metricIds)
      );
      wrap.querySelectorAll("[data-cmp-mobview]").forEach((b) => {
        b.addEventListener("click", () => {
          CMP_STATE.mobViewMode = b.getAttribute("data-cmp-mobview") || "cards";
          renderProgressComparePage();
        });
      });
    } else {
      wrap.innerHTML = renderDesktopTableHtml(displayRows, metricIds);
    }
  }

  let controlsBound = false;
  function bindCompareControlsOnce() {
    if (controlsBound) return;
    controlsBound = true;

    document.querySelectorAll("[data-cmp-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        CMP_STATE.groupBy = btn.getAttribute("data-cmp-group") || "div_summary";
        renderProgressComparePage();
      });
    });

    document.querySelectorAll("[data-cmp-colmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        CMP_STATE.colMode = btn.getAttribute("data-cmp-colmode") || "key";
        renderProgressComparePage();
      });
    });

    document.getElementById("cmp-rows-all-btn")?.addEventListener("click", () => {
      CMP_STATE.changedOnly = false;
      renderProgressComparePage();
    });

    document.getElementById("cmp-rows-changed-btn")?.addEventListener("click", () => {
      CMP_STATE.changedOnly = true;
      renderProgressComparePage();
    });

    document.getElementById("cmp-toggle-filters-btn")?.addEventListener("click", () => {
      CMP_STATE.filtersHidden = !CMP_STATE.filtersHidden;
      syncToolbarButtonStates();
    });

    // Strict Read-Only / No-Copy / No-Right-Click / No-Print Guards for #page-abstract
    const isCompareActive = () => typeof STATE !== "undefined" && STATE.activePage === "abstract";
    const isInAiPanel = (target) => Boolean(target && typeof target.closest === "function" && target.closest("#mi-ai-panel, #ai-results-modal"));
    const isInCompare = (target) => Boolean(target && typeof target.closest === "function" && target.closest("#page-abstract"));

    ["copy", "cut", "selectstart", "dragstart", "contextmenu"].forEach((evtName) => {
      document.addEventListener(evtName, (e) => {
        if (isInAiPanel(e.target)) return;
        if (isInCompare(e.target) || (isCompareActive() && (evtName === "copy" || evtName === "cut"))) {
          e.preventDefault();
          e.stopPropagation();
          if (evtName === "copy" || evtName === "cut" || evtName === "contextmenu") {
            showReadOnlyToast("🔒 Read-Only View — Copying & downloads are disabled.");
          }
        }
      }, true);
    });

    document.addEventListener("keydown", (e) => {
      if (!isCompareActive() || isInAiPanel(e.target)) return;
      const key = String(e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === "c" || key === "x" || key === "a" || key === "s" || key === "p")) {
        e.preventDefault();
        e.stopPropagation();
        showReadOnlyToast("🔒 Read-Only View — Copying, saving & printing are disabled.");
      }
    }, true);
  }

  window.renderProgressComparePage = renderProgressComparePage;
})();
