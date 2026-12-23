/* =========================================================================
   PROGRESS COMPARISON ENGINE (12-08-2026 BASELINE vs LIVE • READ-ONLY)
   Exact 2026-27 Progress Report format (headers, column hide/show, pink col
   numbers, peach/yellow totals, merged SCP/TSP grant, 12 filters, 3 groupings,
   All Works / Overdue Only toggle) with Stacked-Cell Delta values.
   ========================================================================= */
(function initProgressCompareModule() {
  "use strict";

  const BASELINE_URL = "assets/baseline-2026-08-12.json?v=20261222d";

  const CMP_STATE = {
    loaded: false,
    loading: false,
    loadError: "",
    baselineDate: "12-08-2026",
    baselineRows: [],
    hoaDefaultApplied: false,
    abstractBy: "division", // "division" | "constituency" | "scptsp"
    overdueOnly: false,
    changedOnly: false,
    valueViewMode: "compare", // "compare" | "base" | "live"
    hiddenCols: [],
    mobViewMode: "table", // "cards" | "table"
    costRange: { min: "", max: "" },
    filters: {
      div: [],
      subdiv: [],
      district: [],
      constituency: [],
      taluk: [],
      period: [],
      go: [],
      wo: [],
      hoa: [],
      sf: [],
      status: []
    },
    lastTableRows: []
  };

  window.CMP_STATE = CMP_STATE;

  // Higher-is-better vs lower-is-better polarity for colored delta pills
  const HIGHER_IS_GOOD = new Set([
    "exp_2627", "total_exp", "exp_mar26",
    "st_CP", "st_CF", "st_RRR"
  ]);
  const LOWER_IS_GOOD = new Set([
    "pending_bill", "bal_to_complete",
    "st_P", "st_TBS", "st_TP", "st_ETS", "st_OTH", "st_PBW", "st_BWF"
  ]);

  const CMP_COL_META = {
    3:  { key: "cont_cnt",        isAmt: false },
    4:  { key: "cont_est",        isAmt: true  },
    5:  { key: "new_cnt",         isAmt: false },
    6:  { key: "new_est",         isAmt: true  },
    7:  { key: "tot_cnt",         isAmt: false },
    8:  { key: "tot_est",         isAmt: true  },
    9:  { key: "contract_amt",    isAmt: true  },
    10: { key: "revised_est",     isAmt: true  },
    12: { key: "exp_mar26",       isAmt: true  },
    13: { key: "exp_2627",        isAmt: true  },
    14: { key: "total_exp",       isAmt: true  },
    15: { key: "pending_bill",    isAmt: true  },
    16: { key: "bal_to_complete", isAmt: true  }
  };

  // =========================================================================
  // 0. H.O.A. CANONICALIZATION (CASE / HYPHEN / SPACE INSENSITIVE)
  //    Merges e.g. "TSP Borewell" + "TSP-BOREWELL" + "TSP BOREWELL",
  //    "SCP - CHECKDAM" + "SCP Checkdam" + "SCP CHECKDAM", "SCP-LIS" + "SCP LIS"
  // =========================================================================
  function normHoaKey(val) {
    return String(val ?? "")
      .replace(/[\u200B\uFEFF]/g, "")
      .replace(/[.\-_–—]+/g, " ")
      .replace(/\s+/g, "")
      .toUpperCase();
  }

  function buildCanonicalHoaMap(liveRows, baseRows) {
    const stats = new Map();
    const record = (raw, isLive) => {
      const clean = String(raw ?? "")
        .replace(/[\u200B\uFEFF]/g, "")
        .trim()
        .replace(/\s+/g, " ");
      if (!clean) return;
      const key = normHoaKey(clean);
      if (!key) return;
      if (!stats.has(key)) stats.set(key, new Map());
      const variants = stats.get(key);
      if (!variants.has(clean)) variants.set(clean, { liveCnt: 0, baseCnt: 0 });
      const entry = variants.get(clean);
      if (isLive) entry.liveCnt += 1;
      else entry.baseCnt += 1;
    };

    (liveRows || []).forEach((r) => record(r.hoa, true));
    (baseRows || []).forEach((r) => record(r.hoa, false));

    const canonical = new Map();
    stats.forEach((variants, key) => {
      let bestLabel = key;
      let bestScore = null;
      variants.forEach((counts, label) => {
        const isUpper = label === label.toUpperCase() ? 1 : 0;
        const noHyphen = /[-_–—]/.test(label) ? 0 : 1;
        // Priority: 1) Live spelling count, 2) Baseline count, 3) Uppercase, 4) No hyphen, 5) Alphabetical
        const score = [counts.liveCnt, counts.baseCnt, isUpper, noHyphen];
        if (
          !bestScore ||
          score[0] > bestScore[0] ||
          (score[0] === bestScore[0] && score[1] > bestScore[1]) ||
          (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] > bestScore[2]) ||
          (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] === bestScore[2] && score[3] > bestScore[3]) ||
          (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] === bestScore[2] && score[3] === bestScore[3] && label < bestLabel)
        ) {
          bestScore = score;
          bestLabel = label;
        }
      });
      canonical.set(key, bestLabel);
    });
    return canonical;
  }

  function getNormalizedCompareDatasets(liveRaw, baseRaw) {
    if (
      window._cmpNormCache &&
      window._cmpNormCache.liveRef === liveRaw &&
      window._cmpNormCache.baseRef === baseRaw
    ) {
      return window._cmpNormCache;
    }

    const canonicalMap = buildCanonicalHoaMap(liveRaw, baseRaw);
    const resolveHoa = (raw) => {
      const key = normHoaKey(raw);
      if (!key) return "";
      return canonicalMap.get(key) || String(raw ?? "").trim();
    };

    const normalizeRows = (rows) =>
      (rows || []).map((r) => {
        const canon = resolveHoa(r.hoa);
        return r.hoa === canon ? r : Object.assign({}, r, { hoa: canon });
      });

    const cached = {
      liveRef: liveRaw,
      baseRef: baseRaw,
      canonicalMap,
      resolveHoa,
      liveRows: normalizeRows(liveRaw),
      baseRows: normalizeRows(baseRaw)
    };
    window._cmpNormCache = cached;
    return cached;
  }

  // =========================================================================
  // 0B. HIGH-CONTRAST READABILITY STYLES & VALUE VIEW MODE TOGGLE
  //     Makes 12-08-2026 baseline values crisp/dark/boxless + adds 1-click toggle
  // =========================================================================
  function injectCompareReadabilityStyles() {
    if (document.getElementById("cmp-readability-styles")) return;
    const style = document.createElement("style");
    style.id = "cmp-readability-styles";
    style.textContent = `
      #page-abstract .cmp-action-left .aw-mode-toggle:not(#cmp-valmode-toggle),
      #page-abstract .cmp-date-chip,
      #page-abstract .cmp-action-right,
      #page-abstract .cmp-leg-inline,
      #page-abstract .cmp-ro-badge,
      #cmp-ro-toast {
        display: none !important;
      }
      table.cmp-aw-table td.cmp-stacked-td {
        padding: 9px 7px !important;
        vertical-align: middle !important;
      }
      .cmp-cell-stack {
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 5px !important;
        min-height: 58px !important;
        line-height: 1.18 !important;
      }
      .cmp-val-live {
        display: inline-flex !important;
        align-items: baseline !important;
        gap: 3px !important;
        white-space: nowrap !important;
        font-size: 0.81rem !important;
        font-weight: 800 !important;
        color: #000000 !important;
      }
      .cmp-lbl-live {
        font-size: 0.67rem !important;
        font-weight: 700 !important;
        color: #334155 !important;
        letter-spacing: 0.01em;
      }
      .cmp-delta-pill {
        font-size: 0.68rem !important;
        font-weight: 800 !important;
        padding: 2px 7px !important;
        line-height: 1.2 !important;
      }
      .cmp-val-base {
        display: inline-flex !important;
        align-items: baseline !important;
        gap: 3px !important;
        white-space: nowrap !important;
        font-size: 0.79rem !important;
        font-weight: 700 !important;
        color: #1E293B !important;
        background: transparent !important;
        border: none !important;
        border-radius: 0 !important;
        padding: 0 !important;
        line-height: 1.2 !important;
        letter-spacing: 0.01em;
      }
      .cmp-lbl-old {
        font-size: 0.67rem !important;
        font-weight: 700 !important;
        color: #475569 !important;
        letter-spacing: 0.01em;
      }
      .cmp-val-base-only {
        display: inline-block !important;
        font-size: 0.82rem !important;
        font-weight: 800 !important;
        color: #1E293B !important;
        background: transparent !important;
        border: none !important;
        border-radius: 0 !important;
        padding: 0 !important;
        line-height: 1.2 !important;
        font-variant-numeric: tabular-nums !important;
      }
      .cmp-val-live-only {
        font-size: 0.82rem !important;
        font-weight: 800 !important;
        color: #000000 !important;
        font-variant-numeric: tabular-nums !important;
      }
      .cmp-leg-base-chip {
        display: inline;
        font-size: 0.74rem;
        font-weight: 700;
        color: #1E293B;
        background: transparent;
        border: none;
        padding: 0;
      }
      /* Simple, zero-blink color-gradient loading screen (Progress Compare & SCP TSP Weekly) */
      #page-abstract,
      #page-scptsp-weekly,
      #page-abstract.mi-fade-in,
      #page-scptsp-weekly.mi-fade-in {
        animation: none !important;
        opacity: 1 !important;
      }
      #mi-trans-loader {
        transition: opacity 0.28s ease, visibility 0s linear 0.28s !important;
      }
      #mi-trans-loader.on {
        transition: opacity 0.16s ease, visibility 0s !important;
      }
      #mi-trans-loader.heavy {
        background: linear-gradient(135deg, #DBEAFE 0%, #E0E7FF 35%, #E0F2FE 70%, #F0F9FF 100%) !important;
        background-size: 240% 240% !important;
        -webkit-backdrop-filter: none !important;
        backdrop-filter: none !important;
        animation: miGradFlow 4.5s ease infinite;
      }
      #mi-trans-loader.heavy[data-theme="scptsp"] {
        background: linear-gradient(135deg, #D1FAE5 0%, #CFFAFE 38%, #DBEAFE 72%, #ECFDF5 100%) !important;
        background-size: 240% 240% !important;
      }
      @keyframes miGradFlow {
        0%   { background-position: 0% 50%; }
        50%  { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }
      #mi-trans-loader.heavy .mi-tl-card {
        display: inline-flex !important;
        flex-direction: row !important;
        align-items: center !important;
        gap: 12px !important;
        padding: 14px 26px 14px 18px !important;
        background: rgba(255, 255, 255, 0.88) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        backdrop-filter: blur(12px) !important;
        border: 1px solid rgba(255, 255, 255, 0.95) !important;
        border-radius: 999px !important;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.10) !important;
        transform: scale(0.97);
        transition: transform 0.24s ease !important;
      }
      #mi-trans-loader.heavy.on .mi-tl-card {
        transform: scale(1) !important;
      }
      #mi-trans-loader.heavy .mi-tl-spin {
        display: block !important;
        width: 22px !important;
        height: 22px !important;
        border: 3px solid rgba(29, 114, 243, 0.20) !important;
        border-top-color: #1D72F3 !important;
      }
      #mi-trans-loader.heavy[data-theme="scptsp"] .mi-tl-spin {
        border-color: rgba(5, 150, 105, 0.20) !important;
        border-top-color: #059669 !important;
      }
      #mi-trans-loader.heavy #mi-tl-text {
        font-size: 0.92rem !important;
        font-weight: 700 !important;
        color: #0F172A !important;
      }
      @media (prefers-reduced-motion: reduce) {
        #mi-trans-loader.heavy { animation: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function syncValueViewButtonsUi() {
    const mode = CMP_STATE.valueViewMode || "compare";
    const bCmp = document.getElementById("cmp-valmode-compare-btn");
    const bBase = document.getElementById("cmp-valmode-base-btn");
    const bLive = document.getElementById("cmp-valmode-live-btn");
    if (bCmp) bCmp.className = "aw-mode-btn" + (mode === "compare" ? " active-all" : "");
    if (bBase) bBase.className = "aw-mode-btn" + (mode === "base" ? " active-all" : "");
    if (bLive) bLive.className = "aw-mode-btn" + (mode === "live" ? " active-all" : "");
  }

  function removeUnusedToolbarItems() {
    const sec = document.getElementById("page-abstract");
    if (!sec) return;
    document.getElementById("cmp-rows-all-btn")?.closest(".aw-mode-toggle")?.remove();
    document.getElementById("cmp-rows-changed-btn")?.closest(".aw-mode-toggle")?.remove();
    sec.querySelectorAll(".cmp-date-chip, .cmp-action-right, .cmp-leg-inline, .cmp-ro-badge").forEach((el) => el.remove());
    document.getElementById("cmp-ro-toast")?.remove();
  }

  function ensureValueViewToggleUi() {
    removeUnusedToolbarItems();

    const actionLeft = document.querySelector("#page-abstract .cmp-action-left");
    if (actionLeft && !document.getElementById("cmp-valmode-toggle")) {
      const grp = document.createElement("div");
      grp.id = "cmp-valmode-toggle";
      grp.className = "aw-mode-toggle cmp-mini-toggle";
      grp.innerHTML = `
        <button type="button" id="cmp-valmode-compare-btn" class="aw-mode-btn active-all" title="Show Live, Delta, and 12-08-2026 stacked">Compare</button>
        <button type="button" id="cmp-valmode-base-btn" class="aw-mode-btn" title="Show only 12-08-2026 baseline values clearly">12-08-2026 Only</button>
        <button type="button" id="cmp-valmode-live-btn" class="aw-mode-btn" title="Show only current Live values">Live Only</button>
      `;
      actionLeft.appendChild(grp);

      const setMode = (m) => {
        if (CMP_STATE.valueViewMode === m) return;
        CMP_STATE.valueViewMode = m;
        syncValueViewButtonsUi();
        renderCompareTableOnly();
      };
      document.getElementById("cmp-valmode-compare-btn")?.addEventListener("click", () => setMode("compare"));
      document.getElementById("cmp-valmode-base-btn")?.addEventListener("click", () => setMode("base"));
      document.getElementById("cmp-valmode-live-btn")?.addEventListener("click", () => setMode("live"));
    }

    syncValueViewButtonsUi();
  }

  // =========================================================================
  // 1. SILENT READ-ONLY GUARD (NO COPY / NO CONTEXT MENU / NO PRINT / NO SAVE)
  // =========================================================================
  function isComparePageActive() {
    return typeof STATE !== "undefined" && STATE.activePage === "abstract";
  }

  function isEditableCostInput(target) {
    return Boolean(target && target.closest && target.closest("input.aw-cost-input"));
  }

  function bindReadOnlyGuards() {
    if (window.__miCmpReadOnlyBound) return;
    window.__miCmpReadOnlyBound = true;

    const sec = document.getElementById("page-abstract");
    if (sec) {
      ["copy", "cut", "contextmenu", "dragstart"].forEach((evtName) => {
        sec.addEventListener(evtName, (e) => {
          if (evtName === "contextmenu" && isEditableCostInput(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
        }, true);
      });
      sec.addEventListener("selectstart", (e) => {
        if (isEditableCostInput(e.target)) return;
        e.preventDefault();
      }, true);
    }

    document.addEventListener("copy", (e) => {
      if (!isComparePageActive() || isEditableCostInput(e.target)) return;
      e.preventDefault();
    }, true);

    document.addEventListener("keydown", (e) => {
      if (!isComparePageActive()) return;
      const key = String(e.key || "").toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (key === "c" || key === "x" || key === "p" || key === "s" || key === "u")) {
        if (isEditableCostInput(e.target) && (key === "c" || key === "x")) return;
        e.preventDefault();
        e.stopPropagation();
      } else if (mod && key === "a" && !isEditableCostInput(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    window.addEventListener("beforeprint", () => {
      if (isComparePageActive()) {
        document.body.classList.add("mi-compare-readonly");
      }
    });
  }

  // =========================================================================
  // 2. LOAD WORK-LEVEL BASELINE SNAPSHOT (assets/baseline-2026-08-12.json)
  //    Deduplicated shared Promise + idle background preload (zero inline flash)
  // =========================================================================
  let baselineLoadPromise = null;

  function ensureBaselineLoaded(silent = false) {
    if (CMP_STATE.loaded) return Promise.resolve(true);
    if (baselineLoadPromise) return baselineLoadPromise;

    CMP_STATE.loading = true;
    CMP_STATE.loadError = "";

    baselineLoadPromise = (async () => {
      try {
        const resp = await fetch(BASELINE_URL, { cache: "force-cache" });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        if (!json || !Array.isArray(json.s) || !Array.isArray(json.r)) {
          throw new Error("Invalid baseline snapshot format");
        }
        const s = json.s;
        CMP_STATE.baselineDate = json.date || "12-08-2026";
        CMP_STATE.baselineRows = json.r.map((a) => ({
          division_name: s[a[0]] || "",
          subdivision_name: s[a[1]] || UNSPECIFIED_LABEL,
          district_name: s[a[2]] || UNSPECIFIED_LABEL,
          constituency_name: s[a[3]] || UNSPECIFIED_LABEL,
          taluk_name: s[a[4]] || UNSPECIFIED_LABEL,
          hoa: s[a[5]] || "",
          sheet_name: s[a[6]] || "",
          is_new_work: a[7] ? 1 : 0,
          status_raw: s[a[8]] || "",
          is_overdue: a[9] ? 1 : 0,
          od_period: s[a[10]] || "",
          go_fy: s[a[11]] || "",
          wo_fy: s[a[12]] || "",
          est_cost: a[13] === "" || a[13] === null || a[13] === undefined ? "" : String(a[13]),
          contract_amt: Number(a[14]) || 0,
          revised_est: Number(a[15]) || 0,
          exp_mar26: Number(a[16]) || 0,
          exp_2627: Number(a[17]) || 0,
          total_exp: Number(a[18]) || 0,
          pending_bill: Number(a[19]) || 0,
          bal_to_complete: Number(a[20]) || 0
        }));
        CMP_STATE.loaded = true;
        CMP_STATE.loading = false;
        return true;
      } catch (err) {
        CMP_STATE.loading = false;
        baselineLoadPromise = null;
        CMP_STATE.loadError = String(err && err.message ? err.message : err);
        if (!silent) {
          const wrap = document.getElementById("p3-compare-table-wrap");
          if (wrap) {
            wrap.innerHTML = `<div class="filter-card" style="padding:18px;text-align:center;color:#991B1B;font-weight:700;">Could not load 12-08-2026 baseline file (${escapeHtml(CMP_STATE.loadError)}). Ensure <code>assets/baseline-2026-08-12.json</code> is deployed.</div>`;
          }
        }
        return false;
      }
    })();

    return baselineLoadPromise;
  }

  function scheduleBaselinePreload() {
    if (window.__miCmpPreloadScheduled) return;
    window.__miCmpPreloadScheduled = true;
    const startPreload = () => {
      if (!CMP_STATE.loaded && !baselineLoadPromise) {
        ensureBaselineLoaded(true).catch(() => {});
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(startPreload, { timeout: 2200 });
    } else {
      setTimeout(startPreload, 1200);
    }
  }

  // =========================================================================
  // 3. MULTISELECT FILTER DROPDOWN ENGINE (EXACT SAME UI AS PAGE 4)
  // =========================================================================
  function syncCmpMultiSelect(nativeSelect, rawOptions, stateKey, onSelectionChange, extraConfig = {}) {
    if (!nativeSelect) return;
    let wrapper = nativeSelect.parentElement;
    if (!wrapper) return;

    const normalizedOpts = rawOptions
      .filter((o) => (typeof o === "string" ? o !== ALL_OPTION : o && o.value !== ALL_OPTION))
      .map((o) => (typeof o === "string" ? { value: o, label: o } : o));

    const validValueSet = new Set(normalizedOpts.map((o) => o.value));
    if (!Array.isArray(CMP_STATE.filters[stateKey])) CMP_STATE.filters[stateKey] = [];
    CMP_STATE.filters[stateKey] = CMP_STATE.filters[stateKey].filter((v) => validValueSet.has(v));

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

    const prevScrollTop = optionsContainer.scrollTop;
    const selectedSet = new Set(CMP_STATE.filters[stateKey]);
    const valToLabel = new Map(normalizedOpts.map((o) => [o.value, o.label]));

    function refreshTriggerLabel() {
      if (!selectedSet.size) {
        trigger.textContent = "ALL";
      } else if (selectedSet.size === 1) {
        const onlyVal = Array.from(selectedSet)[0];
        trigger.textContent = valToLabel.get(onlyVal) || onlyVal;
      } else {
        trigger.textContent = `${selectedSet.size} ${extraConfig.pluralLabel || "Selected"}`;
      }
    }

    refreshTriggerLabel();
    optionsContainer.innerHTML = "";

    const allDiv = document.createElement("div");
    const isAllActive = selectedSet.size === 0;
    allDiv.className = "custom-option multi-opt" + (isAllActive ? " checked-row" : "");
    allDiv.innerHTML = `<input type="checkbox" ${isAllActive ? "checked" : ""} /><span>ALL</span>`;
    allDiv.addEventListener("click", (e) => {
      e.stopPropagation();
      CMP_STATE.filters[stateKey] = [];
      refreshTriggerLabel();
      optionsContainer.classList.remove("open");
      trigger.classList.remove("open");
      wrapper.closest(".filter-card")?.classList.remove("dropdown-active");
      if (typeof onSelectionChange === "function") onSelectionChange();
    });
    optionsContainer.appendChild(allDiv);

    if (typeof extraConfig.onResetDefaults === "function") {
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
      optDiv.innerHTML = `<input type="checkbox" ${checked ? "checked" : ""} /><span>${escapeHtml(label)}</span>`;

      optDiv.addEventListener("click", (e) => {
        e.stopPropagation();
        if (selectedSet.has(value)) selectedSet.delete(value);
        else selectedSet.add(value);
        CMP_STATE.filters[stateKey] = Array.from(selectedSet);
        refreshTriggerLabel();

        const cb = optDiv.querySelector('input[type="checkbox"]');
        if (cb) cb.checked = selectedSet.has(value);
        optDiv.classList.toggle("checked-row", selectedSet.has(value));

        const allCb = allDiv.querySelector('input[type="checkbox"]');
        const nowAll = selectedSet.size === 0;
        if (allCb) allCb.checked = nowAll;
        allDiv.classList.toggle("checked-row", nowAll);

        if (typeof onSelectionChange === "function") onSelectionChange();
      });
      optionsContainer.appendChild(optDiv);
    });

    optionsContainer.scrollTop = prevScrollTop;
  }

  function syncCmpCostInputsUi() {
    const minEl = document.getElementById("cmp-cost-min");
    const maxEl = document.getElementById("cmp-cost-max");
    const clrEl = document.getElementById("cmp-cost-clear");
    const minVal = CMP_STATE.costRange?.min || "";
    const maxVal = CMP_STATE.costRange?.max || "";
    if (minEl && minEl.value !== minVal) minEl.value = minVal;
    if (maxEl && maxEl.value !== maxVal) maxEl.value = maxVal;
    if (minEl && typeof parseAwCostBound === "function") minEl.classList.toggle("invalid", !parseAwCostBound(minVal, ">=").valid);
    if (maxEl && typeof parseAwCostBound === "function") maxEl.classList.toggle("invalid", !parseAwCostBound(maxVal, "<=").valid);
    if (clrEl) clrEl.classList.toggle("show", Boolean(minVal.trim() || maxVal.trim()));
  }

  function matchesCmpCostRange(estCostVal) {
    if (typeof evalCostRange === "function") {
      return evalCostRange(estCostVal, CMP_STATE.costRange);
    }
    return true;
  }

  function filterRowsForCompare(rows, isLive) {
    const f = CMP_STATE.filters;
    const todayDt = isLive && typeof getTodayIST === "function" ? getTodayIST().dateObj : null;
    const hoaFilterKeys = f.hoa.length > 0 ? new Set(f.hoa.map(normHoaKey)) : null;

    return rows.filter((r) => {
      if (CMP_STATE.overdueOnly && !r.is_overdue) return false;
      const rowPeriod = r.od_period || (isLive && todayDt && typeof deriveOverduePeriodFromRow === "function" ? deriveOverduePeriodFromRow(r, todayDt) : "");
      const rowWoFy = r.wo_fy || (typeof extractFinancialYear === "function" ? extractFinancialYear(r.start_date) : "");
      const rowSf = r.is_new_work ? "F" : "S";
      const rowStatus = String(r.status_raw || "").toUpperCase().trim();

      if (f.div.length > 0 && !f.div.includes(r.division_name)) return false;
      if (f.subdiv.length > 0 && !f.subdiv.includes(r.subdivision_name)) return false;
      if (f.district.length > 0 && !f.district.includes(r.district_name)) return false;
      if (f.constituency.length > 0 && !f.constituency.includes(r.constituency_name)) return false;
      if (f.taluk.length > 0 && !f.taluk.includes(r.taluk_name)) return false;
      if (f.period.length > 0 && !f.period.includes(rowPeriod)) return false;
      if (f.go.length > 0 && !f.go.includes(r.go_fy)) return false;
      if (f.wo.length > 0 && !f.wo.includes(rowWoFy)) return false;
      if (!matchesCmpCostRange(r.est_cost)) return false;
      if (hoaFilterKeys && !hoaFilterKeys.has(normHoaKey(r.hoa))) return false;
      if (f.sf.length > 0 && !f.sf.includes(rowSf)) return false;
      if (f.status.length > 0 && !f.status.includes(rowStatus)) return false;
      return true;
    });
  }

  // =========================================================================
  // 4. PAIRED AGGREGATION ENGINE (EXACT SAME STRUCTURE AS PAGE 4)
  // =========================================================================
  function getCmpGrantInfo(zoneOrDiv, hoaLabel, activeDivisions) {
    // Temporarily align div selection check with CMP_STATE.filters.div
    const gMap = (typeof STATE !== "undefined" && STATE.grantMap) ? STATE.grantMap : {};
    const key = typeof mapHoaToGrantKey === "function" ? mapHoaToGrantKey(hoaLabel) : "";
    const isCombinedScp = key === "SCP";
    const isCombinedTsp = key === "TSP";

    const normKey = (val) =>
      cleanKnStr(val).replace(/ವಿಭಾಗ/g, "").replace(/ಜಿಲ್ಲೆ/g, "").replace(/\s+/g, " ").trim().toLowerCase();

    function lookupDivGrant(divStr) {
      const rawClean = cleanKnStr(divStr);
      if (gMap[rawClean]?.[key] !== undefined) return gMap[rawClean][key];
      const nk = normKey(divStr);
      if (gMap[nk]?.[key] !== undefined) return gMap[nk][key];
      const matchKey = Object.keys(gMap).find((k) => {
        const kn = normKey(k);
        return kn && nk && (kn === nk || kn.includes(nk) || nk.includes(kn));
      });
      if (matchKey && gMap[matchKey]?.[key] !== undefined) return gMap[matchKey][key];
      return undefined;
    }

    let val = null;
    if (zoneOrDiv === "ದಕ್ಷಿಣ ವಲಯ") {
      const zoneKey = Object.keys(gMap).find((k) => k.includes("ದಕ್ಷಿಣ ವಲಯ") || k.includes("ವಲಯ"));
      const allDivSelected = (CMP_STATE.filters.div || []).length === 0;
      if (zoneKey && gMap[zoneKey]?.[key] !== undefined && allDivSelected) {
        val = gMap[zoneKey][key];
      } else {
        let sum = 0, found = false;
        activeDivisions.forEach((d) => {
          const v = lookupDivGrant(d);
          if (v !== undefined) { sum += v; found = true; }
        });
        if (found) val = sum;
      }
    } else {
      const v = lookupDivGrant(zoneOrDiv);
      if (v !== undefined) val = v;
    }

    if (val === null || isNaN(val)) {
      return { num: 0, html: "-", keyTxt: "", combinedKey: null };
    }
    const fmtNum = val.toFixed(2);
    if (isCombinedScp) {
      return {
        num: val,
        html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined SCP)</span>`,
        keyTxt: `${fmtNum} (Combined SCP)`,
        combinedKey: "SCP"
      };
    }
    if (isCombinedTsp) {
      return {
        num: val,
        html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined TSP)</span>`,
        keyTxt: `${fmtNum} (Combined TSP)`,
        combinedKey: "TSP"
      };
    }
    return { num: val, html: fmtNum, keyTxt: fmtNum, combinedKey: null };
  }

  function hasPairChanged(liveAgg, baseAgg) {
    const keys = [
      "cont_cnt", "cont_est", "new_cnt", "new_est", "tot_cnt", "tot_est",
      "contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp",
      "pending_bill", "bal_to_complete"
    ];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (Math.abs((Number(liveAgg[k]) || 0) - (Number(baseAgg[k]) || 0)) >= 0.005) return true;
    }
    for (let i = 0; i < AW_STATUS_COLS.length; i++) {
      const st = AW_STATUS_COLS[i];
      if ((liveAgg.status[st] || 0) !== (baseAgg.status[st] || 0)) return true;
    }
    return false;
  }

  function buildPairedRow(slNo, divLabel, hoaLabel, liveAgg, baseAgg, grantInfo, rowType, constLabel = "", typeLabel = "") {
    return {
      rowType,
      slNo,
      divLabel,
      constLabel,
      hoaLabel,
      typeLabel,
      live: liveAgg,
      base: baseAgg,
      grantHtml: grantInfo.html,
      grantKeyTxt: grantInfo.keyTxt || "",
      changed: hasPairChanged(liveAgg, baseAgg)
    };
  }

  function buildPairedScpTspRows(liveFiltered, baseFiltered) {
    const f = CMP_STATE.filters;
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

    const allowedSlotKeys = new Set();
    if (!f.hoa || f.hoa.length === 0) {
      [...SCP_SLOTS, ...TSP_SLOTS].forEach((s) => allowedSlotKeys.add(s.key));
    } else {
      f.hoa.forEach((hName) => {
        const k = classifyScpTspSixHoa({ hoa: hName, sheet_name: "" });
        if (k) allowedSlotKeys.add(k);
      });
    }

    const scpSlotsActive = SCP_SLOTS.filter((s) => allowedSlotKeys.has(s.key));
    const tspSlotsActive = TSP_SLOTS.filter((s) => allowedSlotKeys.has(s.key));

    const liveScp = liveFiltered.filter((r) => { const k = classifyScpTspSixHoa(r); return k && allowedSlotKeys.has(k); });
    const baseScp = baseFiltered.filter((r) => { const k = classifyScpTspSixHoa(r); return k && allowedSlotKeys.has(k); });

    const activeDivs = Array.from(new Set([
      ...liveScp.map((r) => r.division_name),
      ...baseScp.map((r) => r.division_name)
    ])).sort((a, b) => a.localeCompare(b));

    const tableRows = [];

    const appendSection = (lPool, bPool, divLabel, divsForGrant, isZone) => {
      const lSlot = new Map(), bSlot = new Map();
      [...scpSlotsActive, ...tspSlotsActive].forEach((s) => {
        lSlot.set(s.key, createEmptyAgg());
        bSlot.set(s.key, createEmptyAgg());
      });
      const lScpSub = createEmptyAgg(), bScpSub = createEmptyAgg();
      const lTspSub = createEmptyAgg(), bTspSub = createEmptyAgg();
      const lSecTot = createEmptyAgg(), bSecTot = createEmptyAgg();

      lPool.forEach((r) => {
        const k = classifyScpTspSixHoa(r);
        if (!lSlot.has(k)) return;
        addRowToAgg(lSlot.get(k), r);
        if (k.startsWith("SCP_")) addRowToAgg(lScpSub, r); else addRowToAgg(lTspSub, r);
        addRowToAgg(lSecTot, r);
      });
      bPool.forEach((r) => {
        const k = classifyScpTspSixHoa(r);
        if (!bSlot.has(k)) return;
        addRowToAgg(bSlot.get(k), r);
        if (k.startsWith("SCP_")) addRowToAgg(bScpSub, r); else addRowToAgg(bTspSub, r);
        addRowToAgg(bSecTot, r);
      });

      let grpSl = 1;
      let secGrantNum = 0;
      let hasAnyGrant = false;

      if (scpSlotsActive.length > 0) {
        tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", constLabel: "", hoaLabel: "", typeLabel: "4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ" });
        const scpGrant = getCmpGrantInfo(divLabel, "SCP BOREWELL", divsForGrant);
        const hasScpGrant = scpGrant.html !== "-";
        if (hasScpGrant) { secGrantNum += scpGrant.num; hasAnyGrant = true; }
        scpSlotsActive.forEach((slot) => {
          tableRows.push(buildPairedRow(slot.letter, divLabel, "ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ", lSlot.get(slot.key), bSlot.get(slot.key), scpGrant, "data", "-", slot.knLabel));
        });
        const scpGrantSingle = hasScpGrant ? { num: scpGrant.num, html: scpGrant.num.toFixed(2), keyTxt: "" } : { num: 0, html: "-", keyTxt: "" };
        tableRows.push(buildPairedRow("", "", "", lScpSub, bScpSub, scpGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ವಿ.ಘ.ಯೋ)"));
      }

      if (tspSlotsActive.length > 0) {
        tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", constLabel: "", hoaLabel: "", typeLabel: "4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ" });
        const tspGrant = getCmpGrantInfo(divLabel, "TSP BOREWELL", divsForGrant);
        const hasTspGrant = tspGrant.html !== "-";
        if (hasTspGrant) { secGrantNum += tspGrant.num; hasAnyGrant = true; }
        tspSlotsActive.forEach((slot) => {
          tableRows.push(buildPairedRow(slot.letter, divLabel, "ಗಿರಿಜನ ಉಪಯೋಜನೆ", lSlot.get(slot.key), bSlot.get(slot.key), tspGrant, "data", "-", slot.knLabel));
        });
        const tspGrantSingle = hasTspGrant ? { num: tspGrant.num, html: tspGrant.num.toFixed(2), keyTxt: "" } : { num: 0, html: "-", keyTxt: "" };
        tableRows.push(buildPairedRow("", "", "", lTspSub, bTspSub, tspGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ಗಿ.ಉ.ಯೋ)"));
      }

      const totGrantObj = hasAnyGrant ? { num: secGrantNum, html: secGrantNum.toFixed(2), keyTxt: "" } : { num: 0, html: "-", keyTxt: "" };
      tableRows.push(buildPairedRow(
        "",
        isZone ? "" : divLabel,
        "",
        lSecTot,
        bSecTot,
        totGrantObj,
        isZone ? "zone-total" : "div-total",
        "-",
        isZone ? "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು" : `${divLabel} ಒಟ್ಟು`
      ));
    };

    if (f.div.length !== 1 && (liveScp.length > 0 || baseScp.length > 0)) {
      tableRows.push({ rowType: "divider", label: "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ವಲಯ" });
      appendSection(liveScp, baseScp, "ದಕ್ಷಿಣ ವಲಯ", activeDivs, true);
      tableRows.push({ rowType: "divider", label: "ವಿಭಾಗವಾರು" });
    }

    activeDivs.forEach((divName) => {
      appendSection(
        liveScp.filter((r) => r.division_name === divName),
        baseScp.filter((r) => r.division_name === divName),
        divName,
        [divName],
        false
      );
    });

    return { tableRows, liveEff: liveScp, baseEff: baseScp, activeDivs };
  }

  function buildPairedAbstractRows(liveFiltered, baseFiltered) {
    const f = CMP_STATE.filters;
    const isConstMode = CMP_STATE.abstractBy === "constituency";
    const isScpTspMode = CMP_STATE.abstractBy === "scptsp";

    if (isScpTspMode) {
      return buildPairedScpTspRows(liveFiltered, baseFiltered);
    }

    const activeDivs = Array.from(new Set([
      ...liveFiltered.map((r) => r.division_name),
      ...baseFiltered.map((r) => r.division_name)
    ])).sort((a, b) => a.localeCompare(b));

    const cleanConst = (v) => (!v || v === UNSPECIFIED_LABEL || v === UNASSIGNED_LABEL) ? "-" : v;
    const tableRows = [];

    // 1. ZONE-WISE SUMMARY (when ALL or multiple divisions selected)
    if (f.div.length !== 1 && (liveFiltered.length > 0 || baseFiltered.length > 0)) {
      const lZoneHoa = new Map(), bZoneHoa = new Map();
      const lZoneTot = createEmptyAgg(), bZoneTot = createEmptyAgg();
      const hoaSet = new Set();

      liveFiltered.forEach((r) => {
        const h = r.hoa || "-";
        hoaSet.add(h);
        if (!lZoneHoa.has(h)) lZoneHoa.set(h, createEmptyAgg());
        addRowToAgg(lZoneHoa.get(h), r);
        addRowToAgg(lZoneTot, r);
      });
      baseFiltered.forEach((r) => {
        const h = r.hoa || "-";
        hoaSet.add(h);
        if (!bZoneHoa.has(h)) bZoneHoa.set(h, createEmptyAgg());
        addRowToAgg(bZoneHoa.get(h), r);
        addRowToAgg(bZoneTot, r);
      });

      const sortedHoas = Array.from(hoaSet).sort(compareHoaOrder);
      let zoneGrantSum = 0;
      const seenCombined = new Set();

      sortedHoas.forEach((h, idx) => {
        const gInfo = getCmpGrantInfo("ದಕ್ಷಿಣ ವಲಯ", h, activeDivs);
        if (gInfo.combinedKey) {
          if (!seenCombined.has(gInfo.combinedKey)) {
            seenCombined.add(gInfo.combinedKey);
            zoneGrantSum += gInfo.num;
          }
        } else {
          zoneGrantSum += gInfo.num;
        }
        tableRows.push(buildPairedRow(
          idx + 1, "ದಕ್ಷಿಣ ವಲಯ", h,
          lZoneHoa.get(h) || createEmptyAgg(),
          bZoneHoa.get(h) || createEmptyAgg(),
          gInfo, "data", "ಎಲ್ಲಾ"
        ));
      });

      const zGrantFmt = zoneGrantSum.toFixed(2);
      tableRows.push(buildPairedRow(
        "", "ದಕ್ಷಿಣ ವಲಯ", "👉 ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು",
        lZoneTot, bZoneTot,
        { num: zoneGrantSum, html: zGrantFmt, keyTxt: "" },
        "zone-total", "-"
      ));

      tableRows.push({ rowType: "divider", label: isConstMode ? "ವಿಭಾಗ ಮತ್ತು ಮತಕ್ಷೇತ್ರವಾರು" : "ವಿಭಾಗವಾರು" });
    }

    // 2. DIVISION-WISE OR MATHAKSHETHRA-WISE SECTIONS
    activeDivs.forEach((divName) => {
      const lDivRows = liveFiltered.filter((r) => r.division_name === divName);
      const bDivRows = baseFiltered.filter((r) => r.division_name === divName);
      const lDivTot = createEmptyAgg(), bDivTot = createEmptyAgg();
      const divHoaSet = new Set();

      lDivRows.forEach((r) => { divHoaSet.add(r.hoa || "-"); addRowToAgg(lDivTot, r); });
      bDivRows.forEach((r) => { divHoaSet.add(r.hoa || "-"); addRowToAgg(bDivTot, r); });

      let divGrantSum = 0;
      const seenCombinedDiv = new Set();
      const grantByHoa = new Map();
      Array.from(divHoaSet).sort(compareHoaOrder).forEach((h) => {
        const gInfo = getCmpGrantInfo(divName, h, [divName]);
        grantByHoa.set(h, gInfo);
        if (gInfo.combinedKey) {
          if (!seenCombinedDiv.has(gInfo.combinedKey)) {
            seenCombinedDiv.add(gInfo.combinedKey);
            divGrantSum += gInfo.num;
          }
        } else {
          divGrantSum += gInfo.num;
        }
      });

      if (!isConstMode) {
        const lHoa = new Map(), bHoa = new Map();
        lDivRows.forEach((r) => {
          const h = r.hoa || "-";
          if (!lHoa.has(h)) lHoa.set(h, createEmptyAgg());
          addRowToAgg(lHoa.get(h), r);
        });
        bDivRows.forEach((r) => {
          const h = r.hoa || "-";
          if (!bHoa.has(h)) bHoa.set(h, createEmptyAgg());
          addRowToAgg(bHoa.get(h), r);
        });
        Array.from(divHoaSet).sort(compareHoaOrder).forEach((h, idx) => {
          tableRows.push(buildPairedRow(
            idx + 1, divName, h,
            lHoa.get(h) || createEmptyAgg(),
            bHoa.get(h) || createEmptyAgg(),
            grantByHoa.get(h), "data", "-"
          ));
        });
      } else {
        const constSet = new Set([
          ...lDivRows.map((r) => cleanConst(r.constituency_name)),
          ...bDivRows.map((r) => cleanConst(r.constituency_name))
        ]);
        const constList = Array.from(constSet).sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b)));
        const emptyGrant = { num: 0, html: "-", keyTxt: "", combinedKey: null };
        let slCounter = 1;

        constList.forEach((constName) => {
          const lCRows = lDivRows.filter((r) => cleanConst(r.constituency_name) === constName);
          const bCRows = bDivRows.filter((r) => cleanConst(r.constituency_name) === constName);
          const lCHoa = new Map(), bCHoa = new Map(), cHoaSet = new Set();
          lCRows.forEach((r) => {
            const h = r.hoa || "-";
            cHoaSet.add(h);
            if (!lCHoa.has(h)) lCHoa.set(h, createEmptyAgg());
            addRowToAgg(lCHoa.get(h), r);
          });
          bCRows.forEach((r) => {
            const h = r.hoa || "-";
            cHoaSet.add(h);
            if (!bCHoa.has(h)) bCHoa.set(h, createEmptyAgg());
            addRowToAgg(bCHoa.get(h), r);
          });
          Array.from(cHoaSet).sort(compareHoaOrder).forEach((h) => {
            tableRows.push(buildPairedRow(
              slCounter++, divName, h,
              lCHoa.get(h) || createEmptyAgg(),
              bCHoa.get(h) || createEmptyAgg(),
              emptyGrant, "data", constName
            ));
          });
        });
      }

      const dGrantFmt = divGrantSum.toFixed(2);
      tableRows.push(buildPairedRow(
        "", divName, `${divName} ಒಟ್ಟು`,
        lDivTot, bDivTot,
        { num: divGrantSum, html: dGrantFmt, keyTxt: "" },
        "div-total", "-"
      ));
    });

    return { tableRows, liveEff: liveFiltered, baseEff: baseFiltered, activeDivs };
  }

  // =========================================================================
  // 5. STACKED-CELL DELTA RENDERING (EXACT MMR FORMAT + STACKED VALUES)
  // =========================================================================
  function getDeltaTone(metricKey, diff) {
    if (Math.abs(diff) < 0.005) return "neutral";
    if (HIGHER_IS_GOOD.has(metricKey)) return diff > 0 ? "good" : "bad";
    if (LOWER_IS_GOOD.has(metricKey)) return diff < 0 ? "good" : "bad";
    return diff > 0 ? "info-up" : "info-dn";
  }

  function fmtVal(n, isAmt) {
    const v = Number(n || 0);
    return isAmt ? v.toFixed(2) : String(Math.round(v));
  }

  function fmtDelta(diff, isAmt) {
    const abs = Math.abs(diff);
    const numStr = isAmt ? abs.toFixed(2) : String(Math.round(abs));
    const arrow = diff > 0 ? "▲ +" : "▼ -";
    return `${arrow}${numStr}`;
  }

  function renderStackedCellInner(liveVal, baseVal, metricKey, isAmt) {
    const lv = Number(liveVal || 0);
    const bv = Number(baseVal || 0);
    const mode = CMP_STATE.valueViewMode || "compare";

    if (mode === "base") {
      if (Math.abs(bv) < 0.005) {
        return `<span class="cmp-val-zero">${fmtVal(0, isAmt)}</span>`;
      }
      return `<span class="cmp-val-base-only" title="12-08-2026 Baseline">${fmtVal(bv, isAmt)}</span>`;
    }

    if (mode === "live") {
      if (Math.abs(lv) < 0.005) {
        return `<span class="cmp-val-zero">${fmtVal(0, isAmt)}</span>`;
      }
      return `<span class="cmp-val-live-only" title="Current Live Value">${fmtVal(lv, isAmt)}</span>`;
    }

    const diff = lv - bv;
    if (Math.abs(diff) < (isAmt ? 0.005 : 0.5)) {
      if (Math.abs(lv) < 0.005) {
        return `<span class="cmp-val-zero">${fmtVal(0, isAmt)}</span>`;
      }
      return `<div class="cmp-cell-same"><span class="cmp-val-same">${fmtVal(lv, isAmt)}</span><span class="cmp-eq-dot" title="Unchanged from 12-08-2026">=</span></div>`;
    }

    const tone = getDeltaTone(metricKey, diff);
    return `
      <div class="cmp-cell-stack">
        <span class="cmp-val-live" title="Live Value"><span class="cmp-lbl-live">Live :</span> ${fmtVal(lv, isAmt)}</span>
        <span class="cmp-delta-pill ${tone}" title="Change from 12-08-2026">${fmtDelta(diff, isAmt)}</span>
        <span class="cmp-val-base" title="12-08-2026 Baseline"><span class="cmp-lbl-old">Old :</span> ${fmtVal(bv, isAmt)}</span>
      </div>
    `;
  }

  function computeCmpGrantMergeMap(tableRows) {
    const spans = new Array(tableRows.length).fill(1);
    const isNonData = (r) =>
      !r || r.rowType === "divider" || r.rowType === "zone-total" || r.rowType === "div-total" ||
      r.rowType === "scptsp-head" || r.rowType === "scptsp-sub";

    const getKey = (r) => {
      if (isNonData(r)) return "";
      const txt = String(r.grantKeyTxt || "").trim();
      const m = txt.match(/\(Combined\s+(SCP|TSP)\)/i);
      if (!m) return "";
      return `${r.divLabel}||${m[1].toUpperCase()}||${txt}`;
    };

    let i = 0;
    while (i < tableRows.length) {
      const k = getKey(tableRows[i]);
      if (!k) { i++; continue; }
      let j = i + 1;
      while (j < tableRows.length && getKey(tableRows[j]) === k) j++;
      const span = j - i;
      if (span > 1) {
        spans[i] = span;
        for (let m = i + 1; m < j; m++) spans[m] = 0;
      }
      i = j;
    }
    return spans;
  }

  function getCmpVisibleColIndices() {
    const hiddenSet = new Set(CMP_STATE.hiddenCols || []);
    const allCols = getAwAllColIndices(
      CMP_STATE.abstractBy === "constituency",
      CMP_STATE.abstractBy === "scptsp"
    );
    const vis = allCols.filter((c) => !hiddenSet.has(c));
    return vis.length ? vis : [0];
  }

  function renderCmpCellHtml(row, cIdx, grantSpan) {
    if (row.rowType === "scptsp-head") {
      if (cIdx === 0) return `<td>${escapeHtml(row.slNo)}</td>`;
      if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.typeLabel || "")}</td>`;
      return `<td></td>`;
    }
    if (cIdx === 0) return `<td>${escapeHtml(row.slNo)}</td>`;
    if (cIdx === 1) return `<td class="aw-wrap-td">${escapeHtml(row.divLabel)}</td>`;
    if (cIdx === AW_CONST_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.constLabel || "-")}</td>`;
    if (cIdx === 2) return `<td class="aw-wrap-td">${escapeHtml(row.hoaLabel)}</td>`;
    if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.typeLabel || "")}</td>`;
    if (cIdx === 11) {
      if (grantSpan === 0) return "";
      if (grantSpan > 1) {
        return `<td class="aw-wrap-td" rowspan="${grantSpan}" style="vertical-align:middle;background:#FFFFFF;">${row.grantHtml}</td>`;
      }
      return `<td class="aw-wrap-td">${row.grantHtml}</td>`;
    }

    if (CMP_COL_META[cIdx]) {
      const m = CMP_COL_META[cIdx];
      return `<td class="cmp-stacked-td">${renderStackedCellInner(row.live[m.key], row.base[m.key], m.key, m.isAmt)}</td>`;
    }

    const stKey = AW_STATUS_COLS[cIdx - 17];
    if (stKey) {
      return `<td class="cmp-stacked-td">${renderStackedCellInner(row.live.status[stKey], row.base.status[stKey], "st_" + stKey, false)}</td>`;
    }
    return `<td>-</td>`;
  }

  function renderCompareTableOnly() {
    const wrapEl = document.getElementById("p3-compare-table-wrap");
    if (!wrapEl) return;

    const allTableRows = CMP_STATE.lastTableRows || [];
    const displayRows = allTableRows;

    if (!displayRows.length) {
      wrapEl.innerHTML = `<div class="filter-card" style="padding:16px;text-align:center;font-weight:700;">No matching rows found in the selected scope.</div>`;
      return;
    }

    const isMob = document.documentElement.classList.contains("is-mobile-phone");
    const mobBarHtml = isMob
      ? `<div class="mob-aw-mode-bar">
           <span>12-08-2026 vs Live (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</span>
           <div class="mob-aw-switch">
             <button type="button" class="${CMP_STATE.mobViewMode === "cards" ? "active" : ""}" data-cmp-mob-mode="cards">Cards</button>
             <button type="button" class="${CMP_STATE.mobViewMode === "table" ? "active" : ""}" data-cmp-mob-mode="table">Table</button>
           </div>
         </div>`
      : "";

    if (isMob && CMP_STATE.mobViewMode === "cards") {
      const cardsHtml = displayRows.map((row) => {
        if (row.rowType === "divider") return `<div class="mob-aw-divider">${escapeHtml(row.label)}</div>`;
        if (row.rowType === "scptsp-head") return `<div class="cmp-mob-scptsp-head">${escapeHtml(row.slNo)}. ${escapeHtml(row.typeLabel)}</div>`;
        const cls = row.rowType === "zone-total" ? " is-zone-total" : (row.rowType === "div-total" ? " is-div-total" : (row.rowType === "scptsp-sub" ? " is-scptsp-sub" : ""));
        const title = row.hoaLabel || row.typeLabel || row.divLabel || "-";
        const sub = [row.divLabel, row.constLabel && row.constLabel !== "-" && row.constLabel !== "ಎಲ್ಲಾ" ? row.constLabel : "", row.typeLabel && row.typeLabel !== "-" && row.hoaLabel ? row.typeLabel : ""].filter(Boolean).join(" • ");
        const metrics = [
          ["ಒಟ್ಟು ಕಾಮಗಾರಿ", row.live.tot_cnt, row.base.tot_cnt, "tot_cnt", false],
          ["ಒಟ್ಟು ಅಂದಾಜು ಮೊತ್ತ", row.live.tot_est, row.base.tot_est, "tot_est", true],
          ["2026-27 ವೆಚ್ಚ", row.live.exp_2627, row.base.exp_2627, "exp_2627", true],
          ["ಒಟ್ಟಾರೆ ವೆಚ್ಚ", row.live.total_exp, row.base.total_exp, "total_exp", true],
          ["ಬಾಕಿ ಬಿಲ್", row.live.pending_bill, row.base.pending_bill, "pending_bill", true],
          ["ಪೂರ್ಣಗೊಳಿಸಲು ಬಾಕಿ", row.live.bal_to_complete, row.base.bal_to_complete, "bal_to_complete", true],
          ["CP", row.live.status.CP, row.base.status.CP, "st_CP", false],
          ["P (ಪ್ರಗತಿ)", row.live.status.P, row.base.status.P, "st_P", false]
        ];
        return `
          <div class="mob-aw-card${cls}">
            <div class="mob-aw-head">
              <div style="min-width:0;flex:1;">
                <div class="mob-aw-title">${escapeHtml(title)}</div>
                <div class="mob-aw-sub">${escapeHtml(sub)}</div>
              </div>
            </div>
            <div class="mob-aw-grid">
              ${metrics.map(([lbl, lv, bv, key, isAmt]) => `
                <div class="mob-aw-metric">
                  <span>${lbl}</span>
                  ${renderStackedCellInner(lv, bv, key, isAmt)}
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }).join("");
      wrapEl.innerHTML = `${mobBarHtml}<div class="mob-aw-cards-wrap">${cardsHtml}</div>`;
      return;
    }

    // Exact 2026-27 Progress Report Table Format (Screenshot 1)
    const allActiveCols = getAwAllColIndices(
      CMP_STATE.abstractBy === "constituency",
      CMP_STATE.abstractBy === "scptsp"
    );
    const activeSet = new Set(allActiveCols);
    const visCols = getCmpVisibleColIndices();

    let hiddenBarHtml = "";
    const visibleHidden = (CMP_STATE.hiddenCols || []).filter((c) => activeSet.has(c));
    if (visibleHidden.length > 0) {
      const sortedHidden = [...visibleHidden].sort((a, b) => allActiveCols.indexOf(a) - allActiveCols.indexOf(b));
      const chipsHtml = sortedHidden
        .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-cmp-show-col="${cIdx}" title="Click to show column">+ ${escapeHtml(getAwHeaderLabel(cIdx))}</button>`)
        .join("");
      hiddenBarHtml = `
        <div class="aw-hidden-bar">
          <span>Hidden Columns (${sortedHidden.length}):</span>
          ${chipsHtml}
          <button type="button" class="aw-show-all-btn" data-cmp-show-all="1">Show All Columns</button>
        </div>
      `;
    }

    const mode = CMP_STATE.valueViewMode || "compare";
    const modeLegend = mode === "base"
      ? `Showing: <span class="cmp-leg-base-chip">12-08-2026 Baseline Only</span>`
      : (mode === "live"
        ? `Showing: <b>Live Values Only</b>`
        : `<b>Live :</b> Current • Middle: <b>Δ Change</b> • <span class="cmp-leg-base-chip">Old : 12-08-2026</span>`);
    const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ) &nbsp;|&nbsp; ${modeLegend}</th></tr>`;
    const headerRowHtml = `<tr>${visCols.map((cIdx) => `
      <th class="${getAwThClass(cIdx)}">
        <div class="aw-th-inner">
          <span>${escapeHtml(getAwHeaderLabel(cIdx))}</span>
          <button type="button" class="aw-col-hide-btn" data-cmp-hide-col="${cIdx}" title="Hide this column">✕</button>
        </div>
      </th>
    `).join("")}</tr>`;
    const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;

    const grantSpans = computeCmpGrantMergeMap(displayRows);
    const tbodyHtml = displayRows.map((row, rowIdx) => {
      if (row.rowType === "divider") {
        return `<tr class="aw-section-divider"><td colspan="${visCols.length}">${escapeHtml(row.label)}</td></tr>`;
      }
      const trCls = getAwRowCssClass(row.rowType);
      const cellsHtml = visCols.map((cIdx) => renderCmpCellHtml(row, cIdx, grantSpans[rowIdx])).join("");
      return `<tr class="${trCls}">${cellsHtml}</tr>`;
    }).join("");

    wrapEl.innerHTML = `
      ${mobBarHtml}
      ${hiddenBarHtml}
      <div class="ce-table-wrapper" style="max-height:680px;">
        <table class="aw-abstract-table cmp-aw-table">
          <thead>
            ${unitRowHtml}
            ${headerRowHtml}
            ${colNumRowHtml}
          </thead>
          <tbody>${tbodyHtml}</tbody>
        </table>
      </div>
    `;
  }

  // =========================================================================
  // 6. MAIN RENDER PIPELINE
  // =========================================================================
  function renderProgressComparePage() {
    const task = _renderProgressComparePageImpl();
    window.__miCmpPending = task;
    return task;
  }

  async function _renderProgressComparePageImpl() {
    const sec = document.getElementById("page-abstract");
    if (!sec) return;
    injectCompareReadabilityStyles();
    ensureValueViewToggleUi();
    bindReadOnlyGuards();
    bindCompareUiEvents();

    const ok = await ensureBaselineLoaded(false);
    if (!ok) return;

    // Use package-collapsed Live rows (same as Page 4) + 12-08-2026 baseline rows
    if (!window._awCollapsedCache || window._awCollapsedCache.ref !== STATE.masterRows) {
      window._awCollapsedCache = {
        ref: STATE.masterRows,
        rows: typeof collapsePackageRows === "function" ? collapsePackageRows(STATE.masterRows) : STATE.masterRows
      };
    }
    const liveRaw = window._awCollapsedCache.rows || [];
    const baseRaw = CMP_STATE.baselineRows || [];
    const normDs = getNormalizedCompareDatasets(liveRaw, baseRaw);
    const liveAll = normDs.liveRows;
    const baseAll = normDs.baseRows;

    const liveBasePool = CMP_STATE.overdueOnly ? liveAll.filter((r) => r.is_overdue) : liveAll;
    const baseBasePool = CMP_STATE.overdueOnly ? baseAll.filter((r) => r.is_overdue) : baseAll;
    const combinedPool = [...liveBasePool, ...baseBasePool];

    const triggerRerender = () => {
      if (isComparePageActive()) renderProgressComparePage();
    };
    const f = CMP_STATE.filters;

    // Canonicalize any already-selected H.O.A. filter values
    if (Array.isArray(f.hoa) && f.hoa.length > 0) {
      f.hoa = Array.from(new Set(f.hoa.map((h) => normDs.resolveHoa(h)).filter(Boolean)));
    }

    // Cascading Row 1 options (Division -> Sub-division -> District -> Taluk -> Constituency)
    const divOpts = buildOptionsList(combinedPool, "division_name");
    const afterDiv = f.div.length ? combinedPool.filter((r) => f.div.includes(r.division_name)) : combinedPool;
    const subdivOpts = buildOptionsList(afterDiv, "subdivision_name");
    const afterSub = f.subdiv.length ? afterDiv.filter((r) => f.subdiv.includes(r.subdivision_name)) : afterDiv;

    const distOpts = buildOptionsList(afterSub, "district_name");
    const forTaluk = f.district.length ? afterSub.filter((r) => f.district.includes(r.district_name)) : afterSub;
    const talukOpts = buildOptionsList(forTaluk, "taluk_name");
    const forConst = f.taluk.length ? forTaluk.filter((r) => f.taluk.includes(r.taluk_name)) : forTaluk;
    const constOpts = buildOptionsList(forConst, "constituency_name");

    // Default 17 H.O.A.s (exact same as 2026-27 Progress Report)
    const hoaOpts = buildOptionsList(combinedPool, "hoa");
    const availableHoas = hoaOpts.filter((o) => o !== ALL_OPTION);
    if (!CMP_STATE.hoaDefaultApplied && availableHoas.length > 0) {
      f.hoa = availableHoas.filter((h) => isDefaultAwHoa(h));
      CMP_STATE.hoaDefaultApplied = true;
    }

    // Status options
    const statusSet = new Set();
    afterSub.forEach((r) => {
      const st = String(r.status_raw || "").toUpperCase().trim();
      if (st && st !== "-") statusSet.add(st);
    });
    const orderedStatuses = [
      ...AW_STATUS_COLS.filter((s) => statusSet.has(s)),
      ...Array.from(statusSet).filter((s) => !AW_STATUS_COLS.includes(s)).sort()
    ];

    // Sync all 11 multiselect dropdowns + Cost range inputs
    syncCmpMultiSelect(document.getElementById("f-cmp-div"), divOpts, "div", triggerRerender, { pluralLabel: "Divisions" });
    syncCmpMultiSelect(document.getElementById("f-cmp-subdiv"), subdivOpts, "subdiv", triggerRerender, { pluralLabel: "Sub-divisions" });
    syncCmpMultiSelect(document.getElementById("f-cmp-district"), distOpts, "district", triggerRerender, { pluralLabel: "Districts" });
    syncCmpMultiSelect(document.getElementById("f-cmp-constituency"), constOpts, "constituency", triggerRerender, { pluralLabel: "Constituencies" });
    syncCmpMultiSelect(document.getElementById("f-cmp-taluk"), talukOpts, "taluk", triggerRerender, { pluralLabel: "Taluks" });

    syncCmpMultiSelect(document.getElementById("f-cmp-period"), AW_STATIC_PERIODS, "period", triggerRerender, { pluralLabel: "Periods" });
    syncCmpMultiSelect(document.getElementById("f-cmp-go"), AW_STATIC_FYS, "go", triggerRerender, { pluralLabel: "FYs" });
    syncCmpMultiSelect(document.getElementById("f-cmp-wo"), AW_STATIC_FYS, "wo", triggerRerender, { pluralLabel: "FYs" });
    syncCmpCostInputsUi();
    syncCmpMultiSelect(document.getElementById("f-cmp-hoa"), hoaOpts, "hoa", triggerRerender, {
      pluralLabel: "H.O.A. Selected",
      onResetDefaults: () => {
        f.hoa = availableHoas.filter((h) => isDefaultAwHoa(h));
        triggerRerender();
      }
    });

    syncCmpMultiSelect(document.getElementById("f-cmp-sf"), AW_STATIC_SF, "sf", triggerRerender, { pluralLabel: "Types" });
    syncCmpMultiSelect(document.getElementById("f-cmp-status"), orderedStatuses, "status", triggerRerender, { pluralLabel: "Statuses" });

    // Sync Grouping & Mode button active classes
    const isConstMode = CMP_STATE.abstractBy === "constituency";
    const isScpTspMode = CMP_STATE.abstractBy === "scptsp";
    const bDiv = document.getElementById("cmp-group-div-btn");
    const bConst = document.getElementById("cmp-group-const-btn");
    const bScp = document.getElementById("cmp-group-scptsp-btn");
    if (bDiv) bDiv.className = "aw-mode-btn" + (!isConstMode && !isScpTspMode ? " active-all" : "");
    if (bConst) bConst.className = "aw-mode-btn" + (isConstMode ? " active-all" : "");
    if (bScp) bScp.className = "aw-mode-btn" + (isScpTspMode ? " active-all" : "");

    const bAll = document.getElementById("cmp-mode-all-btn");
    const bOd = document.getElementById("cmp-mode-od-btn");
    if (bAll) bAll.className = "aw-mode-btn" + (!CMP_STATE.overdueOnly ? " active-all" : "");
    if (bOd) bOd.className = "aw-mode-btn" + (CMP_STATE.overdueOnly ? " active-od" : "");


    // Filter both datasets identically
    const liveFiltered = filterRowsForCompare(liveAll, true);
    const baseFiltered = filterRowsForCompare(baseAll, false);

    const { tableRows, liveEff, baseEff, activeDivs } = buildPairedAbstractRows(liveFiltered, baseFiltered);
    CMP_STATE.lastTableRows = tableRows;

    // Update section banner title & scope badge
    const modeTag = CMP_STATE.overdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";
    const grpTag = isScpTspMode ? "SCP - TSP Abs." : (isConstMode ? "Mathakshethra Wise" : "Division Wise");
    const titleEl = document.getElementById("p3-section-title");
    if (titleEl) {
      if (isScpTspMode) {
        titleEl.textContent = `Progress Compare (12-08-2026 vs Live) — SCP - TSP Abstract${CMP_STATE.overdueOnly ? " (Overdue Only)" : ""}`;
      } else if (isConstMode) {
        titleEl.textContent = `Progress Compare (12-08-2026 vs Live) — Mathakshethra Wise Abstract${CMP_STATE.overdueOnly ? " (Overdue Only)" : ""}`;
      } else {
        titleEl.textContent = `Progress Compare (12-08-2026 vs Live) — Zone & Division Wise Abstract${CMP_STATE.overdueOnly ? " (Overdue Only)" : ""}`;
      }
    }

    const fmtBadge = (arr) => (arr.length === 0 ? "ALL" : arr.length <= 2 ? arr.join(", ") : `${arr.length} Selected`);
    const badgeEl = document.getElementById("p3-scope-badge");
    if (badgeEl) {
      const hoaBadgeTxt = isScpTspMode ? "SCP & TSP (6 HOAs)" : fmtBadge(f.hoa);
      const diffCnt = liveEff.length - baseEff.length;
      const diffSign = diffCnt > 0 ? `+${diffCnt}` : `${diffCnt}`;
      badgeEl.textContent = `${modeTag} | ${grpTag} | Works: ${liveEff.length.toLocaleString("en-IN")} (${diffSign} vs ${baseEff.length.toLocaleString("en-IN")}) | Div: ${fmtBadge(f.div)} | H.O.A.: ${hoaBadgeTxt}`;
    }

    renderCompareTableOnly();
  }

  // =========================================================================
  // 7. UI EVENT BINDINGS
  // =========================================================================
  function bindCompareUiEvents() {
    if (window.__miCmpUiBound) return;
    window.__miCmpUiBound = true;

    const switchGroup = (key, label) => {
      if (CMP_STATE.abstractBy === key) return;
      const apply = async () => {
        CMP_STATE.abstractBy = key;
        await renderProgressComparePage();
      };
      if (window.miTransitionLoader) {
        window.miTransitionLoader.run("Loading " + label + "…", apply, {
          minMs: 280,
          settleMs: 60,
          fadeEl: document.getElementById("p3-compare-table-wrap")
        });
      } else {
        apply();
      }
    };

    const switchScopeMode = (overdueOnly, label) => {
      if (CMP_STATE.overdueOnly === overdueOnly) return;
      const apply = async () => {
        CMP_STATE.overdueOnly = overdueOnly;
        await renderProgressComparePage();
      };
      if (window.miTransitionLoader) {
        window.miTransitionLoader.run("Loading " + label + "…", apply, {
          minMs: 260,
          settleMs: 50,
          fadeEl: document.getElementById("p3-compare-table-wrap")
        });
      } else {
        apply();
      }
    };

    document.getElementById("cmp-group-div-btn")?.addEventListener("click", () => switchGroup("division", "Division Wise"));
    document.getElementById("cmp-group-const-btn")?.addEventListener("click", () => switchGroup("constituency", "Mathakshethra Wise"));
    document.getElementById("cmp-group-scptsp-btn")?.addEventListener("click", () => switchGroup("scptsp", "SCP - TSP Abstract"));

    document.getElementById("cmp-mode-all-btn")?.addEventListener("click", () => switchScopeMode(false, "All Works"));
    document.getElementById("cmp-mode-od-btn")?.addEventListener("click", () => switchScopeMode(true, "Overdue Works Only"));


    document.getElementById("cmp-toggle-filters-btn")?.addEventListener("click", () => {
      const sec = document.getElementById("page-abstract");
      const btn = document.getElementById("cmp-toggle-filters-btn");
      if (!sec || !btn) return;
      const isNowHidden = sec.classList.toggle("cmp-filters-hidden");
      btn.classList.toggle("is-hidden-mode", isNowHidden);
      btn.textContent = isNowHidden ? "▼ Show Filters" : "▲ Hide Filters";
    });

    // Cost range inputs
    let costTimer = null;
    const applyCost = (immediate = false) => {
      const minEl = document.getElementById("cmp-cost-min");
      const maxEl = document.getElementById("cmp-cost-max");
      if (!minEl || !maxEl) return;
      CMP_STATE.costRange = { min: minEl.value.trim(), max: maxEl.value.trim() };
      syncCmpCostInputsUi();
      clearTimeout(costTimer);
      if (immediate) renderProgressComparePage();
      else costTimer = setTimeout(renderProgressComparePage, 250);
    };
    ["cmp-cost-min", "cmp-cost-max"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", () => applyCost(false));
      document.getElementById(id)?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); applyCost(true); }
      });
    });
    document.getElementById("cmp-cost-clear")?.addEventListener("click", () => {
      CMP_STATE.costRange = { min: "", max: "" };
      syncCmpCostInputsUi();
      renderProgressComparePage();
    });

    // Column hide/show & mobile Cards/Table toggle inside table container
    const wrapEl = document.getElementById("p3-compare-table-wrap");
    if (wrapEl) {
      wrapEl.addEventListener("click", (e) => {
        const mobBtn = e.target.closest("[data-cmp-mob-mode]");
        if (mobBtn) {
          CMP_STATE.mobViewMode = mobBtn.getAttribute("data-cmp-mob-mode");
          renderCompareTableOnly();
          return;
        }
        const hideBtn = e.target.closest("[data-cmp-hide-col]");
        if (hideBtn) {
          const cIdx = parseInt(hideBtn.getAttribute("data-cmp-hide-col"), 10);
          if (getCmpVisibleColIndices().length <= 1) {
            alert("At least 1 column must remain visible.");
            return;
          }
          if (!CMP_STATE.hiddenCols.includes(cIdx)) {
            CMP_STATE.hiddenCols.push(cIdx);
            renderCompareTableOnly();
          }
          return;
        }
        const showBtn = e.target.closest("[data-cmp-show-col]");
        if (showBtn) {
          const cIdx = parseInt(showBtn.getAttribute("data-cmp-show-col"), 10);
          CMP_STATE.hiddenCols = CMP_STATE.hiddenCols.filter((x) => x !== cIdx);
          renderCompareTableOnly();
          return;
        }
        if (e.target.closest("[data-cmp-show-all]")) {
          CMP_STATE.hiddenCols = [];
          renderCompareTableOnly();
        }
      });
    }
  }

  // =========================================================================
  // 8. SIMPLE ZERO-BLINK GRADIENT LOADING SCREEN (PROGRESS COMPARE + SCP TSP)
  //    & INSTANT RETURN TO MAIN DASHBOARD FROM PROGRESS COMPARE
  // =========================================================================
  function upgradeSharedTransitionLoader() {
    if (window.__miTransLoaderUpgraded) return;
    const ov = document.getElementById("mi-trans-loader");
    const txtEl = ov ? ov.querySelector("#mi-tl-text") : null;
    if (!ov || !txtEl || !window.miTransitionLoader) return;
    window.__miTransLoaderUpgraded = true;

    const origShow = window.miTransitionLoader.show;
    const origHide = window.miTransitionLoader.hide;
    const origRun = window.miTransitionLoader.run;

    let heavyToken = 0;
    let heavyFailsafe = null;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const nextFrames = () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const applyTheme = (label, heavy) => {
      if (!heavy) {
        ov.removeAttribute("data-theme");
        return;
      }
      const low = String(label || "").toLowerCase();
      const isScp = low.includes("scp") || low.includes("tsp");
      ov.setAttribute("data-theme", isScp ? "scptsp" : "compare");
    };

    window.miTransitionLoader.show = function patchedShow(label, heavy) {
      applyTheme(label, heavy);
      return origShow.call(this, label, heavy);
    };

    window.miTransitionLoader.hide = function patchedHide() {
      clearTimeout(heavyFailsafe);
      return origHide.call(this);
    };

    window.miTransitionLoader.run = async function patchedRun(label, work, opts) {
      opts = opts || {};

      // Non-heavy (compact pill switches): keep original behavior
      if (!opts.heavy) {
        applyTheme(label, false);
        return origRun.call(this, label, work, opts);
      }

      // Heavy full-screen gradient transition (Progress Compare & SCP TSP Weekly):
      // 1) Fade in the 100%-opaque gradient screen first
      // 2) Render & paint the entire destination page BEHIND the opaque screen (no .mi-hold / no post-hide fadeIn)
      // 3) Smoothly fade OUT only the gradient screen -> zero blink, data already visible underneath
      const my = ++heavyToken;
      const minMs = Number(opts.minMs) || 460;
      const settleMs = Number(opts.settleMs) || 60;

      applyTheme(label, true);
      txtEl.textContent = label || "Loading…";
      ov.classList.add("heavy");
      const shownAt = performance.now();
      ov.classList.add("on");

      clearTimeout(heavyFailsafe);
      heavyFailsafe = setTimeout(() => {
        ov.classList.remove("on");
      }, 12000);

      // Let the gradient screen reach full opacity before changing pages
      await sleep(170);

      try {
        await work();
      } catch (err) {
        console.error("Transition work failed:", err);
      }

      // Ensure destination page is visible & fully painted BEFORE fading out the gradient veil
      if (opts.holdEl) opts.holdEl.classList.remove("mi-hold");
      if (opts.fadeEl) opts.fadeEl.classList.remove("mi-fade-in");

      if (settleMs > 0) await sleep(settleMs);
      await nextFrames();

      const remaining = Math.max(0, minMs - (performance.now() - shownAt));
      if (remaining > 0) await sleep(remaining);

      if (my !== heavyToken) return;
      clearTimeout(heavyFailsafe);
      ov.classList.remove("on");
    };
  }

  let navTransitionBusy = false;

  function bindSmoothCompareNavTransition() {
    if (window.__miCmpNavSmoothBound) return;
    const btn = document.getElementById("abstract-switch-btn");
    if (!btn) return;
    window.__miCmpNavSmoothBound = true;

    btn.addEventListener("click", (e) => {
      if (typeof STATE === "undefined" || typeof renderActivePage !== "function") return;
      e.preventDefault();
      e.stopImmediatePropagation();

      if (navTransitionBusy) return;

      const entering = STATE.activePage !== "abstract";

      // Coming back to Main Dashboard from Progress Compare: switch directly with NO loading screen
      if (!entering) {
        STATE.activePage = "dashboard";
        window.__miCmpPending = null;
        renderActivePage();
        if (typeof window.__miHudResync === "function") {
          requestAnimationFrame(() => window.__miHudResync());
        }
        return;
      }

      navTransitionBusy = true;
      upgradeSharedTransitionLoader();

      const apply = async () => {
        try {
          await ensureBaselineLoaded(true);
          STATE.activePage = "abstract";
          window.__miCmpPending = null;
          renderActivePage();
          if (window.__miCmpPending) {
            try { await window.__miCmpPending; } catch (_) {}
          }
        } finally {
          navTransitionBusy = false;
        }
      };

      if (window.miTransitionLoader) {
        window.miTransitionLoader.run("Loading Progress Comparison…", apply, {
          heavy: true,
          settleMs: 60,
          minMs: 460
        });
      } else {
        apply();
      }
    }, true);
  }

  function initCompareModuleShell() {
    injectCompareReadabilityStyles();
    removeUnusedToolbarItems();
    upgradeSharedTransitionLoader();
    bindSmoothCompareNavTransition();
    scheduleBaselinePreload();
  }

  if (document.head) {
    injectCompareReadabilityStyles();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCompareModuleShell, { once: true });
  } else {
    initCompareModuleShell();
  }

  window.renderProgressComparePage = renderProgressComparePage;
})();
