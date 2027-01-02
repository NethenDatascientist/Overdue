
    window.__miCoreLoaded = true;
    const CONFIG = {
      DEFAULT_SHEET_URL: "https://docs.google.com/spreadsheets/d/13W04z-fdU3RhuVJ5vQFRpK4BBSQRJWfscPqpr7Oj2Y8/edit?usp=sharing",
      FIREBASE_DB_URL: "https://ae-aee-overdue-default-rtdb.asia-southeast1.firebasedatabase.app"
    };

    const TARGET_SHEETS = [
      "4702_MOT", "4702-New Tanks", "4702-LIS", "4702_A&P", "PMKSY-SMI-RRR",
      "4702_Paschima Vahini", "4711__Other Flood Control", "4702-Kharland",
      "NABARD - New Tank", "KMERC", "NABARD - A&P",
      "NABARD_MOT", "NABARD - LIS", "other dept funds", "SCP (LIS)",
      "SCP (Borewell)", "SCP (Checkdam)", "TSP (Checkdam)", "TSP (Borewell)",
      "TSP (LIS)", "NABARD - Other Flood Control"
    ];

    const ALL_OPTION = "ALL";
    const UNSPECIFIED_LABEL = "Not Specified (Empty)";
    const UNASSIGNED_LABEL = "Unassigned (Empty)";
    const BAR_SHRINK_THRESHOLD = 250;
    const BAR_SHRINK_MAX_EXTRA = 18.0;

    let STATE = {
      activePage: "dashboard",
      activeLbCadre: "Assistant Engineer",
      activeChronicYr: "2",
      masterRows: [],
      diagRows: [],
      todayStr: "",
      lastSynced: "-",
      sourceLabel: "Initialising...",
      dataReady: false,
      videoEnded: false,
      dashboardRendered: false,
      overlayDismissed: false,
      sidebarAutoClosed: false,
      grantMap: {},
      allWorksOverdueOnly: false,
      awAbstractBy: "division",
      awHoaDefaultApplied: false,
      awFilters: {
        div: [],
        subdiv: [],
        ee: [],
        ta: [],
        as: [],
        period: [],
        go: [],
        wo: [],
        cost: [],
        hoa: [],
        sf: [],
        district: [],
        taluk: [],
        constituency: [],
        status: [],
        ae: [],
        aee: []
      },
      awCostRange: { min: "", max: "" },
      currentChronicExportRows: [],
      currentAbstractExportRows: [],
      currentAllWorksTableData: []
    };
    STATE.absCostRange = STATE.absCostRange || { min: "", max: "" };

    function parseAwCostBound(raw, defaultOp) {
      const s = String(raw ?? "").replace(/,/g, "").trim();
      if (!s) return { active: false, valid: true };
      const m = s.match(/^(>=|=>|<=|=<|>|<|=)?\s*(-?\d+(?:\.\d+)?)$/);
      if (!m) return { active: true, valid: false };
      let op = m[1] || defaultOp;
      if (op === "=>") op = ">=";
      if (op === "=<") op = "<=";
      return { active: true, valid: true, op, val: parseFloat(m[2]) };
    }

    function checkAwCostBound(num, b) {
      if (b.op === ">=") return num >= b.val;
      if (b.op === ">") return num > b.val;
      if (b.op === "<=") return num <= b.val;
      if (b.op === "<") return num < b.val;
      if (b.op === "=") return num === b.val;
      return true;
    }

    function evalCostRange(estCostVal, rangeObj) {
      const minB = parseAwCostBound(rangeObj?.min, ">=");
      const maxB = parseAwCostBound(rangeObj?.max, "<=");
      const useMin = minB.active && minB.valid;
      const useMax = maxB.active && maxB.valid;
      if (!useMin && !useMax) return true;
      const n = parseFloat(estCostVal);
      if (isNaN(n)) return false;
      if (useMin && !checkAwCostBound(n, minB)) return false;
      if (useMax && !checkAwCostBound(n, maxB)) return false;
      return true;
    }

    window.matchesAwCostRange = function matchesAwCostRange(estCostVal) {
      return evalCostRange(estCostVal, STATE.awCostRange);
    };

    window.matchesAbsCostRange = function matchesAbsCostRange(estCostVal) {
      return evalCostRange(estCostVal, STATE.absCostRange);
    };

    function syncRangePairUi(prefix, rangeObj) {
      const minEl = document.getElementById(`${prefix}-cost-min`);
      const maxEl = document.getElementById(`${prefix}-cost-max`);
      const clrEl = document.getElementById(`${prefix}-cost-clear`);
      const minVal = rangeObj?.min || "";
      const maxVal = rangeObj?.max || "";
      if (minEl && minEl.value !== minVal) minEl.value = minVal;
      if (maxEl && maxEl.value !== maxVal) maxEl.value = maxVal;
      if (minEl) minEl.classList.toggle("invalid", !parseAwCostBound(minVal, ">=").valid);
      if (maxEl) maxEl.classList.toggle("invalid", !parseAwCostBound(maxVal, "<=").valid);
      if (clrEl) clrEl.classList.toggle("show", Boolean(minVal.trim() || maxVal.trim()));
    }

    window.syncAwCostInputsUi = function syncAwCostInputsUi() {
      syncRangePairUi("aw", STATE.awCostRange);
    };

    window.syncAbsCostInputsUi = function syncAbsCostInputsUi() {
      syncRangePairUi("abs", STATE.absCostRange);
    };

    (function bindBothCostRangeInputs() {
      let timer = null;
      const applyFor = (prefix, immediate = false) => {
        const minEl = document.getElementById(`${prefix}-cost-min`);
        const maxEl = document.getElementById(`${prefix}-cost-max`);
        if (!minEl || !maxEl) return;
        const rangeObj = { min: minEl.value.trim(), max: maxEl.value.trim() };
        if (prefix === "aw") {
          STATE.awCostRange = rangeObj;
          syncAwCostInputsUi();
        } else {
          STATE.absCostRange = rangeObj;
          syncAbsCostInputsUi();
        }
        clearTimeout(timer);
        const run = () => {
          if (prefix === "aw" && typeof renderAllWorksPage === "function") renderAllWorksPage();
          else if (prefix === "abs" && typeof renderAbstractPage === "function") renderAbstractPage();
        };
        if (immediate) run();
        else timer = setTimeout(run, 250);
      };

      const getPrefix = (id) => {
        if (id === "aw-cost-min" || id === "aw-cost-max" || id === "aw-cost-clear") return "aw";
        if (id === "abs-cost-min" || id === "abs-cost-max" || id === "abs-cost-clear") return "abs";
        return "";
      };

      document.addEventListener("input", (e) => {
        const p = getPrefix(e.target?.id);
        if (p) applyFor(p, false);
      });
      document.addEventListener("keydown", (e) => {
        const p = getPrefix(e.target?.id);
        if (e.key === "Enter" && p) {
          e.preventDefault();
          applyFor(p, true);
        }
      });
      document.addEventListener("click", (e) => {
        const p = getPrefix(e.target?.id);
        if (p && e.target.id.endsWith("-clear")) {
          if (p === "aw") { STATE.awCostRange = { min: "", max: "" }; syncAwCostInputsUi(); }
          else { STATE.absCostRange = { min: "", max: "" }; syncAbsCostInputsUi(); }
          applyFor(p, true);
        }
      });
    })();
    const DEFAULT_AW_HOAS_NORM = new Set([
      "APB", "FMP", "KMERC", "K.M.E.R.C.", "K.M.E.R.C", "LIS", "MOT",
      "N FMP", "NFMP", "N-FMP", "N LIS", "NLIS", "N-LIS",
      "NMOT", "N MOT", "N-MOT", "NT",
      "PMKSY-SMI", "PMKSY-SMI-RRR", "PMKSY SMI", "PV",
      "SCP BOREWELL", "SCP CHECKDAM", "SCP LIS",
      "TSP BOREWELL", "TSP CHECKDAM", "TSP LIS"
    ]);

    function isDefaultAwHoa(hoaVal) {
      const norm = String(hoaVal || "").toUpperCase().replace(/\s+/g, " ").trim();
      return DEFAULT_AW_HOAS_NORM.has(norm);
    }

    const OTHER_DEPT_HOAS_NORM = new Set([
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
    ].map((h) => h.normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase()));

    function isOtherDeptHoa(hoaVal, sheetName = "") {
      const norm = String(hoaVal || "").normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
      if (OTHER_DEPT_HOAS_NORM.has(norm)) return true;
      return String(sheetName || "").toLowerCase().includes("other dept");
    }

    const AW_STATIC_PERIODS = ["<2 Years", "2-5 Years", "5-10 Years", "More than 10 years"];
    const AW_STATIC_FYS = [
      "2015-2016", "2016-2017", "2017-2018", "2018-2019", "2019-2020",
      "2020-2021", "2021-2022", "2022-2023", "2023-2024", "2024-2025",
      "2025-2026", "2026-2027"
    ];
    const AW_STATIC_COSTS = [
      "Less than 100", "0-200", "100-500", "200-500", "500-1000",
      "1000-2500", "2500-5000", "5000-10000", "More than 10000"
    ];
    const AW_STATIC_SF = [
      { value: "S", label: "S (ಮುಂದುವರೆದ)" },
      { value: "F", label: "F (ಹೊಸ)" }
    ];

    // =========================================================================
    // 1. INTRO CONTROLLER (WITH FAIL-SAFE UNLOCK)
    // =========================================================================
    const overlayEl = document.getElementById("intro-video-overlay");
    const statusTextEl = document.getElementById("intro-status-text");
    const spinnerEl = document.getElementById("intro-spinner-icon");
    const introStartTime = performance.now();

    function ensureDashboardRenderedBehindCurtain() {
      if (STATE.dashboardRendered || !STATE.dataReady) return;
      STATE.dashboardRendered = true;
      try {
        populateFilterDropdowns(true);
        renderActivePage();
      } catch (err) {
        console.error("Render error:", err);
      }
      if (spinnerEl) {
        spinnerEl.className = "intro-spinner done";
        spinnerEl.textContent = "✓";
      }
      if (statusTextEl) statusTextEl.textContent = "Dashboard Ready";
    }

    function dismissOverlayAndRender(forceNow = false) {
      if (STATE.overlayDismissed) return;
      STATE.overlayDismissed = true;

      if (STATE.dataReady) {
        ensureDashboardRenderedBehindCurtain();
      } else if (forceNow) {
        try {
          populateFilterDropdowns(true);
          renderActivePage();
        } catch (e) {}
      }

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (overlayEl) {
            overlayEl.classList.add("hidden-overlay");
            setTimeout(() => {
              overlayEl.style.display = "none";
            }, 500);
          }
          setTimeout(() => {
            if (window.miOdoRelease) window.miOdoRelease();
          }, 260);
          (function waitForChartThenPreload(t0) {
            const chartPending = typeof Plotly === "undefined" &&
              !document.documentElement.classList.contains("is-mobile-phone") &&
              Date.now() - t0 < 8000;
            if (chartPending) { setTimeout(() => waitForChartThenPreload(t0), 500); return; }
            if (window.requestIdleCallback) window.requestIdleCallback(preloadExportToolsInBackground, { timeout: 5000 });
            else setTimeout(preloadExportToolsInBackground, 1500);
          })(Date.now());
        });
      });
    }
      // =========================================================================
    // CROSS-BROWSER DOWNLOAD & PDF PRINT RELIABILITY ENGINE (CHROME + FIREFOX)
    // =========================================================================
    function miSanitizeFileName(name, fallback = "Report") {
      const cleaned = String(name || fallback)
        .replace(/[\u0000-\u001F\u007F\\/:*?"<>|]+/g, "_")
        .replace(/\s+/g, " ")
        .trim();
      return cleaned || fallback;
    }

    function miDownloadBlob(blob, filename) {
      if (!blob) return false;
      const safeName = miSanitizeFileName(filename, "Download");
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = safeName;
        a.rel = "noopener";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        requestAnimationFrame(() => {
          if (a.parentNode) a.parentNode.removeChild(a);
        });
        // 15s revoke delay ensures Firefox never cancels an in-flight download
        setTimeout(() => {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }, 15000);
        return true;
      } catch (err) {
        console.error("Blob download failed:", err);
        return false;
      }
    }

    function miPatchXlsxWriteFile() {
      if (typeof XLSX === "undefined" || !XLSX || XLSX.__miSafePatched) return;
      const origWriteFile = typeof XLSX.writeFile === "function" ? XLSX.writeFile.bind(XLSX) : null;
      XLSX.writeFile = function (wb, filename, opts) {
        const safeName = miSanitizeFileName(filename || "Export.xlsx", "Export.xlsx");
        try {
          const out = XLSX.write(wb, {
            bookType: "xlsx",
            type: "array",
            compression: true,
            ...(opts || {})
          });
          const blob = new Blob([out], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          });
          if (miDownloadBlob(blob, safeName)) return;
        } catch (err) {
          console.warn("Safe XLSX Blob write fallback:", err);
        }
        if (origWriteFile) origWriteFile(wb, safeName, opts);
      };
      XLSX.__miSafePatched = true;
    }

    let __miXlsxLoadPromise = null;
    function ensureXlsxLoaded() {
      if (typeof XLSX !== "undefined" && XLSX && XLSX.utils) {
        miPatchXlsxWriteFile();
        return Promise.resolve(XLSX);
      }
      if (__miXlsxLoadPromise) return __miXlsxLoadPromise;

      const urls = [
        "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js",
        "https://unpkg.com/xlsx-js-style@1.2.0/dist/xlsx.bundle.js"
      ];

      const tryLoad = (idx) => new Promise((resolve, reject) => {
        if (idx >= urls.length) {
          reject(new Error("Could not load Excel export library. Please check internet connection."));
          return;
        }
        const s = document.createElement("script");
        s.src = urls[idx];
        s.async = true;
        s.onload = () => {
          if (typeof XLSX !== "undefined" && XLSX && XLSX.utils) {
            miPatchXlsxWriteFile();
            resolve(XLSX);
          } else {
            tryLoad(idx + 1).then(resolve, reject);
          }
        };
        s.onerror = () => {
          s.remove();
          tryLoad(idx + 1).then(resolve, reject);
        };
        document.head.appendChild(s);
      });

      __miXlsxLoadPromise = tryLoad(0).catch((err) => {
        __miXlsxLoadPromise = null;
        throw err;
      });
      return __miXlsxLoadPromise;
    }

    function miPrintHtmlAsPdf(html, fileName = "Report", frameId = "mi-pdf-print-frame", onDone = null) {
      const safeTitle = miSanitizeFileName(fileName, "Report");
      const cleanHtml = String(html || "").replace(
        /<script>\s*window\.addEventListener\(\s*["']load["'][\s\S]*?window\.print\(\)[\s\S]*?<\/script>/gi,
        ""
      );

      const old = document.getElementById(frameId);
      if (old) old.remove();

      const iframe = document.createElement("iframe");
      iframe.id = frameId;
      // Rendered off-screen (NOT visibility:hidden or 0x0) so Firefox lays out pages & Kannada fonts reliably
      iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1120px;height:800px;border:0;opacity:0;pointer-events:none;";
      document.body.appendChild(iframe);

      const iWin = iframe.contentWindow;
      const iDoc = iWin.document;
      iDoc.open();
      iDoc.write(cleanHtml);
      iDoc.close();

      const prevTitle = document.title;
      let printed = false;
      let cleaned = false;

      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        document.title = prevTitle;
        if (typeof onDone === "function") {
          try { onDone(); } catch (_) {}
        }
        setTimeout(() => {
          if (iframe.parentNode) iframe.remove();
        }, 1500);
      };

      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        document.title = safeTitle;
        try { iWin.onafterprint = cleanup; } catch (_) {}
        const fallbackTimer = setTimeout(cleanup, 120000);
        try {
          iWin.focus();
          iWin.print();
        } catch (err) {
          console.error("Print trigger failed:", err);
          clearTimeout(fallbackTimer);
          cleanup();
        }
      };

      const waitAndPrint = () => {
        const fontReady = (iDoc.fonts && iDoc.fonts.ready) ? iDoc.fonts.ready : Promise.resolve();
        Promise.race([
          fontReady,
          new Promise((resolve) => setTimeout(resolve, 1200))
        ]).then(() => setTimeout(triggerPrint, 120));
      };

      if (iDoc.readyState === "complete") {
        waitAndPrint();
      } else {
        let started = false;
        const kick = () => { if (!started) { started = true; waitAndPrint(); } };
        iframe.addEventListener("load", kick, { once: true });
        setTimeout(kick, 800);
      }
    }

    function preloadExportToolsInBackground() {
      if (window.__miBgToolsQueued) return;
      window.__miBgToolsQueued = true;
      ensureXlsxLoaded().catch((e) => console.warn("Background XLSX preload skipped:", e));
      if (typeof mammoth === "undefined") {
        const s = document.createElement("script");
        s.src = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js";
        s.async = true;
        document.head.appendChild(s);
      }
    }
      function playMiAiStackEntrance() {
      // Tech-stack flying-into-bot animation disabled per request
      return;
      if (window._miAiStackAnimPlayed) return;
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;
      const launcher = document.getElementById("mi-ai-launcher");
      if (!launcher) return;
      window._miAiStackAnimPlayed = true;

      const items = [
        {
          key: "aistudio",
          name: "Google AI<br>Studio",
          svg: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><defs><linearGradient id="flyAiStudioGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#1A73E8"/><stop offset="55%" stop-color="#4285F4"/><stop offset="100%" stop-color="#7C3AED"/></linearGradient></defs><rect x="2" y="2" width="20" height="20" rx="6" fill="url(#flyAiStudioGrad)"/><path d="M11 6.2C11.5 9.2 13.8 11.5 16.8 12C13.8 12.5 11.5 14.8 11 17.8C10.5 14.8 8.2 12.5 5.2 12C8.2 11.5 10.5 9.2 11 6.2Z" fill="#FFFFFF"/><path d="M17.2 5.4C17.4 6.5 18.2 7.3 19.3 7.5C18.2 7.7 17.4 8.5 17.2 9.6C17 8.5 16.2 7.7 15.1 7.5C16.2 7.3 17 6.5 17.2 5.4Z" fill="#BFDBFE"/></svg>`
        },
        {
          key: "js",
          name: "JavaScript",
          svg: `<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#F7DF1E"/><text x="12.3" y="16.2" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-weight="900" font-size="10.5" fill="#0F172A">JS</text></svg>`
        },
        {
          key: "gsheet",
          name: "G-Sheets",
          svg: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#0F9D58"/><path d="M14 2v5h5" fill="#87CEAC"/><rect x="7" y="10.5" width="10" height="7.5" rx="1" stroke="#FFFFFF" stroke-width="1.3"/><line x1="7" y1="14.2" x2="17" y2="14.2" stroke="#FFFFFF" stroke-width="1.2"/><line x1="11.2" y1="10.5" x2="11.2" y2="18" stroke="#FFFFFF" stroke-width="1.2"/></svg>`
        },
        {
          key: "vercel",
          name: "Vercel",
          svg: `<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#0F172A"/><path d="M12 6.6L18 16.8H6L12 6.6Z" fill="#FFFFFF"/></svg>`
        }
      ];

      const layer = document.createElement("div");
      layer.id = "mi-ai-fly-layer";
      layer.innerHTML = `<div class="mi-ai-fly-stage">${items.map((it) =>
        `<div class="mi-ai-fly-chip" data-stack="${it.key}"><span class="mi-ai-fly-orb">${it.svg}</span><span class="mi-ai-fly-label">${it.name}</span></div>`
      ).join("")}</div>`;
      document.body.appendChild(layer);

      const chips = Array.from(layer.querySelectorAll(".mi-ai-fly-chip"));

      // Phase 1: Staggered pop-in in the center area
      chips.forEach((chip, i) => {
        setTimeout(() => chip.classList.add("popped"), 40 + i * 75);
      });

      const spawnRing = () => {
        const b = launcher.getBoundingClientRect();
        const ring = document.createElement("span");
        ring.className = "mi-ai-absorb-ring";
        ring.style.left = `${b.left + b.width / 2}px`;
        ring.style.top = `${b.top + b.height / 2}px`;
        ring.style.width = `${b.width + 10}px`;
        ring.style.height = `${b.height + 10}px`;
        layer.appendChild(ring);
        setTimeout(() => ring.remove(), 650);
      };

      // Phase 2: Fly each logo chip into the Ask MI AI button & glow on arrival
      const flyStartDelay = 1300; // logos hover ~0.5 s longer so the KPI number roll and the logos are on screen together
      chips.forEach((chip, i) => {
        setTimeout(() => {
          const cRect = chip.getBoundingClientRect();
          const bRect = launcher.getBoundingClientRect();
          const dx = (bRect.left + bRect.width / 2) - (cRect.left + cRect.width / 2);
          const dy = (bRect.top + bRect.height / 2) - (cRect.top + cRect.height / 2);

          chip.classList.add("flying");
          chip.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.18)`;
          chip.style.opacity = "0";
        }, flyStartDelay + i * 115);

        // Glow + pulse ring right as each chip enters the button
        setTimeout(() => {
          launcher.classList.add("mi-ai-charging");
          spawnRing();
        }, flyStartDelay + 540 + i * 115);
      });

      // Phase 3: Settle button glow and clean up overlay cleanly
      setTimeout(() => {
        launcher.classList.remove("mi-ai-charging");
      }, flyStartDelay + 1480);

      setTimeout(() => {
        layer.remove();
      }, flyStartDelay + 1750);
    }
    function checkDismissOverlay() {
   if (STATE.dataReady) {
     dismissOverlayAndRender(false);
   }
 }

    const skipBtn = document.getElementById("skip-intro-btn");
    if (skipBtn) {
      skipBtn.addEventListener("click", () => {
        STATE.videoEnded = true;
        dismissOverlayAndRender(true);
      });
    }
    if (window.__miSkipRequested) {
      STATE.videoEnded = true;
      dismissOverlayAndRender(true);
    }

    // =========================================================================
    // 2. DATE, COST & STRING HELPER FUNCTIONS
    // =========================================================================
    function getTodayIST() {
      const istDate = new Date(Date.now() + 19800000);
      const y = istDate.getUTCFullYear();
      const m = istDate.getUTCMonth() + 1;
      const d = istDate.getUTCDate();
      return {
        y, m, d,
        dateObj: new Date(Date.UTC(y, m - 1, d)),
        formatted: `${String(d).padStart(2, "0")}-${String(m).padStart(2, "0")}-${y}`
      };
    }

    function getISTTimestamp() {
      return new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true
      });
    }

    function parseISTSyncTimestamp(raw) {
      if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
      const s = String(raw || "").replace(/[\u00A0\u202F]/g, " ").trim();
      if (!s || s === "-") return 0;
      const m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(am|pm))?/i);
      if (!m) return 0;
      const day = parseInt(m[1], 10);
      const mon = parseInt(m[2], 10);
      const yr = parseInt(m[3], 10);
      let hr = parseInt(m[4], 10);
      const min = parseInt(m[5], 10);
      const sec = m[6] ? parseInt(m[6], 10) : 0;
      const ampm = m[7] ? m[7].toLowerCase() : "";
      if (ampm === "pm" && hr < 12) hr += 12;
      else if (ampm === "am" && hr === 12) hr = 0;
      if (mon < 1 || mon > 12 || day < 1 || day > 31 || hr > 23 || min > 59 || sec > 59) return 0;
      return Date.UTC(yr, mon - 1, day, hr, min, sec) - 19800000;
    }

    function getSnapshotSyncTimeMs(snap) {
      if (!snap || typeof snap !== "object") return 0;
      const parsed = parseISTSyncTimestamp(snap.lastSynced);
      if (parsed > 0) return parsed;
      return (typeof snap.syncedAt === "number" && Number.isFinite(snap.syncedAt) && snap.syncedAt > 0)
        ? snap.syncedAt
        : 0;
    }

    function normalizeText(val) {
      if (val === null || val === undefined) return "";
      if (val instanceof Date && !isNaN(val)) {
        const d = String(val.getUTCDate()).padStart(2, "0");
        const m = String(val.getUTCMonth() + 1).padStart(2, "0");
        const y = val.getUTCFullYear();
        return `${d}-${m}-${y}`;
      }
      return String(val).replace(/\s+/g, " ").trim();
    }

    function parseIndianDate(rawVal) {
      if (rawVal === null || rawVal === undefined || rawVal === "") return null;
      if (rawVal instanceof Date && !isNaN(rawVal)) {
        return new Date(Date.UTC(rawVal.getFullYear(), rawVal.getMonth(), rawVal.getDate()));
      }
      if (typeof rawVal === "number" && rawVal > 10000 && rawVal < 80000) {
        const utcDays = Math.floor(rawVal - 25569);
        const d = new Date(utcDays * 86400 * 1000);
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      }
      let s = normalizeText(rawVal);
      if (!s || ["-", "--", "---", "NIL", "NA", "N/A", "NONE"].includes(s.toUpperCase())) return null;
      s = s.replace(/[./]/g, "-").trim();
      const m = s.match(/(\d{1,4})-(\d{1,2})-(\d{1,4})/);
      if (m) {
        let p1 = parseInt(m[1], 10), p2 = parseInt(m[2], 10), p3 = parseInt(m[3], 10);
        let yr, mo, da;
        if (p1 > 31) { yr = p1; mo = p2; da = p3; }
        else { da = p1; mo = p2; yr = p3 < 100 ? p3 + 2000 : p3; }
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          return new Date(Date.UTC(yr, mo - 1, da));
        }
      }
      return null;
    }

    function formatDateObj(dt) {
      if (!dt) return "";
      const d = String(dt.getUTCDate()).padStart(2, "0");
      const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const y = dt.getUTCFullYear();
      return `${d}-${m}-${y}`;
    }

    function isEmptyDate(rawVal) {
      if (rawVal === null || rawVal === undefined) return true;
      const dt = parseIndianDate(rawVal);
      if (dt) return false;
      const s = normalizeText(rawVal).toUpperCase();
      return ["", "-", "--", "---", "NIL", "NA", "N/A", "NONE", "NAT"].includes(s);
    }

    function daysInMonth(year, month1Based) {
      return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
    }

    function calcOverdueDuration(targetDt, todayDt) {
      if (!targetDt || targetDt >= todayDt) return "-";
      let y = todayDt.getUTCFullYear() - targetDt.getUTCFullYear();
      let m = (todayDt.getUTCMonth() + 1) - (targetDt.getUTCMonth() + 1);
      let d = todayDt.getUTCDate() - targetDt.getUTCDate() + 1;

      if (d <= 0) {
        m -= 1;
        const curM = todayDt.getUTCMonth() + 1;
        const prevM = curM > 1 ? curM - 1 : 12;
        const prevY = curM > 1 ? todayDt.getUTCFullYear() : todayDt.getUTCFullYear() - 1;
        d += daysInMonth(prevY, prevM);
      }
      if (m < 0) {
        y -= 1;
        m += 12;
      }
      const dim = daysInMonth(todayDt.getUTCFullYear(), todayDt.getUTCMonth() + 1);
      if (d > dim) {
        d -= dim;
        m += 1;
        if (m >= 12) { m -= 12; y += 1; }
      }
      const parts = [];
      if (y > 0) parts.push(`${y} year${y > 1 ? "s" : ""}`);
      if (m > 0) parts.push(`${m} month${m > 1 ? "s" : ""}`);
      if (d > 0) parts.push(`${d} day${d > 1 ? "s" : ""}`);
      return parts.length ? `(${parts.join(", ")})` : "(0 days)";
    }

    function getAgeBuckets(targetDt, todayDt) {
      if (!targetDt || targetDt >= todayDt) return { age_bucket: "Unknown", tree_bucket: "Unknown" };
      const days = Math.floor((todayDt - targetDt) / 86400000);
      let age_bucket = "5. > 5 Years (Chronic)";
      if (days <= 180) age_bucket = "1. < 6 Months";
      else if (days <= 365) age_bucket = "2. 6 – 12 Months";
      else if (days <= 730) age_bucket = "3. 1 – 2 Years";
      else if (days <= 1825) age_bucket = "4. 2 – 5 Years";

      let tree_bucket = "4+ Years";
      if (days <= 180) tree_bucket = "Under 6 Months";
      else if (days <= 365) tree_bucket = "6 Months to 1 Year";
      else if (days <= 730) tree_bucket = "1 - 2 Years";
      else if (days <= 1095) tree_bucket = "2 - 3 Years";
      else if (days <= 1460) tree_bucket = "3 - 4 Years";

      return { age_bucket, tree_bucket };
    }

    function extractFinancialYear(rawVal) {
      if (rawVal === null || rawVal === undefined || rawVal === "") return "";
      const dt = parseIndianDate(rawVal);
      if (dt) {
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth() + 1;
        return m >= 4 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
      }
      const s = normalizeText(rawVal);
      const fyMatch = s.match(/(20\d{2})\s*[-/]\s*(\d{2,4})/);
      if (fyMatch) {
        const y1 = parseInt(fyMatch[1], 10);
        const nextYr = y1 + 1;
        if (fyMatch[2].length === 2 && parseInt(fyMatch[2], 10) === (nextYr % 100)) return `${y1}-${nextYr}`;
        if (fyMatch[2].length === 4 && parseInt(fyMatch[2], 10) === nextYr) return `${y1}-${nextYr}`;
      }
      return "";
    }

    function parseCostNumber(rawVal) {
      if (rawVal === null || rawVal === undefined || rawVal === "") return NaN;
      if (typeof rawVal === "number") return rawVal;
      const cleaned = String(rawVal).replace(/,/g, "").match(/-?\d+(\.\d+)?/);
      return cleaned ? parseFloat(cleaned[0]) : NaN;
    }

    function getOverduePeriodCategory(targetDt, todayDt) {
      if (!targetDt || targetDt >= todayDt) return "";
      const days = Math.floor((todayDt - targetDt) / 86400000);
      if (days <= 730) return "<2 Years";
      if (days <= 1825) return "2-5 Years";
      if (days <= 3650) return "5-10 Years";
      return "More than 10 years";
    }

    function deriveOverduePeriodFromRow(r, todayDt) {
      if (r.od_period) return r.od_period;
      if (!r.is_overdue) return "";
      const dt = parseIndianDate(r.target_date);
      if (dt) return getOverduePeriodCategory(dt, todayDt);
      if (r.tree_bucket === "Under 6 Months" || r.tree_bucket === "6 Months to 1 Year" || r.tree_bucket === "1 - 2 Years") return "<2 Years";
      if (r.tree_bucket === "2 - 3 Years" || r.tree_bucket === "3 - 4 Years") return "2-5 Years";
      const yrMatch = String(r.overdue_by || "").match(/(\d+)\s*year/i);
      if (yrMatch) {
        const yrs = parseInt(yrMatch[1], 10);
        if (yrs < 2) return "<2 Years";
        if (yrs < 5) return "2-5 Years";
        if (yrs <= 10) return "5-10 Years";
        return "More than 10 years";
      }
      return "2-5 Years";
    }

    function isValidDivisionText(val) {
      if (!val) return false;
      const upper = val.toUpperCase().trim();
      if (["-", "--", "---", "NIL", "NA", "N/A", "NONE", "NAN", "NAT", "NULL", "0"].includes(upper)) return false;
      if (!/[a-zA-Z\u0C80-\u0CFF]/.test(val)) return false;
      if (["ವಿಭಾಗ", "ವಿಭಾಗದ ಹೆಸರು", "ಒಟ್ಟು", "ಒಟ್ಟು ಮೊತ್ತ", "ಮಹಾ ಒಟ್ಟು"].includes(val)) return false;
      if (["DIVISION", "DIVISION NAME", "TOTAL", "GRAND TOTAL", "SUB TOTAL"].includes(upper)) return false;
      if (val.startsWith("ಒಟ್ಟು ") || val.endsWith(" ಒಟ್ಟು") || upper.startsWith("TOTAL ")) return false;
      return true;
    }

    function mapOptionalField(name) {
      if (!name) return UNSPECIFIED_LABEL;
      const upper = name.toUpperCase().trim();
      if (["NAN", "NONE", "-", "--", "---", "NIL", "NA", "N/A", "0", "ಇಲ್ಲ", "ಖಾಲಿ"].includes(upper) || !/[a-zA-Z\u0C80-\u0CFF]/.test(name)) {
        return UNSPECIFIED_LABEL;
      }
      if (
        name.length > 75 || name.includes("ಒಟ್ಟು") || upper.includes("TOTAL") ||
        ["ಉಪವಿಭಾಗ", "ಉಪ ವಿಭಾಗ", "ಉಪವಿಭಾಗದ ಹೆಸರು"].includes(name) ||
        ["EXECUTIVE ENGINEER", "TECHNICAL ASSISTANT", "ACCOUNT SUPERINTENDENT", "ACCOUNTS SUPERINTENDENT"].includes(upper)
      ) {
        return UNSPECIFIED_LABEL;
      }
      return name;
    }

    function mapOfficerOrUnassigned(name) {
      if (!name) return UNASSIGNED_LABEL;
      const upper = name.toUpperCase().trim();
      if (["NAN", "NONE", "-", "--", "---", "NIL", "NA", "N/A", "0", "ಇಲ್ಲ", "ಖಾಲಿ"].includes(upper) || /^\d+$/.test(name)) {
        return UNASSIGNED_LABEL;
      }
      if (name.length > 65 || name.includes("ಒಟ್ಟು") || upper.includes("TOTAL") || name.includes("ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು") || name.includes("ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು")) {
        return UNASSIGNED_LABEL;
      }
      return name;
    }
    function isConstituencyHeader(norm, upper) {
      const kn = String(norm || "")
        .normalize("NFC")
        .replace(/[\u200B-\u200D\uFEFF]/g, "")
        .replace(/\u0CC6\u0CD5/g, "\u0CC7") // Nudi split ೆ + ೕ -> ೇ
        .replace(/\u0CBF\u0CD5/g, "\u0CC0") // ಿ + ೕ -> ೀ
        .replace(/\u0CCA\u0CD5/g, "\u0CCB") // ೊ + ೕ -> ೋ
        .replace(/[\s:.\-_()\/]+/g, "");
      if (!kn && !upper) return false;
      if (kn.includes("ಕಾಮಗಾರಿ") || kn.includes("ಲೆಕ್ಕ")) return false;
      return (
        kn.includes("ಮತಕ್ಷೇತ್ರ") ||
        kn.includes("ಮತಕ್ಷೆತ್ರ") ||
        kn.includes("ಮತಕ್ಶೇತ್ರ") ||
        kn.includes("ವಿಧಾನಸಭಾ") ||
        kn.includes("ವಿಧಾನಸಭೆ") ||
        kn.includes("ಕ್ಷೇತ್ರ") ||
        kn.includes("ಕ್ಷೆತ್ರ") ||
        upper.includes("CONSTITUENCY") ||
        upper.includes("ASSEMBLY")
      );
    }
      function findMatchingColumnIndices(headers) {
      const map = {};
      const cleanKnHdr = (s) =>
        normalizeText(s)
          .normalize("NFC")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .replace(/\u0CC6\u0CD5/g, "\u0CC7")
          .replace(/\u0CBF\u0CD5/g, "\u0CC0")
          .replace(/\u0CCA\u0CD5/g, "\u0CCB");

      headers.forEach((col, idx) => {
        const norm = cleanKnHdr(col);
        const upper = norm.toUpperCase();
        const compact = norm.replace(/[\s\-_]+/g, "");
        const dotClean = upper.replace(/[\s.\-_()\/]+/g, "");
        if ((norm === "ವಿಭಾಗ" || norm === "ವಿಭಾಗದ ಹೆಸರು") && map.division === undefined) map.division = idx;
        else if ((compact === "ಉಪವಿಭಾಗ" || compact === "ಉಪವಿಭಾಗದಹೆಸರು") && map.subdivision === undefined) map.subdivision = idx;
        else if (upper === "EXECUTIVE ENGINEER" && map.ee === undefined) map.ee = idx;
        else if (upper === "TECHNICAL ASSISTANT" && map.ta === undefined) map.ta = idx;
        else if ((upper === "ACCOUNT SUPERINTENDENT" || upper === "ACCOUNTS SUPERINTENDENT") && map.as_off === undefined) map.as_off = idx;
        else if ((dotClean === "DIVAE" || dotClean === "DIVISIONAE" || dotClean === "DIVNASSISTANTENGINEER") && map.div_ae === undefined) map.div_ae = idx;
        else if ((dotClean === "DIVAEE" || dotClean === "DIVISIONAEE" || dotClean === "DIVNASSISTANTEXECUTIVEENGINEER") && map.div_aee === undefined) map.div_aee = idx;
        else if ((dotClean === "SEAE" || dotClean === "SEOFFICEAE" || dotClean === "SUPERINTENDINGENGINEERAE") && map.se_ae === undefined) map.se_ae = idx;
        else if ((dotClean === "SEAEE" || dotClean === "SEOFFICEAEE" || dotClean === "SUPERINTENDINGENGINEERAEE") && map.se_aee === undefined) map.se_aee = idx;
        else if ((dotClean === "SETA" || dotClean === "SEOFFICETA" || dotClean === "SUPERINTENDINGENGINEERTA") && map.se_ta === undefined) map.se_ta = idx;
        else if ((dotClean === "CEAE" || dotClean === "CEOFFICEAE" || dotClean === "CHIEFENGINEERAE") && map.ce_ae === undefined) map.ce_ae = idx;
        else if ((dotClean === "CETA" || dotClean === "CEOFFICETA" || dotClean === "CHIEFENGINEERTA") && map.ce_ta === undefined) map.ce_ta = idx;
        else if ((dotClean === "SE" || dotClean === "SUPERINTENDINGENGINEER") && map.se === undefined) map.se = idx;
        else if ((dotClean.startsWith("OFFICECONCERNED") || upper.includes("OFFICE CONCERNED")) && map.office_pending === undefined) map.office_pending = idx;
        else if (["ಕಾಮಗಾರಿ ಹೆಸರು", "ಕಾಮಗಾರಿಯ ಹೆಸರು", "ಕಾಮಗಾರಿಗಳ ಹೆಸರು", "WORK NAME", "NAME OF WORK"].includes(norm) && map.work_name === undefined) map.work_name = idx;
        else if ((compact === "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ" || compact === "ಲೆಕ್ಕಶೀರ್ಷಿಕೆಹೆಸರು") && map.hoa === undefined) map.hoa = idx;
        else if ((norm === "ಜಿಲ್ಲೆ" || norm === "ಜಿಲ್ಲೆಯ ಹೆಸರು" || upper === "DISTRICT") && map.district === undefined) map.district = idx;
        else if ((norm === "ತಾಲ್ಲೂಕು" || norm === "ತಾಲೂಕು" || norm === "ತಾಲ್ಲೂಕಿನ ಹೆಸರು" || upper === "TALUK" || upper === "TALUKA") && map.taluk === undefined) map.taluk = idx;
        else if (isConstituencyHeader(norm, upper) && map.constituency === undefined) map.constituency = idx;
        else if ((/(^|[^A-Z])(S\s*\/\s*F|F\s*\/\s*S)([^A-Z]|$)/.test(upper) || upper === "S-F" || upper === "SF") && map.work_type === undefined) map.work_type = idx;
      });

      headers.forEach((col, idx) => {
        const norm = cleanKnHdr(col);
        const upper = norm.toUpperCase();
        const compactUpper = upper.replace(/\s+/g, "");
        if ((norm.includes("ಉಪವಿಭಾಗ") || norm.includes("ಉಪ ವಿಭಾಗ") || norm.includes("ಉಪ-ವಿಭಾಗ")) && map.subdivision === undefined) map.subdivision = idx;
        else if (norm.includes("ವಿಭಾಗ") && !norm.includes("ಉಪ") && !upper.includes("SUB") && map.division === undefined) map.division = idx;
        else if (norm.includes("ಶಾಖಾಧಿಕಾರಿ") && map.so === undefined) map.so = idx;
        else if (norm.includes("ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್") && map.aee === undefined) map.aee = idx;
        else if (((upper.includes("EXECUTIVE ENGINEER") && !upper.includes("ASSISTANT")) || (norm.includes("ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್") && !norm.includes("ಸಹಾಯಕ"))) && map.ee === undefined) map.ee = idx;
        else if ((upper.includes("TECHNICAL ASSISTANT") || norm.includes("ತಾಂತ್ರಿಕ ಸಹಾಯಕ")) && map.ta === undefined) map.ta = idx;
        else if ((upper.includes("ACCOUNT SUPERINTENDENT") || upper.includes("ACCOUNTS SUPERINTENDENT") || norm.includes("ಲೆಕ್ಕ ಅಧೀಕ್ಷಕ")) && map.as_off === undefined) map.as_off = idx;
        else if (norm.includes("ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ") && map.target_date === undefined) map.target_date = idx;
        else if (norm.includes("ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ") && !norm.includes("ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ") && map.actual_date === undefined) map.actual_date = idx;
        else if ((norm.includes("ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ") || norm.includes("ಪ್ರಾರಂಭವಾದ ದಿನಾಂಕ") || norm.includes("ಪ್ರಾರಂಭ ದಿನಾಂಕ")) && map.start_date === undefined) map.start_date = idx;
        else if ((norm.includes("ಕಾಮಗಾರಿ ಹೆಸರು") || norm.includes("ಕಾಮಗಾರಿಯ ಹೆಸರು") || norm.includes("ಕಾಮಗಾರಿಗಳ ಹೆಸರು")) && !norm.includes("ದಿನಾಂಕ") && map.work_name === undefined) map.work_name = idx;
        else if ((norm.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ") || norm.includes("ಲೆಕ್ಕ ಶೀರ್ಷಿಕೆ")) && map.hoa === undefined) map.hoa = idx;
        else if ((norm.includes("ಜಿಲ್ಲೆ") || upper.includes("DISTRICT")) && !norm.includes("ಕಾಮಗಾರಿ") && map.district === undefined) map.district = idx;
        else if ((norm.includes("ತಾಲ್ಲೂಕು") || norm.includes("ತಾಲೂಕು") || upper.includes("TALUK")) && !norm.includes("ಕಾಮಗಾರಿ") && map.taluk === undefined) map.taluk = idx;
        else if (isConstituencyHeader(norm, upper) && map.constituency === undefined) map.constituency = idx;
        else if (compactUpper.includes("CP/CF") && map.status === undefined) map.status = idx;
        else if ((norm.includes("ಅಚ್ಚುಕಟ್ಟು") || norm.includes("ಅಚ್ಚುಕಟ್ಟ") || upper.includes("AYACUT") || upper.includes("ATCUKAT") || norm.includes("ಹೆಕ್ಟೇರ್")) && map.achukattu === undefined) map.achukattu = idx;
        else if (((norm.includes("ಸರ್ಕಾರದ ಆದೇಶ") || norm.includes("ಆದೇಶ")) && norm.includes("ಸಂಖ್ಯೆ") && !norm.includes("ತಾಂತ್ರಿಕ")) && map.go_no === undefined) map.go_no = idx;
        else if (((norm.includes("ಸರ್ಕಾರದ ಆದೇಶ") || norm.includes("ಆದೇಶ ದಿನಾಂಕ")) && norm.includes("ದಿನಾಂಕ") && !norm.includes("ತಾಂತ್ರಿಕ")) && map.go_date === undefined) map.go_date = idx;
        else if ((norm.includes("ತಾಂತ್ರಿಕ") && norm.includes("ಮಂಜೂರಾತಿ") && norm.includes("ಸಂಖ್ಯೆ")) && map.ts_no === undefined) map.ts_no = idx;
        else if ((norm.includes("ತಾಂತ್ರಿಕ") && norm.includes("ಮಂಜೂರಾತಿ") && norm.includes("ದಿನಾಂಕ")) && map.ts_date === undefined) map.ts_date = idx;
        else if ((norm.includes("ಕಾರ್ಯಾದೇಶ") || norm.includes("ಕಾರ್ಯದೇಶ") || upper.includes("WORK ORDER")) && map.wo_date === undefined) map.wo_date = idx;
        else if ((norm.includes("ಗುತ್ತಿಗೆದಾರ") || upper.includes("CONTRACTOR") || upper.includes("AGENCY NAME")) && !norm.includes("ಮೊತ್ತ") && map.contractor_name === undefined) map.contractor_name = idx;
        else if ((norm.includes("ಕಾಲಾವಧಿ") || norm.includes("ತಿಂಗಳು") || upper.includes("DURATION") || upper.includes("MONTHS")) && map.project_duration === undefined) map.project_duration = idx;
        else if (((norm.includes("ಅನುಮೋದನೆ") || norm.includes("ಅನುಮೋದಿತ") || norm.includes("ಮಂಜೂರಾತಿ")) && norm.includes("ವರ್ಷ")) || upper.includes("APPROVED YEAR") || upper.includes("SANCTION YEAR") ? map.approved_year === undefined : false) map.approved_year = idx;
        else if (((norm.includes("ಪರಿಷ್ಕೃತ") && (norm.includes("ಮೊತ್ತ") || norm.includes("ಅಂದಾಜು"))) || upper.includes("REVISED")) && map.revised_est === undefined) map.revised_est = idx;
        else if (((norm.includes("ಗುತ್ತಿಗೆ") && norm.includes("ಮೊತ್ತ")) || upper.includes("CONTRACT") || upper.includes("TENDER AMOUNT")) && !norm.includes("ಗುತ್ತಿಗೆದಾರ") && map.contract_amt === undefined) map.contract_amt = idx;
        else if ((norm.includes("ಮೂಲ ಅಂದಾಜು") || (norm.includes("ಅಂದಾಜು ಮೊತ್ತ") && !norm.includes("ಪರಿಷ್ಕೃತ")) || upper.includes("ESTIMATED COST")) && map.est_cost === undefined) map.est_cost = idx;
        else if (((norm.includes("ಮಾರ್ಚ್") && (norm.includes("2026") || norm.includes("ವೆಚ್ಚ"))) || (upper.includes("MARCH") && upper.includes("2026"))) && map.exp_mar26 === undefined) map.exp_mar26 = idx;
        else if ((norm.includes("2026-27") && norm.includes("ವೆಚ್ಚ") && !norm.includes("ಮಾರ್ಚ್") && !norm.includes("ಒಟ್ಟಾರೆ")) && map.exp_2627 === undefined) map.exp_2627 = idx;
        else if ((norm.includes("ಒಟ್ಟಾರೆ ವೆಚ್ಚ") || norm.includes("ಒಟ್ಟು ವೆಚ್ಚ") || upper.includes("TOTAL EXP")) && map.total_exp === undefined) map.total_exp = idx;
        else if ((norm.includes("ಬಾಕಿ ಬಿಲ್") || upper.includes("PENDING BILL")) && map.pending_bill === undefined) map.pending_bill = idx;
        else if ((norm.includes("ಪೂರ್ಣಗೊಳಿಸಲು") || norm.includes("ಬೇಕಾಗುವ ಬಾಕಿ") || upper.includes("BALANCE TO COMPLETE")) && map.bal_to_complete === undefined) map.bal_to_complete = idx;
        else if (((upper.includes("BESCOM") && upper.includes("REGISTRATION")) || (upper.includes("REGISTRATION") && (upper.includes("NO") || upper.includes("NUMBER")))) && !upper.includes("AMOUNT") && !upper.includes("DEPOSIT") && !norm.includes("ಪಾವತಿಸಿದ") && map.bescom_reg === undefined) map.bescom_reg = idx;
        else if (((norm.includes("ಮುಂದುವರೆದ") && norm.includes("ಹೊಸ")) || norm.includes("ಕಾಮಗಾರಿಯ ವಿಧ") || upper.includes("WORK TYPE") || upper.includes("SPILLOVER")) && map.work_type === undefined) map.work_type = idx;
      });

      // Fallback for sheets that combine Number & Date or label GO Date loosely
      if (map.go_date === undefined) {
        headers.forEach((col, idx) => {
          const norm = cleanKnHdr(col);
          if ((norm.includes("ಸರ್ಕಾರದ ಆದೇಶ") || norm.includes("ಮಂಜೂರಾತಿ ದಿನಾಂಕ")) && !norm.includes("ತಾಂತ್ರಿಕ") && idx !== map.go_no && map.go_date === undefined) {
            map.go_date = idx;
          }
        });
      }

        headers.forEach((col, idx) => {
        if (map.rrr_col !== undefined) return;
        const norm = cleanKnHdr(col);
        const compact = norm.replace(/[\s.\-_()\/]+/g, "");
        if (
          compact.includes("ಬೆಸ್ಕಾಂವತಿಯಿಂದವಿದ್ಯುತ್ತೀಕರಣ") ||
          (compact.includes("ವಿದ್ಯುತ್ತೀಕರಣ") && (compact.includes("ಆರ್ಆರ್") || compact.includes("ಸ್ವೀಕೃತ"))) ||
          (compact.includes("ಆರ್ಆರ್ನಂಬರ್") && compact.includes("ಸ್ವೀಕೃತ"))
        ) {
          map.rrr_col = idx;
        }
      });
        if (map.work_name === undefined) {
        const used = new Set(Object.values(map));
        headers.forEach((col, idx) => {
          const norm = cleanKnHdr(col);
          const upper = norm.toUpperCase();
          if (
            (norm.includes("ಕಾಮಗಾರಿ") || upper.includes("WORK NAME") || upper.includes("NAME OF WORK")) &&
            !norm.includes("ದಿನಾಂಕ") && !norm.includes("ಮೊತ್ತ") && !norm.includes("ಸಂಖ್ಯೆ") && !norm.includes("ಹಂತ") &&
            !used.has(idx) && map.work_name === undefined
          ) {
            map.work_name = idx;
          }
        });
      }
      return map;
    }
    // =========================================================================
    // 3. 23-WORKSHEET EXCEL PARSER
    // =========================================================================
    // Background Web Worker for SheetJS (.xlsx) unzipping & decoding (0ms UI freeze)
 function readWorkbookInWorker(arrayBuffer) {
   return new Promise((resolve) => {
     const fallbackMainThread = async () => { await ensureXlsxLoaded();
       const wb = XLSX.read(new Uint8Array(arrayBuffer), {
         type: "array",
         cellDates: true,
         cellFormula: false,
         cellHTML: false,
         cellStyles: false
       });
       const sheetsData = {};
       const lowerTargets = new Set(TARGET_SHEETS.map((t) => normalizeText(t).toLowerCase()));
       lowerTargets.add("est not submitted");
       wb.SheetNames.forEach((name) => {
         const low = normalizeText(name).toLowerCase();
         if (lowerTargets.has(low) || low === "division_wise abstract" || (low.includes("division") && low.includes("abstract"))) {
           sheetsData[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });
         }
       });
       resolve({ sheetNames: wb.SheetNames, sheetsData });
     };

     if (typeof Worker === "undefined" || typeof Blob === "undefined") {
       fallbackMainThread();
       return;
     }

     const workerCode = [
       'self.onmessage = function(e) {',
       '  try {',
       '    if (typeof XLSX === "undefined") {',
       '      importScripts("https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js");',
       '    }',
       '    var norm = function(v) { return String(v == null ? "" : v).replace(/\\s+/g, " ").trim().toLowerCase(); };',
       '    var wb = XLSX.read(new Uint8Array(e.data.buffer), {',
       '      type: "array", cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false',
       '    });',
       '    var targetSet = {};',
       '    (e.data.targetSheets || []).forEach(function(t) { targetSet[norm(t)] = true; });',
       '    var sheetsData = {};',
       '    wb.SheetNames.forEach(function(name) {',
       '      var low = norm(name);',
       '      if (targetSet[low] || low === "division_wise abstract" || (low.indexOf("division") !== -1 && low.indexOf("abstract") !== -1)) {',
       '        sheetsData[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });',
       '      }',
       '    });',
       '    self.postMessage({ ok: true, sheetNames: wb.SheetNames, sheetsData: sheetsData });',
       '  } catch (err) {',
       '    self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });',
       '  }',
       '};'
     ].join("\n");

     let worker = null;
     let url = null;
     let settled = false;
     const finishFallback = () => {
       if (settled) return;
       settled = true;
       if (worker) { try { worker.terminate(); } catch (_) {} }
       if (url) { try { URL.revokeObjectURL(url); } catch (_) {} }
       fallbackMainThread();
     };

     try {
       const blob = new Blob([workerCode], { type: "application/javascript" });
       url = URL.createObjectURL(blob);
       worker = new Worker(url);
       const safetyTimer = setTimeout(finishFallback, 20000);

       worker.onmessage = (ev) => {
         if (settled) return;
         clearTimeout(safetyTimer);
         const msg = ev.data;
         if (worker) { try { worker.terminate(); } catch (_) {} }
         if (url) { try { URL.revokeObjectURL(url); } catch (_) {} }
         if (msg && msg.ok) {
           settled = true;
           resolve({ sheetNames: msg.sheetNames, sheetsData: msg.sheetsData });
         } else {
           console.warn("XLSX Worker fallback:", msg && msg.error);
           finishFallback();
         }
       };

       worker.onerror = () => {
         clearTimeout(safetyTimer);
         finishFallback();
       };

       const copyBuf = arrayBuffer.slice(0);
       worker.postMessage({ buffer: copyBuf, targetSheets: [...TARGET_SHEETS, "EST NOT SUBMITTED"] }, [copyBuf]);
     } catch (_) {
       finishFallback();
     }
   });
 }

 async function parseWorkbookArrayBuffer(arrayBuffer) {
   const extracted = await readWorkbookInWorker(arrayBuffer);
   const availableMap = {};
   (extracted.sheetNames || []).forEach((name) => {
     availableMap[normalizeText(name).toLowerCase()] = name;
   });

      const todayInfo = getTodayIST();
      const todayDt = todayInfo.dateObj;
      const masterRows = [];
      const diagRows = [];

      const processSheet = (target) => {
        const actualName = availableMap[normalizeText(target).toLowerCase()];
        if (!actualName) {
          diagRows.push({
            Sheet: target, Status: "Missing in Workbook",
            "Sub-division Col": "N/A", "EE / TA / AS Cols": "N/A",
            "Rows Loaded": 0, "Overdue ('P')": 0, ETS: 0
          });
          return;
        }

        const rows = extracted.sheetsData[actualName] || [];
        if (!rows || !rows.length) {
          diagRows.push({
            Sheet: target, Status: "Empty Sheet",
            "Sub-division Col": "N/A", "EE / TA / AS Cols": "N/A",
            "Rows Loaded": 0, "Overdue ('P')": 0, ETS: 0
          });
          return;
        }

        let headerIdx = null;
        for (let i = 0; i < Math.min(30, rows.length); i++) {
          const rowText = rows[i].map(normalizeText).join(" | ");
          if (rowText.includes("ಶಾಖಾಧಿಕಾರಿ") || rowText.includes("ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್")) {
            headerIdx = i;
            break;
          }
        }

        if (headerIdx === null) {
          diagRows.push({
            Sheet: target, Status: "Header Row Not Found",
            "Sub-division Col": "N/A", "EE / TA / AS Cols": "N/A",
            "Rows Loaded": 0, "Overdue ('P')": 0, ETS: 0
          });
          return;
        }

        const rawHeaders = rows[headerIdx].map(normalizeText);
        const colMap = findMatchingColumnIndices(rawHeaders);

        if (headerIdx + 1 < rows.length) {
          const nextRow = rows[headerIdx + 1].map(normalizeText);
          const combined = rawHeaders.map((h, i) => `${h} ${nextRow[i] || ""}`.trim());
          const altMap = findMatchingColumnIndices(combined);
          Object.keys(altMap).forEach((k) => { if (colMap[k] === undefined) colMap[k] = altMap[k]; });
        }
        if (headerIdx > 0) {
          const prevRow = rows[headerIdx - 1].map(normalizeText);
          const combinedPrev = rawHeaders.map((h, i) => `${prevRow[i] || ""} ${h}`.trim());
          const altPrev = findMatchingColumnIndices(combinedPrev);
          Object.keys(altPrev).forEach((k) => { if (colMap[k] === undefined) colMap[k] = altPrev[k]; });
        }

        const reqKeys = ["division", "so", "aee", "target_date", "actual_date", "status"];
        const missing = reqKeys.filter((k) => colMap[k] === undefined);
        if (missing.length) {
          diagRows.push({
            Sheet: target, Status: `Missing: ${missing.join(", ")}`,
            "Sub-division Col": colMap.subdivision !== undefined ? "Found" : "Missing",
            "EE / TA / AS Cols": `EE:${colMap.ee !== undefined ? "Y" : "N"} TA:${colMap.ta !== undefined ? "Y" : "N"} AS:${colMap.as_off !== undefined ? "Y" : "N"}`,
            "Rows Loaded": 0, "Overdue ('P')": 0, ETS: 0
          });
          return;
        }

        let loadedCount = 0, odCount = 0, etsCount = 0;

        for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
          const r = rows[rIdx];
          const divRaw = normalizeText(r[colMap.division]);
          if (!isValidDivisionText(divRaw)) continue;

          const subdivMapped = mapOptionalField(colMap.subdivision !== undefined ? normalizeText(r[colMap.subdivision]) : "");
          const districtMapped = mapOptionalField(colMap.district !== undefined ? normalizeText(r[colMap.district]) : "");
          const talukMapped = mapOptionalField(colMap.taluk !== undefined ? normalizeText(r[colMap.taluk]) : "");
          const constituencyMapped = mapOptionalField(colMap.constituency !== undefined ? normalizeText(r[colMap.constituency]) : "");
          const soMapped = mapOfficerOrUnassigned(normalizeText(r[colMap.so]));
          const aeeMapped = mapOfficerOrUnassigned(normalizeText(r[colMap.aee]));
          const eeMapped = mapOptionalField(colMap.ee !== undefined ? normalizeText(r[colMap.ee]) : "");
          const taMapped = mapOptionalField(colMap.ta !== undefined ? normalizeText(r[colMap.ta]) : "");
          const asMapped = mapOptionalField(colMap.as_off !== undefined ? normalizeText(r[colMap.as_off]) : "");
          const mapNewOfficerField = (val, allowSe) => {
            const mapped = mapOptionalField(val);
            if (mapped === UNSPECIFIED_LABEL) return mapped;
            const u = mapped.toUpperCase().replace(/\s+/g, " ").trim();
            const blocked = ["DIV A.E.", "DIV AE", "S.E. A.E.", "SE AE", "S.E. T.A.", "SE TA", "C.E. A.E.", "CE AE", "C.E. T.A.", "CE TA", "OFFICE CONCERNED (PENDING)", "OFFICE CONCERNED"];
            if (blocked.includes(u) || (!allowSe && (u === "S.E." || u === "SE"))) return UNSPECIFIED_LABEL;
            return mapped;
          };
          const divAeMapped = mapNewOfficerField(colMap.div_ae !== undefined ? normalizeText(r[colMap.div_ae]) : "", false);
          const divAeeMapped = mapNewOfficerField(colMap.div_aee !== undefined ? normalizeText(r[colMap.div_aee]) : "", false);
          const seMapped = mapNewOfficerField(colMap.se !== undefined ? normalizeText(r[colMap.se]) : "", false);
          const seAeMapped = mapNewOfficerField(colMap.se_ae !== undefined ? normalizeText(r[colMap.se_ae]) : "", false);
          const seAeeMapped = mapNewOfficerField(colMap.se_aee !== undefined ? normalizeText(r[colMap.se_aee]) : "", false);
          const seTaMapped = mapNewOfficerField(colMap.se_ta !== undefined ? normalizeText(r[colMap.se_ta]) : "", false);
          const ceAeMapped = mapNewOfficerField(colMap.ce_ae !== undefined ? normalizeText(r[colMap.ce_ae]) : "", false);
          const ceTaMapped = mapNewOfficerField(colMap.ce_ta !== undefined ? normalizeText(r[colMap.ce_ta]) : "", false);
          const officePendingMapped = mapNewOfficerField(colMap.office_pending !== undefined ? normalizeText(r[colMap.office_pending]) : "", true);
          const workName = colMap.work_name !== undefined ? normalizeText(r[colMap.work_name]) : "";
          const startDateStr = colMap.start_date !== undefined ? (formatDateObj(parseIndianDate(r[colMap.start_date])) || normalizeText(r[colMap.start_date])) : "";
          const hoaRaw = colMap.hoa !== undefined ? normalizeText(r[colMap.hoa]) : "";
          const hoa = hoaRaw || target;
          const bescomReg = colMap.bescom_reg !== undefined ? normalizeText(r[colMap.bescom_reg]) : "";
          const targetLow = String(target || "").toLowerCase();
          const isBorewellSheet = (targetLow.includes("scp") && targetLow.includes("borewell")) || (targetLow.includes("tsp") && targetLow.includes("borewell"));
          const isRrrReceived = (isBorewellSheet && colMap.rrr_col !== undefined && normalizeText(r[colMap.rrr_col]) !== "") ? 1 : 0;

          
          const fmtDateOrText = (cell) => formatDateObj(parseIndianDate(cell)) || normalizeText(cell);
          const achukattu = colMap.achukattu !== undefined ? normalizeText(r[colMap.achukattu]) : "";
          const goNo = colMap.go_no !== undefined ? normalizeText(r[colMap.go_no]) : "";
          const goDateStr = colMap.go_date !== undefined ? fmtDateOrText(r[colMap.go_date]) : "";
          const tsNo = colMap.ts_no !== undefined ? normalizeText(r[colMap.ts_no]) : "";
          const tsDateStr = colMap.ts_date !== undefined ? fmtDateOrText(r[colMap.ts_date]) : "";
          const contractorName = colMap.contractor_name !== undefined ? normalizeText(r[colMap.contractor_name]) : "";
          const projectDuration = colMap.project_duration !== undefined ? normalizeText(r[colMap.project_duration]) : "";
          const woDateStr = colMap.wo_date !== undefined ? fmtDateOrText(r[colMap.wo_date]) : "";
          const goFy = colMap.go_date !== undefined ? extractFinancialYear(r[colMap.go_date]) : "";
          const woSourceCell = colMap.wo_date !== undefined ? r[colMap.wo_date] : (colMap.start_date !== undefined ? r[colMap.start_date] : "");
          const woFy = extractFinancialYear(woSourceCell);
          const approvedYear = colMap.approved_year !== undefined ? normalizeText(r[colMap.approved_year]) : goFy;
          const estCostVal = colMap.est_cost !== undefined ? parseCostNumber(r[colMap.est_cost]) : NaN;
          const contractAmtVal = colMap.contract_amt !== undefined ? parseCostNumber(r[colMap.contract_amt]) : NaN;
          const revisedEstVal = colMap.revised_est !== undefined ? parseCostNumber(r[colMap.revised_est]) : NaN;
          const expMar26Val = colMap.exp_mar26 !== undefined ? parseCostNumber(r[colMap.exp_mar26]) : NaN;
          const exp2627Val = colMap.exp_2627 !== undefined ? parseCostNumber(r[colMap.exp_2627]) : NaN;
          const rawTotExp = colMap.total_exp !== undefined ? parseCostNumber(r[colMap.total_exp]) : NaN;
          const totalExpVal = !isNaN(rawTotExp) ? rawTotExp : 0;
          const pendingBillVal = colMap.pending_bill !== undefined ? parseCostNumber(r[colMap.pending_bill]) : NaN;
          const rawBalVal = colMap.bal_to_complete !== undefined ? parseCostNumber(r[colMap.bal_to_complete]) : NaN;
          const balCompleteVal = !isNaN(rawBalVal) ? rawBalVal : 0;

          const sfRaw = colMap.work_type !== undefined ? normalizeText(r[colMap.work_type]).toUpperCase().trim() : "";
          let isNewWork = 0; // S = ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳು
          if (
            sfRaw === "F" ||
            sfRaw.startsWith("F ") ||
            sfRaw.startsWith("F-") ||
            sfRaw.startsWith("F/") ||
            sfRaw.includes("FRESH") ||
            sfRaw.includes("ಹೊಸ") ||
            sfRaw.includes("NEW")
          ) {
            isNewWork = 1; // F = ಹೊಸ ಕಾಮಗಾರಿಗಳು
          } else if (
            sfRaw === "S" ||
            sfRaw.startsWith("S ") ||
            sfRaw.startsWith("S-") ||
            sfRaw.startsWith("S/") ||
            sfRaw.includes("SPILL") ||
            sfRaw.includes("ಮುಂದುವರೆದ") ||
            sfRaw.includes("CONT")
          ) {
            isNewWork = 0; // S = ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳು
          }

          const statusRaw = normalizeText(r[colMap.status]);
          const statusUpper = statusRaw.toUpperCase().trim();
          const targetCell = r[colMap.target_date];
          const actualCell = r[colMap.actual_date];

          const targetDt = parseIndianDate(targetCell);
          const targetFormatted = targetDt ? formatDateObj(targetDt) : normalizeText(targetCell);
          const actualEmpty = isEmptyDate(actualCell);
          const actualDt = parseIndianDate(actualCell);
          const actualFormatted = actualDt ? formatDateObj(actualDt) : normalizeText(actualCell);

          const isStatusP = statusUpper === "P";
          const isStatusEts = statusUpper === "ETS";
          const isOverdue = isStatusP && targetDt !== null && targetDt < todayDt && actualEmpty;

          const overdueBy = isOverdue ? calcOverdueDuration(targetDt, todayDt) : "-";
          const { age_bucket, tree_bucket } = isOverdue ? getAgeBuckets(targetDt, todayDt) : { age_bucket: "Unknown", tree_bucket: "Unknown" };
          const odPeriodCat = isOverdue ? getOverduePeriodCategory(targetDt, todayDt) : "";

          loadedCount++;
          if (isOverdue) odCount++;
          if (isStatusEts) etsCount++;

          masterRows.push({
            sheet_name: target,
            sheet_row: rIdx + 1,
            work_name: workName,
            division_name: divRaw,
            subdivision_name: subdivMapped,
            district_name: districtMapped,
            taluk_name: talukMapped,
            constituency_name: constituencyMapped,
            ee_name: eeMapped,
            ta_name: taMapped,
            as_name: asMapped,
            div_ae_name: divAeMapped,
            div_aee_name: divAeeMapped,
            se_name: seMapped,
            se_ae_name: seAeMapped,
            se_aee_name: seAeeMapped,
            se_ta_name: seTaMapped,
            ce_ae_name: ceAeMapped,
            ce_ta_name: ceTaMapped,
            office_pending: officePendingMapped,
            so_name: soMapped,
            aee_name: aeeMapped,
            status_raw: statusRaw,
            start_date: startDateStr,
            target_date: targetFormatted,
            actual_date: actualFormatted,
            overdue_by: overdueBy,
            hoa: hoa,
            age_bucket,
            tree_bucket,
            od_period: odPeriodCat,
            go_fy: goFy,
            wo_fy: woFy,
            est_cost: isNaN(estCostVal) ? "" : String(estCostVal),
            contract_amt: isNaN(contractAmtVal) ? 0 : contractAmtVal,
            revised_est: isNaN(revisedEstVal) ? 0 : revisedEstVal,
            exp_mar26: isNaN(expMar26Val) ? 0 : expMar26Val,
            exp_2627: isNaN(exp2627Val) ? 0 : exp2627Val,
            total_exp: isNaN(totalExpVal) ? 0 : totalExpVal,
            pending_bill: isNaN(pendingBillVal) ? 0 : pendingBillVal,
            bal_to_complete: isNaN(balCompleteVal) ? 0 : balCompleteVal,
            is_new_work: isNewWork,
            is_status_p: isStatusP ? 1 : 0,
            is_status_ets: isStatusEts ? 1 : 0,
            is_overdue: isOverdue ? 1 : 0,
            bescom_reg: bescomReg,
            achukattu: achukattu,
            go_no: goNo,
            go_date_str: goDateStr,
            ts_no: tsNo,
            ts_date: tsDateStr,
            contractor_name: contractorName,
            project_duration: projectDuration,
            wo_date_str: woDateStr,
            approved_year: approvedYear,
            is_rrr: isRrrReceived
          });
        }

        diagRows.push({
          Sheet: target, Status: "Loaded",
          "Sub-division Col": colMap.subdivision !== undefined ? "Found" : "Missing",
          "EE / TA / AS Cols": `EE:${colMap.ee !== undefined ? "Y" : "N"} TA:${colMap.ta !== undefined ? "Y" : "N"} AS:${colMap.as_off !== undefined ? "Y" : "N"}`,
          "Rows Loaded": loadedCount, "Overdue ('P')": odCount, ETS: etsCount
        });
      };

 for (let sIdx = 0; sIdx < TARGET_SHEETS.length; sIdx++) {
   processSheet(TARGET_SHEETS[sIdx]);
   await new Promise((r) => setTimeout(r, 0));
 }

 // Also parse "EST NOT SUBMITTED" sheet (tagged is_est_not_sub: 1 so it never mixes into 21-sheet Overdue / ETS Subm. / Progress Report totals)
 {
   const estNsActual = availableMap["est not submitted"];
   const estNsRows = estNsActual ? (extracted.sheetsData[estNsActual] || []) : [];
   if (estNsRows.length) {
     let nsHdrIdx = null;
     for (let i = 0; i < Math.min(25, estNsRows.length); i++) {
       const rowText = (estNsRows[i] || []).map(normalizeText).join(" | ");
       const up = rowText.toUpperCase();
       if (rowText.includes("ಶಾಖಾಧಿಕಾರಿ") || rowText.includes("ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ") || (rowText.includes("ವಿಭಾಗ") && (rowText.includes("ಕಾಮಗಾರಿ") || up.includes("WORK")))) {
         nsHdrIdx = i;
         break;
       }
     }
     if (nsHdrIdx !== null) {
       const rawH = estNsRows[nsHdrIdx].map(normalizeText);
       const cMap = findMatchingColumnIndices(rawH);
       if (nsHdrIdx + 1 < estNsRows.length) {
         const nxt = estNsRows[nsHdrIdx + 1].map(normalizeText);
         const alt = findMatchingColumnIndices(rawH.map((h, i) => `${h} ${nxt[i] || ""}`.trim()));
         Object.keys(alt).forEach((k) => { if (cMap[k] === undefined) cMap[k] = alt[k]; });
       }
       if (nsHdrIdx > 0) {
         const prv = estNsRows[nsHdrIdx - 1].map(normalizeText);
         const altP = findMatchingColumnIndices(rawH.map((h, i) => `${prv[i] || ""} ${h}`.trim()));
         Object.keys(altP).forEach((k) => { if (cMap[k] === undefined) cMap[k] = altP[k]; });
       }
       const mapNsNew = (val, allowSe) => {
         const mapped = mapOptionalField(val);
         if (mapped === UNSPECIFIED_LABEL) return mapped;
         const u = mapped.toUpperCase().replace(/\s+/g, " ").trim();
         const blocked = ["DIV A.E.", "DIV AE", "DIV A.E.E.", "DIV AEE", "S.E. A.E.", "SE AE", "S.E. A.E.E.", "SE AEE", "S.E. T.A.", "SE TA", "C.E. A.E.", "CE AE", "C.E. T.A.", "CE TA", "OFFICE CONCERNED (PENDING)", "OFFICE CONCERNED"];
         if (blocked.includes(u) || (!allowSe && (u === "S.E." || u === "SE"))) return UNSPECIFIED_LABEL;
         return mapped;
       };
       if (cMap.division !== undefined) {
         for (let rIdx = nsHdrIdx + 1; rIdx < estNsRows.length; rIdx++) {
           const r = estNsRows[rIdx] || [];
           const divRaw = normalizeText(r[cMap.division]);
           if (!isValidDivisionText(divRaw)) continue;
           const estCostVal = cMap.est_cost !== undefined ? parseCostNumber(r[cMap.est_cost]) : NaN;
           masterRows.push({
             sheet_name: "EST NOT SUBMITTED",
             sheet_row: rIdx + 1,
             is_est_not_sub: 1,
             work_name: cMap.work_name !== undefined ? normalizeText(r[cMap.work_name]) : "",
             division_name: divRaw,
             subdivision_name: mapOptionalField(cMap.subdivision !== undefined ? normalizeText(r[cMap.subdivision]) : ""),
             district_name: mapOptionalField(cMap.district !== undefined ? normalizeText(r[cMap.district]) : ""),
             taluk_name: mapOptionalField(cMap.taluk !== undefined ? normalizeText(r[cMap.taluk]) : ""),
             constituency_name: mapOptionalField(cMap.constituency !== undefined ? normalizeText(r[cMap.constituency]) : ""),
             ee_name: mapOptionalField(cMap.ee !== undefined ? normalizeText(r[cMap.ee]) : ""),
             ta_name: mapOptionalField(cMap.ta !== undefined ? normalizeText(r[cMap.ta]) : ""),
             as_name: mapOptionalField(cMap.as_off !== undefined ? normalizeText(r[cMap.as_off]) : ""),
             div_ae_name: mapNsNew(cMap.div_ae !== undefined ? normalizeText(r[cMap.div_ae]) : "", false),
             div_aee_name: mapNsNew(cMap.div_aee !== undefined ? normalizeText(r[cMap.div_aee]) : "", false),
             se_name: mapNsNew(cMap.se !== undefined ? normalizeText(r[cMap.se]) : "", false),
             se_ae_name: mapNsNew(cMap.se_ae !== undefined ? normalizeText(r[cMap.se_ae]) : "", false),
             se_aee_name: mapNsNew(cMap.se_aee !== undefined ? normalizeText(r[cMap.se_aee]) : "", false),
             se_ta_name: mapNsNew(cMap.se_ta !== undefined ? normalizeText(r[cMap.se_ta]) : "", false),
             ce_ae_name: mapNsNew(cMap.ce_ae !== undefined ? normalizeText(r[cMap.ce_ae]) : "", false),
             ce_ta_name: mapNsNew(cMap.ce_ta !== undefined ? normalizeText(r[cMap.ce_ta]) : "", false),
             office_pending: mapNsNew(cMap.office_pending !== undefined ? normalizeText(r[cMap.office_pending]) : "", true),
             so_name: cMap.so !== undefined ? mapOfficerOrUnassigned(normalizeText(r[cMap.so])) : UNASSIGNED_LABEL,
             aee_name: cMap.aee !== undefined ? mapOfficerOrUnassigned(normalizeText(r[cMap.aee])) : UNASSIGNED_LABEL,
             status_raw: "EST NOT SUBMITTED",
             start_date: "",
             target_date: "",
             actual_date: "",
             overdue_by: "-",
             hoa: (cMap.hoa !== undefined ? normalizeText(r[cMap.hoa]) : "") || "EST NOT SUBMITTED",
             age_bucket: "Unknown",
             tree_bucket: "Unknown",
             od_period: "",
             go_fy: "",
             wo_fy: "",
             est_cost: isNaN(estCostVal) ? "" : String(estCostVal),
             contract_amt: 0,
             revised_est: 0,
             exp_mar26: 0,
             exp_2627: 0,
             total_exp: 0,
             pending_bill: 0,
             bal_to_complete: 0,
             is_new_work: 0,
             is_status_p: 0,
             is_status_ets: 0,
             is_overdue: 0,
             is_rrr: 0
           });
         }
       }
     }
   }
 }

 const grantMap = parseDivisionWiseAbstractGrants(extracted);
      return {
        masterRows,
        diagRows,
        grantMap,
        todayStr: todayInfo.formatted,
        lastSynced: getISTTimestamp()
      };
    }

    function cleanKnStr(val) {
      return normalizeText(val).replace(/[\u200B-\u200D\uFEFF]/g, "");
    }

    function mapHoaToGrantKey(rawHoa) {
      const s = cleanKnStr(rawHoa);
      const u = s.toUpperCase();
      if (!s) return "";
      if (s.includes("ವಿಶೇಷ ಘಟಕ") || u.startsWith("SCP")) return "SCP";
      if (s.includes("ಗಿರಿಜನ ಉಪಯೋಜನೆ") || u.startsWith("TSP")) return "TSP";
      if (u.includes("PMKSY")) return "PMKSY";
      if (s.includes("ಕೆ.ಎಂ.ಇ.ಆರ್") || u.includes("KMERC") || u.includes("K.M.E.R.C")) return "KMERC";
      if (u.includes("436-P") || s.includes("ನಬಾರ್ಡ") || u.includes("NABARD")) {
        if (u.includes("NMOT") || s.includes("ಆಧುನೀಕರಣ") || u.includes("MOT")) return "NMOT";
        if (u.includes("NAPB") || s.includes("ಅಣೆಕಟ್ಟು") || s.includes("ಬಂದಾರು") || u.includes("A&P")) return "NAPB";
        if (u.includes("NLIS") || s.includes("ಏತ") || u.includes("LIS")) return "NLIS";
        if (u.includes("NNT") || s.includes("ಹೊಸಕೆರೆ") || u.includes("NEW TANK")) return "NNT";
        if (s.includes("ಪ್ರವಾಹ") || u.includes("FLOOD") || u.includes("FMP") || u.includes("FPW") || u.includes("4711")) return "NOFC";
      }
      if (u === "NMOT" || u.endsWith("-NMOT")) return "NMOT";
      if (u === "NAPB" || u.endsWith("-NAPB")) return "NAPB";
      if (u === "FMP" || u.includes("FPW") || (u.includes("4711") && u.includes("140-P"))) return "FMP";
      if (s.includes("ಹೊಸಕೆರೆ") || u.endsWith("-NT") || u === "NT" || u.includes("NEW TANK")) return "NT";
      if (s.includes("ಕೆರೆಗಳ ಆಧುನೀಕರಣ") || u.endsWith("-MOT") || u.endsWith(" MOT") || u === "MOT" || u === "4702_MOT") return "MOT";
      if (s.includes("ಅಣೆಕಟ್ಟು") || s.includes("ಬಂದಾರು") || u.endsWith("-APB") || u === "APB" || u.includes("A&P")) return "APB";
      if (s.includes("ಏತ") || u.endsWith("-LIS") || u === "LIS" || u.includes("-LIS")) return "LIS";
      if (s.includes("ಪಶ್ಚಿಮ") || u === "PV") return "PV";
      if (s.includes("ಖಾರ್") || u.includes("KHARLAND")) return "KHARLAND";
      return u;
    }

    function parseDivisionWiseAbstractGrants(wbOrExtracted) {
   const grantMap = {};
   const names = wbOrExtracted.sheetNames || wbOrExtracted.SheetNames || [];
   const sheetName = names.find((n) => {
     const low = normalizeText(n).toLowerCase();
     return low === "division_wise abstract" || (low.includes("division") && low.includes("abstract"));
   });
   if (!sheetName) return grantMap;

   const rows = wbOrExtracted.sheetsData
     ? (wbOrExtracted.sheetsData[sheetName] || [])
     : XLSX.utils.sheet_to_json(wbOrExtracted.Sheets[sheetName], { header: 1, defval: "" });
      if (!rows || !rows.length) return grantMap;

      let headerIdx = -1;
      let divCol = 1, hoaCol = 2, grantCol = -1;

      for (let i = 0; i < Math.min(12, rows.length); i++) {
        const normRow = rows[i].map(cleanKnStr);
        const gIdx = normRow.findIndex((c) => c.includes("ಹಂಚಿಕೆಯಾದ") && c.includes("ಅನುದಾನ") && !/\b\d{4}\s*-\s*\d{2}\s*-\s*\d{2,3}\b/.test(c) && !c.includes("ವೆಚ್ಚ") && !c.includes("ಬಾಕಿ") && !c.includes("ಅಂದಾಜು"));
        if (gIdx !== -1) {
          headerIdx = i;
          grantCol = gIdx;
          const dIdx = normRow.findIndex((c) => c.includes("ವಲಯ") || c.includes("ವಿಭಾಗ"));
          const hIdx = normRow.findIndex((c) => c.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ"));
          if (dIdx !== -1) divCol = dIdx;
          if (hIdx !== -1) hoaCol = hIdx;
          break;
        }
      }
      if (headerIdx === -1 || grantCol === -1) return grantMap;

      for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
        const r = rows[rIdx];
        const divName = cleanKnStr(r[divCol]);
        const hoaRaw = cleanKnStr(r[hoaCol]);
        if (!divName || !hoaRaw) continue;
        if (divName.includes("ಒಟ್ಟು") || hoaRaw.includes("ಒಟ್ಟು") || /^\d+$/.test(divName)) continue;

        const grantVal = parseCostNumber(r[grantCol]);
        if (isNaN(grantVal)) continue;

        const hoaKey = mapHoaToGrantKey(hoaRaw);
        if (!hoaKey) continue;

        if (!grantMap[divName]) grantMap[divName] = {};
        grantMap[divName][hoaKey] = (grantMap[divName][hoaKey] || 0) + grantVal;
      }
      return grantMap;
    }

    // =========================================================================
    // 4. SNAPSHOT ENGINE (READS v11 + 12s NETWORK TIMEOUT GUARD)
    // =========================================================================
    function getSafeTodayIST() {
      const istDate = new Date(Date.now() + 19800000);
      const d = String(istDate.getUTCDate()).padStart(2, "0");
      const m = String(istDate.getUTCMonth() + 1).padStart(2, "0");
      const y = istDate.getUTCFullYear();
      return `${d}-${m}-${y}`;
    }

    function uint8ToBase64(bytes) {
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    }

    function base64ToUint8(b64) {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }

    async function compressString(str) {
      const rawBytes = new TextEncoder().encode(str);
      if (typeof CompressionStream !== "undefined") {
        try {
          const stream = new Blob([rawBytes]).stream().pipeThrough(new CompressionStream("gzip"));
          const compressedBuf = await new Response(stream).arrayBuffer();
          return { fmt: "gzip", data: uint8ToBase64(new Uint8Array(compressedBuf)) };
        } catch (e) {
          console.warn("Gzip fallback to raw base64:", e);
        }
      }
      return { fmt: "raw", data: uint8ToBase64(rawBytes) };
    }

    async function decompressString(b64, fmt) {
      const bytes = base64ToUint8(b64);
      if (fmt === "gzip" && typeof DecompressionStream !== "undefined") {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return await new Response(stream).text();
      }
      return new TextDecoder().decode(bytes);
    }

    

  async function packPayloadForCloud(payload) {
      const strMap = new Map();
      const strList = [];
      function getStrId(val) {
        const s = val === null || val === undefined ? "" : String(val);
        if (strMap.has(s)) return strMap.get(s);
        const id = strList.length;
        strList.push(s);
        strMap.set(s, id);
        return id;
      }

      const packedRows = payload.masterRows.map((row) => [
        getStrId(row.sheet_name),
        getStrId(row.work_name),
        getStrId(row.division_name),
        getStrId(row.subdivision_name),
        getStrId(row.ee_name),
        getStrId(row.ta_name),
        getStrId(row.as_name),
        getStrId(row.so_name),
        getStrId(row.aee_name),
        getStrId(row.status_raw),
        getStrId(row.start_date),
        getStrId(row.target_date),
        getStrId(row.overdue_by),
        getStrId(row.hoa),
        getStrId(row.age_bucket),
        getStrId(row.tree_bucket),
        row.is_status_p ? 1 : 0,
        row.is_status_ets ? 1 : 0,
        row.is_overdue ? 1 : 0,
        getStrId(row.od_period),
        getStrId(row.go_fy),
        getStrId(row.wo_fy),
        getStrId(row.est_cost),
        Number(row.contract_amt) || 0,
        Number(row.revised_est) || 0,
        Number(row.exp_mar26) || 0,
        Number(row.exp_2627) || 0,
        Number(row.total_exp) || 0,
        Number(row.pending_bill) || 0,
        Number(row.bal_to_complete) || 0,
        row.is_new_work ? 1 : 0,
        getStrId(row.district_name),
        getStrId(row.taluk_name),
        getStrId(row.constituency_name),
        getStrId(row.bescom_reg),
        getStrId(row.achukattu),
        getStrId(row.go_no),
        getStrId(row.go_date_str),
        getStrId(row.ts_no),
        getStrId(row.ts_date),
        getStrId(row.contractor_name),
        getStrId(row.project_duration),
        getStrId(row.wo_date_str),
        getStrId(row.approved_year),
        row.is_rrr ? 1 : 0,
     getStrId(row.actual_date),
        getStrId(row.div_ae_name),
        getStrId(row.se_name),
        getStrId(row.se_ae_name),
        getStrId(row.se_ta_name),
        getStrId(row.ce_ae_name),
        getStrId(row.ce_ta_name),
        getStrId(row.office_pending),
        Number(row.sheet_row) || 0,
        getStrId(row.div_aee_name),
        getStrId(row.se_aee_name)
      ]);

      const rawJson = JSON.stringify({
        s: strList,
        r: packedRows,
        d: payload.diagRows || [],
        g: payload.grantMap || {},
        t: payload.todayStr || getSafeTodayIST(),
        l: payload.lastSynced || "-"
      });

      const compressed = await compressString(rawJson);
      return {
        v: 10,
        fmt: compressed.fmt,
        todayStr: payload.todayStr || getSafeTodayIST(),
        lastSynced: payload.lastSynced || "-",
        data: compressed.data
      };
    }

    async function unpackPayloadFromCloud(wrapper) {
      if (!wrapper || !wrapper.data) return null;
      const rawJson = await decompressString(wrapper.data, wrapper.fmt);
      const parsed = JSON.parse(rawJson);
      if (!parsed || !Array.isArray(parsed.r) || !Array.isArray(parsed.s)) return null;

      const todayDt = getTodayIST().dateObj;
      const s = parsed.s;
      const masterRows = parsed.r.map((arr) => {
        const rowObj = {
          sheet_name: s[arr[0]] || "",
          work_name: s[arr[1]] || "",
          division_name: s[arr[2]] || "",
          subdivision_name: s[arr[3]] || "",
          ee_name: s[arr[4]] || "",
          ta_name: s[arr[5]] || "",
          as_name: s[arr[6]] || "",
          so_name: s[arr[7]] || "",
          aee_name: s[arr[8]] || "",
          status_raw: s[arr[9]] || "",
          start_date: s[arr[10]] || "",
          target_date: s[arr[11]] || "",
          overdue_by: s[arr[12]] || "-",
          hoa: s[arr[13]] || "",
          age_bucket: s[arr[14]] || "Unknown",
          tree_bucket: s[arr[15]] || "Unknown",
          is_status_p: arr[16] ? 1 : 0,
          is_status_ets: arr[17] ? 1 : 0,
          is_overdue: arr[18] ? 1 : 0,
          od_period: arr[19] !== undefined ? (s[arr[19]] || "") : "",
          go_fy: arr[20] !== undefined ? (s[arr[20]] || "") : "",
          wo_fy: arr[21] !== undefined ? (s[arr[21]] || "") : "",
          est_cost: arr[22] !== undefined ? (s[arr[22]] || "") : "",
          contract_amt: Number(arr[23]) || 0,
          revised_est: Number(arr[24]) || 0,
          exp_mar26: Number(arr[25]) || 0,
          exp_2627: Number(arr[26]) || 0,
          total_exp: Number(arr[27]) || 0,
          pending_bill: Number(arr[28]) || 0,
          bal_to_complete: Number(arr[29]) || 0,
          is_new_work: arr[30] ? 1 : 0,
          district_name: arr[31] !== undefined ? (s[arr[31]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          taluk_name: arr[32] !== undefined ? (s[arr[32]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          constituency_name: arr[33] !== undefined ? (s[arr[33]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          bescom_reg: arr[34] !== undefined ? (s[arr[34]] || "") : "",
          achukattu: arr[35] !== undefined ? (s[arr[35]] || "") : "",
          go_no: arr[36] !== undefined ? (s[arr[36]] || "") : "",
          go_date_str: arr[37] !== undefined ? (s[arr[37]] || "") : "",
          ts_no: arr[38] !== undefined ? (s[arr[38]] || "") : "",
          ts_date: arr[39] !== undefined ? (s[arr[39]] || "") : "",
          contractor_name: arr[40] !== undefined ? (s[arr[40]] || "") : "",
          project_duration: arr[41] !== undefined ? (s[arr[41]] || "") : "",
          wo_date_str: arr[42] !== undefined ? (s[arr[42]] || "") : "",
          approved_year: arr[43] !== undefined ? (s[arr[43]] || "") : "",
          is_rrr: arr[44] ? 1 : 0,
          actual_date: arr[45] !== undefined ? (s[arr[45]] || "") : "",
          div_ae_name: arr[46] !== undefined ? (s[arr[46]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          se_name: arr[47] !== undefined ? (s[arr[47]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          se_ae_name: arr[48] !== undefined ? (s[arr[48]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          se_ta_name: arr[49] !== undefined ? (s[arr[49]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          ce_ae_name: arr[50] !== undefined ? (s[arr[50]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          ce_ta_name: arr[51] !== undefined ? (s[arr[51]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          office_pending: arr[52] !== undefined ? (s[arr[52]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          sheet_row: arr[53] !== undefined ? (Number(arr[53]) || 0) : 0,
          div_aee_name: arr[54] !== undefined ? (s[arr[54]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          se_aee_name: arr[55] !== undefined ? (s[arr[55]] || UNSPECIFIED_LABEL) : UNSPECIFIED_LABEL,
          is_est_not_sub: String(s[arr[0]] || "").toUpperCase().trim() === "EST NOT SUBMITTED" ? 1 : 0
        };
        if (!rowObj.od_period && rowObj.is_overdue) {
          rowObj.od_period = deriveOverduePeriodFromRow(rowObj, todayDt);
        }
        if (!rowObj.wo_fy && rowObj.start_date) {
          rowObj.wo_fy = extractFinancialYear(rowObj.start_date);
        }
        return rowObj;
      });

      return {
        masterRows,
        diagRows: parsed.d || [],
        grantMap: parsed.g || {},
        todayStr: parsed.t || wrapper.todayStr || "",
        lastSynced: parsed.l || wrapper.lastSynced || "-"
      };
    }

    function getFirebaseBaseUrl() {
      const inputEl = document.getElementById("firebase-url-input");
      const inputVal = inputEl ? inputEl.value.trim() : "";
      return (inputVal || CONFIG.FIREBASE_DB_URL || "").trim().replace(/\s+/g, "").replace(/\/+$/, "");
    }
    function fbWrite(path, method, data = undefined, { timeoutMs = 10000, adminPass = "", keepalive = false } = {}) {
      const headers = { "Content-Type": "application/json" };
      if (adminPass) headers["x-admin-pass"] = adminPass;
      const body = JSON.stringify(method === "DELETE" ? { path, method } : { path, method, data });
      if (keepalive) return fetch("/api/fb-write", { method: "POST", headers, body, keepalive: true });
      return fetchWithTimeout("/api/fb-write", { method: "POST", headers, body }, timeoutMs);
    }

    function openLocalSnapshotDB() {
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 1500);
        try {
          const req = indexedDB.open("MI_Overdue_Snapshot_DB_v11", 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains("snapshots")) {
              db.createObjectStore("snapshots");
            }
          };
          req.onsuccess = (e) => { clearTimeout(timer); resolve(e.target.result); };
          req.onerror = () => { clearTimeout(timer); resolve(null); };
          req.onblocked = () => { clearTimeout(timer); resolve(null); };
        } catch (err) {
          clearTimeout(timer);
          resolve(null);
        }
      });
    }

    async function saveLocalSnapshot(payload) {
      try {
        const db = await openLocalSnapshotDB();
        if (!db) return;
        await new Promise((resolve) => {
          const tx = db.transaction("snapshots", "readwrite");
          tx.objectStore("snapshots").put(payload, "latest_v11");
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      } catch (e) {}
    }

    async function loadLocalSnapshot() {
      try {
        const db = await openLocalSnapshotDB();
        if (!db) return null;
        return await new Promise((resolve) => {
          const timer = setTimeout(() => resolve(null), 1500);
          const tx = db.transaction("snapshots", "readonly");
          const req = tx.objectStore("snapshots").get("latest_v11");
          req.onsuccess = () => { clearTimeout(timer); resolve(req.result || null); };
          req.onerror = () => { clearTimeout(timer); resolve(null); };
        });
      } catch (e) {
        return null;
      }
    }

    async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(id);
        return resp;
      } catch (err) {
        clearTimeout(id);
        throw err;
      }
    }

    // Timeout covers BOTH response headers AND JSON body streaming (prevents mid-stream hangs on office Wi-Fi)
    async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 10000) {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(url, { ...options, signal: controller.signal });
        if (!resp.ok) return null;
        return await resp.json();
      } catch (_) {
        return null;
      } finally {
        clearTimeout(id);
      }
    }

    async function loadFromFirebaseCache(forceFresh = false) {
      const fbUrl = getFirebaseBaseUrl();
      if (!fbUrl) return null;

      try {
        // Automatically reads the new v11 snapshot cache containing the new table columns
        let wrapper = null;
        let usedEarly = false;
        if (!forceFresh && window.__miFbEarly && window.__miFbEarlyUrl === fbUrl) {
          // First load: reuse the parallel staggered race started in <head>
          usedEarly = true;
          const early = window.__miFbEarly;
          window.__miFbEarly = null;
          wrapper = await early;
        }
        // Only run a fresh race if early wasn't used (or forceFresh=true); avoids 47s sequential retry chains
        if ((!wrapper || !wrapper.data) && !usedEarly) {
          if (typeof window.__miFetchCloudSnapshotRace === "function") {
            wrapper = await window.__miFetchCloudSnapshotRace(forceFresh, fbUrl);
          } else {
            wrapper = await fetchJsonWithTimeout(`${fbUrl}/mi_cloud_cache_v11.json`, { cache: "no-store" }, 12000);
          }
        }
        if (!wrapper || !wrapper.data) return null;
        const data = await unpackPayloadFromCloud(wrapper);
        if (data && Array.isArray(data.masterRows) && data.masterRows.length > 0) {
          if (data.lastSynced && data.lastSynced !== "-") {
            window.__miKnownCloudSync = data.lastSynced;
          }
          return data;
        }
      } catch (e) {
        console.warn("Firebase cache read skipped/timed out:", e);
      }
      return null;
    }

    async function saveToFirebaseCache(payload, adminPass = "") {
      const cleanPayload = {
        masterRows: payload.masterRows,
        diagRows: payload.diagRows || [],
        grantMap: payload.grantMap || {},
        todayStr: getSafeTodayIST(),
        lastSynced: payload.lastSynced || getISTTimestamp()
      };

      await saveLocalSnapshot(cleanPayload);

      const fbUrl = getFirebaseBaseUrl();
      if (!fbUrl) return false;
      try {
        const packedWrapper = await packPayloadForCloud(cleanPayload);
        const resp = await fbWrite("mi_cloud_cache_v11", "PUT", packedWrapper, { timeoutMs: 15000, adminPass });
        if (resp.status === 403 && adminPass) {
          if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
          throw new Error("Incorrect admin password. Cloud data was not overwritten.");
        }
        if (resp.ok) {
          window.__AUTO_SYNC_SAVED = true;
          window.__AUTO_SYNC_ROWS = cleanPayload.masterRows.length;
          window.__AUTO_SYNC_TIME = cleanPayload.lastSynced;
          window.__miKnownCloudSync = cleanPayload.lastSynced;
          if (typeof window.__miHideLiveUpdatePill === "function") {
            window.__miHideLiveUpdatePill();
          }
        }
        return resp.ok;
      } catch (e) {
        console.error("Firebase cache write error:", e);
        if (String(e?.message || "").includes("Incorrect admin password")) throw e;
        return false;
      }
    }

    // =========================================================================
    // LIVE CLOUD SYNC WATCHER (NON-DISRUPTIVE FLOATING TOP PILL — ~28 BYTES/CHECK)
    // =========================================================================
    (function initLiveCloudSyncWatcher() {
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;
      if (window.__miLiveWatcherInit) return;
      window.__miLiveWatcherInit = true;

      const POLL_INTERVAL_MS = 60 * 1000; // Check tiny ~28-byte timestamp every 60s
      const FOCUS_MIN_GAP_MS = 15 * 1000; // Also re-check when returning to tab
      let lastCheckMs = 0;
      let pendingRemoteTs = "";
      let dismissedTs = "";
      let applyingUpdate = false;
      let confirmHideTimer = null;

      if (!document.getElementById("mi-live-pill-styles")) {
        const st = document.createElement("style");
        st.id = "mi-live-pill-styles";
        st.textContent = `
          #mi-live-update-pill {
            position: fixed;
            top: 12px;
            left: 50%;
            transform: translate3d(-50%, -18px, 0);
            z-index: 9996;
            display: inline-flex;
            align-items: center;
            gap: 10px;
            max-width: calc(100vw - 24px);
            padding: 7px 10px 7px 14px;
            border-radius: 999px;
            background: rgba(15, 23, 42, 0.96);
            border: 1px solid rgba(96, 165, 250, 0.45);
            color: #F8FAFC;
            font-family: 'Inter', system-ui, sans-serif;
            font-size: 0.78rem;
            font-weight: 600;
            box-shadow: 0 12px 28px rgba(15, 23, 42, 0.28);
            opacity: 0;
            visibility: hidden;
            pointer-events: none;
            transition: opacity 0.24s ease, transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.24s ease;
          }
          #mi-live-update-pill.visible {
            opacity: 1;
            visibility: visible;
            pointer-events: auto;
            transform: translate3d(-50%, 0, 0);
          }
          #mi-live-update-pill.is-updated {
            background: #065F46;
            border-color: #6EE7B7;
          }
          .mi-live-text {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          #mi-live-apply-btn {
            padding: 4px 12px;
            border-radius: 999px;
            border: 1px solid #34D399;
            background: #059669;
            color: #FFFFFF;
            font-family: inherit;
            font-size: 0.74rem;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            transition: background 0.15s ease, transform 0.12s ease;
          }
          #mi-live-apply-btn:hover {
            background: #047857;
            transform: translateY(-1px);
          }
          #mi-live-apply-btn:disabled {
            opacity: 0.75;
            cursor: wait;
            transform: none;
          }
          #mi-live-dismiss-btn {
            width: 24px;
            height: 24px;
            border-radius: 50%;
            border: none;
            background: rgba(255, 255, 255, 0.12);
            color: #CBD5E1;
            font-size: 0.72rem;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: background 0.14s ease, color 0.14s ease;
          }
          #mi-live-dismiss-btn:hover {
            background: rgba(255, 255, 255, 0.24);
            color: #FFFFFF;
          }
        `;
        document.head.appendChild(st);
      }

      const formatShortTime = (ts) => {
        const s = String(ts || "").trim();
        const m = s.match(/(\d{1,2}:\d{2})(?::\d{2})?\s*(am|pm)/i);
        return m ? `${m[1]} ${m[2].toUpperCase()}` : s;
      };

      const ensurePillEl = () => {
        let el = document.getElementById("mi-live-update-pill");
        if (el) return el;
        el = document.createElement("div");
        el.id = "mi-live-update-pill";
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        el.innerHTML = `
          <span class="mi-live-text" id="mi-live-pill-text">Live Data Update from Spreadsheet</span>
          <button type="button" id="mi-live-apply-btn">Update View</button>
          <button type="button" id="mi-live-dismiss-btn" title="Dismiss">✕</button>
        `;
        document.body.appendChild(el);

        el.querySelector("#mi-live-apply-btn")?.addEventListener("click", applyLiveUpdate);
        el.querySelector("#mi-live-dismiss-btn")?.addEventListener("click", () => {
          dismissedTs = pendingRemoteTs;
          hidePill();
        });
        return el;
      };

      const hidePill = () => {
        clearTimeout(confirmHideTimer);
        const el = document.getElementById("mi-live-update-pill");
        if (el) {
          el.classList.remove("visible", "is-updated");
        }
      };
      window.__miHideLiveUpdatePill = hidePill;

      const showUpdatePill = (remoteTs) => {
        clearTimeout(confirmHideTimer);
        pendingRemoteTs = remoteTs;
        const el = ensurePillEl();
        const txt = el.querySelector("#mi-live-pill-text");
        const applyBtn = el.querySelector("#mi-live-apply-btn");
        const dismissBtn = el.querySelector("#mi-live-dismiss-btn");
        const isMob = document.documentElement.classList.contains("is-mobile-phone");
        const mobTime = formatShortTime(remoteTs).replace(/^0/, "").replace(/\s+/g, "");

        el.classList.remove("is-updated");
        if (txt) txt.textContent = isMob ? `New data (${mobTime})` : `Live Data Update from Spreadsheet (${formatShortTime(remoteTs)})`;
        if (applyBtn) {
          applyBtn.style.display = "";
          applyBtn.disabled = false;
          applyBtn.textContent = isMob ? "Update" : "Update View";
        }
        if (dismissBtn) dismissBtn.style.display = "";
        el.classList.add("visible");
      };

      async function applyLiveUpdate() {
        if (applyingUpdate) return;
        applyingUpdate = true;
        const el = ensurePillEl();
        const applyBtn = el.querySelector("#mi-live-apply-btn");
        const dismissBtn = el.querySelector("#mi-live-dismiss-btn");
        const txt = el.querySelector("#mi-live-pill-text");

        if (applyBtn) {
          applyBtn.disabled = true;
          applyBtn.textContent = "Updating...";
        }

        try {
          const freshSnap = await loadFromFirebaseCache(true);
          if (!freshSnap || !Array.isArray(freshSnap.masterRows) || !freshSnap.masterRows.length) {
            throw new Error("Empty snapshot");
          }

          await saveLocalSnapshot({ ...freshSnap, syncedAt: getSnapshotSyncTimeMs(freshSnap) || Date.now(), localForceSync: false });
          const todayDt = getTodayIST().dateObj;
          STATE.masterRows = freshSnap.masterRows.map((r) => ({
            ...r,
            od_period: r.od_period || deriveOverduePeriodFromRow(r, todayDt),
            wo_fy: r.wo_fy || extractFinancialYear(r.start_date)
          }));
          STATE.diagRows = freshSnap.diagRows || [];
          STATE.grantMap = freshSnap.grantMap || {};
          STATE.todayStr = getSafeTodayIST();
          STATE.lastSynced = freshSnap.lastSynced || pendingRemoteTs || "-";
          STATE.sourceLabel = "Firebase Live Cloud Snapshot ✓";
          window.__miKnownCloudSync = STATE.lastSynced;
          pendingRemoteTs = "";
          dismissedTs = "";

          // Keep the user's current filters & active page intact while refreshing data
          populateFilterDropdowns(false);
          renderActivePage();

          el.classList.add("is-updated");
          if (txt) txt.textContent = `✓ Updated to latest sync (${formatShortTime(STATE.lastSynced)})`;
          if (applyBtn) applyBtn.style.display = "none";
          if (dismissBtn) dismissBtn.style.display = "none";
          confirmHideTimer = setTimeout(hidePill, 2400);
        } catch (err) {
          console.warn("Live cloud update failed:", err);
          if (applyBtn) {
            applyBtn.disabled = false;
            applyBtn.textContent = "Retry Update";
          }
        } finally {
          applyingUpdate = false;
        }
      }

      async function checkCloudForUpdate(force = false) {
        if (!STATE.dataReady || !STATE.masterRows.length) return;
        if (window.__miSyncInFlight || applyingUpdate) return;
        if (document.hidden && !force) return;

        const now = Date.now();
        if (!force && (now - lastCheckMs) < FOCUS_MIN_GAP_MS) return;
        lastCheckMs = now;

        const fbUrl = getFirebaseBaseUrl();
        if (!fbUrl) return;

        try {
          // Fetches ONLY the ~28-byte lastSynced string from Firebase (virtually zero bandwidth)
          const resp = await fetchWithTimeout(`${fbUrl}/mi_cloud_cache_v11/lastSynced.json`, { cache: "no-store" }, 4000);
          if (!resp.ok) return;
          const remoteTs = await resp.json();
          if (typeof remoteTs !== "string" || !remoteTs.trim() || remoteTs === "-") return;

          const currentKnown = window.__miKnownCloudSync || STATE.lastSynced || "";
          const remoteMs = parseISTSyncTimestamp(remoteTs);
          const activeMs = parseISTSyncTimestamp(STATE.lastSynced);
          const isRemoteOlderOrSame = remoteMs > 0 && activeMs > 0 && remoteMs <= activeMs;
          if (!isRemoteOlderOrSame && currentKnown && remoteTs !== currentKnown && remoteTs !== STATE.lastSynced && remoteTs !== dismissedTs) {
            showUpdatePill(remoteTs);
          }
        } catch (_) {
          // Silent ignore on transient network hiccups; retries cleanly on next tick
        }
      }

      setInterval(() => checkCloudForUpdate(false), POLL_INTERVAL_MS);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) checkCloudForUpdate(false);
      });
    })();

    // Automated 6 AM Sync Mode (?autosync=1) for GitHub Actions
    if (new URLSearchParams(window.location.search).get("autosync") === "1") {
      window.addEventListener("load", () => {
        setTimeout(async () => {
          try {
            window.__AUTO_SYNC_SAVED = false;
            await syncFromGoogleSheets(true);
            if (window.__AUTO_SYNC_SAVED) {
              window.__AUTO_SYNC_STATUS = "done";
              window.__AUTO_SYNC_DETAIL = `Synced ${window.__AUTO_SYNC_ROWS} works at ${window.__AUTO_SYNC_TIME}`;
            } else {
              window.__AUTO_SYNC_STATUS = "error";
              window.__AUTO_SYNC_DETAIL = "Sync finished but Firebase save did not confirm ok";
            }
          } catch (err) {
            window.__AUTO_SYNC_STATUS = "error";
            window.__AUTO_SYNC_DETAIL = String(err?.message || err);
          }
        }, 2000);
      });
    }

    // =========================================================================
    // MI AI BOT RESYNC ANIMATION (BOT HEAD RISES + 21 HOAs STREAM INSIDE)
    // =========================================================================
    const MI_SYNC_HOA_LIST = [
      { label: "NT", color: "#2563EB" },
      { label: "MOT", color: "#0EA5E9" },
      { label: "APB", color: "#4F46E5" },
      { label: "LIS", color: "#0284C7" },
      { label: "FMP", color: "#0891B2" },
      { label: "PV", color: "#7C3AED" },
      { label: "PMKSY-SMI", color: "#1D4ED8" },
      { label: "KMERC", color: "#6366F1" },
      { label: "SCP BOREWELL", color: "#059669" },
      { label: "SCP CHECKDAM", color: "#10B981" },
      { label: "SCP LIS", color: "#0D9488" },
      { label: "TSP BOREWELL", color: "#D97706" },
      { label: "TSP CHECKDAM", color: "#EA580C" },
      { label: "TSP LIS", color: "#CA8A04" },
      { label: "NMOT", color: "#3B82F6" },
      { label: "NFMP", color: "#06B6D4" },
      { label: "NLIS", color: "#6D28D9" },
      { label: "NNT", color: "#2563EB" },
      { label: "NAPB", color: "#4F46E5" },
      { label: "KHARLAND", color: "#0F766E" },
      { label: "ODF", color: "#475569" }
    ];

    let _miSyncAnim = null;

    function startMiSyncBotAnimation() {
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;
      const overlay = document.getElementById("intro-video-overlay");
      if (overlay && overlay.style.display !== "none" && !overlay.classList.contains("hidden-overlay")) return;

      const launcher = document.getElementById("mi-ai-launcher");
      if (!launcher) return;

      if (_miSyncAnim && typeof _miSyncAnim.forceCleanup === "function") {
        _miSyncAnim.forceCleanup();
      }

      const dock = document.createElement("div");
      dock.id = "mi-sync-bot-dock";
      dock.setAttribute("aria-hidden", "true");
      dock.innerHTML = `
        <div class="mi-sync-chips-layer"></div>
        <div class="mi-sync-bot-wrap" id="mi-sync-bot-wrap">
          <div class="mi-sync-bot-aura"></div>
          <svg class="mi-sync-bot-svg" viewBox="0 0 36 34" fill="none">
            <g class="sb-antenna">
              <path d="M18 10V5.2" stroke="#93C5FD" stroke-width="2.1" stroke-linecap="round"/>
              <circle class="sb-antenna-tip" cx="18" cy="3.8" r="2.6" fill="#38BDF8"/>
            </g>
            <rect x="2.2" y="16" width="3" height="7" rx="1.5" fill="#60A5FA"/>
            <rect x="30.8" y="16" width="3" height="7" rx="1.5" fill="#60A5FA"/>
            <rect x="4.5" y="10" width="27" height="20" rx="7" fill="#1E3A8A" stroke="#93C5FD" stroke-width="2"/>
            <rect x="7.5" y="13" width="21" height="14" rx="4.5" fill="#061024"/>
            <ellipse class="sb-blush" cx="10.4" cy="22.8" rx="1.7" ry="0.9" fill="#34D399"/>
            <ellipse class="sb-blush" cx="25.6" cy="22.8" rx="1.7" ry="0.9" fill="#34D399"/>

            <g class="sb-face sb-face-ingest">
              <rect x="11.2" y="16.2" width="4.2" height="4.8" rx="2.1" fill="#38BDF8"/>
              <rect x="20.6" y="16.2" width="4.2" height="4.8" rx="2.1" fill="#38BDF8"/>
              <circle cx="12.5" cy="17.5" r="0.85" fill="#FFFFFF"/>
              <circle cx="21.9" cy="17.5" r="0.85" fill="#FFFFFF"/>
              <circle class="sb-mouth-o" cx="18" cy="23.6" r="1.7" stroke="#7DD3FC" stroke-width="1.5" fill="#061024"/>
            </g>

            <g class="sb-face sb-face-done">
              <path d="M10.8 20.2Q13.3 16.5 15.8 20.2" stroke="#34D399" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M20.2 20.2Q22.7 16.5 25.2 20.2" stroke="#34D399" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M15 23.2Q18 25.8 21 23.2" stroke="#6EE7B7" stroke-width="1.6" stroke-linecap="round"/>
            </g>
          </svg>
        </div>
        <div class="mi-sync-mini-tag" id="mi-sync-mini-tag">Syncing 21 HOAs...</div>
      `;
      document.body.appendChild(dock);

      const botWrap = dock.querySelector("#mi-sync-bot-wrap");
      const chipsLayer = dock.querySelector(".mi-sync-chips-layer");
      const miniTag = dock.querySelector("#mi-sync-mini-tag");

      const positionDock = () => {
        const lRect = launcher.getBoundingClientRect();
        dock.style.left = `${(lRect.left + lRect.width / 2).toFixed(1)}px`;
        dock.style.top = `${(lRect.top - 34).toFixed(1)}px`;
      };
      positionDock();
      window.addEventListener("resize", positionDock);

      const innerBot = launcher.querySelector("#mi-living-bot");
      let startDx = -34;
      let startDy = 52;
      if (innerBot) {
        const ib = innerBot.getBoundingClientRect();
        const lr = launcher.getBoundingClientRect();
        startDx = (ib.left + ib.width / 2) - (lr.left + lr.width / 2);
        startDy = (ib.top + ib.height / 2) - (lr.top - 34);
      }

      launcher.classList.add("mi-sync-active");
      dock.style.setProperty("--sb-start-x", `${startDx.toFixed(1)}px`);
      dock.style.setProperty("--sb-start-y", `${startDy.toFixed(1)}px`);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          dock.classList.add("is-risen");
        });
      });

      let hoaIdx = 0;
      let active = true;
      const timeouts = new Set();
      const trackTimeout = (fn, ms) => {
        const id = setTimeout(() => {
          timeouts.delete(id);
          fn();
        }, ms);
        timeouts.add(id);
        return id;
      };

      const angleSlots = [-152, -28, -124, -56, -90, -140, -40, -108, -72];
      let slotIdx = 0;

      const spawnPulseRing = (isDone = false) => {
        if (!dock.isConnected) return;
        const ring = document.createElement("span");
        ring.className = "mi-sync-ring" + (isDone ? " done" : "");
        botWrap.appendChild(ring);
        trackTimeout(() => ring.remove(), 580);
      };

      const spawnHoaChip = () => {
        if (!active || !chipsLayer.isConnected) return;
        const item = MI_SYNC_HOA_LIST[hoaIdx % MI_SYNC_HOA_LIST.length];
        hoaIdx += 1;

        const baseDeg = angleSlots[slotIdx % angleSlots.length];
        slotIdx += 1;
        const rad = ((baseDeg + (Math.random() * 10 - 5)) * Math.PI) / 180;
        const dist = 74 + Math.random() * 44;
        const sx = Math.cos(rad) * dist;
        const sy = Math.sin(rad) * dist - 6;

        const chip = document.createElement("span");
        chip.className = "mi-sync-hoa-chip";
        chip.innerHTML = `<i style="background:${item.color};"></i>${item.label}`;
        chip.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(0.72)`;
        chipsLayer.appendChild(chip);

        requestAnimationFrame(() => {
          if (!chip.isConnected) return;
          chip.classList.add("popped");
          chip.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(1)`;
        });

        trackTimeout(() => {
          if (!chip.isConnected) return;
          chip.classList.add("absorbing");
          chip.style.transform = "translate3d(0px, 0px, 0) scale(0.18)";
          chip.style.opacity = "0";
        }, 190);

        trackTimeout(() => {
          if (!active || !botWrap.isConnected) return;
          const svg = botWrap.querySelector(".mi-sync-bot-svg");
       if (svg && typeof svg.animate === "function") {
         svg.animate(
           [
             { transform: "scale(1) translateY(0px)" },
             { transform: "scale(1.16) translateY(-1.5px)" },
             { transform: "scale(1) translateY(0px)" }
           ],
           { duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
         );
       }
          spawnPulseRing(false);
        }, 720);

        trackTimeout(() => {
          chip.remove();
        }, 900);
      };

      let spawnInterval = null;
      trackTimeout(() => {
        if (!active) return;
        spawnHoaChip();
        spawnInterval = setInterval(spawnHoaChip, 290);
      }, 260);

      const forceCleanup = () => {
        active = false;
        if (spawnInterval) clearInterval(spawnInterval);
        timeouts.forEach((id) => clearTimeout(id));
        timeouts.clear();
        window.removeEventListener("resize", positionDock);
        launcher.classList.remove("mi-sync-active");
        dock.remove();
        _miSyncAnim = null;
      };

      const finish = (success = true) => {
        if (!active) return;
        active = false;
        if (spawnInterval) clearInterval(spawnInterval);
        spawnInterval = null;

        if (success && dock.isConnected) {
          dock.classList.add("is-done");
          if (miniTag) miniTag.textContent = "Synced ✓";
          spawnPulseRing(true);

          trackTimeout(() => {
            dock.classList.remove("is-risen");
            dock.classList.add("is-returning");
          }, 820);

          trackTimeout(() => {
            forceCleanup();
          }, 1260);
        } else {
          dock.classList.remove("is-risen");
          dock.classList.add("is-returning");
          trackTimeout(() => {
            forceCleanup();
          }, 380);
        }
      };

      _miSyncAnim = { finish, forceCleanup };
    }

    function stopMiSyncBotAnimation(success = true) {
      if (_miSyncAnim && typeof _miSyncAnim.finish === "function") {
        _miSyncAnim.finish(success);
      }
    }
    function promptAndVerifyForceSyncAdminPass() {
      return new Promise((resolve) => {
        const old = document.getElementById("mi-force-sync-auth-modal");
        if (old) old.remove();

        const overlay = document.createElement("div");
        overlay.id = "mi-force-sync-auth-modal";
        overlay.style.cssText = "position:fixed;inset:0;z-index:10000050;background:rgba(15,23,42,0.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,system-ui,sans-serif;";
        overlay.innerHTML = `
          <div role="dialog" aria-modal="true" aria-labelledby="mi-fs-auth-title" style="width:100%;max-width:390px;background:#FFFFFF;border:1px solid #CBD5E1;border-top:4px solid #1E3A8A;border-radius:14px;padding:22px 22px 20px;box-shadow:0 24px 54px rgba(15,23,42,0.34);">
            <div id="mi-fs-auth-title" style="font-size:1.05rem;font-weight:800;color:#0F172A;margin-bottom:5px;">🔒 Admin Password Required</div>
            <div style="font-size:0.80rem;color:#475569;line-height:1.45;margin-bottom:14px;">Enter the Admin Password to run <b>Force Sync</b> from all 21 Google Sheets and update Cloud data.</div>
            <div id="mi-fs-auth-err" style="display:none;background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;font-size:0.78rem;font-weight:700;padding:8px 10px;border-radius:8px;margin-bottom:12px;"></div>
            <form id="mi-fs-auth-form" style="display:flex;flex-direction:column;gap:11px;">
              <input type="password" id="mi-fs-auth-input" placeholder="Enter Admin Password" autocomplete="current-password" required style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;border:1.5px solid #94A3B8;font-size:0.90rem;color:#0F172A;outline:none;" />
              <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button type="button" id="mi-fs-auth-cancel" style="padding:9px 15px;border-radius:9px;border:1px solid #CBD5E1;background:#F8FAFC;color:#334155;font-size:0.83rem;font-weight:700;cursor:pointer;">Cancel</button>
                <button type="submit" id="mi-fs-auth-submit" style="flex:1;padding:9px 15px;border-radius:9px;border:none;background:linear-gradient(180deg,#1E40AF 0%,#1E3A8A 100%);color:#FFFFFF;font-size:0.83rem;font-weight:800;cursor:pointer;">Verify &amp; Force Sync</button>
              </div>
            </form>
          </div>
        `;
        document.body.appendChild(overlay);

        const inputEl = overlay.querySelector("#mi-fs-auth-input");
        const errEl = overlay.querySelector("#mi-fs-auth-err");
        const submitBtn = overlay.querySelector("#mi-fs-auth-submit");
        const cancelBtn = overlay.querySelector("#mi-fs-auth-cancel");
        const formEl = overlay.querySelector("#mi-fs-auth-form");
        let busy = false;

        const finish = (val) => {
          document.removeEventListener("keydown", onKeyDown, true);
          overlay.remove();
          resolve(val || "");
        };
        const onKeyDown = (e) => {
          if (e.key === "Escape" && !busy) {
            e.preventDefault();
            finish("");
          }
        };
        document.addEventListener("keydown", onKeyDown, true);
        overlay.addEventListener("click", (e) => {
          if (e.target === overlay && !busy) finish("");
        });
        cancelBtn.addEventListener("click", () => {
          if (!busy) finish("");
        });

        setTimeout(() => { try { inputEl.focus(); } catch (_) {} }, 30);

        formEl.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (busy) return;
          const pass = String(inputEl.value || "").trim();
          if (!pass) {
            errEl.textContent = "Please enter the admin password.";
            errEl.style.display = "block";
            inputEl.focus();
            return;
          }
          busy = true;
          errEl.style.display = "none";
          submitBtn.disabled = true;
          submitBtn.textContent = "Verifying...";

          try {
            // Side-effect-free server verification against Vercel ADMIN_PASSWORD
            const resp = await fetchWithTimeout("/api/fb-write", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-admin-pass": pass },
              body: JSON.stringify({ path: "mi_mmr_abstract_preset_v1", method: "PUT", data: {} })
            }, 8000);
            let errText = "";
            try {
              const j = await resp.json();
              errText = String(j?.error || "");
            } catch (_) {}

            if (errText === "Invalid preset payload") {
              finish(pass);
              return;
            }
            if (/incorrect admin password/i.test(errText) || resp.status === 401 || resp.status === 403) {
              if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
              errEl.textContent = errText || "Incorrect admin password. Please try again.";
              errEl.style.display = "block";
              inputEl.value = "";
              inputEl.focus();
            } else {
              errEl.textContent = errText || "Could not verify password with server. Please try again.";
              errEl.style.display = "block";
            }
          } catch (_) {
            errEl.textContent = "Network error while verifying password. Please try again.";
            errEl.style.display = "block";
          } finally {
            busy = false;
            submitBtn.disabled = false;
            submitBtn.textContent = "Verify & Force Sync";
          }
        });
      });
    }
    async function syncFromGoogleSheets(skipRender = false) {
   if (window.__miSyncInFlight) return;
   const isAutosync = new URLSearchParams(window.location.search).get("autosync") === "1";
   let savedAdminPass = "";
   if (!isAutosync && !skipRender) {
     savedAdminPass = await promptAndVerifyForceSyncAdminPass();
     if (!savedAdminPass) return;
     try { sessionStorage.setItem("mi_admin_pass", savedAdminPass); } catch (_) {}
   }
   const canWriteCloud = isAutosync || Boolean(savedAdminPass);

   window.__miSyncInFlight = true;
   const btn = document.getElementById("sync-btn");
   const topSyncBtn = document.getElementById("top-sync-btn");
   const topSyncLbl = document.getElementById("top-sync-btn-label");
   if (btn) {
     btn.disabled = true;
     btn.textContent = "Syncing 21 HOA Sheets";
   }
   if (topSyncBtn) {
     topSyncBtn.disabled = true;
     topSyncBtn.classList.add("is-syncing");
   }
   if (topSyncLbl) topSyncLbl.textContent = "Syncing 21 HOA Sheets";
   if (statusTextEl) statusTextEl.textContent = "Downloading & parsing 21 Google Worksheets...";
   let syncSucceeded = false;
   if (!skipRender) startMiSyncBotAnimation();
   try {
     const sheetUrl = document.getElementById("sheet-url-input").value.trim() || CONFIG.DEFAULT_SHEET_URL;
     // Manual Force Sync & scheduled autosync request ?fresh=1 (throttled to 20s in api/sheet.js)
     const needFresh = !skipRender || isAutosync;
     let arrayBuffer = null;
     let lastFetchErr = null;
     for (let attempt = 1; attempt <= 2; attempt++) {
       try {
         const qParts = [];
         if (needFresh) qParts.push("fresh=1");
         if (attempt > 1) qParts.push(`_r=${Date.now()}`);
         const apiUrl = qParts.length ? `/api/sheet?${qParts.join("&")}` : "/api/sheet";
         const sheetCtrl = new AbortController();
         const sheetTimer = setTimeout(() => sheetCtrl.abort(), 58000);
         let buf = null;
         try {
           const sheetHeaders = savedAdminPass ? { "x-admin-pass": savedAdminPass } : {};
           const resp = await fetch(apiUrl, { cache: "no-store", headers: sheetHeaders, signal: sheetCtrl.signal });
           if (!resp.ok) {
             let errMsg = `Server returned ${resp.status}`;
             try {
               const errJson = await resp.json();
               if (errJson && errJson.error) errMsg = errJson.error;
             } catch (_) {}
             if (resp.status === 401 || resp.status === 403) {
               if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
               const authErr = new Error(errMsg);
               authErr.noRetry = true;
               throw authErr;
             }
             throw new Error(errMsg);
           }
           buf = await resp.arrayBuffer();
         } finally {
           clearTimeout(sheetTimer);
         }
         if (!buf || buf.byteLength < 1000) {
           throw new Error("Received an incomplete or empty workbook.");
         }
         const sig = new Uint8Array(buf, 0, 2);
         if (sig[0] !== 0x50 || sig[1] !== 0x4b) {
           throw new Error("Received an invalid Excel (.xlsx) response.");
         }
         arrayBuffer = buf;
         break;
       } catch (e) {
         lastFetchErr = e;
         if (e && e.noRetry) break;
         if (attempt < 2) {
           console.warn(`Sheet download attempt ${attempt} failed, retrying...`, e);
           await new Promise((r) => setTimeout(r, 1200));
         }
       }
     }
     if (!arrayBuffer) throw lastFetchErr || new Error("Could not download workbook.");
        const parsed = await parseWorkbookArrayBuffer(arrayBuffer);
        const parsedCount = Array.isArray(parsed?.masterRows) ? parsed.masterRows.length : 0;
        let prevCount = Array.isArray(STATE.masterRows) ? STATE.masterRows.length : 0;
        if (!prevCount) {
          const prevSnap = await loadFromFirebaseCache(true).catch(() => null);
          prevCount = Array.isArray(prevSnap?.masterRows) ? prevSnap.masterRows.length : 0;
        }
        if (!parsedCount || (prevCount > 0 && parsedCount < prevCount * 0.8)) {
          throw new Error(`Sync blocked for safety: parsed ${parsedCount} rows, expected near ${prevCount}. Existing cloud data was kept safe.`);
        }

        const currentTodayIST = getSafeTodayIST();
        STATE.masterRows = parsed.masterRows;
        STATE.diagRows = parsed.diagRows;
        STATE.grantMap = parsed.grantMap || {};
        STATE.todayStr = currentTodayIST;
        STATE.lastSynced = parsed.lastSynced;

        const syncPayload = {
          masterRows: STATE.masterRows,
          diagRows: STATE.diagRows,
          grantMap: STATE.grantMap,
          todayStr: currentTodayIST,
          lastSynced: STATE.lastSynced,
          syncedAt: Date.now()
        };

        let cloudSaved = false;
        if (canWriteCloud) {
          try {
            cloudSaved = await saveToFirebaseCache(syncPayload, savedAdminPass);
          } catch (cloudErr) {
            if (isAutosync) throw cloudErr;
            console.warn("Silent cloud update skipped:", cloudErr);
            await saveLocalSnapshot({ ...syncPayload, localForceSync: true });
          }
        } else {
          // Viewer-only Force Sync: persist locally (awaited so closing tab right away still keeps it)
          await saveLocalSnapshot({ ...syncPayload, localForceSync: true });
          if (typeof window.__miHideLiveUpdatePill === "function") {
            window.__miHideLiveUpdatePill();
          }
        }

        STATE.sourceLabel = cloudSaved
          ? "Google Sheets Live Snapshot (Saved to Cloud ✓)"
          : "Google Sheets Live View (Synced Just Now)";

        if (!skipRender) {
          populateFilterDropdowns(true);
          renderActivePage();
        }
        syncSucceeded = true;
      } catch (err) {
        console.error("Google Sheets sync error:", err);
        if (!skipRender) alert("Could not sync from Google Sheets: " + err.message);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Force Resync from Sheets";
        }
        if (topSyncBtn) {
       topSyncBtn.disabled = false;
       topSyncBtn.classList.remove("is-syncing");
     }
     if (topSyncLbl) topSyncLbl.textContent = "Force Sync";
     window.__miSyncInFlight = false;
     stopMiSyncBotAnimation(syncSucceeded);
   }
 }

    // Pause idle animations automatically whenever user switches tabs or minimizes Chrome
 document.addEventListener("visibilitychange", () => {
   document.body?.classList.toggle("mi-tab-hidden", document.hidden);
 });

 function hideCloudRetryBanner() {
   const el = document.getElementById("mi-load-retry-banner");
   if (el) el.remove();
 }

 function showCloudRetryBanner() {
   if (document.getElementById("mi-load-retry-banner")) return;
   const statusBar = document.querySelector(".mi-status-bar");
   const banner = document.createElement("div");
   banner.id = "mi-load-retry-banner";
   banner.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;margin-bottom:10px;border-radius:10px;background:#FEF2F2;border:1.5px solid #FCA5A5;color:#991B1B;font-size:0.82rem;font-weight:700;";
   banner.innerHTML = `
     <span>⚠️ Cloud snapshot timed out on this network. Click Retry to load data quickly without reloading the page.</span>
     <div style="display:flex;gap:8px;flex-wrap:wrap;">
       <button type="button" id="mi-retry-cloud-btn" class="btn-primary" style="width:auto;padding:6px 14px;font-size:0.78rem;">↻ Retry Cloud Snapshot</button>
       <button type="button" id="mi-retry-sheets-btn" class="btn-primary" style="width:auto;padding:6px 14px;font-size:0.78rem;">Sync from Sheets</button>
     </div>
   `;
   if (statusBar && statusBar.parentNode) {
     statusBar.parentNode.insertBefore(banner, statusBar.nextSibling);
   } else {
     document.body.prepend(banner);
   }
   banner.querySelector("#mi-retry-cloud-btn")?.addEventListener("click", async (e) => {
     const b = e.currentTarget;
     b.disabled = true;
     b.textContent = "Loading...";
     const snap = await loadFromFirebaseCache(true).catch(() => null);
     if (snap && Array.isArray(snap.masterRows) && snap.masterRows.length > 0) {
       const todayDt = getTodayIST().dateObj;
       STATE.masterRows = snap.masterRows.map((r) => ({
         ...r,
         od_period: r.od_period || deriveOverduePeriodFromRow(r, todayDt),
         wo_fy: r.wo_fy || extractFinancialYear(r.start_date)
       }));
       STATE.diagRows = snap.diagRows || [];
       STATE.grantMap = snap.grantMap || {};
       STATE.todayStr = getSafeTodayIST();
       STATE.lastSynced = snap.lastSynced || "-";
       STATE.sourceLabel = "Firebase Live Cloud Snapshot";
       STATE.dataReady = true;
       STATE.dashboardRendered = true;
       hideCloudRetryBanner();
       populateFilterDropdowns(true);
       renderActivePage();
       saveLocalSnapshot({ ...snap, syncedAt: getSnapshotSyncTimeMs(snap) || Date.now(), localForceSync: false }).catch(() => {});
     } else {
       b.disabled = false;
       b.textContent = "↻ Retry Cloud Snapshot";
     }
   });
   banner.querySelector("#mi-retry-sheets-btn")?.addEventListener("click", async () => {
     hideCloudRetryBanner();
     await syncFromGoogleSheets(false);
   });
 }

 async function initAppLoad() {
   const applyCachedSnapshot = (snap, label) => {
     const todayDt = getTodayIST().dateObj;
     STATE.masterRows = snap.masterRows.map((r) => ({
       ...r,
       od_period: r.od_period || deriveOverduePeriodFromRow(r, todayDt),
       wo_fy: r.wo_fy || extractFinancialYear(r.start_date)
     }));
     STATE.diagRows = snap.diagRows || [];
     STATE.grantMap = snap.grantMap || {};
     STATE.todayStr = getSafeTodayIST();
     STATE.lastSynced = snap.lastSynced || "-";
     STATE.sourceLabel = label;
     hideCloudRetryBanner();
   };

   try {
     document.getElementById("sheet-url-input").value = CONFIG.DEFAULT_SHEET_URL;
     document.getElementById("firebase-url-input").value = CONFIG.FIREBASE_DB_URL;

     const currentTodayIST = getSafeTodayIST();
     if (statusTextEl) statusTextEl.textContent = "Synchronising cloud snapshot...";

     // Instant-first startup: load local IndexedDB backup (~15ms) and race cloud up to 1.4s.
     // If local backup exists and cloud is slow, render immediately & refresh silently when cloud finishes.
     const fbPromise = loadFromFirebaseCache().catch(() => null);
     const localSnap = await loadLocalSnapshot().catch(() => null);
     const hasLocalEarly = Boolean(localSnap && Array.isArray(localSnap.masterRows) && localSnap.masterRows.length > 0);
     const fbSnap = hasLocalEarly
       ? await Promise.race([fbPromise, new Promise((r) => setTimeout(() => r(null), 1400))])
       : await fbPromise;

     // If we opened fast from localSnap while cloud is still downloading, silently apply newer cloud data when it lands
     if (hasLocalEarly && !fbSnap) {
       fbPromise.then((lateFb) => {
         if (!lateFb || !Array.isArray(lateFb.masterRows) || !lateFb.masterRows.length) return;
         const lateMs = getSnapshotSyncTimeMs(lateFb);
         const activeMs = parseISTSyncTimestamp(STATE.lastSynced);
         saveLocalSnapshot({ ...lateFb, syncedAt: lateMs || Date.now(), localForceSync: false }).catch(() => {});
         if (lateFb.lastSynced && lateFb.lastSynced !== STATE.lastSynced && (!activeMs || lateMs > activeMs + 1500)) {
           applyCachedSnapshot(lateFb, "Firebase Live Cloud Snapshot");
           populateFilterDropdowns(false);
           renderActivePage();
         }
       }).catch(() => {});
     }

     const hasFb = Boolean(fbSnap && Array.isArray(fbSnap.masterRows) && fbSnap.masterRows.length > 0);
     const hasLocal = Boolean(localSnap && Array.isArray(localSnap.masterRows) && localSnap.masterRows.length > 0);
     const fbTimeMs = hasFb ? getSnapshotSyncTimeMs(fbSnap) : 0;
     const localTimeMs = hasLocal ? getSnapshotSyncTimeMs(localSnap) : 0;
     const localIsNewer = hasLocal && (!hasFb || (localSnap.lastSynced !== fbSnap.lastSynced && localTimeMs > fbTimeMs + 1500));

     let cached = null;
     let sourceText = "Firebase Live Cloud Snapshot";

     if (localIsNewer) {
       cached = localSnap;
       sourceText = hasFb
         ? (localSnap.localForceSync ? "Force Synced Snapshot (Saved Locally)" : "Saved Browser Snapshot (Newer)")
         : "Saved Browser Snapshot";
     } else if (hasFb) {
       cached = fbSnap;
       sourceText = "Firebase Live Cloud Snapshot";
       // Keep a browser (IndexedDB) copy so a Firebase hiccup never forces the slow Google Sheets path.
       // Deferred so it never delays the dashboard from appearing.
       const saveBackup = () => {
         saveLocalSnapshot({ ...fbSnap, syncedAt: fbTimeMs || Date.now(), localForceSync: false }).catch(() => {});
       };
       if (window.requestIdleCallback) window.requestIdleCallback(saveBackup, { timeout: 4000 });
       else setTimeout(saveBackup, 1500);
     } else if (hasLocal) {
       cached = localSnap;
       sourceText = "Saved Browser Snapshot";
     }

  if (cached && Array.isArray(cached.masterRows) && cached.masterRows.length > 0) {
    // Always show the latest saved snapshot at once. Visitors can no longer write the cloud cache,
    // so re-downloading the whole workbook here would only repeat the slow path on every visit.
    // The live-update pill (watcher) offers today's data as soon as the scheduled sync saves it.
    const isOlderDay = cached.todayStr && cached.todayStr !== currentTodayIST;
    applyCachedSnapshot(cached, isOlderDay ? `Last saved snapshot (${cached.todayStr}) - waiting for today's sync` : sourceText);
     } else {
       // Cold start / Incognito network blip: retry cloud snapshot once quickly instead of trapping
       // the visitor in a 2-minute 21-sheet Excel download over slow office Wi-Fi.
       if (statusTextEl) statusTextEl.textContent = "Retrying cloud snapshot...";
       await new Promise((r) => setTimeout(r, 1500));
       const retrySnap = await loadFromFirebaseCache(true).catch(() => null);
       if (retrySnap && Array.isArray(retrySnap.masterRows) && retrySnap.masterRows.length > 0) {
         const isOlderRetry = retrySnap.todayStr && retrySnap.todayStr !== currentTodayIST;
         applyCachedSnapshot(retrySnap, isOlderRetry ? `Last saved snapshot (${retrySnap.todayStr}) - waiting for today's sync` : "Firebase Live Cloud Snapshot");
         saveLocalSnapshot({ ...retrySnap, syncedAt: getSnapshotSyncTimeMs(retrySnap) || Date.now(), localForceSync: false }).catch(() => {});
       } else {
         STATE.sourceLabel = "Cloud snapshot unavailable (network timeout)";
         showCloudRetryBanner();
       }
     }
   } catch (err) {
     console.error("Init load error:", err);
   } finally {
     STATE.dataReady = true;
     const isMobPhone = document.documentElement.classList.contains("is-mobile-phone");

     // Wait behind the loading curtain for chart library (desktop) or mobile UI (phone) so nothing pops in after
     if (isMobPhone && window.__miMobileReady) {
       try { await window.__miMobileReady; } catch (_) {}
     } else if (!isMobPhone && typeof Plotly === "undefined" && window.__miPlotlyReady) {
       if (statusTextEl && !STATE.overlayDismissed) {
         statusTextEl.textContent = "Drawing interactive chart...";
       }
       try { await window.__miPlotlyReady; } catch (_) {}
     }
     if (typeof hookOfficerBarChartClicks === "function") hookOfficerBarChartClicks();

     window.__miLastPlotPromise = null;
     ensureDashboardRenderedBehindCurtain();

     // Wait for Plotly SVG bars + web fonts to finish painting behind the curtain (tight safety caps)
     const paintWaits = [];
     if (window.__miLastPlotPromise) {
       paintWaits.push(Promise.race([
         window.__miLastPlotPromise,
         new Promise((r) => setTimeout(r, 2500))
       ]));
     }
     if (document.fonts && document.fonts.ready) {
       paintWaits.push(Promise.race([
         document.fonts.ready.catch(() => {}),
         new Promise((r) => setTimeout(r, 700))
       ]));
     }
     if (paintWaits.length) {
       await Promise.all(paintWaits);
     }
     // Let browser commit the fully-painted frame before lifting the curtain
     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
     checkDismissOverlay();
   }
 }

    // =========================================================================
    // 5. CUSTOM HIGH-PERFORMANCE DROPDOWNS & CASCADING FILTERS
    // =========================================================================
    function syncCustomSelect(nativeSelect) {
      if (!nativeSelect) return;
      let wrapper = nativeSelect.parentElement;
      if (!wrapper) return;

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
          
          // Close all open dropdowns and remove z-index overrides
          document.querySelectorAll(".custom-select-options.open").forEach((el) => {
            el.classList.remove("open");
            if (el.previousElementSibling) el.previousElementSibling.classList.remove("open");
            const card = el.closest(".filter-card");
            if (card) card.classList.remove("dropdown-active");
          });
          
          if (!isOpen) {
            optionsContainer.classList.add("open");
            trigger.classList.add("open");
            // Set dynamic z-index so the dropdown perfectly overlays the charts/tables below
            const card = wrapper.closest(".filter-card");
            if (card) card.classList.add("dropdown-active");
            
            const selectedOpt = optionsContainer.querySelector(".selected");
            if (selectedOpt) selectedOpt.scrollIntoView({ block: "nearest" });
          }
        });
      }

      const trigger = wrapper.querySelector(".custom-select-trigger");
      const optionsContainer = wrapper.querySelector(".custom-select-options");
      if (!trigger || !optionsContainer) return;

      trigger.textContent = nativeSelect.options[nativeSelect.selectedIndex]?.text || "ALL";
      optionsContainer.innerHTML = "";

      Array.from(nativeSelect.options).forEach((opt, index) => {
        const optDiv = document.createElement("div");
        optDiv.className = "custom-option" + (nativeSelect.selectedIndex === index ? " selected" : "");
        optDiv.textContent = opt.text;
        optDiv.addEventListener("click", (e) => {
          e.stopPropagation();
          nativeSelect.selectedIndex = index;
          trigger.textContent = opt.text;
          optionsContainer.classList.remove("open");
          trigger.classList.remove("open");
          
          const card = wrapper.closest(".filter-card");
          if (card) card.classList.remove("dropdown-active");
          
          nativeSelect.dispatchEvent(new Event("change"));
        });
        optionsContainer.appendChild(optDiv);
      });
    }

    document.addEventListener("click", () => {
      document.querySelectorAll(".custom-select-options.open").forEach((el) => {
        el.classList.remove("open");
        if (el.previousElementSibling) el.previousElementSibling.classList.remove("open");
        const card = el.closest(".filter-card");
        if (card) card.classList.remove("dropdown-active");
      });
    });

    function buildOptionsList(rows, key) {
      const set = new Set();
      let hasUnspecified = false;
      rows.forEach((r) => {
        const v = r[key];
        if (!v) return;
        if (v === UNSPECIFIED_LABEL) hasUnspecified = true;
        else set.add(v);
      });
      const sorted = Array.from(set).sort((a, b) => a.localeCompare(b));
      const opts = [ALL_OPTION, ...sorted];
      if (hasUnspecified) opts.push(UNSPECIFIED_LABEL);
      return opts;
    }

    function setSelectOptions(selectEl, options, prevVal) {
      if (!selectEl) return;
      selectEl.innerHTML = options
        .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`)
        .join("");
      selectEl.value = options.includes(prevVal) ? prevVal : ALL_OPTION;
      syncCustomSelect(selectEl);
    }
    function syncMultiSelect(nativeSelect, rawOptions, stateKey, onSelectionChange, extraConfig = {}) {
      if (!nativeSelect) return;
      let wrapper = nativeSelect.parentElement;
      if (!wrapper) return;

      const normalizedOpts = rawOptions
        .filter((o) => (typeof o === "string" ? o !== ALL_OPTION : o && o.value !== ALL_OPTION))
        .map((o) => (typeof o === "string" ? { value: o, label: o } : o));

      const validValueSet = new Set(normalizedOpts.map((o) => o.value));
      if (!Array.isArray(STATE.awFilters[stateKey])) STATE.awFilters[stateKey] = [];
      STATE.awFilters[stateKey] = STATE.awFilters[stateKey].filter((v) => validValueSet.has(v));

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
            const card = el.closest(".filter-card");
            if (card) card.classList.remove("dropdown-active");
          });
          if (!isOpen) {
            optionsContainer.classList.add("open");
            trigger.classList.add("open");
            const card = wrapper.closest(".filter-card");
            if (card) card.classList.add("dropdown-active");
          }
        });
      }

      const trigger = wrapper.querySelector(".custom-select-trigger");
      const optionsContainer = wrapper.querySelector(".custom-select-options");
      if (!trigger || !optionsContainer) return;

      const prevScrollTop = optionsContainer.scrollTop;
      const selectedSet = new Set(STATE.awFilters[stateKey]);
      const valToLabel = new Map(normalizedOpts.map((o) => [o.value, o.label]));

      function refreshTriggerLabel() {
        if (!selectedSet.size) {
          trigger.textContent = "ALL";
        } else if (selectedSet.size === 1) {
          const onlyVal = Array.from(selectedSet)[0];
          trigger.textContent = valToLabel.get(onlyVal) || onlyVal;
        } else {
          const pluralTag = extraConfig.pluralLabel || "Selected";
          trigger.textContent = `${selectedSet.size} ${pluralTag}`;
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
        STATE.awFilters[stateKey] = [];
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

          STATE.awFilters[stateKey] = Array.from(selectedSet);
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

    function populateFilterDropdowns(resetAll = false) {
      const selDiv = document.getElementById("f-div");
      const selSub = document.getElementById("f-subdiv");
      const selEe = document.getElementById("f-ee");
      const selTa = document.getElementById("f-ta");
      const selAs = document.getElementById("f-as");

      const prevDiv = resetAll ? ALL_OPTION : selDiv.value;
      const prevSub = resetAll ? ALL_OPTION : selSub.value;
      const prevEe = resetAll ? ALL_OPTION : selEe.value;
      const prevTa = resetAll ? ALL_OPTION : selTa.value;
      const prevAs = resetAll ? ALL_OPTION : selAs.value;

      const divOpts = buildOptionsList(STATE.masterRows, "division_name");
      setSelectOptions(selDiv, divOpts, prevDiv);

      const s1 = selDiv.value !== ALL_OPTION ? STATE.masterRows.filter((r) => r.division_name === selDiv.value) : STATE.masterRows;
      setSelectOptions(selSub, buildOptionsList(s1, "subdivision_name"), prevSub);

      const s2 = selSub.value !== ALL_OPTION ? s1.filter((r) => r.subdivision_name === selSub.value) : s1;
      setSelectOptions(selEe, buildOptionsList(s2, "ee_name"), prevEe);

      const s3 = selEe.value !== ALL_OPTION ? s2.filter((r) => r.ee_name === selEe.value) : s2;
      setSelectOptions(selTa, buildOptionsList(s3, "ta_name"), prevTa);

      const s4 = selTa.value !== ALL_OPTION ? s3.filter((r) => r.ta_name === selTa.value) : s3;
      setSelectOptions(selAs, buildOptionsList(s4, "as_name"), prevAs);
    }

    const P1_ROLE_META = {
      so_name:        { key: "so_name",        label: "SDO AE",           isAee: false },
      aee_name:       { key: "aee_name",       label: "SDO AEE",          isAee: true  },
      div_ae_name:    { key: "div_ae_name",    label: "Div. AE",          isAee: false },
      div_aee_name:   { key: "div_aee_name",   label: "Div. AEE",         isAee: false },
      ta_name:        { key: "ta_name",        label: "Div. TA",          isAee: false },
      ee_name:        { key: "ee_name",        label: "Div. EE",          isAee: false },
      se_name:        { key: "se_name",        label: "SE",               isAee: false },
      se_ae_name:     { key: "se_ae_name",     label: "SE AE",            isAee: false },
      se_aee_name:    { key: "se_aee_name",    label: "SE AEE",           isAee: false },
      se_ta_name:     { key: "se_ta_name",     label: "SE TA",            isAee: false },
      ce_ae_name:     { key: "ce_ae_name",     label: "CE AE",            isAee: false },
      ce_ta_name:     { key: "ce_ta_name",     label: "CE TA",            isAee: false },
      office_pending: { key: "office_pending", label: "Office Concerned", isAee: false },
      "Assistant Engineer":           { key: "so_name",  label: "SDO AE",  isAee: false },
      "Assistant Executive Engineer": { key: "aee_name", label: "SDO AEE", isAee: true  }
    };

    const P1_COST_LABELS = {
      ALL: "All",
      "0_10": "0 to <10L",
      "10_100": ">=10L to <1Cr.",
      "100_200": ">=1Cr. to <2Cr.",
      "200_UP": ">=2Cr. and above"
    };

    function matchesP1CostBracket(estCostRaw, bracket) {
      if (!bracket || bracket === "ALL") return true;
      const n = parseFloat(String(estCostRaw ?? "").replace(/,/g, "").replace(/[^\d.\-]/g, "").trim());
      if (isNaN(n)) return false;
      if (bracket === "0_10") return n >= 0 && n < 10;
      if (bracket === "10_100") return n >= 10 && n < 100;
      if (bracket === "100_200") return n >= 100 && n < 200;
      if (bracket === "200_UP") return n >= 200;
      return true;
    }

    function getP1SelectedRoleMeta() {
      const val = document.querySelector('input[name="p1-view"]:checked')?.value || "so_name";
      return P1_ROLE_META[val] || P1_ROLE_META.so_name;
    }

    function getFilteredScopeRows() {
      const d = document.getElementById("f-div")?.value || ALL_OPTION;
      const s = document.getElementById("f-subdiv")?.value || ALL_OPTION;
      const ee = document.getElementById("f-ee")?.value || ALL_OPTION;
      const ta = document.getElementById("f-ta")?.value || ALL_OPTION;
      const asOff = document.getElementById("f-as")?.value || ALL_OPTION;
      const denomMode = document.querySelector('input[name="denom-mode"]:checked')?.value || "all";

      return STATE.masterRows.filter((r) => {
        if (r.is_est_not_sub || String(r.sheet_name || "").toUpperCase().trim() === "EST NOT SUBMITTED") return false;
        if (d !== ALL_OPTION && r.division_name !== d) return false;
        if (s !== ALL_OPTION && r.subdivision_name !== s) return false;
        if (ee !== ALL_OPTION && r.ee_name !== ee) return false;
        if (ta !== ALL_OPTION && r.ta_name !== ta) return false;
        if (asOff !== ALL_OPTION && r.as_name !== asOff) return false;
        if (denomMode === "ongoing" && !r.is_status_p) return false;
        return true;
      });
    }

    function getFilteredEstNotSubRows(costBracket = "ALL") {
      const d = document.getElementById("f-div")?.value || ALL_OPTION;
      const s = document.getElementById("f-subdiv")?.value || ALL_OPTION;
      const ee = document.getElementById("f-ee")?.value || ALL_OPTION;
      const ta = document.getElementById("f-ta")?.value || ALL_OPTION;
      const asOff = document.getElementById("f-as")?.value || ALL_OPTION;

      return STATE.masterRows.filter((r) => {
        if (!r.is_est_not_sub && String(r.sheet_name || "").toUpperCase().trim() !== "EST NOT SUBMITTED") return false;
        if (d !== ALL_OPTION && r.division_name !== d) return false;
        if (s !== ALL_OPTION && r.subdivision_name !== s) return false;
        if (ee !== ALL_OPTION && r.ee_name !== ee) return false;
        if (ta !== ALL_OPTION && r.ta_name !== ta) return false;
        if (asOff !== ALL_OPTION && r.as_name !== asOff) return false;
        if (!matchesP1CostBracket(r.est_cost, costBracket)) return false;
        return true;
      });
    }

    function getFilterScopeLabel() {
      const d = document.getElementById("f-div")?.value || ALL_OPTION;
      const s = document.getElementById("f-subdiv")?.value || ALL_OPTION;
      const ee = document.getElementById("f-ee")?.value || ALL_OPTION;
      const ta = document.getElementById("f-ta")?.value || ALL_OPTION;
      const asOff = document.getElementById("f-as")?.value || ALL_OPTION;
      return `Division: ${d} | Sub-division: ${s} | EE: ${ee} | TA: ${ta} | AS: ${asOff}`;
    }

    function escapeHtml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function compressBarLength(val) {
      const v = Number(val);
      if (v <= BAR_SHRINK_THRESHOLD) return v;
      const excess = v - BAR_SHRINK_THRESHOLD;
      return BAR_SHRINK_THRESHOLD + BAR_SHRINK_MAX_EXTRA * (excess / (excess + 120.0));
    }

    // =========================================================================
    // 6. RENDER PAGE 1: MAIN OVERDUE WORKS DASHBOARD
    // =========================================================================
    let _officerHoverCache = { key: "", map: {} };

    function buildOfficerHoverMap(rows, isAeeMode) {
      const cleanVal = (v) => {
        const s = String(v ?? "").trim();
        if (!s || s === "-") return "";
        const low = s.toLowerCase();
        if (low === "unspecified" || low === "unassigned") return "";
        if (typeof UNSPECIFIED_LABEL !== "undefined" && s === UNSPECIFIED_LABEL) return "";
        return s;
      };

      const infoMap = new Map();

      rows.forEach((r) => {
        const key = String((isAeeMode ? r.aee_name : r.so_name) || "").trim();
        if (!key) return;

        if (!infoMap.has(key)) {
          infoMap.set(key, {
            divSubMap: new Map(),
            aees: new Set(),
            overdueAeCounts: new Map(),
            overdue: 0,
            ets: 0,
            total: 0
          });
        }

        const entry = infoMap.get(key);
        entry.total += 1;
        if (r.is_overdue) entry.overdue += 1;
        if (r.is_status_ets) entry.ets += 1;

        const div = cleanVal(r.division_name);
        const sub = cleanVal(r.subdivision_name);
        if (div) {
          if (!entry.divSubMap.has(div)) entry.divSubMap.set(div, new Set());
          if (sub) entry.divSubMap.get(div).add(sub);
        }

        if (!isAeeMode) {
          const aee = cleanVal(r.aee_name);
          if (aee) entry.aees.add(aee);
        } else if (r.is_overdue) {
          const ae = cleanVal(r.so_name) || "Unassigned";
          entry.overdueAeCounts.set(ae, (entry.overdueAeCounts.get(ae) || 0) + 1);
        }
      });

      const hoverMap = {};

      infoMap.forEach((entry, officerName) => {
        const divParts = [];
        entry.divSubMap.forEach((subsSet, div) => {
          const subs = Array.from(subsSet);
          divParts.push(subs.length ? `${div} / ${subs.join(", ")}` : div);
        });
        const divSubText = divParts.length ? escapeHtml(divParts.join("; ")) : "-";
        const odPct = entry.total > 0 ? ((entry.overdue / entry.total) * 100).toFixed(1) : "0.0";

        if (!isAeeMode) {
          const aeeText = entry.aees.size ? escapeHtml(Array.from(entry.aees).join(", ")) : "-";
          hoverMap[officerName] = [
            `<b>AE:</b> ${escapeHtml(officerName)}`,
            `<b>Division & Sub-division:</b> ${divSubText}`,
            `<b>AEE:</b> ${aeeText}`,
            `<b>Overdue Works Count:</b> ${entry.overdue}`,
            `<b>ETS Count:</b> ${entry.ets}`,
            `<b>Total Works Count:</b> ${entry.total}`,
            `<b>Percentage of OD:</b> ${odPct}%`,
            `<b>CLICK FOR FULL DETAILS</b>`
          ].join("<br>");
        } else {
          const sortedOdAEs = Array.from(entry.overdueAeCounts.entries())
            .sort((a, b) => b[1] - a[1]);

          const aeListHtml = sortedOdAEs.length
            ? "<br>" + sortedOdAEs.map(([ae, cnt]) => `&nbsp;&nbsp;• ${escapeHtml(ae)} (${cnt})`).join("<br>")
            : " None";

          hoverMap[officerName] = [
            `<b>AEE:</b> ${escapeHtml(officerName)}`,
            `<b>AE(s) under ${escapeHtml(officerName)} with Overdue Works:</b>${aeListHtml}`,
            `<b>Division & Sub-division:</b> ${divSubText}`,
            `<b>Overdue Works Count:</b> ${entry.overdue}`,
            `<b>ETS Count:</b> ${entry.ets}`,
            `<b>Total Works Count:</b> ${entry.total}`,
            `<b>Percentage of OD:</b> ${odPct}%`,
            `<b>CLICK FOR FULL DETAILS</b>`
          ].join("<br>");
        }
      });

      return hoverMap;
    }

    function getOfficerHoverHtml(rowObj, viewChoice) {
   const vc = String(viewChoice || "").toLowerCase();
   const isAeeMode = vc.includes("executive") || vc.includes("aee") || vc.includes("a.e.e");
   const sig = typeof getScopeCacheSignature === "function"
     ? getScopeCacheSignature()
     : `${typeof getFilterScopeLabel === "function" ? getFilterScopeLabel() : ""}|${(STATE.masterRows || []).length}|${STATE.lastSynced || ""}`;

   if (_officerHoverCache.key !== sig || _officerHoverCache.masterRef !== STATE.masterRows) {
     _officerHoverCache = {
       key: sig,
       masterRef: STATE.masterRows,
       aeMap: null,
       aeeMap: null
     };
   }

   let activeMap = isAeeMode ? _officerHoverCache.aeeMap : _officerHoverCache.aeMap;
   if (!activeMap) {
     const rows = typeof getFilteredScopeRows === "function" ? getFilteredScopeRows() : (STATE.masterRows || []);
     activeMap = buildOfficerHoverMap(rows, isAeeMode);
     if (isAeeMode) _officerHoverCache.aeeMap = activeMap;
     else _officerHoverCache.aeMap = activeMap;
   }

   if (rowObj && typeof rowObj === "object") {
     for (const val of Object.values(rowObj)) {
       if (typeof val === "string") {
         const k = val.trim();
         if (activeMap[k]) return activeMap[k];
       }
     }
   }

   const fallback = Object.values(rowObj || {}).find((v) => typeof v === "string" && v.trim() !== "") || "";
   return escapeHtml(fallback);
 }
    // =========================================================================
    // OFFICER BAR CLICK -> POP-UP MODAL (WITH EXCEL & CSV DOWNLOAD)
    // =========================================================================
    let ODM_STATE = {
      officerName: "",
      isAeeMode: false,
      activeTab: "overdue", // "overdue" | "ets" | "all"
      allRows: [],
      odRows: [],
      etsRows: []
    };

    function getOdmActiveRows() {
      if (ODM_STATE.activeTab === "ets") return ODM_STATE.etsRows;
      if (ODM_STATE.activeTab === "all") return ODM_STATE.allRows;
      return ODM_STATE.odRows;
    }

    function openOfficerDetailsModal(officerName, isAeeMode, explicitRoleKey = "") {
      const roleKey = explicitRoleKey || (isAeeMode ? "aee_name" : "so_name");
      const roleMeta = P1_ROLE_META[roleKey] || (isAeeMode ? P1_ROLE_META.aee_name : P1_ROLE_META.so_name);
      const costChoice = document.querySelector('input[name="p1-cost"]:checked')?.value || "ALL";
      const baseScope = typeof getFilteredScopeRows === "function" ? getFilteredScopeRows() : (STATE.masterRows || []);
      const scopeRows = explicitRoleKey ? baseScope.filter((r) => matchesP1CostBracket(r.est_cost, costChoice)) : baseScope;
      const estNsRows = explicitRoleKey ? getFilteredEstNotSubRows(costChoice) : [];
      const targetName = String(officerName || "").trim();
      const isUnassignedTarget = targetName === UNASSIGNED_LABEL || targetName === UNSPECIFIED_LABEL;
      const matchesRole = (r) => {
        const val = String(r[roleKey] || "").trim();
        if (isUnassignedTarget) return !val || val === UNASSIGNED_LABEL || val === UNSPECIFIED_LABEL;
        return val === targetName;
      };
      const matched = scopeRows.filter(matchesRole);
      const matchedNs = estNsRows.filter(matchesRole);

      ODM_STATE = {
        officerName: targetName,
        isAeeMode: Boolean(isAeeMode),
        roleKey,
        roleLabel: roleMeta.label,
        activeTab: "overdue",
        allRows: [...matched, ...matchedNs],
        odRows: matched.filter((r) => r.is_overdue),
        etsRows: [...matched.filter((r) => r.is_status_ets), ...matchedNs]
      };

      const modal = document.getElementById("officer-detail-modal");
      if (!modal) return;
      renderOfficerDetailsModal();
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    }

    function closeOfficerDetailsModal() {
      const modal = document.getElementById("officer-detail-modal");
      if (!modal) return;
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
    }

    function renderOfficerDetailsModal() {
      const { officerName, isAeeMode, roleLabel: customRoleLabel, activeTab, allRows, odRows, etsRows } = ODM_STATE;
      const roleLabel = customRoleLabel || (isAeeMode ? "Assistant Executive Engineer" : "Assistant Engineer");
      const rows = getOdmActiveRows();

      const titleEl = document.getElementById("odm-title");
      if (titleEl) {
        titleEl.textContent = `${roleLabel}: ${officerName}`;
      }

      const cleanVal = (v) => {
        const s = String(v ?? "").trim();
        if (!s || s === "-" || s.toLowerCase() === "unspecified" || s.toLowerCase() === "unassigned") return "";
        if (typeof UNSPECIFIED_LABEL !== "undefined" && s === UNSPECIFIED_LABEL) return "";
        return s;
      };

      const divSet = new Set();
      const subSet = new Set();
      const hoaSet = new Set();
      const aeeSet = new Set();
      const odAeCountMap = new Map();

      allRows.forEach((r) => {
        const d = cleanVal(r.division_name);
        const s = cleanVal(r.subdivision_name);
        const aee = cleanVal(r.aee_name);
        if (d) divSet.add(d);
        if (s) subSet.add(s);
        if (aee) aeeSet.add(aee);
      });

      rows.forEach((r) => {
        const h = cleanVal(r.hoa);
        if (h) hoaSet.add(h);
      });

      odRows.forEach((r) => {
        const ae = cleanVal(r.so_name) || "Unassigned";
        odAeCountMap.set(ae, (odAeCountMap.get(ae) || 0) + 1);
      });

      const pct = allRows.length > 0 ? ((odRows.length / allRows.length) * 100).toFixed(1) : "0.0";
      const hoaList = hoaSet.size ? Array.from(hoaSet).sort().join(", ") : "-";
      const divText = divSet.size ? Array.from(divSet).join(", ") : "-";
      const subText = subSet.size ? Array.from(subSet).join(", ") : "-";

      let extraOfficerChip = "";
   if (!isAeeMode) {
     const aeeList = aeeSet.size ? Array.from(aeeSet).join(", ") : "-";
     extraOfficerChip = `<span class="odm-chip odm-chip-aee"><span class="odm-chip-label">AEE:</span> ${escapeHtml(aeeList)}</span>`;
   } else {
     const sortedAEs = Array.from(odAeCountMap.entries())
       .sort((a, b) => b[1] - a[1])
       .map(([ae, cnt]) => `${escapeHtml(ae)} (${cnt})`)
       .join(", ");
     extraOfficerChip = `<span class="odm-chip odm-chip-aee"><span class="odm-chip-label">AE<span style="text-transform:none;">(s)</span> under ${escapeHtml(officerName)} with Overdue Works:</span> ${sortedAEs || "None"}</span>`;
   }

   const sumEl = document.getElementById("odm-summary-bar");
   if (sumEl) {
     sumEl.innerHTML = `
       <div class="odm-chip-row">
         <span class="odm-chip odm-chip-officer"><span class="odm-chip-label">${escapeHtml(roleLabel)}:</span> ${escapeHtml(officerName)}</span>
         <span class="odm-chip odm-chip-div"><span class="odm-chip-label">Division:</span> ${escapeHtml(divText)}</span>
         <span class="odm-chip odm-chip-subdiv"><span class="odm-chip-label">Sub-division:</span> ${escapeHtml(subText)}</span>
         ${extraOfficerChip}
       </div>
       <div class="odm-chip-row">
         <span class="odm-chip odm-chip-od"><span class="odm-chip-label">Overdue:</span> ${odRows.length}</span>
         <span class="odm-chip odm-chip-ets"><span class="odm-chip-label">ETS:</span> ${etsRows.length}</span>
         <span class="odm-chip odm-chip-total"><span class="odm-chip-label">Total Works:</span> ${allRows.length}</span>
         <span class="odm-chip odm-chip-pct"><span class="odm-chip-label">Overdue %:</span> ${pct}%</span>
         <span class="odm-chip odm-chip-hoa"><span class="odm-chip-label">H.O.A.:</span> ${escapeHtml(hoaList)}</span>
       </div>
     `;
   }

      // Update Tab counts & active states
      const tOd = document.getElementById("odm-tab-od");
      const tEts = document.getElementById("odm-tab-ets");
      const tAll = document.getElementById("odm-tab-all");
      if (tOd) {
        tOd.textContent = `Overdue Works (${odRows.length})`;
        tOd.className = "odm-tab-btn" + (activeTab === "overdue" ? " active-od" : "");
      }
      if (tEts) {
        tEts.textContent = `ETS Works (${etsRows.length})`;
        tEts.className = "odm-tab-btn" + (activeTab === "ets" ? " active" : "");
      }
      if (tAll) {
        tAll.textContent = `All Works (${allRows.length})`;
        tAll.className = "odm-tab-btn" + (activeTab === "all" ? " active" : "");
      }

      const bodyEl = document.getElementById("odm-body");
      if (!bodyEl) return;

      if (!rows.length) {
        bodyEl.innerHTML = `<div style="padding:24px;text-align:center;font-weight:700;color:#475569;">No works found in this tab.</div>`;
        return;
      }

      const counterpartHeader = isAeeMode ? "Assistant Engineer" : "Assistant Executive Engineer";
      const showStatusCol = activeTab !== "overdue";

      const theadHtml = `
        <tr>
          <th>Sl. No.</th>
          <th>Work Name</th>
          <th>H.O.A.</th>
          <th>Division</th>
          <th>Sub-division</th>
          <th>${counterpartHeader}</th>
          <th>Technical Assistant</th>
          <th>Account Superintendent</th>
          <th>Executive Engineer</th>
          ${showStatusCol ? "<th>Status</th>" : ""}
          <th>Start Date</th>
          <th>Target Date</th>
          <th>Overdue By</th>
        </tr>
      `;

      const tbodyHtml = rows.map((r, idx) => {
     const counterpartVal = isAeeMode ? (r.so_name || "-") : (r.aee_name || "-");
     const odCls = r.is_overdue ? "odm-red-text" : "";
     const rowCls = r.is_package ? ' class="pkg-row"' : "";
     const slNoHtml = r.is_package
       ? `<div class="pkg-slno-num">${idx + 1}</div><div class="pkg-slno-tag">PKG</div>`
       : `${idx + 1}`;
     return `
       <tr${rowCls}>
         <td>${slNoHtml}</td>
         <td class="odm-work-col">${renderWorkNameCellHtml(r, showStatusCol ? "all" : "filtered")}</td>
         <td>${escapeHtml(r.hoa || "-")}</td>
         <td>${escapeHtml(r.division_name || "-")}</td>
         <td>${escapeHtml(r.subdivision_name || "-")}</td>
         <td>${escapeHtml(counterpartVal)}</td>
         <td>${escapeHtml(r.ta_name || "-")}</td>
         <td>${escapeHtml(r.as_name || "-")}</td>
         <td>${escapeHtml(r.ee_name || "-")}</td>
         ${showStatusCol ? `<td>${escapeHtml(r.status_raw || "-")}</td>` : ""}
         <td style="white-space:nowrap;">${escapeHtml(r.start_date || "-")}</td>
         <td class="${odCls}">${escapeHtml(r.target_date || "-")}</td>
         <td class="${odCls}">${escapeHtml(r.overdue_by || "-")}</td>
       </tr>
     `;
   }).join("");

      bodyEl.innerHTML = `
        <table class="odm-table">
          <thead>${theadHtml}</thead>
          <tbody>${tbodyHtml}</tbody>
        </table>
      `;
      bodyEl.scrollTop = 0;
    }

    function buildOdmExportData() {
      const { isAeeMode, activeTab } = ODM_STATE;
      const rows = getOdmActiveRows();
      const counterpartHeader = isAeeMode ? "Assistant Engineer" : "Assistant Executive Engineer";
      const showStatusCol = activeTab !== "overdue";

      const headers = [
        "Sl. No.", "Work Name", "H.O.A.", "Division", "Sub-division",
        counterpartHeader, "Technical Assistant", "Account Superintendent",
        "Executive Engineer", ...(showStatusCol ? ["Status"] : []),
        "Start Date", "Target Date", "Overdue By"
      ];

      const aoa = [headers];
      rows.forEach((r, idx) => {
        aoa.push([
          idx + 1,
          r.work_name || "-",
          r.hoa || "-",
          r.division_name || "-",
          r.subdivision_name || "-",
          isAeeMode ? (r.so_name || "-") : (r.aee_name || "-"),
          r.ta_name || "-",
          r.as_name || "-",
          r.ee_name || "-",
          ...(showStatusCol ? [r.status_raw || "-"] : []),
          r.start_date || "-",
          r.target_date || "-",
          r.overdue_by || "-"
        ]);
      });

      return { aoa, rows, showStatusCol };
    }

    async function exportOfficerModalExcel() {
      const { aoa, rows, showStatusCol } = buildOdmExportData();
      if (!rows.length) return;
      try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = [
        { wch: 8 },  // Sl. No.
        { wch: 48 }, // Work Name
        { wch: 18 }, // H.O.A.
        { wch: 16 }, // Division
        { wch: 16 }, // Sub-division
        { wch: 22 }, // AE / AEE
        { wch: 20 }, // TA
        { wch: 20 }, // AS
        { wch: 20 }, // EE
        ...(showStatusCol ? [{ wch: 10 }] : []),
        { wch: 14 }, // Start Date
        { wch: 14 }, // Target Date
        { wch: 26 }  // Overdue By
      ];

      const thinBorder = {
        top: { style: "thin", color: { rgb: "64748B" } },
        bottom: { style: "thin", color: { rgb: "64748B" } },
        left: { style: "thin", color: { rgb: "64748B" } },
        right: { style: "thin", color: { rgb: "64748B" } }
      };

      const targetColIdx = aoa[0].length - 2;
      const odByColIdx = aoa[0].length - 1;
      const range = XLSX.utils.decode_range(ws["!ref"]);

      for (let R = range.s.r; R <= range.e.r; R++) {
        const isHeader = R === 0;
        const rowObj = !isHeader ? rows[R - 1] : null;
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[addr]) ws[addr] = { t: "s", v: "" };

          const isRed = !isHeader && rowObj?.is_overdue && (C === targetColIdx || C === odByColIdx);
          ws[addr].s = {
            font: {
              name: "Calibri",
              sz: 10,
              bold: isHeader || isRed,
              color: { rgb: isRed ? "DC2626" : "000000" }
            },
            fill: { fgColor: { rgb: isHeader ? "CFE2F3" : (R % 2 === 0 ? "F8FAFC" : "FFFFFF") } },
            border: thinBorder,
            alignment: {
              horizontal: (!isHeader && C === 1) ? "left" : "center",
              vertical: "center",
              wrapText: true
            }
          };
        }
      }

      const safeName = ODM_STATE.officerName.replace(/[\\/:*?"<>|]/g, "_").slice(0, 40) || "Officer";
      const tabTag = ODM_STATE.activeTab === "overdue" ? "Overdue" : (ODM_STATE.activeTab === "ets" ? "ETS" : "All");
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `${tabTag}_Works`);
      XLSX.writeFile(wb, `${safeName}_${tabTag}_Works_${STATE.todayStr || "Report"}.xlsx`);
    }

    function exportOfficerModalCsv() {
      const { aoa, rows } = buildOdmExportData();
      if (!rows.length) return;

      const csvLines = aoa.map((row) =>
        row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
      );
      const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
      const safeName = ODM_STATE.officerName.replace(/[\\/:*?"<>|]/g, "_").slice(0, 40) || "Officer";
      const tabTag = ODM_STATE.activeTab === "overdue" ? "Overdue" : (ODM_STATE.activeTab === "ets" ? "ETS" : "All");
      miDownloadBlob(blob, `${safeName}_${tabTag}_Works_${STATE.todayStr || "Report"}.csv`);
    }

    function initOfficerModalListeners() {
      if (window.__odmListenersBound) return;
      window.__odmListenersBound = true;

      document.getElementById("odm-close-btn")?.addEventListener("click", closeOfficerDetailsModal);
      document.getElementById("officer-detail-modal")?.addEventListener("click", (e) => {
        if (e.target.id === "officer-detail-modal") closeOfficerDetailsModal();
      });
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeOfficerDetailsModal();
      });

      document.getElementById("odm-tab-od")?.addEventListener("click", () => {
        ODM_STATE.activeTab = "overdue";
        renderOfficerDetailsModal();
      });
      document.getElementById("odm-tab-ets")?.addEventListener("click", () => {
        ODM_STATE.activeTab = "ets";
        renderOfficerDetailsModal();
      });
      document.getElementById("odm-tab-all")?.addEventListener("click", () => {
        ODM_STATE.activeTab = "all";
        renderOfficerDetailsModal();
      });
      document.getElementById("odm-dl-xlsx-btn")?.addEventListener("click", exportOfficerModalExcel);
      document.getElementById("odm-dl-csv-btn")?.addEventListener("click", exportOfficerModalCsv);
    }

    function hookOfficerBarChartClicks() {
      initOfficerModalListeners();
      if (!window.Plotly || window.__officerModalPlotlyHooked) return;
      window.__officerModalPlotlyHooked = true;

      const attachToDiv = (divOrId) => {
        const gd = typeof divOrId === "string" ? document.getElementById(divOrId) : divOrId;
        if (!gd || !gd.closest("#page-dashboard") || typeof gd.on !== "function") return;

        const firstTrace = Array.isArray(gd.data) ? gd.data[0] : null;
        const firstCd = firstTrace && Array.isArray(firstTrace.customdata) ? firstTrace.customdata[0] : null;
        const isOfficerChart = Array.isArray(firstCd) && typeof firstCd[6] === "string" &&
          (firstCd[6].includes("<b>AE:</b>") || firstCd[6].includes("<b>AEE:</b>") || firstCd[6].includes("data-p1-role") || firstCd[6].includes("Overdue ('P'):"));
        if (!isOfficerChart) return;

        // Add subtle tip pill once right above the chart (rebuild legend if trace count changed, e.g. 3 -> 4)
        if (gd.parentElement) {
          const traces = Array.isArray(gd.data) && gd.data.length ? gd.data : [];
          let topBar = gd.parentElement.querySelector(".odm-chart-topbar");
          if (topBar && topBar.dataset.traceCount && Number(topBar.dataset.traceCount) !== traces.length) {
            topBar.remove();
            topBar = null;
          }
          if (!topBar) {
            topBar = document.createElement("div");
            topBar.className = "odm-chart-topbar";
            topBar.dataset.traceCount = String(traces.length);

            const hint = document.createElement("div");
            hint.className = "odm-click-hint tip-eye-catch";
            hint.textContent = "💡 Tip: Click any officer's bar below to view their full works list";

            const legend = document.createElement("div");
            legend.className = "odm-custom-legend";

            const fallbackItems = [
              { name: "Overdue Works ('P')", bg: "#DC2626", border: "none" },
              { name: "ETS Works (Subm.)", bg: "#059669", border: "none" },
              { name: "EST Not Subm.", bg: "#0284C7", border: "none" },
              { name: "Rest of Works (Other Statuses)", bg: "#CBD5E1", border: "1.5px solid #64748B" }
            ];

            (traces.length ? traces : fallbackItems).forEach((tr, idx) => {
              if (tr.showlegend === false) return;
              const fb = fallbackItems[idx] || { name: tr.name || `Series ${idx + 1}`, bg: "#64748B", border: "none" };
              const fill = typeof tr?.marker?.color === "string" ? tr.marker.color : fb.bg;
              const lineCol = typeof tr?.marker?.line?.color === "string" ? tr.marker.line.color : "";
              const border = lineCol ? `1.5px solid ${lineCol}` : fb.border;

              const item = document.createElement("span");
              item.className = "odm-legend-item";

              const swatch = document.createElement("span");
              swatch.className = "odm-legend-swatch";
              swatch.style.background = fill;
              swatch.style.border = border;

              const label = document.createElement("span");
              label.textContent = tr.name || fb.name;

              item.appendChild(swatch);
              item.appendChild(label);

              item.addEventListener("click", () => {
                if (!window.Plotly || !gd.data || !gd.data[idx]) return;
                const isOff = gd.data[idx].visible === "legendonly";
                window.Plotly.restyle(gd, { visible: isOff ? true : "legendonly" }, [idx]);
                item.classList.toggle("is-off", !isOff);
              });

              legend.appendChild(item);
            });

            const searchInput = document.createElement("input");
         searchInput.type = "search";
         searchInput.id = "p1-officer-search";
         searchInput.className = "odm-chart-search";
         searchInput.placeholder = "🔍 Search name...";

         let searchTimer = null;
         searchInput.addEventListener("input", () => {
           clearTimeout(searchTimer);
           searchTimer = setTimeout(() => {
             if (typeof renderDashboardPage === "function") renderDashboardPage();
           }, 120);
         });

         topBar.appendChild(hint);
         topBar.appendChild(searchInput);
         topBar.appendChild(legend);
            gd.parentElement.insertBefore(topBar, gd);
          } else {
            topBar.querySelectorAll(".odm-legend-item").forEach((el) => el.classList.remove("is-off"));
          }
        }

        if (gd.__officerClickHandler && typeof gd.removeListener === "function") {
          gd.removeListener("plotly_click", gd.__officerClickHandler);
        }

        gd.__officerClickHandler = (evt) => {
          if (!evt || !evt.points || !evt.points.length) return;
          const pt = evt.points[0];
          const cd = pt.customdata;
          if (!Array.isArray(cd) || !cd[0]) return;
          const officerName = String(cd[0]).trim();
          const activeRole = getP1SelectedRoleMeta();
          openOfficerDetailsModal(officerName, activeRole.isAee, activeRole.key);
        };

        gd.on("plotly_click", gd.__officerClickHandler);
      };

      const origNewPlot = window.Plotly.newPlot;
   const origReact = window.Plotly.react;

   ["newPlot", "react"].forEach((fnName) => {
     const orig = fnName === "newPlot" ? origNewPlot : origReact;
     if (typeof orig !== "function") return;
     window.Plotly[fnName] = function (...args) {
       const targetDiv = typeof args[0] === "string" ? document.getElementById(args[0]) : args[0];
       const traces = args[1];
       const layout = args[2];
       const firstCd = Array.isArray(traces?.[0]?.customdata) ? traces[0].customdata[0] : null;
       const isOfficerChart = Array.isArray(firstCd) && typeof firstCd[6] === "string" &&
         (firstCd[6].includes("<b>AE:</b>") || firstCd[6].includes("<b>AEE:</b>"));

       if (isOfficerChart && layout && typeof layout === "object") {
         const oldMt = Number(layout.margin?.t) || 0;
         const newMt = 8;
         const oldMb = Number(layout.margin?.b) || 0;
         const newMb = Math.max(oldMb, 58);
         const extraH = (newMt - oldMt) + (newMb - oldMb);
         const baseH = typeof layout.height === "number" ? layout.height : 400;
         const newHeight = baseH + extraH;
         const plotH = Math.max(60, newHeight - newMt - newMb);

         if (targetDiv && typeof layout.height === "number") {
           targetDiv.style.height = `${newHeight}px`;
           targetDiv.style.minHeight = `${newHeight}px`;
           if (targetDiv.parentElement && targetDiv.parentElement.style.height) {
             targetDiv.parentElement.style.height = "auto";
           }
         }

         args[2] = {
           ...layout,
           datarevision: Date.now(),
           height: typeof layout.height === "number" ? newHeight : layout.height,
           margin: { ...(layout.margin || {}), t: newMt, b: newMb },
           legend: {
             ...(layout.legend || {}),
             orientation: "h",
             x: 0,
             xanchor: "left",
             y: 1 + 18 / plotH,
             yanchor: "bottom",
             bgcolor: "rgba(0,0,0,0)"
           }
         };
       }

       const useFastReact = fnName === "newPlot" && isOfficerChart && targetDiv && Array.isArray(targetDiv.data) && targetDiv.data.length > 0 && typeof origReact === "function";
       const res = (useFastReact ? origReact : orig).apply(this, args);
       Promise.resolve(res).then(() => attachToDiv(args[0]));
       return res;
     };
   });
    }

    if (document.readyState === "loading") {
      window.addEventListener("DOMContentLoaded", hookOfficerBarChartClicks);
    } else {
      hookOfficerBarChartClicks();
    }
    // =========================================================================
    // PACKAGE GROUPING ENGINE (APPLIES EVERYWHERE EXCEPT "ALL WORKS REPORT")
    // =========================================================================
    const PKG_CODE_REGEX = /\(\s*javascript\s+unique\s+code\s*:\s*([^)]+?)\s*\)/i;

    function extractPackageInfo(workName) {
      const raw = String(workName || "");
      const match = raw.match(PKG_CODE_REGEX);
      if (!match) {
        return { code: "", cleanName: raw.replace(/\r?\n+/g, " ").replace(/\s+/g, " ").trim() };
      }
      const code = String(match[1] || "").trim();
      const cleanName = raw
        .replace(PKG_CODE_REGEX, "")
        .replace(/\r?\n+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return { code, cleanName };
    }

    function collapsePackageRows(rows) {
      if (!Array.isArray(rows) || !rows.length) return rows || [];

      const output = [];
      const pkgIndexMap = new Map();

      rows.forEach((r) => {
        if (!r) return;
        // If already collapsed, keep as-is
        if (r.is_package) {
          output.push(r);
          return;
        }

        const { code, cleanName } = extractPackageInfo(r.work_name);
        if (!code) {
          output.push(r);
          return;
        }

        const groupKey = code.toLowerCase();
        if (!pkgIndexMap.has(groupKey)) {
          pkgIndexMap.set(groupKey, {
            outIdx: output.length,
            code,
            members: [r],
            works: [cleanName || String(r.work_name || "-")]
          });
          output.push(null); // placeholder to preserve original row order
        } else {
          const grp = pkgIndexMap.get(groupKey);
          grp.members.push(r);
          grp.works.push(cleanName || String(r.work_name || "-"));
        }
      });

      pkgIndexMap.forEach((grp) => {
     const members = grp.members;
     const works = grp.works;
     const overdueWorks = [];
     const etsWorks = [];

     members.forEach((m, idx) => {
       if (m.is_overdue) overdueWorks.push(works[idx]);
       else if (m.is_status_ets) etsWorks.push(works[idx]);
     });

     const base =
       members.find((m) => m.is_overdue) ||
       members.find((m) => m.is_status_ets) ||
       members[0];
     const anyOverdue = overdueWorks.length > 0;
     const anyEts = !anyOverdue && etsWorks.length > 0;

     const sumNum = (key) => members.reduce((acc, m) => acc + (Number(m[key]) || 0), 0);
     let estSum = 0;
     let hasEst = false;
     members.forEach((m) => {
       const v = parseFloat(m.est_cost);
       if (!isNaN(v)) {
         estSum += v;
         hasEst = true;
       }
     });

     const displayWorks = anyOverdue
       ? overdueWorks
       : (anyEts ? etsWorks : works);

     const countLabel = formatPkgCountLabel(displayWorks.length, works.length);
     const headerLine = `[PACKAGE - ${countLabel} | JavaScript unique code : ${grp.code}]`;
     const numberedLines = displayWorks.map((w, i) => `${i + 1}. ${w}`).join("\n");

     output[grp.outIdx] = {
       ...base,
       est_cost: hasEst ? String(Number(estSum.toFixed(6))) : "",
       contract_amt: Number(sumNum("contract_amt").toFixed(6)),
       revised_est: Number(sumNum("revised_est").toFixed(6)),
       exp_mar26: Number(sumNum("exp_mar26").toFixed(6)),
       exp_2627: Number(sumNum("exp_2627").toFixed(6)),
       total_exp: Number(sumNum("total_exp").toFixed(6)),
       pending_bill: Number(sumNum("pending_bill").toFixed(6)),
       bal_to_complete: Number(sumNum("bal_to_complete").toFixed(6)),
       is_status_p: (anyOverdue || members.some((m) => m.is_status_p)) ? 1 : 0,
       is_overdue: anyOverdue ? 1 : 0,
       is_status_ets: anyEts ? 1 : 0,
       is_package: true,
       is_rrr: members.some((m) => m.is_rrr) ? 1 : 0,
       package_code: grp.code,
       package_count: works.length,
       package_works: works,
       package_overdue_works: overdueWorks,
       package_ets_works: etsWorks,
       work_name: `${headerLine}\n${numberedLines}`
     };
   });
   return output;
 }

 function formatPkgCountLabel(shownCount, totalCount) {
   const s = Number(shownCount) || 0;
   const t = Number(totalCount) || s;
   if (t > s && s > 0) {
     return `${s} of ${t} Works`;
   }
   return `${s} ${s === 1 ? "Work" : "Works"}`;
 }

 function buildPackageCardHtmlFromParts(countText, code, worksArr) {
   const countStr = String(countText || "").trim();
   const label = /work/i.test(countStr)
     ? countStr
     : `${countStr} ${countStr === "1" ? "Work" : "Works"}`;
   const itemsHtml = (worksArr || [])
     .map((w) => `<li>${escapeHtml(w)}</li>`)
     .join("");
   return `
     <div class="pkg-cell-box">
       <div class="pkg-header-strip">
         <span class="pkg-count-pill">PACKAGE (${escapeHtml(label)})</span>
         <span class="pkg-code-pill">JavaScript unique code : ${escapeHtml(code)}</span>
       </div>
       <ol class="pkg-works-list">${itemsHtml}</ol>
     </div>
   `;
 }

 function renderWorkNameCellHtml(row, mode) {
   if (row && row.is_package && Array.isArray(row.package_works)) {
     const total = row.package_count || row.package_works.length;
     if (mode === "all") {
       return buildPackageCardHtmlFromParts(
         formatPkgCountLabel(row.package_works.length, total),
         row.package_code,
         row.package_works
       );
     }
     if (row.is_overdue && Array.isArray(row.package_overdue_works) && row.package_overdue_works.length) {
       return buildPackageCardHtmlFromParts(
         formatPkgCountLabel(row.package_overdue_works.length, total),
         row.package_code,
         row.package_overdue_works
       );
     }
     if (row.is_status_ets && Array.isArray(row.package_ets_works) && row.package_ets_works.length) {
       return buildPackageCardHtmlFromParts(
         formatPkgCountLabel(row.package_ets_works.length, total),
         row.package_code,
         row.package_ets_works
       );
     }
     return buildPackageCardHtmlFromParts(
       formatPkgCountLabel(row.package_works.length, total),
       row.package_code,
       row.package_works
     );
   }
   return escapeHtml((row && row.work_name) || "-");
 }

    // Wrap getFilteredScopeRows so Dashboard, Hover, Modal, Analytics & Abstract
    // automatically count each package as 1 work, while All Works Report stays untouched
    function getScopeCacheSignature() {
   const scopeLbl = typeof getFilterScopeLabel === "function" ? getFilterScopeLabel() : "";
   const filterVals = ["f-div", "f-subdiv", "f-ee", "f-ta", "f-as", "f-period", "f-go", "f-wo", "f-cost", "f-hoa"]
     .map((id) => document.getElementById(id)?.value || "")
     .join("|");
   return `${scopeLbl}||${filterVals}||${(STATE.masterRows || []).length}||${STATE.lastSynced || ""}`;
 }

 let _pkgScopeCache = { sig: "", masterRef: null, rows: null };
 let _multiDivOfficerCache = { masterRef: null, map: null };

 function getMultiDivisionOfficerMap() {
   const allRows = STATE.masterRows || [];
   if (_multiDivOfficerCache.masterRef === allRows && _multiDivOfficerCache.map) {
     return _multiDivOfficerCache.map;
   }
   const cols = ["so_name", "aee_name", "ta_name", "as_name", "ee_name"];
   const tracker = {};
   cols.forEach((col) => { tracker[col] = new Map(); });

   allRows.forEach((r) => {
     const div = String(r.division_name || "").trim();
     if (!div || div === UNSPECIFIED_LABEL || div === UNASSIGNED_LABEL || div === "-") return;
     cols.forEach((col) => {
       const nm = String(r[col] || "").trim();
       if (!nm || nm === UNSPECIFIED_LABEL || nm === UNASSIGNED_LABEL || nm === "-") return;
       if (!tracker[col].has(nm)) tracker[col].set(nm, new Set());
       tracker[col].get(nm).add(div);
     });
   });

   const multiSets = {};
   cols.forEach((col) => {
     const s = new Set();
     tracker[col].forEach((divs, nm) => {
       if (divs.size > 1) s.add(nm);
     });
     multiSets[col] = s;
   });

   _multiDivOfficerCache = { masterRef: allRows, map: multiSets };
   return multiSets;
 }

 function splitMultiDivisionOfficers(rows) {
   if (!Array.isArray(rows) || !rows.length) return rows || [];
   const multiSets = getMultiDivisionOfficerMap();
   const cols = ["so_name", "aee_name", "ta_name", "as_name", "ee_name"];

   return rows.map((r) => {
     const div = String(r.division_name || "").trim();
     if (!div || div === UNSPECIFIED_LABEL || div === UNASSIGNED_LABEL || div === "-") return r;

     let changed = false;
     let next = null;
     cols.forEach((col) => {
       const nm = String(r[col] || "").trim();
       if (nm && multiSets[col].has(nm) && !nm.includes(`(${div})`)) {
         if (!changed) {
           next = { ...r };
           changed = true;
         }
         next[col] = `${nm} (${div})`;
       }
     });
     return changed ? next : r;
   });
 }

 if (typeof getFilteredScopeRows === "function" && !window.__pkgScopeWrapped) {
   window.__pkgScopeWrapped = true;
   const _origGetFilteredScopeRows = getFilteredScopeRows;
   getFilteredScopeRows = function () {
     const sig = getScopeCacheSignature();
     if (_pkgScopeCache.sig === sig && _pkgScopeCache.masterRef === STATE.masterRows && _pkgScopeCache.rows) {
       return _pkgScopeCache.rows;
     }
     const rawRows = _origGetFilteredScopeRows.apply(this, arguments);
     const collapsed = splitMultiDivisionOfficers(collapsePackageRows(rawRows));
     _pkgScopeCache = { sig, masterRef: STATE.masterRows, rows: collapsed };
     return collapsed;
   };
 }
    // Automatically style package rows in other Dashboard / Analytics / Overdue tables
    function upgradePackageTablesInDom() {
      const pkgTextPattern = /^\[PACKAGE\s*-\s*(\d+(?:\s+of\s+\d+)?)\s*Works?\s*\|\s*JavaScript unique code\s*:\s*([^\]]+)\]\s*\n([\s\S]+)$/i;
      const cells = document.querySelectorAll(
     "#p2-proof-table-wrap td, #chronic-modal-table-wrap td, #ai-results-modal td, #p1-debug-table-wrap td"
   );

   cells.forEach((td) => {
     if (td.dataset.pkgUpgraded === "1" || td.children.length > 0) return;

        const txt = (td.textContent || "").trim();
        if (!txt.startsWith("[PACKAGE -")) return;

        const m = txt.match(pkgTextPattern);
        if (!m) return;

        const count = m[1];
        const code = m[2].trim();
        const worksArr = m[3]
          .split(/\r?\n/)
          .map((line) => line.replace(/^\d+\.\s*/, "").trim())
          .filter(Boolean);

        td.dataset.pkgUpgraded = "1";
        td.style.textAlign = "left";
        td.innerHTML = buildPackageCardHtmlFromParts(count, code, worksArr);

        const tr = td.closest("tr");
        if (tr) {
          tr.classList.add("pkg-row");
          const firstTd = tr.querySelector("td:first-child");
          if (firstTd && firstTd !== td && !firstTd.querySelector(".pkg-slno-tag")) {
            const slTxt = (firstTd.textContent || "").trim();
            if (/^\d+$/.test(slTxt)) {
              firstTd.innerHTML = `<div class="pkg-slno-num">${escapeHtml(slTxt)}</div><div class="pkg-slno-tag">PKG</div>`;
            }
          }
        }
      });
    }

    if (!window.__pkgDomObserverBound) {
      window.__pkgDomObserverBound = true;
      let pkgRafPending = false;
      const schedulePkgUpgrade = () => {
        if (pkgRafPending) return;
        pkgRafPending = true;
        requestAnimationFrame(() => {
          pkgRafPending = false;
          upgradePackageTablesInDom();
        });
      };
      const startPkgObserver = () => {
        const targetIds = ["p2-proof-table-wrap", "chronic-modal-table-wrap", "p1-debug-table-wrap"];
        const obs = new MutationObserver(schedulePkgUpgrade);
        const attachTarget = (el) => {
          if (el && !el.dataset.pkgObsBound) {
            el.dataset.pkgObsBound = "1";
            obs.observe(el, { childList: true, subtree: true });
          }
        };
        targetIds.forEach((id) => attachTarget(document.getElementById(id)));
        const aiCheck = () => attachTarget(document.getElementById("ai-results-modal"));
        aiCheck();
        setTimeout(aiCheck, 1500);
        schedulePkgUpgrade();
      };

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startPkgObserver);
      } else {
        startPkgObserver();
      }
    }
    function renderDashboardPage() {
      const roleMeta = getP1SelectedRoleMeta();
      const viewChoice = roleMeta.label;
      const groupKey = roleMeta.key;
      const sortChoice = document.querySelector('input[name="p1-sort"]:checked')?.value || "count";
      const costChoice = document.querySelector('input[name="p1-cost"]:checked')?.value || "ALL";
      const costLabel = P1_COST_LABELS[costChoice] || "All";
      const barMode = document.querySelector('input[name="bar-mode"]:checked').value;
      const shrinkOutliers = document.getElementById("chk-shrink").checked;
      const hideZero = document.getElementById("chk-hide-zero").checked;
      const includeUnassigned = document.getElementById("chk-unassigned").checked;

      const scopeRows = getFilteredScopeRows().filter((r) => matchesP1CostBracket(r.est_cost, costChoice));
      const estNotSubRows = getFilteredEstNotSubRows(costChoice);

      const parseAmtL = (v) => {
        const n = parseFloat(String(v ?? "").replace(/,/g, "").replace(/[^\d.\-]/g, "").trim());
        return isNaN(n) ? 0 : n;
      };
      const isEmptyName = (v) => !v || v === UNSPECIFIED_LABEL || v === UNASSIGNED_LABEL || v === "-";
      const map = new Map();
      const ensureBucket = (rawName) => {
        const name = isEmptyName(rawName) ? UNASSIGNED_LABEL : String(rawName).trim();
        if (!includeUnassigned && name === UNASSIGNED_LABEL) return null;
        if (!map.has(name)) {
          map.set(name, {
            name, total_works: 0, ongoing_p_works: 0,
            ets_works: 0, ets_sub_amt: 0,
            ets_non_works: 0, ets_non_amt: 0,
            overdue_works: 0
          });
        }
        return map.get(name);
      };

      const validRows = [];
      scopeRows.forEach((r) => {
        const g = ensureBucket(r[groupKey]);
        if (!g) return;
        validRows.push(r);
        g.total_works += 1;
        g.ongoing_p_works += r.is_status_p;
        if (r.is_status_ets) {
          g.ets_works += 1;
          g.ets_sub_amt += parseAmtL(r.est_cost);
        }
        g.overdue_works += r.is_overdue;
      });

      estNotSubRows.forEach((r) => {
        const g = ensureBucket(r[groupKey]);
        if (!g) return;
        g.ets_non_works += 1;
        g.ets_non_amt += parseAmtL(r.est_cost);
      });

      const summaryList = Array.from(map.values()).map((g) => {
        const rest_works = Math.max(0, g.total_works - g.overdue_works - g.ets_works);
        const combined_total = g.total_works + g.ets_non_works;
        const overdue_pct = g.total_works > 0 ? Number(((g.overdue_works / g.total_works) * 100).toFixed(1)) : 0.0;
        return { ...g, rest_works, combined_total, overdue_pct, is_unassigned: g.name === UNASSIGNED_LABEL };
      });

      const isEtsSort = sortChoice.startsWith("ets_");
      summaryList.sort((a, b) => {
        if (a.is_unassigned !== b.is_unassigned) return a.is_unassigned ? 1 : -1;
        if (sortChoice === "pct") {
          return (b.overdue_pct - a.overdue_pct) || (b.overdue_works - a.overdue_works) || (b.total_works - a.total_works);
        }
        if (sortChoice === "ets_sub_cnt") {
          return (b.ets_works - a.ets_works) || (b.ets_sub_amt - a.ets_sub_amt) || (b.total_works - a.total_works);
        }
        if (sortChoice === "ets_sub_amt") {
          return (b.ets_sub_amt - a.ets_sub_amt) || (b.ets_works - a.ets_works) || (b.total_works - a.total_works);
        }
        if (sortChoice === "ets_non_cnt") {
          return (b.ets_non_works - a.ets_non_works) || (b.ets_non_amt - a.ets_non_amt) || (b.total_works - a.total_works);
        }
        if (sortChoice === "ets_non_amt") {
          return (b.ets_non_amt - a.ets_non_amt) || (b.ets_non_works - a.ets_non_works) || (b.total_works - a.total_works);
        }
        return (b.overdue_works - a.overdue_works) || (b.overdue_pct - a.overdue_pct) || (b.total_works - a.total_works);
      });

      const totalAssignedAll = summaryList.reduce((acc, r) => acc + r.total_works, 0);
      const totalOverdueAll = summaryList.reduce((acc, r) => acc + r.overdue_works, 0);
      const totalEtsAll = summaryList.reduce((acc, r) => acc + r.ets_works, 0);
      const overallOdPct = totalAssignedAll > 0 ? ((totalOverdueAll / totalAssignedAll) * 100).toFixed(1) : "0.0";

      const namedOfficersCount = summaryList.filter((r) => !r.is_unassigned && (!hideZero || (isEtsSort ? (r.ets_works + r.ets_non_works) > 0 : r.overdue_works > 0))).length;

      const odRows = validRows.filter((r) => r.is_overdue);
      const chronicCount = odRows.filter((r) => r.age_bucket === "4. 2 – 5 Years" || r.age_bucket === "5. > 5 Years (Chronic)").length;

      document.getElementById("p1-kpi-grid").innerHTML = `
        <div class="kpi-card kpi-sky">
          <div class="kpi-label">Date (Today)</div>
          <div class="kpi-val">${escapeHtml(STATE.todayStr)}</div>
        </div>
        <div class="kpi-card kpi-lavender">
          <div class="kpi-label"> ${escapeHtml(viewChoice)}s (OD)</div>
          <div class="kpi-val">${namedOfficersCount.toLocaleString()}</div>
        </div>
          <div class="kpi-card kpi-teal">
  <div class="kpi-label">Total Works (Inc.HOA:ODF)</div>
  <div class="kpi-val">${totalAssignedAll.toLocaleString()}</div>
</div>
      <div class="kpi-card kpi-rose">
          <div class="kpi-label">Overdue Works (Status: Progress)</div>
          <div class="kpi-val">${totalOverdueAll.toLocaleString()} (${overallOdPct}%)</div>
        </div>
        <div class="kpi-card kpi-amber kpi-clickable" data-age-bucket="2plus" title="Click to view all Chronic Overdue (&gt;2 Years) works">
          <div class="kpi-label">Chronic Overdue (&gt;2 Yrs)</div>
          <div class="kpi-val">${chronicCount.toLocaleString()}</div>
        </div>
        <div class="kpi-card kpi-sage">
          <div class="kpi-label">Estimation To be Sanctioned Works</div>
          <div class="kpi-val">${totalEtsAll.toLocaleString()}</div>
        </div>
      `;
      if (window.miOdoApply) window.miOdoApply(document.getElementById("p1-kpi-grid"), ".kpi-val:not([data-no-odo])", "kpi");

      const treeCounts = {
        "Under 6 Months": 0, "6 Months to 1 Year": 0, "1 - 2 Years": 0,
        "2 - 3 Years": 0, "3 - 4 Years": 0, "4+ Years": 0
      };
      odRows.forEach((r) => { if (treeCounts[r.tree_bucket] !== undefined) treeCounts[r.tree_bucket]++; });

      const bucketsMeta = [
        ["UNDER 6 MONTHS", treeCounts["Under 6 Months"], "first", "u6m"],
        ["6 MONTHS – 1 YR", treeCounts["6 Months to 1 Year"], "mid", "6m1y"],
        ["1 – 2 YEARS", treeCounts["1 - 2 Years"], "mid", "1to2"],
        ["2 – 3 YEARS", treeCounts["2 - 3 Years"], "parent_col", "2to3"],
        ["3 – 4 YEARS", treeCounts["3 - 4 Years"], "mid", "3to4"],
        ["4+ YEARS", treeCounts["4+ Years"], "last", "4plus"]
      ];
      const denomOd = Math.max(totalOverdueAll, 1);

      const cardsHtml = bucketsMeta.map(([lbl, val, pos, bKey]) => {
        const pct = totalOverdueAll > 0 ? ((val / denomOd) * 100).toFixed(1) : "0.0";
        const hLine = pos === "first" ? "left:50%;right:-0.5rem;" : pos === "last" ? "left:-0.5rem;right:50%;" : "left:-0.5rem;right:-0.5rem;";
        const dot = pos === "parent_col"
          ? `<div style="position:absolute;top:-3.5px;left:50%;transform:translateX(-50%);width:8px;height:8px;border-radius:50%;background:#BE123C;border:2px solid #E2E8F0;z-index:4;"></div>`
          : "";
        return `
          <div style="display:flex;flex-direction:column;align-items:center;">
            <div style="position:relative;width:100%;height:13px;">
              <div style="position:absolute;top:0;${hLine}height:1.5px;background:rgba(190,18,60,0.55);"></div>
              ${dot}
              <div style="width:1.5px;height:13px;background:rgba(190,18,60,0.55);margin:0 auto;"></div>
            </div>
            <div class="p1-age-card" role="button" tabindex="0" data-age-bucket="${bKey}" title="Click to view ${lbl} overdue works">
              <div style="display:flex;align-items:center;gap:5px;min-width:0;">
                <span style="font-size:0.68rem;color:#881337;font-weight:800;white-space:nowrap;">${lbl} :</span>
                <span data-odo="1" style="font-size:1.1rem;font-weight:800;color:#0F172A;">${val.toLocaleString()}</span>
              </div>
              <span style="font-size:0.70rem;color:#9F1239;background:#FFE4E6;border:1px solid #FB7185;padding:2px 7px;border-radius:999px;font-weight:800;" data-odo="1">${pct}%</span>
            </div>
          </div>
        `;
      }).join("");

      document.getElementById("p1-ageing-tree").innerHTML = `
        <div style="width:100%;margin-top:-6px;margin-bottom:14px;">
          <div style="display:grid;grid-template-columns:repeat(6,1fr);column-gap:11px;width:100%;">
            <div></div><div></div><div></div>
            <div style="display:flex;justify-content:center;"><div style="width:1.5px;height:11px;background:rgba(190,18,60,0.55);"></div></div>
            <div></div><div></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(6,1fr);column-gap:11px;width:100%;">
            ${cardsHtml}
          </div>
        </div>
      `;

      if (window.miOdoApply) window.miOdoApply(document.getElementById("p1-ageing-tree"), "[data-odo]", "age");

      const sortLabels = {
        count: "Overdue Count",
        pct: "Overdue %",
        ets_sub_cnt: "ETS Count (subm.)",
        ets_sub_amt: "ETS Est. Cost (subm.)",
        ets_non_cnt: "ETS Count (Non-Subm.)",
        ets_non_amt: "ETS Est. Cost (Non-Subm.)"
      };
      const baseScopeLabel = getFilterScopeLabel();
      const scopeLabel = costChoice === "ALL" ? baseScopeLabel : `${baseScopeLabel} | Cost: ${costLabel}`;
      document.getElementById("p1-chart-title").textContent =
        `Overdue & ETS Works by ${viewChoice} (${sortLabels[sortChoice] || "Overdue Count"} at Top)`;
      document.getElementById("p1-scope-badge-1").textContent = scopeLabel;
      document.getElementById("p1-scope-badge-3").textContent = scopeLabel;

      const rawChartSource = hideZero
        ? summaryList.filter((r) => {
            if (r.is_unassigned) return (r.overdue_works + r.ets_works + r.ets_non_works) > 0;
            if (sortChoice === "ets_sub_cnt" || sortChoice === "ets_sub_amt") return r.ets_works > 0;
            if (sortChoice === "ets_non_cnt" || sortChoice === "ets_non_amt") return r.ets_non_works > 0;
            return r.overdue_works > 0;
          })
        : summaryList;

   const searchQuery = (document.getElementById("p1-officer-search")?.value || "").trim().toLowerCase();
   const chartSource = searchQuery
     ? rawChartSource.filter((r) => String(r.name || "").toLowerCase().includes(searchQuery))
     : rawChartSource;

      const isPhonePortrait = document.documentElement.classList.contains("is-mobile-phone");
      if (!isPhonePortrait) {
   const plotArr = [...chartSource].reverse();
   const yNames = plotArr.map((r) => r.name);
   const yMaxChars = isPhonePortrait ? 15 : 36;
   const yShort = plotArr.map((r) =>
     (r.name.length <= yMaxChars ? r.name : r.name.slice(0, yMaxChars - 1) + "…") +
     (isPhonePortrait ? "\u00A0" : "\u00A0\u00A0\u00A0")
   );

   const fmtL = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
   const barLabels = plotArr.map((r) => {
     const isShrunk = shrinkOutliers && r.combined_total > BAR_SHRINK_THRESHOLD && barMode === "overlay";
     const shrinkTag = isShrunk ? ` [>${BAR_SHRINK_THRESHOLD}]` : "";
     if (sortChoice === "ets_sub_cnt") {
       return `  <b>${r.ets_works} ETS (Subm.)</b> | ${r.ets_non_works} Non-Subm. | ${r.overdue_works} OD / ${r.total_works} Total${shrinkTag}`;
     }
     if (sortChoice === "ets_sub_amt") {
       return `  <b>₹${fmtL(r.ets_sub_amt)} L</b> (${r.ets_works} Subm.) | ${r.ets_non_works} Non-Subm. | ${r.overdue_works} OD${shrinkTag}`;
     }
     if (sortChoice === "ets_non_cnt") {
       return `  <b>${r.ets_non_works} Non-Subm.</b> | ${r.ets_works} Subm. | ${r.overdue_works} OD / ${r.combined_total} Total${shrinkTag}`;
     }
     if (sortChoice === "ets_non_amt") {
       return `  <b>₹${fmtL(r.ets_non_amt)} L</b> (${r.ets_non_works} Non-Subm.) | ${r.ets_works} Subm. | ${r.overdue_works} OD${shrinkTag}`;
     }
     if (sortChoice === "pct") {
       return `  <b>${r.overdue_pct.toFixed(1)}% Overdue</b> (${r.overdue_works} OD | ${r.ets_works} Subm. | ${r.ets_non_works} Non-Subm. / ${r.total_works} Total)${shrinkTag}`;
     }
     return `  <b>${r.overdue_works} Overdue</b> | ${r.ets_works} Subm. | ${r.ets_non_works} Non-Subm. / ${r.total_works} Total (${r.overdue_pct.toFixed(1)}%)${shrinkTag}`;
   });

      const buildRichHover = (r) => {
        if (groupKey === "so_name" || groupKey === "aee_name") {
          const base = getOfficerHoverHtml(r, viewChoice);
          return r.ets_non_works > 0
            ? `${base}<br><span style="color:#38BDF8;">EST Not Subm.:</span> <b>${r.ets_non_works}</b> (₹${fmtL(r.ets_non_amt)} L)`
            : base;
        }
        return (
          `<b>${escapeHtml(viewChoice)}:</b> ${escapeHtml(r.name)}<br>` +
          `<span style="color:#FCA5A5;">Overdue ('P'):</span> <b>${r.overdue_works}</b> (${r.overdue_pct.toFixed(1)}%)<br>` +
          `<span style="color:#6EE7B7;">ETS (Subm.):</span> <b>${r.ets_works}</b> (₹${fmtL(r.ets_sub_amt)} L)<br>` +
          `<span style="color:#38BDF8;">EST Not Subm.:</span> <b>${r.ets_non_works}</b> (₹${fmtL(r.ets_non_amt)} L)<br>` +
          `Rest of Works: <b>${r.rest_works}</b><br>` +
          `Total HOA Works: <b>${r.total_works}</b>`
        );
      };

      const customHoverData = plotArr.map((r) => [
        r.name,
        r.overdue_works,
        r.ets_works,
        r.rest_works,
        r.total_works,
        r.overdue_pct.toFixed(1),
        buildRichHover(r)
      ]);

      const cleanHoverTemplate = "%{customdata[6]}<extra></extra>";

      const cleanHoverLabel = {
        bgcolor: "#0F172A",
        bordercolor: "#334155",
        align: "left",
        namelength: 0,
        font: { color: "#FFFFFF", size: 12, family: "Inter, 'Noto Sans Kannada', sans-serif" },
      };

      let traces = [];
      let maxX = 1;
      let xTitle = "Number of Works";

      if (barMode === "overdue") {
        const xVals = plotArr.map((r) => r.overdue_works);
        maxX = Math.max(...xVals, 1) * 1.28;
        xTitle = "Number of Overdue Works";
        traces.push({
          type: "bar", orientation: "h", y: yNames, x: xVals,
          name: "Overdue Works ('P')",
          marker: { color: "#DC2626" },
          text: barLabels, textposition: "outside", cliponaxis: false,
          customdata: customHoverData,
          hovertemplate: cleanHoverTemplate,
          hoverlabel: cleanHoverLabel
        });
      } else if (barMode === "pct") {
        const xVals = plotArr.map((r) => r.overdue_pct);
        maxX = Math.max(...xVals, 1) * 1.28;
        xTitle = "Overdue Percentage (%)";
        traces.push({
          type: "bar", orientation: "h", y: yNames, x: xVals,
          name: "Overdue %",
          marker: { color: "#DC2626" },
          text: barLabels, textposition: "outside", cliponaxis: false,
          customdata: customHoverData,
          hovertemplate: cleanHoverTemplate,
          hoverlabel: cleanHoverLabel
        });
      } else {
        const visTot = plotArr.map((r) => shrinkOutliers ? compressBarLength(r.combined_total) : r.combined_total);
        const visNon = plotArr.map((r) => shrinkOutliers ? compressBarLength(r.overdue_works + r.ets_works + r.ets_non_works) : (r.overdue_works + r.ets_works + r.ets_non_works));
        const visOdEts = plotArr.map((r) => shrinkOutliers ? compressBarLength(r.overdue_works + r.ets_works) : (r.overdue_works + r.ets_works));
        const visOd = plotArr.map((r) => shrinkOutliers ? compressBarLength(r.overdue_works) : r.overdue_works);
        maxX = Math.max(...visTot, 1) * 1.32;

        traces.push(
          {
            type: "bar", orientation: "h", y: yNames, x: visTot,
            name: "Rest of Works (Other Statuses)",
            marker: { color: "rgba(100, 116, 139, 0.28)", line: { color: "#64748B", width: 1 } },
            text: barLabels, textposition: "outside", cliponaxis: false,
            customdata: customHoverData,
            hovertemplate: cleanHoverTemplate,
            hoverlabel: cleanHoverLabel
          },
          {
            type: "bar", orientation: "h", y: yNames, x: visNon,
            name: "EST Not Subm.",
            marker: { color: "#0284C7" },
            customdata: customHoverData,
            hovertemplate: cleanHoverTemplate,
            hoverlabel: cleanHoverLabel
          },
          {
            type: "bar", orientation: "h", y: yNames, x: visOdEts,
            name: "ETS Works (Subm.)",
            marker: { color: "#059669" },
            customdata: customHoverData,
            hovertemplate: cleanHoverTemplate,
            hoverlabel: cleanHoverLabel
          },
          {
            type: "bar", orientation: "h", y: yNames, x: visOd,
            name: "Overdue Works ('P')",
            marker: { color: "#DC2626" },
            customdata: customHoverData,
            hovertemplate: cleanHoverTemplate,
            hoverlabel: cleanHoverLabel
          }
        );
      }

      if (isPhonePortrait) maxX = maxX * 1.24;
      const chartHeight = Math.max(isPhonePortrait ? 400 : 460, plotArr.length * (isPhonePortrait ? 38 : 36) + (isPhonePortrait ? 72 : 90));
      const chartEl = document.getElementById("p1-bar-chart");
      chartEl.style.height = chartHeight + "px";

      if (typeof Plotly !== "undefined" && typeof Plotly.newPlot === "function") {
     window.__miLastPlotPromise = Promise.resolve(Plotly.newPlot(chartEl, traces, {
       barmode: "overlay",
       dragmode: false,
       hovermode: document.documentElement.classList.contains("is-mobile-device") ? false : "closest",
       height: chartHeight,
       bargap: 0.22,
       paper_bgcolor: document.documentElement.classList.contains("theme-warm-paper") ? "#EFECE3" : "#E8EEF5",
       plot_bgcolor: document.documentElement.classList.contains("theme-warm-paper") ? "#F7F4EC" : "#EDF2F7",
       font: { color: "#0F172A", family: "Inter, 'Noto Sans Kannada', sans-serif" },
       xaxis: { title: xTitle, range: [0, maxX], gridcolor: "#CBD5E1", fixedrange: true },
       yaxis: {
         fixedrange: true,
         tickmode: "array",
         tickvals: yNames,
         ticktext: yShort,
         ticks: "outside",
         ticklen: isPhonePortrait ? 5 : 14,
         tickcolor: "#E8EEF5",
         tickfont: { size: isPhonePortrait ? 10.5 : 12, color: "#0F172A" }
       },
       showlegend: false,
       annotations: plotArr.length ? [] : [{
         text: "No matching officer found",
         xref: "paper", yref: "paper", x: 0.5, y: 0.5,
         showarrow: false,
         font: { size: 15, color: "#475569" }
       }],
       margin: isPhonePortrait ? { l: 122, r: 8, t: 8, b: 44 } : { l: 245, r: 20, t: 8, b: 58 }
     }, {
       responsive: true,
       scrollZoom: false,
       displayModeBar: !document.documentElement.classList.contains("is-mobile-device")
     })).catch(() => {});
   } else {
  chartEl.innerHTML = `<div style="padding:28px;text-align:center;font-weight:700;color:#475569;">Loading interactive chart...</div>`;
  if (!window.__miPlotlyRetryBound) {
    window.__miPlotlyRetryBound = true;
    window.addEventListener("load", () => {
      if (typeof Plotly !== "undefined" && STATE.activePage === "dashboard") {
        if (typeof hookOfficerBarChartClicks === "function") hookOfficerBarChartClicks();
        renderDashboardPage();
      }
    }, { once: true });
  }
}
      // Mobile Tap Bridge: native 60fps scroll & pinch-zoom + tap any bar/name to open popup
      if (document.documentElement.classList.contains("is-mobile-device") && !chartEl._mobileTapReady) {
        chartEl._mobileTapReady = true;
        let tX = 0, tY = 0, tStart = 0, tMoved = false;

        chartEl.addEventListener("touchstart", (e) => {
          if (e.touches.length !== 1) { tMoved = true; return; }
          tX = e.touches[0].clientX;
          tY = e.touches[0].clientY;
          tStart = Date.now();
          tMoved = false;
        }, { passive: true });

        chartEl.addEventListener("touchmove", (e) => {
          if (tMoved || e.touches.length !== 1) { tMoved = true; return; }
          if (Math.abs(e.touches[0].clientX - tX) > 10 || Math.abs(e.touches[0].clientY - tY) > 10) {
            tMoved = true;
          }
        }, { passive: true });

        chartEl.addEventListener("touchend", () => {
          if (tMoved || Date.now() - tStart > 450) return;
          const fl = chartEl._fullLayout;
          const ya = fl && fl.yaxis;
          if (!ya || !ya._length) return;

          const rect = chartEl.getBoundingClientRect();
          const scaleY = (fl.height || rect.height) / (rect.height || 1);
          const plotY = (tY - rect.top) * scaleY - ya._offset;
          if (plotY < 0 || plotY > ya._length) return;

          const tr = (chartEl.data && chartEl.data[0]) || {};
          const cats = (ya._categories && ya._categories.length) ? ya._categories : (tr.y || []);
          const rawIdx = typeof ya.p2l === "function"
            ? Math.round(ya.p2l(plotY))
            : Math.floor((1 - plotY / ya._length) * cats.length);
          const idx = Math.max(0, Math.min(cats.length - 1, rawIdx));
          const officerName = cats[idx];

          if (officerName !== undefined && typeof chartEl.emit === "function") {
            chartEl.emit("plotly_click", {
              points: [{
                y: officerName,
                label: officerName,
                pointIndex: idx,
                pointNumber: idx,
                customdata: tr.customdata ? tr.customdata[idx] : undefined,
                data: tr,
                fullData: (chartEl._fullData && chartEl._fullData[0]) || tr
              }]
            });
          }
        }, { passive: true });
      }
    }
      const sumCols = ["Sl. No.", viewChoice, "Total Works Assigned", "Overdue Works ('P')", "ETS Works (Subm.)", "EST Not Subm.", "Rest of Works", "Overdue %"];
   const activeSummaryList = summaryList.filter((r) => {
     if (sortChoice === "ets_sub_cnt" || sortChoice === "ets_sub_amt") return (Number(r.ets_works) || 0) > 0;
     if (sortChoice === "ets_non_cnt" || sortChoice === "ets_non_amt") return (Number(r.ets_non_works) || 0) > 0;
     return (Number(r.overdue_works) || 0) > 0;
   });
   const sumRows = activeSummaryList.map((r, i) => ({
     "Sl. No.": i + 1,
     [viewChoice]: r.name,
     "Total Works Assigned": r.total_works,
     "Overdue Works ('P')": r.overdue_works,
     "ETS Works (Subm.)": r.ets_works,
     "EST Not Subm.": r.ets_non_works,
     "Rest of Works": r.rest_works,
     "Overdue %": `${r.overdue_pct.toFixed(1)}%`
   }));
      STATE.currentOfficerSummaryCols = sumCols;
   STATE.currentOfficerSummaryRows = sumRows;
   STATE.currentOfficerSummaryMeta = {
     scope: scopeLabel,
     cadre: viewChoice
   };
      document.getElementById("p1-summary-table-wrap").innerHTML = buildHtmlTable(sumCols, sumRows, 460);

      // Lazy-render closed <details> diagnostic tables only when expanded (major speedup on filter clicks)
   const diagWrap = document.getElementById("p1-diag-table-wrap");
   const diagDetails = diagWrap?.closest("details");
   const renderDiagNow = () => {
     if (!diagWrap) return;
     const diagCols = ["Sl. No.", "Sheet", "Status", "Sub-division Col", "EE / TA / AS Cols", "Rows Loaded", "Overdue ('P')", "ETS"];
     const diagNumbered = STATE.diagRows.map((d, i) => ({ "Sl. No.": i + 1, ...d }));
     diagWrap.innerHTML = buildHtmlTable(diagCols, diagNumbered, 420);
   };
   if (diagDetails) {
     diagDetails._lazyRender = renderDiagNow;
     if (!diagDetails.dataset.lazyBound) {
       diagDetails.dataset.lazyBound = "1";
       diagDetails.addEventListener("toggle", () => {
         if (diagDetails.open && typeof diagDetails._lazyRender === "function") diagDetails._lazyRender();
       });
     }
     if (diagDetails.open) renderDiagNow();
   }

   const dbgWrap = document.getElementById("p1-debug-table-wrap");
   const dbgDetails = dbgWrap?.closest("details");
   const renderDebugNow = () => {
     if (!dbgWrap) return;
     const emptySet = new Set([UNASSIGNED_LABEL, UNSPECIFIED_LABEL, "", "-"]);
     const missingRows = scopeRows.filter((r) =>
       emptySet.has(r.subdivision_name) || emptySet.has(r.so_name) || emptySet.has(r.aee_name) ||
       emptySet.has(r.ee_name) || emptySet.has(r.ta_name) || emptySet.has(r.as_name)
     );
     const dbgCols = ["Sl. No.", "Sheet", "Missing Column(s)", "Work Name", "Division", "Sub-division", "AE", "AEE", "EE", "TA", "AS", "Status"];
     const dbgData = missingRows.map((r, idx) => {
       const m = [];
       if (emptySet.has(r.subdivision_name)) m.push("Sub-division");
       if (emptySet.has(r.so_name)) m.push("AE");
       if (emptySet.has(r.aee_name)) m.push("AEE");
       if (emptySet.has(r.ee_name)) m.push("EE");
       if (emptySet.has(r.ta_name)) m.push("TA");
       if (emptySet.has(r.as_name)) m.push("AS");
       return {
         "Sl. No.": idx + 1,
         Sheet: r.sheet_name,
         "Missing Column(s)": m.join(", "),
         "Work Name": r.work_name || "-",
         Division: r.division_name,
         "Sub-division": r.subdivision_name,
         AE: r.so_name,
         AEE: r.aee_name,
         EE: r.ee_name,
         TA: r.ta_name,
         AS: r.as_name,
         Status: r.status_raw
       };
     });
     dbgWrap.innerHTML = buildHtmlTable(dbgCols, dbgData, 420);
   };
   if (dbgDetails) {
     dbgDetails._lazyRender = renderDebugNow;
     if (!dbgDetails.dataset.lazyBound) {
       dbgDetails.dataset.lazyBound = "1";
       dbgDetails.addEventListener("toggle", () => {
         if (dbgDetails.open && typeof dbgDetails._lazyRender === "function") dbgDetails._lazyRender();
       });
     }
     if (dbgDetails.open) renderDebugNow();
   }
      if (typeof renderBescomPendingSection === "function") renderBescomPendingSection();
    }

    function exportOfficerSummaryPdf(btnEl) {
      const cols = STATE.currentOfficerSummaryCols || [];
      const rows = STATE.currentOfficerSummaryRows || [];
      const meta = STATE.currentOfficerSummaryMeta || {};
      if (!rows.length || !cols.length) {
        alert("No Officer-Wise Summary rows available to export to PDF.");
        return;
      }
      const origTxt = btnEl ? btnEl.textContent : "";
      if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Opening PDF..."; }

      const escPdf = (v) => String(v ?? "-").replace(/[&<>"']/g, (m) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      }[m]));
      const nowStr = new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
      });
      const scopeText = meta.scope || (typeof getFilterScopeLabel === "function" ? getFilterScopeLabel() : "All Divisions");
      const cadreLabel = meta.cadre || "Officer";

      const ths = cols.map((c) => `<th>${escPdf(c)}</th>`).join("");
      const bodyTrs = rows.map((r) => {
        const tds = cols.map((c, idx) => {
          const val = String(r[c] ?? "-");
          const isOdOrPct = c === "Overdue Works ('P')" || c === "Overdue %";
          const isName = idx === 1;
          const cls = isName ? ' class="name-td"' : (isOdOrPct ? ' class="od-td"' : "");
          return `<td${cls}>${escPdf(val)}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      }).join("");

      const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Officer_Wise_Summary_${escPdf(STATE.todayStr || "Report")}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
<style>
  @page { size: A4 landscape; margin: 7mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif; color: #0F172A; background: #FFFFFF; }
  .banner { background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%); color: #FFFFFF; padding: 8px 14px; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 10.5pt; }
  .subbar { background: #EFF6FF; color: #1E3A8A; border: 0.75px solid #93C5FD; border-top: none; padding: 5px 14px; font-size: 7.6pt; font-weight: 700; display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 7.4pt; font-variant-numeric: tabular-nums; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 0.75px solid #64748B; padding: 4.5px 6px; text-align: center; vertical-align: middle; line-height: 1.28; }
  thead th { background: #DBEAFE; color: #0F172A; font-weight: 800; }
  tbody tr:nth-child(even) td { background: #F8FAFC; }
  td.name-td { text-align: left; font-weight: 700; padding-left: 8px; }
  td.od-td { color: #B91C1C; font-weight: 800; }
</style></head><body>
  <div class="banner">
    <span>Officer-Wise Summary Table (${escPdf(cadreLabel)})</span>
    <span style="background:#FEF08A;color:#7F1D1D;border:1.5px solid #DC2626;padding:3px 10px;border-radius:5px;font-size:7.6pt;font-weight:800;">OVERDUE WITHOUT ETS — ETS STRICTLY EXCLUDED FROM OVERDUE &amp; %</span>
    <span style="font-size:7.6pt;font-weight:700;">Date: ${escPdf(STATE.todayStr || "-")} &nbsp;|&nbsp; Generated: ${escPdf(nowStr)} IST</span>
  </div>
  <div class="subbar" style="margin-bottom:0;">
    <span>${escPdf(scopeText)}</span>
    <span>Officers Shown: ${rows.length}</span>
  </div>
  <div style="background:#FEF2F2;border:0.75px solid #FCA5A5;border-top:none;border-left:4px solid #B91C1C;padding:4px 11px;margin-bottom:8px;font-size:7pt;color:#7F1D1D;font-weight:600;">
    <b>DATA SOURCE &amp; RESPONSIBILITY NOTICE:</b> All data is pulled directly from the <b>MMR Progress Report Google Sheet</b>. Any data entry error, wrong date, or officer mismatch is the sole responsibility of the respective <b>Division Data Entry Operator / Typist</b>.
  </div>
  <table>
    <thead><tr>${ths}</tr></thead>
    <tbody>${bodyTrs}</tbody>
  </table>
</body></html>`;

      miPrintHtmlAsPdf(html, `Officer_Wise_Summary_${STATE.todayStr || "Report"}`, "p1-summary-pdf-frame", () => {
  if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
});
    }
    function buildHtmlTable(columns, rows, maxHeight = 540) {
      if (!rows.length) {
        return `<div class="filter-card" style="padding:12px;font-weight:700;">No matching overdue works in the selected scope.</div>`;
      }
      
      // Define all columns that should wrap text to save space
      const wrapCols = ["Sub-division", "H.O.A.", "Assistant Engineer", "Assistant Executive Engineer"];
      
      // Apply wrap class to headers as well so long titles don't stretch the column
      const thead = columns.map((c) => {
        if (wrapCols.includes(c)) return `<th class="ce-wrap-cell">${escapeHtml(c)}</th>`;
        return `<th>${escapeHtml(c)}</th>`;
      }).join("");
      
      const tbody = rows.map((r) => {
        const tds = columns.map((col, idx) => {
          const val = escapeHtml(r[col] ?? "-");
          
          if (idx === 0) return `<td class="ce-sl-cell">${val}</td>`;
          if (col === "Work Name") return `<td class="ce-work-name-cell" title="${val}">${val}</td>`;
          if (wrapCols.includes(col)) {
            return `<td class="ce-wrap-cell">${val}</td>`;
          }
          if (["Target Date", "Overdue By", "Overdue Period", "Overdue Works ('P')", "Overdue %"].includes(col)) {
            return `<td class="ce-date-overdue">${val}</td>`;
          }
          
          return `<td>${val}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      }).join("");

      return `
        <div class="ce-table-wrapper" style="max-height:${maxHeight}px;">
          <table class="ce-overdue-table">
            <thead><tr>${thead}</tr></thead>
            <tbody>${tbody}</tbody>
          </table>
        </div>
      `;
    }

    // =========================================================================
    // 7. RENDER PAGE 2: CE ANALYTICS & OVERDUE AND ETS
    // =========================================================================
    let _analyticsUnfilteredCache = { masterRef: null, denomMode: "", rows: null };

    function getUnfilteredAnalyticsRows() {
      const denomMode = document.querySelector('input[name="denom-mode"]:checked')?.value || "all";
      const allMaster = STATE.masterRows || [];
      if (
        _analyticsUnfilteredCache.masterRef === allMaster &&
        _analyticsUnfilteredCache.denomMode === denomMode &&
        _analyticsUnfilteredCache.rows
      ) {
        return _analyticsUnfilteredCache.rows;
      }
      const base = denomMode === "ongoing" ? allMaster.filter((r) => r.is_status_p) : allMaster;
      const collapsed = typeof collapsePackageRows === "function" ? collapsePackageRows(base) : base;
      const splitRows = typeof splitMultiDivisionOfficers === "function" ? splitMultiDivisionOfficers(collapsed) : collapsed;
      _analyticsUnfilteredCache = { masterRef: allMaster, denomMode, rows: splitRows };
      return splitRows;
    }

    function buildOfficerAnalyticsList(scopeRows, colKey) {
      const map = new Map();
      scopeRows.forEach((r) => {
        const name = r[colKey];
        if (!name || name === UNASSIGNED_LABEL || name === UNSPECIFIED_LABEL) return;
        if (!map.has(name)) {
          map.set(name, { name, total_works: 0, ongoing_p_works: 0, overdue_works: 0, divCounts: {}, odHoaCounts: {} });
        }
        const g = map.get(name);
        g.total_works += 1;
        g.ongoing_p_works += r.is_status_p;
        g.overdue_works += r.is_overdue;
        g.divCounts[r.division_name] = (g.divCounts[r.division_name] || 0) + 1;
        if (r.is_overdue) {
          const hoaKey = String(r.hoa || r.sheet_name || "Other").trim();
          g.odHoaCounts[hoaKey] = (g.odHoaCounts[hoaKey] || 0) + 1;
        }
      });

      return Array.from(map.values()).map((g) => {
        let primary_div = "-";
        let maxD = 0;
        Object.entries(g.divCounts).forEach(([d, cnt]) => {
          if (cnt > maxD) { maxD = cnt; primary_div = d; }
        });
        const overdue_pct = g.total_works > 0 ? Number(((g.overdue_works / g.total_works) * 100).toFixed(1)) : 0.0;
        return { ...g, primary_div, overdue_pct };
      });
    }

    function renderAnalyticsPage() {
      renderAllLeaderboards(getUnfilteredAnalyticsRows());
    }

    function buildLeaderboardPanelHtml(slice, title, isDanger, metric) {
      const panelCls = isDanger ? "exec-lb-panel-danger" : "exec-lb-panel-success";
      const pillCls = isDanger ? "exec-pill-danger" : "exec-pill-success";

      const logicBarHtml = `
        <div class="exec-lb-logic-bar">
          <span class="exec-lb-logic-tag">Logic</span>
          <span>Works that have crossed their estimated date of completion and are still in <b>'Progress (P)'</b> status.</span>
        </div>
      `;

      if (!slice.length) {
        return `
          <div class="exec-lb-panel ${panelCls}">
            <div class="exec-lb-header">
              <span class="exec-lb-title">${escapeHtml(title)}</span>
            </div>
            ${logicBarHtml}
            <div style="padding:12px 4px;font-size:0.82rem;font-weight:600;color:#475569;">No officers with overdue works found.</div>
          </div>
        `;
      }

      const maxOd = Math.max(...slice.map((r) => r.overdue_works), 1);
      const rowsHtml = slice.map((r, i) => {
        const tot = Math.max(r.total_works, 1);
        const mainBadge = metric === "pct"
          ? `<span class="${pillCls}">${r.overdue_pct.toFixed(1)}% (${r.overdue_works} OD)</span>`
          : `<span class="${pillCls}">${r.overdue_works} OD (${r.overdue_pct.toFixed(1)}%)</span>`;

        const odW = metric === "pct"
          ? Math.min(100, Math.max(r.overdue_works > 0 ? 3 : 0, r.overdue_pct))
          : (isDanger && r.overdue_works > 0
              ? Math.min(100, Math.max(4, (r.overdue_works / maxOd) * 100))
              : Math.min(100, r.overdue_works > 0 ? Math.max(4, (r.overdue_works / tot) * 100) : 0));

        const hoaEntries = Object.entries(r.odHoaCounts || {}).sort((a, b) => b[1] - a[1]);
        const hoaListHtml = hoaEntries.length > 0
          ? `<div class="exec-lb-hoa-list">${hoaEntries.map(([hoa, cnt]) =>
              `<span class="exec-lb-hoa-pill">${escapeHtml(hoa)}: <b>${cnt}</b></span>`
            ).join("")}</div>`
          : `<div class="exec-lb-hoa-list"><span class="exec-lb-hoa-empty">No overdue works</span></div>`;

        return `
          <div class="exec-lb-row">
            <div class="exec-lb-row-top">
              <div class="exec-lb-officer-wrap">
                <span class="exec-lb-rank">#${i + 1}</span>
                <span class="exec-lb-name">${escapeHtml(r.name)}</span>
                <span class="exec-lb-div-tag">${escapeHtml(r.primary_div)}</span>
              </div>
              <div class="exec-lb-badges">
                ${mainBadge}
                <span class="exec-pill-total">${r.total_works} Total</span>
              </div>
            </div>
            <div class="exec-lb-bar-bg">
              <div class="exec-lb-bar-od" style="width:${odW.toFixed(1)}%;"></div>
            </div>
            ${hoaListHtml}
          </div>
        `;
      }).join("");

      return `
        <div class="exec-lb-panel ${panelCls}">
          <div class="exec-lb-header">
            <span class="exec-lb-title">${escapeHtml(title)}</span>
          </div>
          ${logicBarHtml}
          ${rowsHtml}
        </div>
      `;
    }

    function renderAllLeaderboards(scopeRows) {
      const minWorks = parseInt(document.getElementById("p2-min-works").value, 10) || 1;
      const topN = parseInt(document.querySelector('input[name="p2-top-n"]:checked').value, 10) || 5;
      document.getElementById("p2-min-works-val").textContent = minWorks;
      document.getElementById("p2-lb-badge").textContent = `All South Zone (Unfiltered) • Min. ${minWorks} assigned works • Least Overdue excludes 0-OD`;

      const cadreMap = {
        "Assistant Engineer": ["so_name", "AEs"],
        "Assistant Executive Engineer": ["aee_name", "AEEs"],
        "Technical Assistant": ["ta_name", "TAs"],
        "Account Superintendent": ["as_name", "Account Supts."]
      };
      const [colKey, shortPlural] = cadreMap[STATE.activeLbCadre];
      const stats = buildOfficerAnalyticsList(scopeRows, colKey);

      let qual = stats.filter((r) => r.total_works >= minWorks);
      if (!qual.length) qual = [...stats];

      const highCnt = [...stats].sort((a, b) => (b.overdue_works - a.overdue_works) || (b.overdue_pct - a.overdue_pct) || (b.total_works - a.total_works)).slice(0, topN);
      const highPct = [...qual].sort((a, b) => (b.overdue_pct - a.overdue_pct) || (b.overdue_works - a.overdue_works) || (b.total_works - a.total_works)).slice(0, topN);

      let leastPool = qual.filter((r) => r.overdue_works > 0);
      if (!leastPool.length) leastPool = stats.filter((r) => r.overdue_works > 0);

      const leastCnt = [...leastPool].sort((a, b) => (a.overdue_works - b.overdue_works) || (a.overdue_pct - b.overdue_pct) || (b.total_works - a.total_works)).slice(0, topN);
      const leastPct = [...leastPool].sort((a, b) => (a.overdue_pct - b.overdue_pct) || (a.overdue_works - b.overdue_works) || (b.total_works - a.total_works)).slice(0, topN);

      document.getElementById("p2-leaderboards-wrap").innerHTML = `
        <div class="lb-grid-2">
          ${buildLeaderboardPanelHtml(highCnt, `Top ${topN} ${shortPlural} — Highest Overdue (By Count)`, true, "count")}
          ${buildLeaderboardPanelHtml(highPct, `Top ${topN} ${shortPlural} — Highest Overdue (By Percentage %)`, true, "pct")}
        </div>
        <div class="lb-grid-2">
          ${buildLeaderboardPanelHtml(leastCnt, `Top ${topN} ${shortPlural} — Least Overdue (By Count)`, false, "count")}
          ${buildLeaderboardPanelHtml(leastPct, `Top ${topN} ${shortPlural} — Least Overdue (By Percentage %)`, false, "pct")}
        </div>
      `;
    }

    // =========================================================================
    // 8. RENDER PAGE 3: DIVISION WISE ABSTRACT & MASTER NAVIGATION
    // =========================================================================
    function matchesCostBucket(costStr, bucket) {
      if (!bucket || bucket === "ALL") return true;
      const val = parseFloat(costStr);
      if (isNaN(val)) return false;
      if (bucket === "Less than 100") return val < 100;
      if (bucket === "0-200") return val >= 0 && val <= 200;
      if (bucket === "100-500") return val >= 100 && val <= 500;
      if (bucket === "200-500") return val >= 200 && val <= 500;
      if (bucket === "500-1000") return val >= 500 && val <= 1000;
      if (bucket === "1000-2500") return val >= 1000 && val <= 2500;
      if (bucket === "2500-5000") return val >= 2500 && val <= 5000;
      if (bucket === "5000-10000") return val >= 5000 && val <= 10000;
      if (bucket === "More than 10000") return val > 10000;
      return true;
    }

    function renderAbstractPage() {
      if (typeof window.renderProgressComparePage === "function") {
        window.renderProgressComparePage();
      }
    }

    // =========================================================================
    // 8B. RENDER PAGE 4: ALL WORKS REPORT & FORMATTED EXCEL EXPORTER
    // =========================================================================
    const AW_STATUS_COLS = ["CP", "CF", "P", "TBS", "TP", "ETS", "OTH", "CBW", "CEF", "PBW", "CBWPM", "RRR", "BWF"];

    const AW_HEADERS = [
      "ಕ್ರ.ಸಂ",
      "ವಲಯ / ವಿಭಾಗ",
      "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ",
      "ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ",
      "ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳ ಅಂದಾಜು ಮೊತ್ತ",
      "ಹೊಸ ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ",
      "ಹೊಸ ಕಾಮಗಾರಿಗಳ ಅಂದಾಜು ಮೊತ್ತ",
      "ಒಟ್ಟು ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ",
      "ಒಟ್ಟು ಅಂದಾಜು ಮೊತ್ತ",
      "ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸೇರಿದಂತೆ)",
      "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸೇರಿದಂತೆ)",
      "2026-27ನೇ ಸಾಲಿಗೆ ಹಂಚಿಕೆಯಾದ ಅನುದಾನ",
      "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ",
      "2026-27ನೇ ಸಾಲಿನ ವೆಚ್ಚ",
      "ಒಟ್ಟಾರೆ ವೆಚ್ಚ",
      "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ",
      "ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ",
      ...AW_STATUS_COLS
    ];
    function getGrantInfo(zoneOrDiv, hoaLabel, activeDivisions) {
      const gMap = STATE.grantMap || {};
      const key = mapHoaToGrantKey(hoaLabel);
      const isCombinedScp = key === "SCP";
      const isCombinedTsp = key === "TSP";

      const normKey = (val) =>
        cleanKnStr(val)
          .replace(/ವಿಭಾಗ/g, "")
          .replace(/ಜಿಲ್ಲೆ/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();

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
        const allDivSelected = (STATE.awFilters?.div || []).length === 0;
        if (zoneKey && gMap[zoneKey]?.[key] !== undefined && allDivSelected) {
          val = gMap[zoneKey][key];
        } else {
          let sum = 0, found = false;
          activeDivisions.forEach((d) => {
            const v = lookupDivGrant(d);
            if (v !== undefined) {
              sum += v;
              found = true;
            }
          });
          if (found) val = sum;
        }
      } else {
        const v = lookupDivGrant(zoneOrDiv);
        if (v !== undefined) val = v;
      }

      if (val === null || isNaN(val)) {
        return { num: 0, html: "-", excel: "-", combinedKey: null };
      }
      const fmtNum = val.toFixed(2);
      if (isCombinedScp) {
        return { num: val, html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined SCP)</span>`, excel: `${fmtNum}\n(Combined SCP)`, combinedKey: "SCP" };
      }
      if (isCombinedTsp) {
        return { num: val, html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined TSP)</span>`, excel: `${fmtNum}\n(Combined TSP)`, combinedKey: "TSP" };
      }
      return { num: val, html: fmtNum, excel: Number(fmtNum), combinedKey: null };
    }

    function createEmptyAgg() {
      const status = {};
      AW_STATUS_COLS.forEach((c) => { status[c] = 0; });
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

    function addRowToAgg(agg, r) {
      const est = parseFloat(r.est_cost) || 0;
      if (r.is_new_work) {
        agg.new_cnt += 1;
        agg.new_est += est;
      } else {
        agg.cont_cnt += 1;
        agg.cont_est += est;
      }
      agg.tot_cnt += 1;
      agg.tot_est += est;
      agg.contract_amt += Number(r.contract_amt) || 0;
      agg.revised_est += Number(r.revised_est) || 0;
      agg.exp_mar26 += Number(r.exp_mar26) || 0;
      agg.exp_2627 += Number(r.exp_2627) || 0;
      agg.total_exp += Number(r.total_exp) || 0;
      agg.pending_bill += Number(r.pending_bill) || 0;
      agg.bal_to_complete += Number(r.bal_to_complete) || 0;

      const st = String(r.status_raw || "").toUpperCase().trim();
      if (agg.status[st] !== undefined) agg.status[st] += 1;
    }

  function buildAggRowObject(slNo, divLabel, hoaLabel, agg, grantInfo, rowType, constLabel = "", typeLabel = "") {
   const r2 = (n) => Number((Number(n) || 0).toFixed(6));
   return {
     rowType,
     slNo,
     divLabel,
     constLabel,
     hoaLabel,
     typeLabel,
        cont_cnt: agg.cont_cnt,
        cont_est: r2(agg.cont_est),
        new_cnt: agg.new_cnt,
        new_est: r2(agg.new_est),
        tot_cnt: agg.tot_cnt,
        tot_est: r2(agg.tot_est),
        contract_amt: r2(agg.contract_amt),
        revised_est: r2(agg.revised_est),
        grantHtml: grantInfo.html,
        grantExcel: grantInfo.excel,
        exp_mar26: r2(agg.exp_mar26),
        exp_2627: r2(agg.exp_2627),
        total_exp: r2(agg.total_exp),
        pending_bill: r2(agg.pending_bill),
        bal_to_complete: r2(agg.bal_to_complete),
        status: { ...agg.status }
      };
    }
      // Classify a work row strictly into the 6 SCP & TSP scheme slots
    function classifyScpTspSixHoa(r) {
      const h = String(r?.hoa || "").toUpperCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
      const sh = String(r?.sheet_name || "").toUpperCase().replace(/[-_()]+/g, " ").replace(/\s+/g, " ").trim();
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

    function buildScpTspAbstractRows(filteredRows, f) {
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

      const scpTspRows = filteredRows.filter((r) => {
        const k = classifyScpTspSixHoa(r);
        return k && allowedSlotKeys.has(k);
      });

      const activeDivs = Array.from(new Set(scpTspRows.map((r) => r.division_name))).sort((a, b) => a.localeCompare(b));
      const tableRows = [];

      const appendSection = (rowsPool, divLabel, divsForGrant, isZone) => {
        const slotAggs = new Map();
        [...scpSlotsActive, ...tspSlotsActive].forEach((s) => slotAggs.set(s.key, createEmptyAgg()));
        const scpSubAgg = createEmptyAgg();
        const tspSubAgg = createEmptyAgg();
        const secTotalAgg = createEmptyAgg();

        rowsPool.forEach((r) => {
          const k = classifyScpTspSixHoa(r);
          if (!slotAggs.has(k)) return;
          addRowToAgg(slotAggs.get(k), r);
          if (k.startsWith("SCP_")) addRowToAgg(scpSubAgg, r);
          else addRowToAgg(tspSubAgg, r);
          addRowToAgg(secTotalAgg, r);
        });

        let grpSl = 1;
        let secGrantNum = 0;
        let hasAnyGrant = false;

        // 1. 4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ (SCP)
        if (scpSlotsActive.length > 0) {
          tableRows.push({
            rowType: "scptsp-head",
            slNo: grpSl++,
            divLabel: "",
            constLabel: "",
            hoaLabel: "",
            typeLabel: "4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ"
          });

          const scpGrant = getGrantInfo(divLabel, "SCP BOREWELL", divsForGrant);
          const hasScpGrant = scpGrant.html !== "-";
          if (hasScpGrant) { secGrantNum += scpGrant.num; hasAnyGrant = true; }

          scpSlotsActive.forEach((slot) => {
            tableRows.push(buildAggRowObject(
              slot.letter, divLabel, "ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ",
              slotAggs.get(slot.key), scpGrant, "data", "-", slot.knLabel
            ));
          });

          const scpGrantSingle = hasScpGrant
            ? { num: scpGrant.num, html: scpGrant.num.toFixed(2), excel: Number(scpGrant.num.toFixed(2)) }
            : { num: 0, html: "-", excel: "-" };
          tableRows.push(buildAggRowObject(
            "", "", "", scpSubAgg, scpGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ವಿ.ಘ.ಯೋ)"
          ));
        }

        // 2. 4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ (TSP)
        if (tspSlotsActive.length > 0) {
          tableRows.push({
            rowType: "scptsp-head",
            slNo: grpSl++,
            divLabel: "",
            constLabel: "",
            hoaLabel: "",
            typeLabel: "4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ"
          });

          const tspGrant = getGrantInfo(divLabel, "TSP BOREWELL", divsForGrant);
          const hasTspGrant = tspGrant.html !== "-";
          if (hasTspGrant) { secGrantNum += tspGrant.num; hasAnyGrant = true; }

          tspSlotsActive.forEach((slot) => {
            tableRows.push(buildAggRowObject(
              slot.letter, divLabel, "ಗಿರಿಜನ ಉಪಯೋಜನೆ",
              slotAggs.get(slot.key), tspGrant, "data", "-", slot.knLabel
            ));
          });

          const tspGrantSingle = hasTspGrant
            ? { num: tspGrant.num, html: tspGrant.num.toFixed(2), excel: Number(tspGrant.num.toFixed(2)) }
            : { num: 0, html: "-", excel: "-" };
          tableRows.push(buildAggRowObject(
            "", "", "", tspSubAgg, tspGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ಗಿ.ಉ.ಯೋ)"
          ));
        }

        // Section Grand Total (SCP + TSP)
        const totGrantObj = hasAnyGrant
          ? { num: secGrantNum, html: secGrantNum.toFixed(2), excel: Number(secGrantNum.toFixed(2)) }
          : { num: 0, html: "-", excel: "-" };
        tableRows.push(buildAggRowObject(
          "",
          isZone ? "" : divLabel,
          "",
          secTotalAgg,
          totGrantObj,
          isZone ? "zone-total" : "div-total",
          "-",
          isZone ? "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು" : `${divLabel} ಒಟ್ಟು`
        ));
      };

      // Zone-wise summary (when ALL or multiple divisions are selected)
      if (f.div.length !== 1 && scpTspRows.length > 0) {
        tableRows.push({ rowType: "divider", label: "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ವಲಯ" });
        appendSection(scpTspRows, "ದಕ್ಷಿಣ ವಲಯ", activeDivs, true);
        tableRows.push({ rowType: "divider", label: "ವಿಭಾಗವಾರು" });
      }

      // Division-wise sections
      activeDivs.forEach((divName) => {
        const divRows = scpTspRows.filter((r) => r.division_name === divName);
        appendSection(divRows, divName, [divName], false);
      });

      return { tableRows, scpTspRows, activeDivs };
    }
      function renderAllWorksPage() {
      const sec = document.getElementById("page-allworks");
      if (!sec) return;

      if (!window._awCollapsedCache || window._awCollapsedCache.ref !== STATE.masterRows) {
     window._awCollapsedCache = {
       ref: STATE.masterRows,
       rows: typeof collapsePackageRows === "function" ? collapsePackageRows(STATE.masterRows) : STATE.masterRows
     };
   }
   const collapsedMaster = window._awCollapsedCache.rows;
      const baseRows = STATE.allWorksOverdueOnly
        ? collapsedMaster.filter((r) => r.is_overdue)
        : collapsedMaster;
      const triggerRerender = () => {
        if (STATE.activePage === "allworks") renderAllWorksPage();
      };
      const f = STATE.awFilters;

      // Cascading Row 1 options (Division -> Sub-division -> Officers)
      const divOpts = buildOptionsList(baseRows, "division_name");
      const rowsAfterDiv = f.div.length
        ? baseRows.filter((r) => f.div.includes(r.division_name))
        : baseRows;
      const subdivOpts = buildOptionsList(rowsAfterDiv, "subdivision_name");
      const rowsAfterSubdiv = f.subdiv.length
        ? rowsAfterDiv.filter((r) => f.subdiv.includes(r.subdivision_name))
        : rowsAfterDiv;

      const eeOpts = buildOptionsList(rowsAfterSubdiv, "ee_name");
      const taOpts = buildOptionsList(rowsAfterSubdiv, "ta_name");
      const asOpts = buildOptionsList(rowsAfterSubdiv, "as_name");

      // Keep HOA pool from baseRows so changing Division doesn't wipe out your 17 default HOAs
      const hoaOpts = buildOptionsList(baseRows, "hoa");
      const availableHoas = hoaOpts.filter((o) => o !== ALL_OPTION);
      if (!STATE.awHoaDefaultApplied && availableHoas.length > 0) {
        f.hoa = availableHoas.filter((h) => isDefaultAwHoa(h));
        STATE.awHoaDefaultApplied = true;
      }

      // Cascading Location options (District -> Taluk -> Constituency)
      const distOpts = buildOptionsList(rowsAfterSubdiv, "district_name");
      const rowsForTaluk = f.district.length
        ? rowsAfterSubdiv.filter((r) => f.district.includes(r.district_name))
        : rowsAfterSubdiv;
      const talukOpts = buildOptionsList(rowsForTaluk, "taluk_name");

      const rowsForConst = f.taluk.length
        ? rowsForTaluk.filter((r) => f.taluk.includes(r.taluk_name))
        : rowsForTaluk;
      const constOpts = buildOptionsList(rowsForConst, "constituency_name");

      // Progress Status options
      const statusSet = new Set();
      rowsAfterSubdiv.forEach((r) => {
        const st = String(r.status_raw || "").toUpperCase().trim();
        if (st && st !== "-") statusSet.add(st);
      });
      const orderedStatuses = [
        ...AW_STATUS_COLS.filter((s) => statusSet.has(s)),
        ...Array.from(statusSet).filter((s) => !AW_STATUS_COLS.includes(s)).sort()
      ];

      const aeOpts = buildOptionsList(rowsAfterSubdiv, "so_name");
      const aeeOpts = buildOptionsList(rowsAfterSubdiv, "aee_name");

      // Sync all 17 Multiselect Dropdowns
      syncMultiSelect(document.getElementById("f-aw-div"), divOpts, "div", triggerRerender, { pluralLabel: "Divisions" });
      syncMultiSelect(document.getElementById("f-aw-subdiv"), subdivOpts, "subdiv", triggerRerender, { pluralLabel: "Sub-divisions" });
      syncMultiSelect(document.getElementById("f-aw-ee"), eeOpts, "ee", triggerRerender, { pluralLabel: "EEs" });
      syncMultiSelect(document.getElementById("f-aw-ta"), taOpts, "ta", triggerRerender, { pluralLabel: "TAs" });
      syncMultiSelect(document.getElementById("f-aw-as"), asOpts, "as", triggerRerender, { pluralLabel: "ASs" });

      syncMultiSelect(document.getElementById("f-aw-period"), AW_STATIC_PERIODS, "period", triggerRerender, { pluralLabel: "Periods" });
      syncMultiSelect(document.getElementById("f-aw-go"), AW_STATIC_FYS, "go", triggerRerender, { pluralLabel: "FYs" });
      syncMultiSelect(document.getElementById("f-aw-wo"), AW_STATIC_FYS, "wo", triggerRerender, { pluralLabel: "FYs" });
      if (typeof syncAwCostInputsUi === "function") syncAwCostInputsUi();
      syncMultiSelect(document.getElementById("f-aw-hoa"), hoaOpts, "hoa", triggerRerender, {
        pluralLabel: "H.O.A. Selected",
        onResetDefaults: () => {
          f.hoa = availableHoas.filter((h) => isDefaultAwHoa(h));
          triggerRerender();
        }
      });

      syncMultiSelect(document.getElementById("f-aw-sf"), AW_STATIC_SF, "sf", triggerRerender, { pluralLabel: "Types" });
      syncMultiSelect(document.getElementById("f-aw-district"), distOpts, "district", triggerRerender, { pluralLabel: "Districts" });
      syncMultiSelect(document.getElementById("f-aw-taluk"), talukOpts, "taluk", triggerRerender, { pluralLabel: "Taluks" });
      syncMultiSelect(document.getElementById("f-aw-constituency"), constOpts, "constituency", triggerRerender, { pluralLabel: "Constituencies" });
      syncMultiSelect(document.getElementById("f-aw-status"), orderedStatuses, "status", triggerRerender, { pluralLabel: "Statuses" });

      syncMultiSelect(document.getElementById("f-aw-ae"), aeOpts, "ae", triggerRerender, { pluralLabel: "AEs" });
      syncMultiSelect(document.getElementById("f-aw-aee"), aeeOpts, "aee", triggerRerender, { pluralLabel: "AEEs" });

      const btnAll = document.getElementById("aw-mode-all-btn");
      const btnOd = document.getElementById("aw-mode-od-btn");
      if (btnAll && btnOd) {
        btnAll.className = "aw-mode-btn" + (!STATE.allWorksOverdueOnly ? " active-all" : "");
        btnOd.className = "aw-mode-btn" + (STATE.allWorksOverdueOnly ? " active-od" : "");
      }

      const isConstMode = STATE.awAbstractBy === "constituency";
   const isCabsMode = STATE.awAbstractBy === "cabs";
   const isScpTspMode = STATE.awAbstractBy === "scptsp";
   const btnGrpDiv = document.getElementById("aw-group-div-btn");
   const btnGrpConst = document.getElementById("aw-group-const-btn");
   const btnGrpCabs = document.getElementById("aw-group-cabs-btn");
   const btnGrpScpTsp = document.getElementById("aw-group-scptsp-btn");
   if (btnGrpDiv && btnGrpConst) {
     btnGrpDiv.className = "aw-mode-btn" + (!isConstMode && !isCabsMode && !isScpTspMode ? " active-all" : "");
     btnGrpConst.className = "aw-mode-btn" + (isConstMode ? " active-all" : "");
     if (btnGrpCabs) btnGrpCabs.className = "aw-mode-btn" + (isCabsMode ? " active-all" : "");
     if (btnGrpScpTsp) btnGrpScpTsp.className = "aw-mode-btn" + (isScpTspMode ? " active-all" : "");
   }

      const todayDt = getTodayIST().dateObj;
      const filteredRows = baseRows.filter((r) => {
        const rowPeriod = r.od_period || deriveOverduePeriodFromRow(r, todayDt);
        const rowWoFy = r.wo_fy || extractFinancialYear(r.start_date);
        const rowSf = r.is_new_work ? "F" : "S";
        const rowStatus = String(r.status_raw || "").toUpperCase().trim();

        if (f.div.length > 0 && !f.div.includes(r.division_name)) return false;
        if (f.subdiv.length > 0 && !f.subdiv.includes(r.subdivision_name)) return false;
        if (f.ee.length > 0 && !f.ee.includes(r.ee_name)) return false;
        if (f.ta.length > 0 && !f.ta.includes(r.ta_name)) return false;
        if (f.as.length > 0 && !f.as.includes(r.as_name)) return false;
        if (f.period.length > 0 && !f.period.includes(rowPeriod)) return false;
        if (f.go.length > 0 && !f.go.includes(r.go_fy)) return false;
        if (f.wo.length > 0 && !f.wo.includes(rowWoFy)) return false;
        if (!matchesAwCostRange(r.est_cost)) return false;
        if (f.hoa.length > 0 && !f.hoa.includes(r.hoa)) return false;
        if (f.sf.length > 0 && !f.sf.includes(rowSf)) return false;
        if (f.district.length > 0 && !f.district.includes(r.district_name)) return false;
        if (f.taluk.length > 0 && !f.taluk.includes(r.taluk_name)) return false;
        if (f.constituency.length > 0 && !f.constituency.includes(r.constituency_name)) return false;
        if (f.status.length > 0 && !f.status.includes(rowStatus)) return false;
        if (f.ae.length > 0 && !f.ae.includes(r.so_name)) return false;
        if (f.aee.length > 0 && !f.aee.includes(r.aee_name)) return false;
        return true;
      });

      let tableRows = [];
   let effectiveRows = filteredRows;
   let activeDivs = Array.from(new Set(filteredRows.map((r) => r.division_name))).sort((a, b) => a.localeCompare(b));
   const cleanConst = (v) => (!v || v === UNSPECIFIED_LABEL || v === UNASSIGNED_LABEL) ? "-" : v;
   const activeConstsAll = new Set(filteredRows.map((r) => cleanConst(r.constituency_name)).filter((x) => x !== "-"));

   if (isScpTspMode) {
     const res = buildScpTspAbstractRows(filteredRows, f);
     tableRows = res.tableRows;
     effectiveRows = res.scpTspRows;
     activeDivs = res.activeDivs;
   } else {

      // 1. ZONE-WISE SUMMARY SECTION (shown when ALL or multiple divisions are selected)
      if (f.div.length !== 1 && filteredRows.length > 0) {
        const zoneHoaMap = new Map();
        const zoneTotalAgg = createEmptyAgg();

        filteredRows.forEach((r) => {
          const h = r.hoa || "-";
          if (!zoneHoaMap.has(h)) zoneHoaMap.set(h, createEmptyAgg());
          addRowToAgg(zoneHoaMap.get(h), r);
          addRowToAgg(zoneTotalAgg, r);
        });

        const sortedHoas = Array.from(zoneHoaMap.keys()).sort(compareHoaOrder);
        let zoneGrantSum = 0;
        const seenCombined = new Set();

        sortedHoas.forEach((h, idx) => {
          const gInfo = getGrantInfo("ದಕ್ಷಿಣ ವಲಯ", h, activeDivs);
          if (gInfo.combinedKey) {
            if (!seenCombined.has(gInfo.combinedKey)) {
              seenCombined.add(gInfo.combinedKey);
              zoneGrantSum += gInfo.num;
            }
          } else {
            zoneGrantSum += gInfo.num;
          }
          tableRows.push(buildAggRowObject(idx + 1, "ದಕ್ಷಿಣ ವಲಯ", h, zoneHoaMap.get(h), gInfo, "data", "ಎಲ್ಲಾ"));
        });

        const zGrantFmt = zoneGrantSum.toFixed(2);
        tableRows.push(buildAggRowObject(
          "", "ದಕ್ಷಿಣ ವಲಯ", "👉 ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು",
          zoneTotalAgg,
          { num: zoneGrantSum, html: zGrantFmt, excel: Number(zGrantFmt) },
          "zone-total",
          "-"
        ));

        tableRows.push({ rowType: "divider", label: isConstMode ? "ವಿಭಾಗ ಮತ್ತು ಮತಕ್ಷೇತ್ರವಾರು" : "ವಿಭಾಗವಾರು" });
      }

      // 2. DIVISION-WISE OR MATHAKSHETHRA-WISE SECTIONS
      activeDivs.forEach((divName) => {
        const divRows = filteredRows.filter((r) => r.division_name === divName);
        const divTotalAgg = createEmptyAgg();
        const divHoaSet = new Set();

        divRows.forEach((r) => {
          divHoaSet.add(r.hoa || "-");
          addRowToAgg(divTotalAgg, r);
        });

        let divGrantSum = 0;
        const seenCombinedDiv = new Set();
        const grantByHoa = new Map();
        Array.from(divHoaSet).sort(compareHoaOrder).forEach((h) => {
          const gInfo = getGrantInfo(divName, h, [divName]);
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
          const divHoaMap = new Map();
          divRows.forEach((r) => {
            const h = r.hoa || "-";
            if (!divHoaMap.has(h)) divHoaMap.set(h, createEmptyAgg());
            addRowToAgg(divHoaMap.get(h), r);
          });
          Array.from(divHoaMap.keys()).sort(compareHoaOrder).forEach((h, idx) => {
            tableRows.push(buildAggRowObject(idx + 1, divName, h, divHoaMap.get(h), grantByHoa.get(h), "data", "-"));
          });
        } else {
          const constList = Array.from(new Set(divRows.map((r) => cleanConst(r.constituency_name))))
            .sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b)));
          const emptyGrant = { num: 0, html: "-", excel: "-", combinedKey: null };
          let slCounter = 1;

          constList.forEach((constName) => {
            const constRows = divRows.filter((r) => cleanConst(r.constituency_name) === constName);
            const cHoaMap = new Map();
            constRows.forEach((r) => {
              const h = r.hoa || "-";
              if (!cHoaMap.has(h)) cHoaMap.set(h, createEmptyAgg());
              addRowToAgg(cHoaMap.get(h), r);
            });
            Array.from(cHoaMap.keys()).sort(compareHoaOrder).forEach((h) => {
              tableRows.push(buildAggRowObject(slCounter++, divName, h, cHoaMap.get(h), emptyGrant, "data", constName));
            });
          });
        }

        const dGrantFmt = divGrantSum.toFixed(2);
        tableRows.push(buildAggRowObject(
          "", divName, `${divName} ಒಟ್ಟು`,
          divTotalAgg,
          { num: divGrantSum, html: dGrantFmt, excel: Number(dGrantFmt) },
          "div-total",
          "-"
        ));
      });

      }

   STATE.currentAllWorksTableData = tableRows;
   STATE.currentAllWorksFilteredRows = effectiveRows;
   STATE.awCabsShowAll = false;

   const modeTag = STATE.allWorksOverdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";
   const grpTag = isScpTspMode
     ? "SCP - TSP Abstract (6 HOAs)"
     : (isCabsMode ? "Complete Details (CABS)" : (isConstMode ? "Mathakshethra Wise" : "Division Wise"));
   const titleEl = document.getElementById("p4-section-title");
   if (titleEl) {
     if (isScpTspMode) {
       titleEl.textContent = STATE.allWorksOverdueOnly
         ? "SCP - TSP Abstract - Overdue Works Only (Zone & Division Wise)"
         : "SCP - TSP Abstract - Zone & Division Wise Abstract (6 HOAs)";
     } else if (isCabsMode) {
       titleEl.textContent = STATE.allWorksOverdueOnly
         ? "Complete Details (CABS) - Overdue Works List"
         : "Complete Details (CABS) - All Works Detailed Abstract";
     } else if (isConstMode) {
       titleEl.textContent = STATE.allWorksOverdueOnly
         ? "Mathakshethra Wise Abstract - Overdue Works Abstract"
         : "Mathakshethra Wise Abstract - Zone, Division & Constituency Abstract";
     } else {
       titleEl.textContent = STATE.allWorksOverdueOnly
         ? "Division Wise Abstract - Overdue Works Abstract (Zone & Division Wise)"
         : "Division Wise Abstract - Zone & Division Wise Abstract";
     }
   }

   const fmtBadge = (arr) => (arr.length === 0 ? "ALL" : arr.length <= 2 ? arr.join(", ") : `${arr.length} Selected`);
   const badgeEl = document.getElementById("p4-scope-badge");
   if (badgeEl) {
     const hoaBadgeTxt = isScpTspMode ? "SCP & TSP (6 HOAs)" : fmtBadge(f.hoa);
     badgeEl.textContent = `${modeTag} | ${grpTag} | Division: ${fmtBadge(f.div)} | H.O.A.: ${hoaBadgeTxt} | S/F: ${fmtBadge(f.sf)} | Status: ${fmtBadge(f.status)}`;
   }

   const metaEl = document.getElementById("p4-meta-info");
   if (metaEl) {
     const constInfo = isConstMode ? ` &nbsp;|&nbsp; <b>Mathakshethras Shown:</b> ${activeConstsAll.size}` : "";
     metaEl.innerHTML = `<b>Mode:</b> ${modeTag} (${grpTag}) &nbsp;|&nbsp; <b>Total Matching Works:</b> ${effectiveRows.length.toLocaleString()} &nbsp;|&nbsp; <b>Divisions Shown:</b> ${activeDivs.length}${constInfo}`;
   }
      renderAllWorksTableOnly();
    }

    const AW_CONST_COL_IDX = 30;
    const AW_SCPTSP_TYPE_COL_IDX = 31;

    function getAwHeaderLabel(cIdx) {
      if (cIdx === AW_CONST_COL_IDX) return "ಮತಕ್ಷೇತ್ರ";
      if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return "ಬೋರ್‌ವೆಲ್/ ಚೆಕ್‌ಡ್ಯಾಂ/ಏತ ನೀರಾವರಿ";
      return AW_HEADERS[cIdx];
    }

    function getAwAllColIndices(isConstMode, isScpTspMode = false) {
      const cols = [];
      for (let i = 0; i < AW_HEADERS.length; i++) {
        cols.push(i);
        if (i === 1 && isConstMode) cols.push(AW_CONST_COL_IDX);
        if (i === 2 && isScpTspMode) cols.push(AW_SCPTSP_TYPE_COL_IDX);
      }
      return cols;
    }

    function getAwVisibleColIndices() {
      if (!Array.isArray(STATE.awHiddenCols)) STATE.awHiddenCols = [];
      const hiddenSet = new Set(STATE.awHiddenCols);
      const allCols = getAwAllColIndices(
        STATE.awAbstractBy === "constituency",
        STATE.awAbstractBy === "scptsp"
      );
      const vis = allCols.filter((cIdx) => !hiddenSet.has(cIdx));
      return vis.length ? vis : [0];
    }

    function getAwColWidth(cIdx) {
      if (cIdx === AW_CONST_COL_IDX) return 18;
      if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return 26;
      const widths = [7, 16, 24, 14, 16, 13, 15, 14, 16, 16, 17, 20, 16, 15, 16, 15, 18];
      return cIdx < widths.length ? widths[cIdx] : 8;
    }

    function isAwNum2Col(cIdx) {
      return [4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(cIdx);
    }

    function getAwThClass(cIdx) {
      if (cIdx === 1 || cIdx === AW_CONST_COL_IDX) return "aw-col-div";
      if (cIdx === 2) return "aw-col-hoa";
      if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return "aw-col-type";
      if (cIdx === 11) return "aw-col-grant";
      if (cIdx >= 17 && cIdx !== AW_CONST_COL_IDX && cIdx !== AW_SCPTSP_TYPE_COL_IDX) return "aw-col-stat";
      return "";
    }

    function getAwRowCssClass(rowType) {
      if (rowType === "zone-total") return "aw-zone-total-row";
      if (rowType === "div-total") return "aw-div-total-row";
      if (rowType === "scptsp-head") return "aw-scptsp-head-row";
      if (rowType === "scptsp-sub") return "aw-scptsp-sub-row";
      return "";
    }

    // Custom MMR Complete Abstract H.O.A. Display Order
 function getHoaSortRank(hoaName) {
   const norm = String(hoaName || "")
     .toUpperCase()
     .replace(/[-_]+/g, " ")
     .replace(/\s+/g, " ")
     .trim();
   const compact = norm.replace(/\s+/g, "");

   if (compact === "NT" || norm === "NEW TANKS") return 0;
   if (compact === "MOT") return 1;
   if (compact === "APB") return 2;
   if (compact === "LIS") return 3;
   if (compact === "FMP") return 4;
   if (compact === "PV" || norm.startsWith("PV ")) return 5;
   if (norm.startsWith("PMKSY")) return 6;
   if (compact === "KMERC") return 7;
   if (compact === "SCPBOREWELL") return 8;
   if (compact === "SCPCHECKDAM") return 9;
   if (compact === "SCPLIS") return 10;
   if (compact === "TSPBOREWELL") return 11;
   if (compact === "TSPCHECKDAM") return 12;
   if (compact === "TSPLIS") return 13;
   if (compact === "NMOT") return 14;
   if (compact === "NFMP") return 15;
   if (compact === "NLIS") return 16;
   return 999;
 }

 function compareHoaOrder(a, b) {
   const ra = getHoaSortRank(a);
   const rb = getHoaSortRank(b);
   if (ra !== rb) return ra - rb;
   return String(a || "").localeCompare(String(b || ""));
 }

 // Vertically merge consecutive "(Combined SCP)" / "(Combined TSP)" grant cells (col 11)
 // Automatically handles 3 rows, 2 rows, or 1 row (no merge needed for 1 row)
 function computeGrantMergeMap(tableRows) {
   const spans = new Array((tableRows || []).length).fill(1);
   const isNonData = (r) =>
  !r || r.rowType === "divider" || r.rowType === "zone-total" || r.rowType === "div-total" ||
  r.rowType === "scptsp-head" || r.rowType === "scptsp-sub";

   const getMergeKey = (r) => {
     if (isNonData(r)) return "";
     const grantTxt = String(getAwCellExcel(r, 11) ?? "").trim();
     const m = grantTxt.match(/\(Combined\s+(SCP|TSP)\)/i);
     if (!m) return "";
     const grpLabel = String(getAwCellExcel(r, 1) ?? "").trim();
     return `${grpLabel}||${m[1].toUpperCase()}||${grantTxt}`;
   };

   let i = 0;
   while (i < tableRows.length) {
     const key = getMergeKey(tableRows[i]);
     if (!key) { i++; continue; }
     let j = i + 1;
     while (j < tableRows.length && getMergeKey(tableRows[j]) === key) {
       j++;
     }
     const span = j - i;
     if (span > 1) {
       spans[i] = span;
       for (let k = i + 1; k < j; k++) spans[k] = 0;
     }
     i = j;
   }
   return spans;
 }

 function renderAwMergedCellHtml(row, cIdx, grantSpan) {
   if (cIdx === 11) {
     if (grantSpan === 0) return "";
     const td = getAwCellHtml(row, cIdx);
     if (grantSpan > 1) {
       return td.replace(
         /^<td\b/i,
         `<td rowspan="${grantSpan}" style="vertical-align:middle;background:#FFFFFF;"`
       );
     }
     return td;
   }
   return getAwCellHtml(row, cIdx);
 }
    function getAwCellHtml(row, cIdx) {
   if (row.rowType === "scptsp-head") {
     if (cIdx === 0) return `<td>${escapeHtml(row.slNo)}</td>`;
     if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.typeLabel || "")}</td>`;
     return `<td></td>`;
   }
   if (cIdx === AW_CONST_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.constLabel || "-")}</td>`;
   if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return `<td class="aw-wrap-td">${escapeHtml(row.typeLabel || "")}</td>`;
      const fmt2 = (v) => Number(v || 0).toFixed(2);
      switch (cIdx) {
        case 0: return `<td>${escapeHtml(row.slNo)}</td>`;
        case 1: return `<td class="aw-wrap-td">${escapeHtml(row.divLabel)}</td>`;
        case 2: return `<td class="aw-wrap-td">${escapeHtml(row.hoaLabel)}</td>`;
        case 3: return `<td>${row.cont_cnt}</td>`;
        case 4: return `<td>${fmt2(row.cont_est)}</td>`;
        case 5: return `<td>${row.new_cnt}</td>`;
        case 6: return `<td>${fmt2(row.new_est)}</td>`;
        case 7: return `<td>${row.tot_cnt}</td>`;
        case 8: return `<td>${fmt2(row.tot_est)}</td>`;
        case 9: return `<td>${fmt2(row.contract_amt)}</td>`;
        case 10: return `<td>${fmt2(row.revised_est)}</td>`;
        case 11: return `<td class="aw-wrap-td">${row.grantHtml}</td>`;
        case 12: return `<td>${fmt2(row.exp_mar26)}</td>`;
        case 13: return `<td>${fmt2(row.exp_2627)}</td>`;
        case 14: return `<td>${fmt2(row.total_exp)}</td>`;
        case 15: return `<td>${fmt2(row.pending_bill)}</td>`;
        case 16: return `<td>${fmt2(row.bal_to_complete)}</td>`;
        default: {
          const stKey = AW_STATUS_COLS[cIdx - 17];
          return `<td>${row.status[stKey] || 0}</td>`;
        }
      }
    }

    function getAwCellExcel(row, cIdx) {
   if (row.rowType === "scptsp-head") {
     if (cIdx === 0) return row.slNo;
     if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return row.typeLabel || "";
     return "";
   }
   if (cIdx === AW_CONST_COL_IDX) return row.constLabel || "-";
   if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return row.typeLabel || "";
      switch (cIdx) {
        case 0: return row.slNo;
        case 1: return row.divLabel;
        case 2: return row.hoaLabel;
        case 3: return row.cont_cnt;
        case 4: return row.cont_est;
        case 5: return row.new_cnt;
        case 6: return row.new_est;
        case 7: return row.tot_cnt;
        case 8: return row.tot_est;
        case 9: return row.contract_amt;
        case 10: return row.revised_est;
        case 11: return row.grantExcel;
        case 12: return row.exp_mar26;
        case 13: return row.exp_2627;
        case 14: return row.total_exp;
        case 15: return row.pending_bill;
        case 16: return row.bal_to_complete;
        default: {
          const stKey = AW_STATUS_COLS[cIdx - 17];
          return row.status[stKey] || 0;
        }
      }
    }

    // =========================================================================
    // PAGE 4: COMPLETE DETAILS (28-COLUMN CABS FORMAT) ENGINE
    // =========================================================================
    const AW_CABS_HEADERS = [
      "ಕ್ರ.ಸಂ",
      "ವಿಭಾಗ",
      "ಜಿಲ್ಲೆ",
      "ತಾಲ್ಲೂಕು",
      "ಮತಕ್ಷೇತ್ರ",
      "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ",
      "ಕಾಮಗಾರಿ ಹೆಸರು",
      "S /F",
      "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಅಚ್ಚುಕಟ್ಟು(ಸೃಷ್ಟಿಸಿದ/ ಸ್ಥಿರೀಕರಿಸಿದ) (ಹೆಕ್ಟೇರ್ ಗಳಲ್ಲಿ)",
      "ಅನುಮೋದಿತ ಸರ್ಕಾರದ ಆದೇಶ ಸಂಖ್ಯೆ",
      "ಸರ್ಕಾರದ ಆದೇಶ ದಿನಾಂಕ",
      "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ಸಂಖ್ಯೆ",
      "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ದಿನಾಂಕ",
      "ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸೇರಿದಂತೆ) (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು",
      "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಯೋಜನೆಗೆ ನಿಗಧಿಪಡಿಸಿದ ಕಾಲಾವಧಿ (ತಿಂಗಳು)",
      "ಕಾರ್ಯದೇಶ ನೀಡಿದ ದಿನಾಂಕ",
      "ಕಾಮಗಾರಿ ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ",
      "ಕಾಮಗಾರಿ ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ",
      "ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ",
      "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಒಟ್ಟಾರೆ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
      "Progress status (cp/cf/p)",
      "ಅನುಮೋದನೆಯಾದ ವರ್ಷ",
      "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು",
      "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು"
    ];

    const AW_CABS_NUM_COLS = new Set([8, 14, 16, 22, 23, 24, 25]);

    function cleanAwCabsCell(v) {
      const s = String(v ?? "").trim();
      if (!s || s === UNSPECIFIED_LABEL || s === UNASSIGNED_LABEL) return "-";
      return s;
    }

    function fmtAwCabsAmt(val) {
      const n = parseFloat(val);
      return isNaN(n) ? "-" : Number(n.toFixed(6));
    }

    function getAwCabsVisibleColIndices() {
      if (!Array.isArray(STATE.awCabsHiddenCols)) STATE.awCabsHiddenCols = [];
      const hiddenSet = new Set(STATE.awCabsHiddenCols);
      const vis = AW_CABS_HEADERS.map((_, i) => i).filter((i) => !hiddenSet.has(i));
      return vis.length ? vis : [0];
    }

    function getAwCabsColWidth(cIdx) {
      if (cIdx === 0 || cIdx === 7) return 7;
      if (cIdx === 6) return 46;
      if (cIdx === 15) return 24;
      if (cIdx === 9) return 22;
      if ([11, 13, 18, 19, 20, 21].includes(cIdx)) return 14;
      return 16;
    }

    function getAwCabsCellVal(r, idx, cIdx) {
      switch (cIdx) {
        case 0: return idx + 1;
        case 1: return cleanAwCabsCell(r.division_name);
        case 2: return cleanAwCabsCell(r.district_name);
        case 3: return cleanAwCabsCell(r.taluk_name);
        case 4: return cleanAwCabsCell(r.constituency_name);
        case 5: return cleanAwCabsCell(r.hoa);
        case 6: return cleanAwCabsCell(r.work_name);
        case 7: return r.is_new_work ? "F" : "S";
        case 8: return fmtAwCabsAmt(r.est_cost);
        case 9: return cleanAwCabsCell(r.achukattu);
        case 10: return cleanAwCabsCell(r.go_no);
        case 11: return cleanAwCabsCell(r.go_date_str || r.go_fy);
        case 12: return cleanAwCabsCell(r.ts_no);
        case 13: return cleanAwCabsCell(r.ts_date);
        case 14: return fmtAwCabsAmt(r.contract_amt);
        case 15: return cleanAwCabsCell(r.contractor_name);
        case 16: return fmtAwCabsAmt(r.revised_est);
        case 17: return cleanAwCabsCell(r.project_duration);
        case 18: return cleanAwCabsCell(r.wo_date_str || r.wo_fy || extractFinancialYear(r.start_date));
        case 19: return cleanAwCabsCell(r.start_date);
        case 20: return cleanAwCabsCell(r.target_date);
        case 21: return cleanAwCabsCell(r.actual_date);
        case 22: return fmtAwCabsAmt(r.exp_mar26);
        case 23: return fmtAwCabsAmt(r.total_exp);
        case 24: return fmtAwCabsAmt(r.pending_bill);
        case 25: return fmtAwCabsAmt(r.bal_to_complete);
        case 26: return cleanAwCabsCell(r.status_raw);
        case 27: return cleanAwCabsCell(r.approved_year || r.go_fy);
        case 28: return cleanAwCabsCell(r.so_name);
        case 29: return cleanAwCabsCell(r.aee_name);
        default: return "-";
      }
    }

    function getAwCabsCellHtml(r, idx, cIdx) {
      const val = getAwCabsCellVal(r, idx, cIdx);
      const disp = (typeof val === "number" && AW_CABS_NUM_COLS.has(cIdx)) ? val.toFixed(2) : String(val);
      if (cIdx === 6) {
        return `<td class="aw-wrap-td" style="text-align:left;min-width:250px;max-width:360px;">${escapeHtml(disp)}</td>`;
      }
      if (cIdx === 20 && r.is_overdue) {
        return `<td style="color:#DC2626;font-weight:800;">${escapeHtml(disp)}</td>`;
      }
      if (cIdx === 26) {
        return `<td><b>${escapeHtml(disp)}</b></td>`;
      }
      if ([1, 2, 3, 4, 5, 15, 28, 29].includes(cIdx)) {
        return `<td class="aw-wrap-td">${escapeHtml(disp)}</td>`;
      }
      return `<td>${escapeHtml(disp)}</td>`;
    }

    function renderAllWorksCabsTable() {
      const wrapEl = document.getElementById("p4-allworks-table-wrap");
      if (!wrapEl) return;

      const rows = STATE.currentAllWorksFilteredRows || [];
      if (!rows.length) {
        wrapEl.innerHTML = `<div class="filter-card" style="padding:12px;font-weight:700;">No matching works in the selected scope.</div>`;
        return;
      }

      if (!Array.isArray(STATE.awCabsHiddenCols)) STATE.awCabsHiddenCols = [];
      const visCols = getAwCabsVisibleColIndices();

      let hiddenBarHtml = "";
      if (STATE.awCabsHiddenCols.length > 0) {
        const sortedHidden = [...STATE.awCabsHiddenCols].sort((a, b) => a - b);
        const chipsHtml = sortedHidden
          .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-aw-cabs-show-col="${cIdx}" title="Click to show column">+ ${escapeHtml(AW_CABS_HEADERS[cIdx])}</button>`)
          .join("");
        hiddenBarHtml = `
          <div class="aw-hidden-bar">
            <span>Hidden Columns (${sortedHidden.length}):</span>
            ${chipsHtml}
            <button type="button" class="aw-show-all-btn" data-aw-cabs-show-all="1">Show All Columns</button>
          </div>
        `;
      }

      const limit = STATE.awCabsShowAll ? rows.length : Math.min(rows.length, 300);
      const slice = rows.slice(0, limit);

      const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
      const headerRowHtml = `<tr>${visCols.map((cIdx) => `
        <th class="${cIdx === 6 ? "aw-col-hoa" : ""}">
          <div class="aw-th-inner">
            <span>${escapeHtml(AW_CABS_HEADERS[cIdx])}</span>
            <button type="button" class="aw-col-hide-btn" data-aw-cabs-hide-col="${cIdx}" title="Hide this column">✕</button>
          </div>
        </th>
      `).join("")}</tr>`;
      const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;
      const tbodyHtml = slice.map((r, idx) => `<tr>${visCols.map((cIdx) => getAwCabsCellHtml(r, idx, cIdx)).join("")}</tr>`).join("");

      const showMoreHtml = rows.length > limit
        ? `<div style="text-align:center;padding:12px;"><button type="button" class="btn-primary" data-aw-cabs-show-more="1" style="width:auto;padding:8px 18px;">Show All ${rows.length.toLocaleString("en-IN")} Works (Currently showing ${limit})</button></div>`
        : "";

      wrapEl.innerHTML = `
        ${hiddenBarHtml}
        <div class="ce-table-wrapper" style="max-height:740px;">
          <table class="aw-abstract-table">
            <thead>
              ${unitRowHtml}
              ${headerRowHtml}
              ${colNumRowHtml}
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
          ${showMoreHtml}
        </div>
      `;

      if (!wrapEl.dataset.awCabsEventsBound) {
        wrapEl.dataset.awCabsEventsBound = "1";
        wrapEl.addEventListener("click", (e) => {
          const hideBtn = e.target.closest("[data-aw-cabs-hide-col]");
          if (hideBtn) {
            const cIdx = parseInt(hideBtn.getAttribute("data-aw-cabs-hide-col"), 10);
            if (getAwCabsVisibleColIndices().length <= 1) {
              alert("At least 1 column must remain visible.");
              return;
            }
            if (!STATE.awCabsHiddenCols.includes(cIdx)) {
              STATE.awCabsHiddenCols.push(cIdx);
              renderAllWorksCabsTable();
            }
            return;
          }

          const showBtn = e.target.closest("[data-aw-cabs-show-col]");
          if (showBtn) {
            const cIdx = parseInt(showBtn.getAttribute("data-aw-cabs-show-col"), 10);
            STATE.awCabsHiddenCols = STATE.awCabsHiddenCols.filter((x) => x !== cIdx);
            renderAllWorksCabsTable();
            return;
          }

          if (e.target.closest("[data-aw-cabs-show-all]")) {
            STATE.awCabsHiddenCols = [];
            renderAllWorksCabsTable();
            return;
          }

          if (e.target.closest("[data-aw-cabs-show-more]")) {
            STATE.awCabsShowAll = true;
            renderAllWorksCabsTable();
          }
        });
      }
    }

    async function exportAllWorksCabsExcel() {
      const rows = STATE.currentAllWorksFilteredRows || [];
      if (!rows.length) {
        alert("No rows available to export to Excel.");
        return;
      }
        try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
      const visCols = getAwCabsVisibleColIndices();
      const unitRow = new Array(visCols.length).fill("");
      unitRow[0] = "(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)";

      const aoa = [
        unitRow,
        visCols.map((cIdx) => AW_CABS_HEADERS[cIdx]),
        visCols.map((_, idx) => idx + 1)
      ];
      rows.forEach((r, idx) => {
        aoa.push(visCols.map((cIdx) => getAwCabsCellVal(r, idx, cIdx)));
      });

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      if (visCols.length > 1) {
        ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: visCols.length - 1 } }];
      }
      ws["!cols"] = visCols.map((cIdx) => ({ wch: getAwCabsColWidth(cIdx) }));
      ws["!rows"] = [{ hpt: 22 }, { hpt: 44 }, { hpt: 21 }];

      const thinBorder = {
        top: { style: "thin", color: { rgb: "475569" } },
        bottom: { style: "thin", color: { rgb: "475569" } },
        left: { style: "thin", color: { rgb: "475569" } },
        right: { style: "thin", color: { rgb: "475569" } }
      };

      const workColPos = visCols.indexOf(6);
      const range = XLSX.utils.decode_range(ws["!ref"]);
      for (let R = range.s.r; R <= range.e.r; R++) {
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[addr]) ws[addr] = { t: "s", v: "" };

          let fillRgb = R % 2 === 0 ? "F8FAFC" : "FFFFFF";
          let fontRgb = "000000";
          let isBold = false;
          let hAlign = (R >= 3 && C === workColPos) ? "left" : "center";

          if (R === 0) { fillRgb = "F8FAFC"; fontRgb = "DC2626"; isBold = true; hAlign = "right"; }
          else if (R === 1) { fillRgb = "CFE2F3"; isBold = true; }
          else if (R === 2) { fillRgb = "EAD1DC"; isBold = true; }

          ws[addr].s = {
            font: { name: "Calibri", sz: 10, bold: isBold, color: { rgb: fontRgb } },
            fill: { fgColor: { rgb: fillRgb } },
            border: thinBorder,
            alignment: { horizontal: hAlign, vertical: "center", wrapText: true }
          };

          if (R >= 3 && AW_CABS_NUM_COLS.has(visCols[C]) && typeof ws[addr].v === "number") {
            ws[addr].z = "0.00";
          }
        }
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Complete_Details_CABS");
      const filePrefix = STATE.allWorksOverdueOnly ? "Complete_Details_CABS_Overdue_Only" : "Complete_Details_CABS";
      XLSX.writeFile(wb, `${filePrefix}_${STATE.todayStr}.xlsx`);
    }

    function exportAllWorksCabsPdf() {
      const rows = STATE.currentAllWorksFilteredRows || [];
      if (!rows.length) {
        alert("No rows available to export to PDF.");
        return;
      }

      const visCols = getAwCabsVisibleColIndices();
      const titleText = document.getElementById("p4-section-title")?.textContent?.trim() || "Complete Details (CABS)";
      const scopeText = document.getElementById("p4-scope-badge")?.textContent?.trim() || "";
      const metaText = document.getElementById("p4-meta-info")?.textContent?.trim() || "";
      const modeBadge = STATE.allWorksOverdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";

      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const dateTag = STATE.todayStr || `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
      const timestamp = now.toLocaleString("en-IN", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
      });
      const filePrefix = STATE.allWorksOverdueOnly ? "Complete_Details_CABS_Overdue_Only" : "Complete_Details_CABS";
      const safeFileName = `${filePrefix}_${dateTag}`;

      const fontSize = visCols.length > 22 ? "5.0pt" : (visCols.length > 16 ? "6.2pt" : "7.4pt");
      const cellPad = visCols.length > 22 ? "2.0px 1.6px" : (visCols.length > 16 ? "3.2px 2.8px" : "4.2px 3.8px");

      const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
      const headerRowHtml = `<tr>${visCols.map((cIdx) => `<th>${escapeHtml(AW_CABS_HEADERS[cIdx])}</th>`).join("")}</tr>`;
      const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;
      const tbodyHtml = rows.map((r, idx) => `<tr>${visCols.map((cIdx) => {
        const val = getAwCabsCellVal(r, idx, cIdx);
        const disp = (typeof val === "number" && AW_CABS_NUM_COLS.has(cIdx)) ? val.toFixed(2) : String(val);
        if (cIdx === 6) return `<td class="aw-work-td">${escapeHtml(disp)}</td>`;
        return `<td class="${[1, 2, 3, 4, 5, 15, 28, 29].includes(cIdx) ? "aw-wrap-td" : ""}">${escapeHtml(disp)}</td>`;
      }).join("")}</tr>`).join("");

      const printDocHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${safeFileName}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
  <style>
    @page { size: A4 landscape; margin: 5mm; }
    * { box-sizing: border-box; font-weight: 400 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif; color: #0F172A; background: #FFFFFF; }
    .pdf-banner { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: linear-gradient(90deg, #1E3A8A 0%, #1D4ED8 100%); color: #FFFFFF; padding: 8px 12px; border-radius: 5px 5px 0 0; }
    .pdf-banner-title { font-size: 11pt; line-height: 1.25; }
    .pdf-banner-meta { text-align: right; font-size: 7.4pt; line-height: 1.35; white-space: nowrap; }
    .pdf-tab-badge { display: inline-block; background: #DC2626; color: #FFFFFF; padding: 1.5px 8px; border-radius: 999px; font-size: 7pt; margin-bottom: 2px; }
    .pdf-summary { background: #F8FAFC; border: 1px solid #94A3B8; border-top: none; padding: 5px 10px; margin-bottom: 6px; font-size: 7.2pt; line-height: 1.4; color: #1E293B; }
    table.aw-pdf-table { width: 100%; border-collapse: collapse; font-size: ${fontSize}; color: #000000; }
    table.aw-pdf-table thead { display: table-header-group; }
    table.aw-pdf-table tr { break-inside: avoid; page-break-inside: avoid; }
    table.aw-pdf-table thead th { background: #CFE2F3; color: #000000; text-align: center; vertical-align: middle; padding: ${cellPad}; border: 0.8px solid #475569; line-height: 1.2; white-space: normal; }
    table.aw-pdf-table thead tr.aw-unit-row th { background: #F8FAFC; color: #DC2626; text-align: right; font-size: 7.4pt; padding: 3px 6px; }
    table.aw-pdf-table thead tr.aw-colnum-row th { background: #EAD1DC; color: #000000; padding: 2.5px 2px; }
    table.aw-pdf-table td { padding: ${cellPad}; border: 0.8px solid #64748B; text-align: center; vertical-align: middle; line-height: 1.25; white-space: nowrap; }
    table.aw-pdf-table td.aw-wrap-td { white-space: normal; }
    table.aw-pdf-table td.aw-work-td { text-align: left; white-space: normal; min-width: 110px; }
    table.aw-pdf-table tbody tr:nth-child(even) td { background: #F8FAFC; }
  </style>
</head>
<body>
  <div class="pdf-banner">
    <div class="pdf-banner-title">${escapeHtml(titleText)}</div>
    <div class="pdf-banner-meta">
      <div class="pdf-tab-badge">${escapeHtml(modeBadge)}</div>
      <div>Generated: ${escapeHtml(timestamp)}</div>
    </div>
  </div>
  <div class="pdf-summary">
    <div>${escapeHtml(metaText)}</div>
    <div>${escapeHtml(scopeText)}</div>
  </div>
  <table class="aw-pdf-table">
    <thead>
      ${unitRowHtml}
      ${headerRowHtml}
      ${colNumRowHtml}
    </thead>
    <tbody>${tbodyHtml}</tbody>
  </table>
</body>
</html>`;

      miPrintHtmlAsPdf(printDocHtml, safeFileName, "aw-pdf-print-frame");
    }
    function renderAllWorksTableOnly() {
      if (STATE.awAbstractBy === "cabs") { renderAllWorksCabsTable(); return; }
      const wrapEl = document.getElementById("p4-allworks-table-wrap");
      if (!wrapEl) return;

      const tableRows = STATE.currentAllWorksTableData || [];
      if (!tableRows.length) {
        wrapEl.innerHTML = `<div class="filter-card" style="padding:12px;font-weight:700;">No matching works in the selected scope.</div>`;
        return;
      }

      if (!Array.isArray(STATE.awHiddenCols)) STATE.awHiddenCols = [];
      const allActiveCols = getAwAllColIndices(
     STATE.awAbstractBy === "constituency",
     STATE.awAbstractBy === "scptsp"
   );
      const activeSet = new Set(allActiveCols);
      const visCols = getAwVisibleColIndices();

      let hiddenBarHtml = "";
      const visibleHidden = STATE.awHiddenCols.filter((c) => activeSet.has(c));
      if (visibleHidden.length > 0) {
        const sortedHidden = [...visibleHidden].sort((a, b) => allActiveCols.indexOf(a) - allActiveCols.indexOf(b));
        const chipsHtml = sortedHidden
          .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-aw-show-col="${cIdx}" title="Click to show column">+ ${escapeHtml(getAwHeaderLabel(cIdx))}</button>`)
          .join("");
        hiddenBarHtml = `
          <div class="aw-hidden-bar">
            <span>Hidden Columns (${sortedHidden.length}):</span>
            ${chipsHtml}
            <button type="button" class="aw-show-all-btn" data-aw-show-all="1">Show All Columns</button>
          </div>
        `;
      }

      const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
      const headerRowHtml = `<tr>${visCols.map((cIdx) => `
        <th class="${getAwThClass(cIdx)}">
          <div class="aw-th-inner">
            <span>${escapeHtml(getAwHeaderLabel(cIdx))}</span>
            <button type="button" class="aw-col-hide-btn" data-aw-hide-col="${cIdx}" title="Hide this column">✕</button>
          </div>
        </th>
      `).join("")}</tr>`;
      const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;

      const grantSpans = computeGrantMergeMap(tableRows);
   const tbodyHtml = tableRows.map((row, rowIdx) => {
     if (row.rowType === "divider") {
       return `<tr class="aw-section-divider"><td colspan="${visCols.length}">${escapeHtml(row.label)}</td></tr>`;
     }
     const trCls = getAwRowCssClass(row.rowType);
     const cellsHtml = visCols.map((cIdx) => renderAwMergedCellHtml(row, cIdx, grantSpans[rowIdx])).join("");
     return `<tr class="${trCls}">${cellsHtml}</tr>`;
   }).join("");

      wrapEl.innerHTML = `
        ${hiddenBarHtml}
        <div class="ce-table-wrapper" style="max-height:680px;">
          <table class="aw-abstract-table">
            <thead>
              ${unitRowHtml}
              ${headerRowHtml}
              ${colNumRowHtml}
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
        </div>
      `;

      if (!wrapEl.dataset.awColEventsBound) {
        wrapEl.dataset.awColEventsBound = "1";
        wrapEl.addEventListener("click", (e) => {
          const hideBtn = e.target.closest("[data-aw-hide-col]");
          if (hideBtn) {
            const cIdx = parseInt(hideBtn.getAttribute("data-aw-hide-col"), 10);
            const curVis = getAwVisibleColIndices();
            if (curVis.length <= 1) {
              alert("At least 1 column must remain visible.");
              return;
            }
            if (!STATE.awHiddenCols.includes(cIdx)) {
              STATE.awHiddenCols.push(cIdx);
              renderAllWorksTableOnly();
            }
            return;
          }

          const showBtn = e.target.closest("[data-aw-show-col]");
          if (showBtn) {
            const cIdx = parseInt(showBtn.getAttribute("data-aw-show-col"), 10);
            STATE.awHiddenCols = STATE.awHiddenCols.filter((x) => x !== cIdx);
            renderAllWorksTableOnly();
            return;
          }

          if (e.target.closest("[data-aw-show-all]")) {
            STATE.awHiddenCols = [];
            renderAllWorksTableOnly();
          }
        });
      }
    }

    async function exportAllWorksFormattedExcel() {
      if (STATE.awAbstractBy === "cabs") { exportAllWorksCabsExcel(); return; }
      const rows = STATE.currentAllWorksTableData;
      if (!rows || !rows.length) return;
      try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
      const visCols = getAwVisibleColIndices();
      const unitRow = new Array(visCols.length).fill("");
      unitRow[0] = "(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)";

      const aoa = [
        unitRow,
        visCols.map((cIdx) => getAwHeaderLabel(cIdx)),
        visCols.map((_, idx) => idx + 1)
      ];
      const rowMeta = ["unit", "header", "colnum"];
      const merges = [];

      if (visCols.length > 1) {
        merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: visCols.length - 1 } });
      }

      const grantMergePos = visCols.indexOf(11);
   const grantSpans = grantMergePos !== -1 ? computeGrantMergeMap(rows) : [];

   rows.forEach((row, rowIdx) => {
     if (row.rowType === "divider") {
       const divArr = new Array(visCols.length).fill("");
       divArr[0] = row.label;
       const rIdx = aoa.length;
       aoa.push(divArr);
       rowMeta.push("divider");
       if (visCols.length > 1) {
         merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: visCols.length - 1 } });
       }
       return;
     }
     const rIdx = aoa.length;
     const gSpan = grantMergePos !== -1 ? (grantSpans[rowIdx] ?? 1) : 1;
     aoa.push(visCols.map((cIdx) => (cIdx === 11 && gSpan === 0 ? "" : getAwCellExcel(row, cIdx))));
     rowMeta.push(row.rowType);
     if (grantMergePos !== -1 && gSpan > 1) {
       merges.push({ s: { r: rIdx, c: grantMergePos }, e: { r: rIdx + gSpan - 1, c: grantMergePos } });
     }
   });

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      if (merges.length) ws["!merges"] = merges;
      ws["!cols"] = visCols.map((cIdx) => ({ wch: getAwColWidth(cIdx) }));

      const grantPos = visCols.indexOf(11);
      ws["!rows"] = rowMeta.map((type, idx) => {
        if (type === "unit") return { hpt: 22 };
        if (type === "header") return { hpt: 46 };
        if (type === "colnum") return { hpt: 21 };
        if (type === "zone-total" || type === "div-total") return { hpt: 26 };
        if (type === "scptsp-sub" || type === "scptsp-head") return { hpt: 24 };
        if (type === "divider") return { hpt: 24 };
        const grantVal = grantPos !== -1 ? String(aoa[idx][grantPos] || "") : "";
        return { hpt: grantVal.includes("\n") ? 32 : 22 };
      });

      const thinBorder = {
        top: { style: "thin", color: { rgb: "475569" } },
        bottom: { style: "thin", color: { rgb: "475569" } },
        left: { style: "thin", color: { rgb: "475569" } },
        right: { style: "thin", color: { rgb: "475569" } }
      };

      const range = XLSX.utils.decode_range(ws["!ref"]);
      for (let R = range.s.r; R <= range.e.r; R++) {
        const mType = rowMeta[R];
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[addr]) ws[addr] = { t: "s", v: "" };

          let fillRgb = "FFFFFF", fontRgb = "000000", isBold = false, hAlign = "center";
          if (mType === "unit") { fillRgb = "F8FAFC"; fontRgb = "DC2626"; isBold = true; hAlign = "right"; }
          else if (mType === "header") { fillRgb = "CFE2F3"; isBold = true; }
          else if (mType === "colnum") { fillRgb = "EAD1DC"; isBold = true; }
          else if (mType === "zone-total") { fillRgb = "FCE4D6"; isBold = true; }
          else if (mType === "div-total") { fillRgb = "FFF2CC"; isBold = true; }
          else if (mType === "scptsp-head") { fillRgb = "FFFFFF"; isBold = true; }
          else if (mType === "scptsp-sub") { fillRgb = "F1F5F9"; isBold = true; }
          else if (mType === "divider") { fillRgb = "E2E8F0"; isBold = true; hAlign = "left"; }

          ws[addr].s = {
            font: { name: "Calibri", sz: 10, bold: isBold, color: { rgb: fontRgb } },
            fill: { fgColor: { rgb: fillRgb } },
            border: thinBorder,
            alignment: { horizontal: hAlign, vertical: "center", wrapText: true }
          };

          if (
            !["unit", "header", "colnum", "divider", "scptsp-head"].includes(mType) &&
            isAwNum2Col(visCols[C]) &&
            typeof ws[addr].v === "number"
          ) {
            ws[addr].z = "0.00";
          }
        }
      }

      const wb = XLSX.utils.book_new();
   const isConstMode = STATE.awAbstractBy === "constituency";
   const isScpTspMode = STATE.awAbstractBy === "scptsp";
   const sheetTabName = isScpTspMode
     ? "SCP_TSP_Abstract"
     : (isConstMode ? "Mathakshethra_Abstract" : (STATE.allWorksOverdueOnly ? "Overdue_Works_Report" : "All_Works_Report"));
   XLSX.utils.book_append_sheet(wb, ws, sheetTabName);
   const basePrefix = isScpTspMode
     ? "SCP_TSP_Abstract"
     : (isConstMode ? "Mathakshethra_Wise_Abstract" : "Division_Wise_Abstract");
      const filePrefix = STATE.allWorksOverdueOnly ? `${basePrefix}_Overdue_Only` : basePrefix;
      XLSX.writeFile(wb, `${filePrefix}_${STATE.todayStr}.xlsx`);
    }

    function exportAllWorksFormattedPdf() {
      if (STATE.awAbstractBy === "cabs") { exportAllWorksCabsPdf(); return; }
      const rows = STATE.currentAllWorksTableData;
      if (!rows || !rows.length) {
        alert("No rows available to export to PDF.");
        return;
      }

      const visCols = getAwVisibleColIndices();
      const titleText = document.getElementById("p4-section-title")?.textContent?.trim() || "All Works Report";
      const scopeText = document.getElementById("p4-scope-badge")?.textContent?.trim() || "";
      const metaText = document.getElementById("p4-meta-info")?.textContent?.trim() || "";
      const modeBadge = STATE.allWorksOverdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";

      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const dateTag = STATE.todayStr || `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
      const timestamp = now.toLocaleString("en-IN", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
      });
      const isConstMode = STATE.awAbstractBy === "constituency";
   const isScpTspMode = STATE.awAbstractBy === "scptsp";
   const basePrefix = isScpTspMode
     ? "SCP_TSP_Abstract"
     : (isConstMode ? "Mathakshethra_Wise_Abstract" : "Division_Wise_Abstract");
      const filePrefix = STATE.allWorksOverdueOnly ? `${basePrefix}_Overdue_Only` : basePrefix;
      const safeFileName = `${filePrefix}_${dateTag}`;

      const fontSize = visCols.length > 22 ? "5.4pt" : (visCols.length > 16 ? "6.6pt" : "7.6pt");
      const cellPad = visCols.length > 22 ? "2.3px 1.8px" : (visCols.length > 16 ? "3.5px 3px" : "4.5px 4px");

      const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
      const headerRowHtml = `<tr>${visCols.map((cIdx) => `<th>${escapeHtml(getAwHeaderLabel(cIdx))}</th>`).join("")}</tr>`;
      const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;

      const grantSpans = computeGrantMergeMap(rows);
   const tbodyHtml = rows.map((row, rowIdx) => {
     if (row.rowType === "divider") {
       return `<tr class="aw-section-divider"><td colspan="${visCols.length}">${escapeHtml(row.label)}</td></tr>`;
     }
     const trCls = getAwRowCssClass(row.rowType);
     const cellsHtml = visCols.map((cIdx) => renderAwMergedCellHtml(row, cIdx, grantSpans[rowIdx])).join("");
     return `<tr class="${trCls}">${cellsHtml}</tr>`;
   }).join("");

      const printDocHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${safeFileName}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
  <style>
    @page { size: A4 landscape; margin: 6mm; }
    * { box-sizing: border-box; font-weight: 400 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif; color: #0F172A; background: #FFFFFF; }
    .pdf-banner { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: linear-gradient(90deg, #1E3A8A 0%, #1D4ED8 100%); color: #FFFFFF; padding: 8px 12px; border-radius: 5px 5px 0 0; }
    .pdf-banner-title { font-size: 11.5pt; line-height: 1.25; }
    .pdf-banner-meta { text-align: right; font-size: 7.5pt; line-height: 1.35; white-space: nowrap; }
    .pdf-tab-badge { display: inline-block; background: #DC2626; color: #FFFFFF; padding: 1.5px 8px; border-radius: 999px; font-size: 7.2pt; margin-bottom: 2px; }
    .pdf-summary { background: #F8FAFC; border: 1px solid #94A3B8; border-top: none; padding: 5px 10px; margin-bottom: 6px; font-size: 7.4pt; line-height: 1.4; color: #1E293B; }
    table.aw-pdf-table { width: 100%; border-collapse: collapse; font-size: ${fontSize}; color: #000000; }
    table.aw-pdf-table thead { display: table-header-group; }
    table.aw-pdf-table tr { break-inside: avoid; page-break-inside: avoid; }
    table.aw-pdf-table thead th { background: #CFE2F3; color: #000000; text-align: center; vertical-align: middle; padding: ${cellPad}; border: 0.8px solid #475569; line-height: 1.2; white-space: normal; }
    table.aw-pdf-table thead tr.aw-unit-row th { background: #F8FAFC; color: #DC2626; text-align: right; font-size: 7.5pt; padding: 3px 6px; }
    table.aw-pdf-table thead tr.aw-colnum-row th { background: #EAD1DC; color: #000000; padding: 2.5px 2px; }
    table.aw-pdf-table td { padding: ${cellPad}; border: 0.8px solid #64748B; text-align: center; vertical-align: middle; line-height: 1.25; white-space: nowrap; }
    table.aw-pdf-table td.aw-wrap-td { white-space: normal; }
    table.aw-pdf-table tr.aw-zone-total-row td { background: #FCE4D6; }
    table.aw-pdf-table tr.aw-div-total-row td { background: #FFF2CC; }
    table.aw-pdf-table tr.aw-scptsp-head-row td { background: #FFFFFF; font-weight: 700 !important; }
    table.aw-pdf-table tr.aw-scptsp-sub-row td { background: #F1F5F9; font-weight: 700 !important; border-top: 1px solid #475569; border-bottom: 1px solid #475569; }
    table.aw-pdf-table tr.aw-section-divider td { background: #E2E8F0; text-align: left; padding-left: 8px; }
  </style>
</head>
<body>
  <div class="pdf-banner">
    <div class="pdf-banner-title">${escapeHtml(titleText)}</div>
    <div class="pdf-banner-meta">
      <div class="pdf-tab-badge">${escapeHtml(modeBadge)}</div>
      <div>Generated: ${escapeHtml(timestamp)}</div>
    </div>
  </div>
  <div class="pdf-summary">
    <div>${escapeHtml(metaText)}</div>
    <div>${escapeHtml(scopeText)}</div>
  </div>
  <table class="aw-pdf-table">
    <thead>
      ${unitRowHtml}
      ${headerRowHtml}
      ${colNumRowHtml}
    </thead>
    <tbody>${tbodyHtml}</tbody>
  </table>
</body>
</html>`;

      miPrintHtmlAsPdf(printDocHtml, safeFileName, "aw-pdf-print-frame");
    }
    function renderActivePage() {
      document.getElementById("status-source-pill").textContent = STATE.sourceLabel;
      document.getElementById("status-time-label").textContent = STATE.lastSynced;
      updateChronicHeaderCount();

      const dashSec = document.getElementById("page-dashboard");
      const anSec = document.getElementById("page-analytics");
      const absSec = document.getElementById("page-abstract");
      const awSec = document.getElementById("page-allworks");
      const scpSec = document.getElementById("page-scptsp-weekly");
      const etsSec = document.getElementById("page-ets");
      const titleEl = document.getElementById("page-main-title");
      const switchBtn = document.getElementById("page-switch-btn");
      const absBtn = document.getElementById("abstract-switch-btn");
      const awBtn = document.getElementById("allworks-switch-btn");
      const scpBtn = document.getElementById("scptsp-switch-btn");
      const etsBtn = document.getElementById("ets-switch-btn");

      if (dashSec) dashSec.style.display = "none";
      if (anSec) anSec.style.display = "none";
      if (absSec) absSec.style.display = "none";
      if (awSec) awSec.style.display = "none";
      if (scpSec) scpSec.style.display = "none";
      if (etsSec) etsSec.style.display = "none";
      const globalFilterBar = document.getElementById("f-div")?.closest(".filter-grid-5");
      if (globalFilterBar) {
        globalFilterBar.style.display = (STATE.activePage === "analytics" || STATE.activePage === "allworks" || STATE.activePage === "scptsp" || STATE.activePage === "abstract" || STATE.activePage === "ets") ? "none" : "";
      }

      // Progress Report page: no blue scroll ruler (native thin scrollbar instead)
      {
        const rootEl = document.documentElement;
        const hadNoHud = rootEl.classList.contains("mi-no-hud");
        const wantNoHud = STATE.activePage === "allworks" || STATE.activePage === "abstract";
        document.body.classList.toggle("mi-compare-readonly", STATE.activePage === "abstract");
        rootEl.classList.toggle("mi-no-hud", wantNoHud);
        if (hadNoHud && !wantNoHud && typeof window.__miHudResync === "function") {
          requestAnimationFrame(() => window.__miHudResync());
        }
      }

      if (STATE.activePage === "dashboard") {
        if (dashSec) dashSec.style.display = "block";
        if (titleEl) titleEl.textContent = "Overdue Works Dashboard";
        if (switchBtn) switchBtn.textContent = "OD Wise Ranks";
        if (absBtn) absBtn.textContent = "Progress Compare";
        if (awBtn) awBtn.textContent = "2026-27 Progress Report";
        if (scpBtn) scpBtn.textContent = "SCP TSP Prog. & Tgt.";
        if (etsBtn) etsBtn.textContent = "ETS Report";
        renderDashboardPage();
      } else if (STATE.activePage === "analytics") {
        if (anSec) anSec.style.display = "block";
        if (titleEl) titleEl.textContent = "Overdue Wise Ranks";
        if (switchBtn) switchBtn.textContent = "← Main Dashboard";
        if (absBtn) absBtn.textContent = "Progress Compare";
        if (awBtn) awBtn.textContent = "2026-27 Progress Report";
        if (scpBtn) scpBtn.textContent = "SCP TSP Prog. & Tgt.";
        if (etsBtn) etsBtn.textContent = "ETS Report";
        renderAnalyticsPage();
      } else if (STATE.activePage === "abstract") {
        if (absSec) absSec.style.display = "block";
        if (titleEl) titleEl.textContent = "Progress Delta (Aug 12 - Live)";
        if (switchBtn) switchBtn.textContent = "OD Wise Ranks";
        if (absBtn) absBtn.textContent = "← Main Dashboard";
        if (awBtn) awBtn.textContent = "2026-27 Progress Report";
        if (scpBtn) scpBtn.textContent = "SCP TSP Prog. & Tgt.";
        if (etsBtn) etsBtn.textContent = "ETS Report";
        renderAbstractPage();
      } else if (STATE.activePage === "allworks") {
        if (awSec) awSec.style.display = "block";
        if (titleEl) titleEl.textContent = "2026-27 Progress Report";
        if (switchBtn) switchBtn.textContent = "OD Wise Ranks";
        if (absBtn) absBtn.textContent = "Progress Compare";
        if (awBtn) awBtn.textContent = "← Main Dashboard";
        if (scpBtn) scpBtn.textContent = "SCP TSP Prog. & Tgt.";
        if (etsBtn) etsBtn.textContent = "ETS Report";
        renderAllWorksPage();
      } else if (STATE.activePage === "scptsp") {
        if (scpSec) scpSec.style.display = "block";
        if (titleEl) titleEl.textContent = "SCP & TSP Weekly Report";
        if (switchBtn) switchBtn.textContent = "OD Wise Ranks";
        if (absBtn) absBtn.textContent = "Progress Compare";
        if (awBtn) awBtn.textContent = "2026-27 Progress Report";
        if (scpBtn) scpBtn.textContent = "← Main Dashboard";
        if (etsBtn) etsBtn.textContent = "ETS Report";
        if (typeof renderScpTspWeeklySection === "function") window.__miScpPending = renderScpTspWeeklySection();
      } else if (STATE.activePage === "ets") {
        if (etsSec) etsSec.style.display = "block";
        if (titleEl) titleEl.textContent = "ETS Report";
        if (switchBtn) switchBtn.textContent = "OD Wise Ranks";
        if (absBtn) absBtn.textContent = "Progress Compare";
        if (awBtn) awBtn.textContent = "2026-27 Progress Report";
        if (scpBtn) scpBtn.textContent = "SCP TSP Prog. & Tgt.";
        if (etsBtn) etsBtn.textContent = "← Main Dashboard";
        if (typeof window.renderEtsReportPage === "function") window.renderEtsReportPage();
      }
    }

    // =========================================================================
    // 9. CHRONIC OVERDUE MODAL & GLOBAL EVENT LISTENERS
    // =========================================================================
    const AGE_BUCKET_META = {
      u6m:    { label: "Under 6 Months Overdue",    fileTag: "Under_6_Months" },
      "6m1y": { label: "6 Months – 1 Year Overdue", fileTag: "6_Months_to_1_Year" },
      "1to2": { label: "1 – 2 Years Overdue",       fileTag: "1_to_2_Years" },
      "2to3": { label: "2 – 3 Years Overdue",       fileTag: "2_to_3_Years" },
      "3to4": { label: "3 – 4 Years Overdue",       fileTag: "3_to_4_Years" },
      "4plus":{ label: "4+ Years Overdue",          fileTag: "4_Plus_Years" },
      "2plus":{ label: "2+ Years Chronic Overdue",  fileTag: "Chronic_2_Plus_Years" }
    };

    function getChronicFilteredSets(scopeRows) {
      const viewChoice = document.querySelector('input[name="p1-view"]:checked')?.value || "Assistant Engineer";
      const includeUnassigned = document.getElementById("chk-unassigned")?.checked ?? true;
      const groupKey = viewChoice === "Assistant Engineer" ? "so_name" : "aee_name";
      const validRows = (scopeRows || []).filter((r) => {
        if (!r[groupKey]) return false;
        if (!includeUnassigned && r[groupKey] === UNASSIGNED_LABEL) return false;
        return true;
      });
      const odRows = validRows.filter((r) => r.is_overdue);
      const u6m = odRows.filter((r) => r.tree_bucket === "Under 6 Months");
      const m6y1 = odRows.filter((r) => r.tree_bucket === "6 Months to 1 Year");
      const y1to2 = odRows.filter((r) => r.tree_bucket === "1 - 2 Years");
      const y2to3 = odRows.filter((r) => r.tree_bucket === "2 - 3 Years");
      const y3to4 = odRows.filter((r) => r.tree_bucket === "3 - 4 Years");
      const y4plus = odRows.filter((r) => r.tree_bucket === "4+ Years");
      const y2plus = odRows.filter((r) =>
        r.tree_bucket === "2 - 3 Years" || r.tree_bucket === "3 - 4 Years" || r.tree_bucket === "4+ Years"
      );
      return {
        u6m,
        "6m1y": m6y1,
        "1to2": y1to2,
        "2to3": y2to3,
        "3to4": y3to4,
        "4plus": y4plus,
        "2plus": y2plus
      };
    }

    function updateChronicHeaderCount() {
      const badgeEl = document.getElementById("hdr-chronic-badge");
      if (!badgeEl) return;
      const sets = getChronicFilteredSets(getFilteredScopeRows());
      badgeEl.textContent = (sets["2plus"] || []).length.toLocaleString();
    }

    function openOverdueBucketModal(bucketKey) {
      const key = AGE_BUCKET_META[bucketKey] ? bucketKey : "2plus";
      STATE.activeChronicYr = key;
      document.querySelectorAll(".chronic-yr-btn").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-yr") === key);
      });
      renderChronicModalContent();
      document.getElementById("chronic-modal-backdrop")?.classList.add("open");
    }

    function renderChronicModalContent() {
      const scopeRows = getFilteredScopeRows();
      const sets = getChronicFilteredSets(scopeRows);

      Object.keys(AGE_BUCKET_META).forEach((k) => {
        const el = document.getElementById(`cnt-yr-${k}`);
        if (el) el.textContent = (sets[k] || []).length.toLocaleString();
      });

      const activeKey = AGE_BUCKET_META[STATE.activeChronicYr] ? STATE.activeChronicYr : "2plus";
      STATE.activeChronicYr = activeKey;
      const metaInfo = AGE_BUCKET_META[activeKey];

      const scopeBadge = document.getElementById("chronic-modal-scope-badge");
      if (scopeBadge) scopeBadge.textContent = getFilterScopeLabel();

      const headingEl = document.getElementById("chronic-modal-heading-text");
      if (headingEl) headingEl.textContent = `Overdue Works Dossier — ${metaInfo.label}`;

      const activeRows = sets[activeKey] || [];
      const cols = [
        "Sl. No.", "Work Name", "Division", "Sub-division",
        "Assistant Engineer", "Assistant Executive Engineer",
        "Technical Assistant", "Account Superintendent", "Executive Engineer",
        "Start Date", "Target Date", "Overdue By", "H.O.A."
      ];

      const cleanCell = (v) => ([UNSPECIFIED_LABEL, UNASSIGNED_LABEL, ""].includes(v) ? "-" : v);

      const formattedRows = activeRows.map((r, i) => ({
        "Sl. No.": i + 1,
        "Work Name": r.work_name || "-",
        "Division": r.division_name || "-",
        "Sub-division": cleanCell(r.subdivision_name),
        "Assistant Engineer": cleanCell(r.so_name),
        "Assistant Executive Engineer": cleanCell(r.aee_name),
        "Technical Assistant": cleanCell(r.ta_name),
        "Account Superintendent": cleanCell(r.as_name),
        "Executive Engineer": cleanCell(r.ee_name),
        "Start Date": r.start_date || "-",
        "Target Date": r.target_date || "-",
        "Overdue By": r.overdue_by || "-",
        "H.O.A.": r.hoa || "-"
      }));

      STATE.currentChronicExportRows = formattedRows;
      const hoas = Array.from(new Set(formattedRows.map((r) => r["H.O.A."]))).join(", ");
      const metaEl = document.getElementById("chronic-modal-meta");
      if (metaEl) {
        metaEl.innerHTML = `<b>Selected Category:</b> ${escapeHtml(metaInfo.label)} &nbsp;|&nbsp; <b>Total Matching Works:</b> ${formattedRows.length.toLocaleString()} &nbsp;|&nbsp; <b>Account Heads (H.O.A.):</b> ${escapeHtml(hoas || "-")}`;
      }

      const wrapEl = document.getElementById("chronic-modal-table-wrap");
      if (wrapEl) {
        const tableHtml = buildHtmlTable(cols, formattedRows, 9999);
        wrapEl.innerHTML = tableHtml.replace('style="max-height:9999px;"', 'style="flex:1;max-height:100%;margin-bottom:0;"');
      }
    }

    document.getElementById("sidebar-toggle-btn")?.addEventListener("click", () => {
      document.getElementById("app-sidebar")?.classList.toggle("collapsed");
      setTimeout(() => window.dispatchEvent(new Event("resize")), 260);
    });
     (function initMobileDrawerAndViewToggle() {
      const sidebar = document.getElementById("app-sidebar");
      const toggleBtn = document.getElementById("sidebar-toggle-btn");
      if (!sidebar || !toggleBtn) return;

      let backdrop = document.getElementById("mobile-sidebar-backdrop");
      if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "mobile-sidebar-backdrop";
        document.body.appendChild(backdrop);
      }

      const syncBackdrop = () => {
        const isOpen = !sidebar.classList.contains("collapsed");
        backdrop.classList.toggle("open", isOpen && document.documentElement.classList.contains("is-mobile-phone"));
      };

      toggleBtn.addEventListener("click", () => setTimeout(syncBackdrop, 20));
      backdrop.addEventListener("click", () => {
        sidebar.classList.add("collapsed");
        syncBackdrop();
      });

      // 1-tap Mobile Portrait <-> Desktop Layout switch inside the sidebar (phone users only)
      if (window.__MI_IS_PHONE_HW && !document.getElementById("mi-mobile-mode-switch-btn")) {
        const isMobileActive = document.documentElement.classList.contains("is-mobile-phone");
        const modeBtn = document.createElement("button");
        modeBtn.type = "button";
        modeBtn.id = "mi-mobile-mode-switch-btn";
        modeBtn.className = "btn-primary";
        modeBtn.style.cssText = "background:#0F172A;border-color:#334155;font-size:0.78rem;padding:0.46rem 0.7rem;";
        modeBtn.textContent = isMobileActive ? "Switch to Desktop Layout" : "Switch to Mobile Portrait Layout";
        modeBtn.addEventListener("click", () => {
          try {
            if (isMobileActive) sessionStorage.setItem("mi_force_desktop", "1");
            else sessionStorage.removeItem("mi_force_desktop");
          } catch (_) {}
          location.reload();
        });
        const firstTitle = sidebar.querySelector(".sidebar-title");
        if (firstTitle && firstTitle.nextSibling) {
          sidebar.insertBefore(modeBtn, firstTitle.nextSibling);
        } else {
          sidebar.prepend(modeBtn);
        }
      }

      // Re-fit Plotly chart cleanly if phone rotates between Portrait and Landscape
      let orientTimer = null;
      window.addEventListener("orientationchange", () => {
        if (!document.documentElement.classList.contains("is-mobile-phone")) return;
        clearTimeout(orientTimer);
        orientTimer = setTimeout(() => {
          if (typeof renderActivePage === "function") renderActivePage();
        }, 280);
      });
    })(); 
    document.getElementById("page-switch-btn")?.addEventListener("click", () => {
      STATE.activePage = STATE.activePage === "analytics" ? "dashboard" : "analytics";
      renderActivePage();
    });

    document.getElementById("abstract-switch-btn")?.addEventListener("click", () => {
      STATE.activePage = STATE.activePage === "abstract" ? "dashboard" : "abstract";
      renderActivePage();
    });
    document.getElementById("allworks-switch-btn")?.addEventListener("click", () => {
   STATE.activePage = STATE.activePage === "allworks" ? "dashboard" : "allworks";
   renderActivePage();
 });

 document.getElementById("scptsp-switch-btn")?.addEventListener("click", () => {
   const entering = STATE.activePage !== "scptsp";
   const apply = async () => {
     STATE.activePage = entering ? "scptsp" : "dashboard";
     window.__miScpPending = null;
     renderActivePage();
     if (entering && window.__miScpPending) {
       try { await window.__miScpPending; } catch (_) {}
     }
   };
   if (entering && window.miTransitionLoader) {
     window.miTransitionLoader.run("Loading SCP & TSP Weekly Report…", apply, {
       heavy: true,                                           // strong blur + near-opaque veil
       holdEl: document.getElementById("page-scptsp-weekly"), // page stays invisible until fully built
       settleMs: 180,                                         // extra beat after data arrives so nothing half-drawn shows
       minMs: 700,
       fadeEl: document.getElementById("page-scptsp-weekly")
     });
   } else {
     apply();
   }
 });

 document.getElementById("ets-switch-btn")?.addEventListener("click", () => {
   STATE.activePage = STATE.activePage === "ets" ? "dashboard" : "ets";
   renderActivePage();
 });


    document.getElementById("aw-mode-all-btn")?.addEventListener("click", () => {
      STATE.allWorksOverdueOnly = false;
      renderAllWorksPage();
    });

    document.getElementById("aw-mode-od-btn")?.addEventListener("click", () => {
      STATE.allWorksOverdueOnly = true;
      renderAllWorksPage();
    });
    // Abstract-group switch with a short loading transition (masks the re-render lag)
    function awSwitchGroup(key, label) {
      const apply = () => {
        STATE.awAbstractBy = key;
        renderAllWorksPage();
      };
      const current = STATE.awAbstractBy || "division";
      if (current === key || !window.miTransitionLoader) { apply(); return; }
      window.miTransitionLoader.run("Loading " + label + "…", apply, {
        fadeEl: document.getElementById("p4-allworks-table-wrap")
      });
    }
    document.getElementById("aw-group-div-btn")?.addEventListener("click", () => awSwitchGroup("division", "Division Wise"));
    document.getElementById("aw-group-const-btn")?.addEventListener("click", () => awSwitchGroup("constituency", "Mathakshethra Wise"));
    document.getElementById("aw-group-cabs-btn")?.addEventListener("click", () => awSwitchGroup("cabs", "Complete Details"));
    document.getElementById("aw-group-scptsp-btn")?.addEventListener("click", () => awSwitchGroup("scptsp", "SCP - TSP Abstract"));

    document.getElementById("p4-dl-pdf-btn")?.addEventListener("click", exportAllWorksFormattedPdf);
    document.getElementById("p4-dl-xlsx-btn")?.addEventListener("click", exportAllWorksFormattedExcel);
    document.getElementById("aw-toggle-filters-btn")?.addEventListener("click", () => {
      const awSec = document.getElementById("page-allworks");
      const btn = document.getElementById("aw-toggle-filters-btn");
      if (!awSec || !btn) return;
      const isNowHidden = awSec.classList.toggle("aw-filters-hidden");
      btn.classList.toggle("is-hidden-mode", isNowHidden);
      btn.textContent = isNowHidden ? "▼ Show Filters" : "▲ Hide Filters";
    });

    document.getElementById("sync-btn")?.addEventListener("click", () => syncFromGoogleSheets(false));
    document.getElementById("top-sync-btn")?.addEventListener("click", () => syncFromGoogleSheets(false));

    document.getElementById("xlsx-upload-input")?.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const buf = await file.arrayBuffer();
      const parsed = await parseWorkbookArrayBuffer(buf);
      STATE.masterRows = parsed.masterRows;
      STATE.diagRows = parsed.diagRows;
      STATE.grantMap = parsed.grantMap || {};
      STATE.todayStr = parsed.todayStr;
      STATE.lastSynced = parsed.lastSynced;
      STATE.sourceLabel = `Uploaded (${file.name})`;
      await saveToFirebaseCache({
        masterRows: STATE.masterRows,
        diagRows: STATE.diagRows,
        grantMap: STATE.grantMap,
        todayStr: STATE.todayStr,
        lastSynced: STATE.lastSynced,
        sourceLabel: STATE.sourceLabel
      });
      populateFilterDropdowns(true);
      renderActivePage();
    });

    ["f-div", "f-subdiv", "f-ee", "f-ta", "f-as"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => {
        populateFilterDropdowns(false);
        renderActivePage();
      });
    });

    ["f-abs-period", "f-abs-go", "f-abs-wo", "f-abs-hoa"].forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => {
        if (STATE.activePage === "abstract") renderAbstractPage();
      });
    });

    document.querySelectorAll('input[name="denom-mode"], input[name="bar-mode"], input[name="p1-view"], input[name="p1-sort"], input[name="p1-cost"], #chk-shrink, #chk-hide-zero, #chk-unassigned').forEach((el) => {
      el.addEventListener("change", renderActivePage);
    });

    document.getElementById("chk-scroll-hud")?.addEventListener("change", (e) => {
      const hud = document.getElementById("scroll-hud-root");
      if (hud) hud.style.display = e.target.checked ? "block" : "none";
    });

    document.getElementById("p2-min-works")?.addEventListener("input", () => renderAllLeaderboards(getUnfilteredAnalyticsRows()));
    document.querySelectorAll('input[name="p2-top-n"]').forEach((el) => {
      el.addEventListener("change", () => renderAllLeaderboards(getUnfilteredAnalyticsRows()));
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        STATE.activeLbCadre = btn.getAttribute("data-cadre");
        renderAllLeaderboards(getUnfilteredAnalyticsRows());
      });
    });

    // Open Overdue Works Dossier when clicking any of the 6 Ageing Cards or Chronic Overdue KPI card
    ["p1-ageing-tree", "p1-kpi-grid"].forEach((wrapId) => {
      const container = document.getElementById(wrapId);
      if (!container) return;
      container.addEventListener("click", (e) => {
        const card = e.target.closest("[data-age-bucket]");
        if (!card) return;
        openOverdueBucketModal(card.getAttribute("data-age-bucket"));
      });
      container.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const card = e.target.closest("[data-age-bucket]");
        if (!card) return;
        e.preventDefault();
        openOverdueBucketModal(card.getAttribute("data-age-bucket"));
      });
    });

    document.getElementById("chronic-close-btn")?.addEventListener("click", () => {
      document.getElementById("chronic-modal-backdrop")?.classList.remove("open");
    });

    document.getElementById("chronic-modal-backdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "chronic-modal-backdrop") {
        document.getElementById("chronic-modal-backdrop")?.classList.remove("open");
      }
    });

    window.addEventListener("keydown", (e) => {
   if (e.key === "Escape") {
     document.getElementById("chronic-modal-backdrop")?.classList.remove("open");
     closeBescomAeModal();
   }
 });

    document.querySelectorAll(".chronic-yr-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".chronic-yr-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        STATE.activeChronicYr = btn.getAttribute("data-yr");
        renderChronicModalContent();
      });
    });

  async function triggerDownloadXlsx(rows, sheetName, fileName) {
   if (!rows || !rows.length) return;
   try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
   const ws = XLSX.utils.json_to_sheet(rows);
   const wb = XLSX.utils.book_new();
   XLSX.utils.book_append_sheet(wb, ws, sheetName);
   XLSX.writeFile(wb, fileName);
 }

 async function triggerDownloadCsv(rows, fileName) {
   if (!rows || !rows.length) return;
   try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
   const ws = XLSX.utils.json_to_sheet(rows);
   const csv = "\uFEFF" + XLSX.utils.sheet_to_csv(ws);
   const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
   miDownloadBlob(blob, fileName);
 }

    document.getElementById("chronic-dl-xlsx-btn")?.addEventListener("click", () => {
      const tag = (AGE_BUCKET_META[STATE.activeChronicYr]?.fileTag) || "Overdue";
      triggerDownloadXlsx(STATE.currentChronicExportRows, tag.slice(0, 31), `Overdue_${tag}_${STATE.todayStr}.xlsx`);
    });
    document.getElementById("chronic-dl-csv-btn")?.addEventListener("click", () => {
      const tag = (AGE_BUCKET_META[STATE.activeChronicYr]?.fileTag) || "Overdue";
      triggerDownloadCsv(STATE.currentChronicExportRows, `Overdue_${tag}_${STATE.todayStr}.csv`);
    });

    document.getElementById("p1-summary-dl-pdf-btn")?.addEventListener("click", (e) => {
   exportOfficerSummaryPdf(e.currentTarget);
   });

    (function initScrollHudRuler() {
      const root = document.getElementById("scroll-hud-root");

      // Detects phones/tablets accurately even when Chrome "Desktop site" is enabled
      const isPhone = Boolean(
        (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
        ("ontouchstart" in window && navigator.maxTouchPoints > 0 && !(window.matchMedia && window.matchMedia("(hover: hover)").matches))
      );

      if (isPhone) {
        document.documentElement.classList.add("is-mobile-device");
        document.getElementById("app-sidebar")?.classList.add("collapsed");

        if (root) root.style.display = "none";

        // Automatically uncheck & hide the Scroll HUD toggle in the sidebar on phones
        document.querySelectorAll('#app-sidebar input[type="checkbox"]').forEach((cb) => {
          const text = (cb.closest("label")?.textContent || cb.parentElement?.textContent || "").toLowerCase();
          if (text.includes("scroll") || text.includes("hud") || text.includes("ruler")) {
            cb.checked = false;
            const row = cb.closest("label") || cb.parentElement;
            if (row) row.style.display = "none";
          }
        });
        return;
      }

      const ind = document.getElementById("scroll-hud-indicator");
      const lbl = document.getElementById("scroll-hud-pct");
      if (!root || !ind || !lbl) return;

      root.style.contain = "layout style";

      const TICK_PX = 90;
      const SMOOTH_SPEED = 28; // tracks the page almost 1:1 (was 10 = visibly trailing)

      let ticksWrap = document.getElementById("scroll-hud-ticks");
      if (!ticksWrap) {
        ticksWrap = document.createElement("div");
        ticksWrap.id = "scroll-hud-ticks";
        root.insertBefore(ticksWrap, ind);
      }

      let dragZone = document.getElementById("scroll-hud-drag-zone");
      if (!dragZone) {
        dragZone = document.createElement("div");
        dragZone.id = "scroll-hud-drag-zone";
        dragZone.title = "Click or drag to scroll";
        root.appendChild(dragZone);
      }

      const majorNums = [];
      const frag = document.createDocumentFragment();
      for (let p = 0; p <= 100; p++) {
        const yPx = p * TICK_PX;
        const isMajor = p % 5 === 0;

        const tick = document.createElement("div");
        tick.className = isMajor ? "scroll-tick major" : "scroll-tick";
        tick.style.top = yPx + "px";
        frag.appendChild(tick);

        if (isMajor) {
          const num = document.createElement("div");
          num.className = "scroll-tick-num";
          num.style.top = yPx + "px";
          num.textContent = String(p);
          frag.appendChild(num);
          majorNums.push({ el: num, yPx, lastAlpha: -1 });
        }
      }
      ticksWrap.innerHTML = "";
      ticksWrap.appendChild(frag);

      let cachedVh = window.innerHeight || 800;
      let cachedMaxS = 0;
      let targetPct = 0;
      let displayPct = 0;
      let lastPctStr = "";
      let rafId = null;
      let lastTime = 0;
      let isDragging = false;

      function getScrollPos() {
        // One cheap read in the normal case; the extra element reads (which can force layout)
        // only happen as a fallback when the window itself reports 0.
        const y = window.pageYOffset || window.scrollY || 0;
        if (y) return y;
        const doc = document.documentElement;
        const body = document.body;
        return Math.max(doc ? doc.scrollTop : 0, body ? body.scrollTop : 0);
      }

      function refreshMetrics() {
        const doc = document.documentElement;
        const body = document.body;
        cachedVh = window.innerHeight || doc.clientHeight || 800;
        const totalH = Math.max(
          doc ? doc.scrollHeight : 0,
          body ? body.scrollHeight : 0
        );
        cachedMaxS = Math.max(0, totalH - cachedVh);
      }

      function readPagePct() {
        if (cachedMaxS <= 0) refreshMetrics();
        return cachedMaxS > 0
          ? Math.min(100, Math.max(0, (getScrollPos() / cachedMaxS) * 100))
          : 0;
      }

      function paintHud(pct) {
        const topPad = cachedVh * 0.05;
        const botPad = cachedVh * 0.07;
        const blueY = topPad + (cachedVh - topPad - botPad) * (pct / 100);
        const tapeY = blueY - pct * TICK_PX;

        ind.style.transform = `translate3d(0, ${blueY.toFixed(2)}px, 0)`;
        ticksWrap.style.transform = `translate3d(0, ${tapeY.toFixed(2)}px, 0)`;

        const pctStr = String(Math.round(pct)).padStart(3, "0") + "%";
        if (pctStr !== lastPctStr) {
          lbl.textContent = pctStr;
          lastPctStr = pctStr;
        }

        const labelCenterY = blueY + 8;
        for (let i = 0; i < (window.__MI_SOFT_GPU ? 0 : majorNums.length); i++) {
          const item = majorNums[i];
          const dist = Math.abs((tapeY + item.yPx) - labelCenterY);
          const alpha = Math.round(Math.min(1, Math.max(0, (dist - 10) / 14)) * 20) / 20;
          if (alpha !== item.lastAlpha) {
            item.el.style.opacity = String(alpha);
            item.lastAlpha = alpha;
          }
        }
      }

      function animateHud(now) {
        if (!lastTime) lastTime = now;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        targetPct = readPagePct();
        const diff = targetPct - displayPct;

        if (isDragging || window.__MI_SOFT_GPU || Math.abs(diff) < 0.015) {   // no easing loop without a GPU
          displayPct = targetPct;
          paintHud(displayPct);
          rafId = null;
          lastTime = 0;
          return;
        }

        const factor = 1 - Math.exp(-SMOOTH_SPEED * dt);
        displayPct += diff * factor;
        paintHud(displayPct);
        rafId = requestAnimationFrame(animateHud);
      }

      let lastMetricsAt = 0;
      function kickHud() {
        if (document.documentElement.classList.contains("mi-no-hud")) return; // Progress Report page: ruler disabled
        // PERF: do NOT read scrollHeight on every scroll event (it forces a synchronous layout of the
        // whole page, including the big tables). Metrics are cached and refreshed only when the page
        // size really changes (ResizeObserver / resize) or at most once every 1.2 s as a safety net.
        const nowTs = performance.now();
        if (nowTs - lastMetricsAt > 1200) {
          lastMetricsAt = nowTs;
          refreshMetrics();
        }
        targetPct = readPagePct();
        if (!rafId) {
          lastTime = 0;
          rafId = requestAnimationFrame(animateHud);
        }
      }
      function onHudLayoutChange() {
        if (document.documentElement.classList.contains("mi-no-hud")) return; // Progress Report page: ruler disabled
        lastMetricsAt = performance.now();
        refreshMetrics();
        kickHud();
      }

      function scrollFromPointer(clientY) {
        refreshMetrics();
        const topPad = cachedVh * 0.05;
        const botPad = cachedVh * 0.07;
        const ratio = Math.min(1, Math.max(0, (clientY - topPad) / Math.max(1, cachedVh - topPad - botPad)));
        const targetY = ratio * cachedMaxS;
        window.scrollTo({ top: targetY, behavior: "auto" });
        if (document.body && document.body.scrollHeight > document.body.clientHeight && getScrollPos() === 0 && targetY > 0) {
          document.body.scrollTop = targetY;
        }
        targetPct = ratio * 100;
        displayPct = targetPct;
        paintHud(displayPct);
      }

      dragZone.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        refreshMetrics();
        isDragging = true;
        root.classList.add("is-dragging");
        dragZone.classList.add("is-dragging");
        dragZone.setPointerCapture(e.pointerId);
        scrollFromPointer(e.clientY);
      });

      dragZone.addEventListener("pointermove", (e) => {
        if (!isDragging) return;
        scrollFromPointer(e.clientY);
      });

      const stopDrag = (e) => {
        if (!isDragging) return;
        isDragging = false;
        root.classList.remove("is-dragging");
        dragZone.classList.remove("is-dragging");
        if (dragZone.hasPointerCapture(e.pointerId)) {
          dragZone.releasePointerCapture(e.pointerId);
        }
      };

      dragZone.addEventListener("pointerup", stopDrag);
      dragZone.addEventListener("pointercancel", stopDrag);

      window.addEventListener("scroll", kickHud, { passive: true });
      window.addEventListener("resize", onHudLayoutChange, { passive: true });

      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(onHudLayoutChange);
        if (document.body) ro.observe(document.body);
        ro.observe(document.documentElement);
      }

      refreshMetrics();
      displayPct = readPagePct();
      paintHud(displayPct);
      window.__miHudResync = onHudLayoutChange; // lets renderActivePage re-sync the ruler after leaving the Progress Report page
    })();
    if (new URLSearchParams(window.location.search).get("autosync") !== "1") {
  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", initAppLoad);
  } else {
    initAppLoad();
  }
}
    // =========================================================================
    // VISITOR TELEMETRY LOGGER + PRIVATE VIEWER (?logs=1)
    // =========================================================================
    async function detectPcAndBrowserInfo() {
      const ua = navigator.userAgent || "";
      let os = "Unknown OS";
      let browser = "Unknown Browser";

      if (/Edg\//i.test(ua)) browser = "Edge " + (ua.match(/Edg\/([\d.]+)/i)?.[1] || "");
      else if (/OPR\//i.test(ua)) browser = "Opera " + (ua.match(/OPR\/([\d.]+)/i)?.[1] || "");
      else if (/Chrome\//i.test(ua)) browser = "Chrome " + (ua.match(/Chrome\/([\d.]+)/i)?.[1] || "");
      else if (/Firefox\//i.test(ua)) browser = "Firefox " + (ua.match(/Firefox\/([\d.]+)/i)?.[1] || "");
      else if (/Safari\//i.test(ua)) browser = "Safari " + (ua.match(/Version\/([\d.]+)/i)?.[1] || "");

      if (/Android/i.test(ua)) {
        os = "Android " + (ua.match(/Android\s([\d.]+)/i)?.[1] || "");
      } else if (/iPhone|iPad|iPod/i.test(ua)) {
        os = (/iPad/i.test(ua) ? "iPadOS " : "iOS ") + (ua.match(/OS\s([\d_]+)/i)?.[1]?.replace(/_/g, ".") || "");
      } else if (/Windows NT/i.test(ua)) {
        os = "Windows 10/11";
        try {
          if (navigator.userAgentData?.getHighEntropyValues) {
            const hi = await navigator.userAgentData.getHighEntropyValues(["platformVersion"]);
            const major = parseInt((hi.platformVersion || "0").split(".")[0], 10);
            if (!isNaN(major)) os = major >= 13 ? "Windows 11" : "Windows 10";
          }
        } catch (_) {}
      } else if (/Mac OS X/i.test(ua)) {
        os = "macOS " + (ua.match(/Mac OS X\s([\d_]+)/i)?.[1]?.replace(/_/g, ".") || "");
      } else if (/Linux/i.test(ua)) {
        os = "Linux";
      }

      const isMobile = /Mobi|Android|iPhone/i.test(ua);
      const isTablet = /iPad|Tablet/i.test(ua);
      const deviceType = isTablet ? "Tablet" : (isMobile ? "Mobile" : "Desktop / PC");

      // Touch capability (navigator.maxTouchPoints)
      const touchPts = Number(navigator.maxTouchPoints || 0);
      const hasTouchEvent = ("ontouchstart" in window) || (typeof DocumentTouch !== "undefined" && document instanceof DocumentTouch);
      const isCoarsePointer = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      const isFinePointer = Boolean(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
      let touchInfo = "No Touch (Mouse)";
      if (touchPts > 0) {
        touchInfo = isFinePointer ? `Touch + Mouse (${touchPts} pts)` : `Touch (${touchPts} pts)`;
      } else if (hasTouchEvent || isCoarsePointer) {
        touchInfo = "Touch (Detected)";
      }

      let gpu = "-";
      try {
        if (typeof window.__MI_GPU_RENDERER === "string" && window.__MI_GPU_RENDERER.trim()) {
          gpu = window.__MI_GPU_RENDERER.trim().slice(0, 75);
        } else {
          const canvas = document.createElement("canvas");
          const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
          if (gl) {
            if (/Firefox\//i.test(ua)) {
              gpu = String(gl.getParameter(gl.RENDERER) || "-").slice(0, 75);
            } else {
              const dbg = gl.getExtension("WEBGL_debug_renderer_info");
              gpu = String((dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || "-").slice(0, 75);
            }
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      } catch (_) {}

      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      const rawConnType = conn?.type && conn.type !== "unknown" ? conn.type.toUpperCase() : "";
      const network = conn
        ? [rawConnType, conn.effectiveType || "", conn.downlink ? `(${conn.downlink} Mbps)` : ""].filter(Boolean).join(" ").trim()
        : "-";

      let visitorId = localStorage.getItem("mi_visitor_id");
      if (!visitorId) {
        visitorId = "PC-" + Math.random().toString(36).substring(2, 8).toUpperCase();
        localStorage.setItem("mi_visitor_id", visitorId);
      }
      const visitCount = (parseInt(localStorage.getItem("mi_visit_count") || "0", 10) || 0) + 1;
      localStorage.setItem("mi_visit_count", String(visitCount));

      return {
        visitorId,
        visitCount,
        deviceType,
        touchInfo,
        maxTouchPoints: touchPts,
        os: os.trim(),
        browser: browser.trim(),
        screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
        viewport: `${window.innerWidth || 0}x${window.innerHeight || 0}`,
        cpuCores: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} cores` : "-",
        ram: navigator.deviceMemory ? `~${navigator.deviceMemory} GB` : "-",
        gpu,
        network: network || "-",
        language: navigator.language || "-",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "-"
      };
    }

    function getVisitISTTime() {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      }).format(new Date());
    }

    function formatDurationShort(totalSec) {
      const s = Math.max(0, Math.round(Number(totalSec) || 0));
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      const remS = s % 60;
      if (m < 60) return remS ? `${m}m ${remS}s` : `${m}m`;
      const h = Math.floor(m / 60);
      const remM = m % 60;
      return `${h}h ${remM}m`;
    }

    function getTrackedPageInfo() {
      const page = (typeof STATE !== "undefined" && STATE.activePage) ? STATE.activePage : "dashboard";
      if (page === "analytics") return { key: "analytics", label: "OD Wise Ranks" };
      if (page === "abstract") return { key: "progress_compare", label: "Progress Compare (12-08-2026 vs Live)" };
      if (page === "scptsp") return { key: "scptsp_weekly", label: "SCP TSP Weekly" };
      if (page === "ets") return { key: "ets_report", label: "ETS Report" };
      if (page === "allworks") {
        const sub = (typeof STATE !== "undefined" && STATE.awAbstractBy) ? STATE.awAbstractBy : "division";
        if (sub === "scptsp") return { key: "mmr_scptsp", label: "MMR Abstract (SCP-TSP)" };
        if (sub === "cabs") return { key: "mmr_cabs", label: "MMR Abstract (Complete Details)" };
        if (sub === "constituency") return { key: "mmr_constituency", label: "MMR Abstract (Mathakshethra)" };
        return { key: "mmr_division", label: "MMR Abstract (Division Wise)" };
      }
      return { key: "dashboard", label: "Main Dashboard" };
    }

    function getShortISTClock() {
      return new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      }).format(new Date());
    }

    function getActiveFiltersSnapshot() {
      const tags = [];
      const page = (typeof STATE !== "undefined" && STATE.activePage) ? STATE.activePage : "dashboard";
      if (page === "allworks" && typeof STATE !== "undefined" && STATE.awFilters) {
        const f = STATE.awFilters;
        const addArr = (lbl, arr) => {
          if (Array.isArray(arr) && arr.length > 0) {
            tags.push(`${lbl}: ${arr.length <= 2 ? arr.join(", ") : `${arr.length} selected`}`);
          }
        };
        addArr("Div", f.div);
        addArr("Sub-div", f.subdiv);
        addArr("Dist", f.district);
        addArr("Const", f.constituency);
        addArr("Taluk", f.taluk);
        addArr("Period", f.period);
        addArr("FY", f.go);
        addArr("WO-FY", f.wo);
        addArr("Status", f.status);
        addArr("S/F", f.sf);
        addArr("EE", f.ee);
        addArr("TA", f.ta);
        addArr("AS", f.as);
        addArr("AE", f.ae);
        addArr("AEE", f.aee);
        if (Array.isArray(f.hoa) && f.hoa.length > 0 && f.hoa.length < 15) {
          addArr("HOA", f.hoa);
        }
        if (STATE.awCostRange && (STATE.awCostRange.min || STATE.awCostRange.max)) {
          tags.push(`Cost: ${STATE.awCostRange.min || "0"}-${STATE.awCostRange.max || "∞"}L`);
        }
        if (STATE.allWorksOverdueOnly) tags.push("Mode: Overdue Only");
      } else if (page === "scptsp") {
        const wkVal = document.getElementById("scp-tsp-week-no")?.value;
        if (wkVal && wkVal !== "1") tags.push(`SCP-TSP Week ${wkVal}`);
        const stDivVal = document.getElementById("scp-tsp-div-filter")?.value || "ALL";
        const stSearch = stDivVal !== "ALL" ? `Division: ${stDivVal}` : "";
        if (stSearch) tags.push(`Search: ${stSearch.slice(0, 24)}`);
      } else {
        const checkSel = (id, lbl) => {
          const v = document.getElementById(id)?.value;
          if (v && v !== "ALL") tags.push(`${lbl}: ${v}`);
        };
        checkSel("f-div", "Div");
        checkSel("f-subdiv", "Sub-div");
        checkSel("f-ee", "EE");
        checkSel("f-ta", "TA");
        checkSel("f-as", "AS");
        if (page === "dashboard") {
          const p1View = document.querySelector('input[name="p1-view"]:checked')?.value;
          if (p1View && p1View !== "Assistant Engineer") tags.push("View: AEE");
          const p1Sort = document.querySelector('input[name="p1-sort"]:checked')?.value;
          if (p1Sort && p1Sort !== "count") tags.push("Sort: Overdue %");
        }
        if (page === "abstract") {
          tags.push("Compare: 12-08-2026 vs Live");
        }
      }
      return tags;
    }

    // Early Session Engagement Tracker (attaches at 0ms, before /api/visit completes)
    let __miSessionTracker = null;

    function createEarlySessionTracker() {
      if (__miSessionTracker) return __miSessionTracker;

      let boundFbUrl = "";
      let boundLogKey = "";
      let activeMs = 0;
      let visibleSince = document.visibilityState === "visible" ? Date.now() : null;
      let clickCount = 0;
      let interacted = false;
      let lastPatchedSig = "";
      let pageOrderSeq = 0;
      let flushDebounceTimer = null;

      // Feature 1: Filters & Context
      const filterTagsSeen = new Set();
      const captureFilters = () => {
        getActiveFiltersSnapshot().forEach((t) => {
          if (filterTagsSeen.size < 20) filterTagsSeen.add(t);
        });
      };

      // Feature 2: Exports, Modals & MI AI Actions
      const exportCounts = {};
      const actionCounts = {};
      let aiPrompts = 0;
      let aiFileUploads = 0;
      let aiPopupViews = 0;
      const aiPromptLog = [];
      const recordAiPrompt = (rawText) => {
        const cleaned = String(rawText || "").replace(/\s+/g, " ").trim();
        if (!cleaned) return false;
        aiPrompts += 1;
        if (aiPromptLog.length < 25) {
          aiPromptLog.push({
            t: getShortISTClock(),
            p: currentPage.label,
            q: cleaned.slice(0, 220)
          });
        }
        return true;
      };
      const bumpCount = (mapObj, label) => {
        if (!label) return;
        mapObj[label] = (mapObj[label] || 0) + 1;
      };
      const formatCountMap = (mapObj) =>
        Object.entries(mapObj)
          .map(([k, n]) => (n > 1 ? `${k} (×${n})` : k))
          .join(", ");

      // Feature 3: Per-Page Time, Scroll Depth & Navigation Trail
      const pageStats = {};
      const navTrail = [];
      let maxScrollPct = 0;

      const ensurePageBucket = (info) => {
        if (!pageStats[info.key]) {
          pageOrderSeq += 1;
          const nowClock = getShortISTClock();
          pageStats[info.key] = {
            label: info.label,
            ms: 0,
            clicks: 0,
            visits: 0,
            maxScroll: 0,
            order: pageOrderSeq,
            firstTime: nowClock,
            lastTime: nowClock
          };
        }
        return pageStats[info.key];
      };

      const pushTrail = (label) => {
        if (!label) return;
        if (navTrail[navTrail.length - 1] !== label) {
          navTrail.push(label);
          if (navTrail.length > 14) navTrail.shift();
        }
      };

      let currentPage = getTrackedPageInfo();
      ensurePageBucket(currentPage).visits = 1;
      pushTrail(currentPage.label);

      // Feature 4: Snapshot Mode & Manual Resyncs
      let resyncCount = 0;
      let resyncLastStatus = "";
      let snapshotMode = (typeof STATE !== "undefined" && STATE.sourceLabel) ? STATE.sourceLabel : "Initialising...";

      const refreshSnapshotLabel = () => {
        if (typeof STATE !== "undefined" && STATE.sourceLabel && STATE.sourceLabel !== "Initialising...") {
          snapshotMode = STATE.sourceLabel;
        }
      };

      if (typeof syncFromGoogleSheets === "function" && !window.__miTrackSyncWrapped) {
        window.__miTrackSyncWrapped = true;
        const _origSync = syncFromGoogleSheets;
        syncFromGoogleSheets = async function (...args) {
          const isManual = args[0] === false;
          const prevTime = typeof STATE !== "undefined" ? STATE.lastSynced : "";
          if (isManual) {
            resyncCount += 1;
            resyncLastStatus = "In Progress";
            bumpCount(actionCounts, "Manual Resync");
            flushEngagement(true, false);
          }
          try {
            const res = await _origSync.apply(this, args);
            refreshSnapshotLabel();
            if (isManual) {
              const succeeded = typeof STATE !== "undefined" && STATE.lastSynced && STATE.lastSynced !== prevTime;
              resyncLastStatus = succeeded ? "Success ✓" : "Error";
              flushEngagement(true, false);
            }
            return res;
          } catch (err) {
            if (isManual) {
              resyncLastStatus = "Error";
              flushEngagement(true, false);
            }
            throw err;
          }
        };
      }

      const accrueActiveTime = () => {
        if (!visibleSince) return;
        const now = Date.now();
        const delta = Math.max(0, now - visibleSince);
        activeMs += delta;
        ensurePageBucket(currentPage).ms += delta;
        visibleSince = now;
      };

      const measureScrollPct = () => {
        const doc = document.documentElement;
        const body = document.body;
        const scrollTop = Math.max(window.scrollY || 0, doc ? doc.scrollTop : 0, body ? body.scrollTop : 0);
        const viewH = window.innerHeight || (doc ? doc.clientHeight : 800);
        const totalH = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0, viewH);
        const pct = totalH <= viewH + 20 ? 100 : Math.min(100, Math.max(0, Math.round(((scrollTop + viewH) / totalH) * 100)));
        if (pct > maxScrollPct) maxScrollPct = pct;
        const b = ensurePageBucket(currentPage);
        if (pct > b.maxScroll) b.maxScroll = pct;
      };

      const buildPageStatsPayload = () => {
        accrueActiveTime();
        const out = {};
        const ordered = Object.entries(pageStats).sort((a, b) => a[1].order - b[1].order);
        const summaryParts = [];
        ordered.forEach(([k, st]) => {
          const sec = Math.round(st.ms / 1000);
          const mins = Number((sec / 60).toFixed(2));
          const dur = formatDurationShort(sec);
          out[k] = {
            label: st.label,
            sec,
            mins,
            time: dur,
            clicks: st.clicks,
            visits: st.visits,
            maxScroll: st.maxScroll,
            order: st.order,
            firstTime: st.firstTime,
            lastTime: k === currentPage.key ? getShortISTClock() : st.lastTime
          };
          summaryParts.push(`${st.label}: ${dur} (${mins} min, ${st.clicks} clicks, ${st.maxScroll}% scroll)`);
        });
        return {
          pageStats: out,
          pageSummary: summaryParts.join(" | ")
        };
      };

      const getActiveSeconds = () => {
        accrueActiveTime();
        return Math.round(activeMs / 1000);
      };

      const buildEngagementSnapshot = () => {
        syncCurrentPage(false);
        measureScrollPct();
        const sec = getActiveSeconds();
        const exportsStr = formatCountMap(exportCounts);
        const actionsStr = formatCountMap(actionCounts);
        const filtersStr = filterTagsSeen.size ? Array.from(filterTagsSeen).join(" | ") : "Default (ALL)";
        const resyncStr = resyncCount > 0 ? `${resyncCount} Resync (${resyncLastStatus || "Done"})` : "None";
        const trailStr = navTrail.join(" → ");
        const aiSummary = aiPrompts > 0 || aiFileUploads > 0 || aiPopupViews > 0
          ? `${aiPrompts} prompt${aiPrompts === 1 ? "" : "s"}${aiPopupViews ? `, ${aiPopupViews} popup` : ""}${aiFileUploads ? `, ${aiFileUploads} file` : ""}`
          : "";
        const aiPromptsText = aiPromptLog.length
          ? aiPromptLog.map((x, idx) => `${idx + 1}. [${x.t}] ${x.q}`).join(" | ")
          : "-";
        const { pageStats: statsPayload, pageSummary } = buildPageStatsPayload();

        const sig = `${sec}|${clickCount}|${currentPage.key}|${maxScrollPct}|${exportsStr}|${actionsStr}|${filtersStr}|${aiSummary}|${aiPromptLog.length}|${resyncStr}|${snapshotMode}`;
        const data = {
          timeOnPageSec: sec,
          timeOnPage: formatDurationShort(sec),
          activeStatus: interacted ? `Active (${clickCount} clicks)` : "Passive (0 clicks)",
          lastActiveIST: getVisitISTTime(),
          currentPage: currentPage.label,
          pageStats: statsPayload,
          pageSummary,
          navTrail: trailStr,
          maxScrollPct,
          filtersUsed: filtersStr,
          exportsUsed: exportsStr || "-",
          actionsUsed: actionsStr || "-",
          aiPrompts,
          aiFileUploads,
          aiPopupViews,
          aiSummary: aiSummary || "-",
          aiPromptLog,
          aiPromptsText,
          snapshotMode,
          resyncInfo: resyncStr
        };
        return { sig, data };
      };

      let lastPatchedAt = 0;
      let lastExitFlushAt = 0;
      const MIN_ROUTINE_FLUSH_GAP_MS = 20000;

      const flushEngagement = (force = false, useKeepalive = false) => {
        if (!boundFbUrl || !boundLogKey) return;
        const now = Date.now();
        const { sig, data } = buildEngagementSnapshot();
        if (!force && sig === lastPatchedSig) return;
        // Deduplicate back-to-back visibilitychange + pagehide + beforeunload exit events
        if (useKeepalive && sig === lastPatchedSig && (now - lastExitFlushAt) < 2500) return;
        // Throttle non-exit, non-forced flushes so rapid clicks don't spam /api/fb-write
        if (!force && !useKeepalive && lastPatchedAt > 0 && (now - lastPatchedAt) < MIN_ROUTINE_FLUSH_GAP_MS) {
          scheduleQuickFlush(MIN_ROUTINE_FLUSH_GAP_MS - (now - lastPatchedAt) + 500);
          return;
        }
        lastPatchedSig = sig;
        lastPatchedAt = now;
        if (useKeepalive) lastExitFlushAt = now;

        try {
          fbWrite(`mi_visit_logs/${boundLogKey}`, "PATCH", data, { keepalive: Boolean(useKeepalive) }).catch(() => {});
        } catch (_) {}
      };

      const scheduleQuickFlush = (delayMs = 15000) => {
        clearTimeout(flushDebounceTimer);
        flushDebounceTimer = setTimeout(() => {
          flushEngagement(false, false);
        }, delayMs);
      };

      let lastScrollCheck = 0;
      window.addEventListener("scroll", () => {
        interacted = true;
        const now = Date.now();
        if (now - lastScrollCheck < 400) return;
        lastScrollCheck = now;
        measureScrollPct();
      }, { passive: true });
      setTimeout(measureScrollPct, 900);

      const syncCurrentPage = (flushOnSwitch = false) => {
        accrueActiveTime();
        captureFilters();
        refreshSnapshotLabel();
        const nextPage = getTrackedPageInfo();
        if (nextPage.key !== currentPage.key) {
          ensurePageBucket(currentPage).lastTime = getShortISTClock();
          currentPage = nextPage;
          const nextBucket = ensurePageBucket(currentPage);
          nextBucket.visits += 1;
          nextBucket.lastTime = getShortISTClock();
          pushTrail(currentPage.label);
          setTimeout(measureScrollPct, 250);
          if (flushOnSwitch) scheduleQuickFlush(12000);
        }
      };

      const EXPORT_BTN_MAP = {
        "p4-dl-xlsx-btn": "MMR Excel",
        "p4-dl-pdf-btn": "MMR PDF",
        "p1-summary-dl-pdf-btn": "Officer Summary PDF",
        "odm-dl-xlsx-btn": "Officer Excel",
        "odm-dl-csv-btn": "Officer CSV",
        "bdm-dl-xlsx-btn": "BESCOM Excel",
        "bdm-dl-pdf-btn": "BESCOM PDF",
        "chronic-dl-xlsx-btn": "Chronic Excel",
        "chronic-dl-csv-btn": "Chronic CSV",
        "scp-tsp-dl-pdf-btn": "SCP-TSP Weekly PDF",
        "scp-tsp-dl-xlsx-btn": "SCP-TSP Weekly Excel",
        "arm-dl-xlsx-btn": "AI Table Excel",
        "arm-dl-pdf-btn": "AI Table PDF"
      };

      const markActive = () => { interacted = true; };

      // CAPTURE-PHASE click listener so e.stopPropagation() on custom filter dropdowns NEVER blocks tracking
      document.addEventListener("click", (e) => {
        syncCurrentPage(false);
        clickCount++;
        interacted = true;
        const bucket = ensurePageBucket(currentPage);
        bucket.clicks += 1;
        bucket.lastTime = getShortISTClock();

        const t = e.target;
        let urgentFlush = false;

        const isFilterOptClick = Boolean(t && t.closest && t.closest(".custom-option, .custom-select-trigger"));
        const ageCard = t && t.closest ? t.closest("[data-age-bucket], .p1-age-card") : null;
        const supIcon = t && t.closest ? t.closest(".mi-support-icon") : null;
        const btn = t && t.closest ? t.closest("button, [data-ai-export], [data-open-ai-modal], [data-bescom-ae], [data-ask-query], .lb-jpg-btn, .mi-ai-sug-chip") : null;

        if (supIcon) {
          if (supIcon.classList.contains("is-gmail")) {
            bumpCount(actionCounts, "Support Gmail Icon");
            urgentFlush = true;
          } else if (supIcon.classList.contains("is-whatsapp")) {
            bumpCount(actionCounts, "Support WhatsApp Icon");
            urgentFlush = true;
          }
        } else if (ageCard) {
          bumpCount(actionCounts, "Ageing/Chronic Card");
          urgentFlush = true;
        } else if (btn) {
          const id = btn.id || "";
          if (EXPORT_BTN_MAP[id]) {
            bumpCount(exportCounts, EXPORT_BTN_MAP[id]);
            urgentFlush = true;
          } else if (btn.classList.contains("mi-rrr-info-btn")) {
            const inCompare = Boolean(btn.closest("#p3-compare-table-wrap"));
            bumpCount(actionCounts, inCompare ? "RRR Logic Info (Compare)" : "RRR Logic Info (Progress Report)");
            urgentFlush = true;
          } else if (btn.hasAttribute("data-ai-export")) {
            bumpCount(exportCounts, btn.getAttribute("data-ai-export") === "pdf" ? "AI Chat PDF" : "AI Chat Excel");
            urgentFlush = true;
          } else if (btn.classList.contains("lb-jpg-btn")) {
            bumpCount(exportCounts, "Leaderboard JPG");
            urgentFlush = true;
          } else if (id === "chronic-open-btn") {
            bumpCount(actionCounts, "Chronic Overdue");
            urgentFlush = true;
          } else if (btn.hasAttribute("data-bescom-ae")) {
            bumpCount(actionCounts, "BESCOM AE Modal");
            urgentFlush = true;
          } else if (btn.hasAttribute("data-open-ai-modal")) {
            aiPopupViews += 1;
            bumpCount(actionCounts, "AI Popup Table");
            urgentFlush = true;
          } else if (id === "mi-ai-launcher") {
            bumpCount(actionCounts, "Opened MI AI");
            urgentFlush = true;
          } else if (id === "mi-ai-opt-nudi") {
            bumpCount(actionCounts, "Nudi Converter");
            urgentFlush = true;
            } else if (id === "gsheet-btn") {
            bumpCount(actionCounts, "Opened Google Sheet");
          } else if (id === "aw-toggle-filters-btn") {
            bumpCount(actionCounts, "Hide/Show Filters");
            urgentFlush = true;
          } else if (id === "scp-tsp-rollover-btn") {
            bumpCount(actionCounts, "SCP-TSP Close Week");
            urgentFlush = true;
          } else if (id === "scp-tsp-relock-btn") {
            bumpCount(actionCounts, "SCP-TSP Re-lock");
            urgentFlush = true;
          } else if (btn.classList.contains("mi-ai-sug-chip") || btn.hasAttribute("data-ask-query")) {
            const pTxt = btn.hasAttribute("data-ask-query") ? btn.getAttribute("data-ask-query") : btn.textContent;
            if (recordAiPrompt(pTxt)) urgentFlush = true;
          }
        }

        setTimeout(() => {
          captureFilters();
          syncCurrentPage(true);
          if (urgentFlush) scheduleQuickFlush(2500);
          else if (isFilterOptClick) scheduleQuickFlush(12000);
          else scheduleQuickFlush(15000);
        }, 110);
      }, { capture: true, passive: true });

      // Track MI AI chat prompt submits (capture phase reads text before input clears)
      document.addEventListener("submit", (e) => {
        if (e.target && e.target.id === "mi-ai-form") {
          const typed = document.getElementById("mi-ai-input")?.value || "";
          if (recordAiPrompt(typed)) {
            interacted = true;
            scheduleQuickFlush(2000);
          }
        }
      }, true);

      // Track filter dropdown changes, cost/search inputs & file uploads
      document.addEventListener("change", (e) => {
        const el = e.target;
        if (!el) return;
        interacted = true;
        if (el.id === "mi-ai-file-input" && el.files && el.files.length > 0) {
          aiFileUploads += 1;
          const ext = (el.files[0].name || "").split(".").pop()?.toLowerCase() || "file";
          bumpCount(actionCounts, `AI File (.${ext})`);
          flushEngagement(true, false);
        } else if (el.id === "xlsx-upload-input" && el.files && el.files.length > 0) {
          bumpCount(actionCounts, "Uploaded .xlsx");
          flushEngagement(true, false);
        } else {
          setTimeout(() => {
            captureFilters();
            scheduleQuickFlush(12000);
          }, 80);
        }
      }, true);

      document.addEventListener("touchstart", () => { interacted = true; }, { passive: true, once: true });
      document.addEventListener("keydown", markActive, { passive: true });

      const onHideOrLeave = () => {
        accrueActiveTime();
        visibleSince = null;
        ensurePageBucket(currentPage).lastTime = getShortISTClock();
        flushEngagement(true, true);
      };

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") onHideOrLeave();
        else visibleSince = Date.now();
      });

      window.addEventListener("pagehide", onHideOrLeave);
      window.addEventListener("beforeunload", onHideOrLeave);

      // Periodic heartbeat while visible (90s to minimize Vercel /api/fb-write origin transfer;
      // final accurate totals are always flushed immediately on tab hide/close via keepalive)
      setInterval(() => {
        if (document.visibilityState === "visible") flushEngagement(false, false);
      }, 90000);

      const recordPortalAction = (label) => {
        if (!label) return;
        interacted = true;
        bumpCount(actionCounts, label);
        setTimeout(() => {
          captureFilters();
          syncCurrentPage(true);
          scheduleQuickFlush(8000);
        }, 120);
      };
      window.__miTrackPortalAction = recordPortalAction;
      if (Array.isArray(window.__miPendingPortalActions) && window.__miPendingPortalActions.length) {
        window.__miPendingPortalActions.splice(0).forEach((lbl) => {
          clickCount += 1;
          ensurePageBucket(currentPage).clicks += 1;
          interacted = true;
          bumpCount(actionCounts, lbl);
        });
      }

      __miSessionTracker = {
        getSnapshotData: () => {
          const snap = buildEngagementSnapshot();
          lastPatchedSig = snap.sig;
          lastPatchedAt = Date.now();
          return snap.data;
        },
        bindLogTarget: (fbUrl, logKey) => {
          boundFbUrl = fbUrl;
          boundLogKey = logKey;
          // Only patch early activity if something changed after the initial POST
          setTimeout(() => flushEngagement(false, false), 3000);
        }
      };
      return __miSessionTracker;
    }

    function startSessionEngagementTracker(fbUrl, logKey) {
      if (!fbUrl || !logKey) return;
      const tracker = createEarlySessionTracker();
      tracker.bindLogTarget(fbUrl, logKey);
    }

    async function logCurrentVisit() {
      const params = new URLSearchParams(window.location.search);
      if (params.get("logs") === "1" || params.get("autosync") === "1") return;

      // Start capturing clicks, filters, exports & AI prompts immediately (0ms)
      const tracker = createEarlySessionTracker();

      const fbUrl = typeof getFirebaseBaseUrl === "function" ? getFirebaseBaseUrl() : "";
      if (!fbUrl) return;

      const pc = await detectPcAndBrowserInfo();
      let netInfo = { ip: "Unknown", city: "", region: "", country: "", isp: "", org: "" };

      try {
        const resp = await fetchWithTimeout("/api/visit", { cache: "no-store" }, 3500);
        if (resp.ok) netInfo = await resp.json();
      } catch (_) {}

      const locationStr = [netInfo.city, netInfo.region, netInfo.country].filter(Boolean).join(", ") || "-";
      const baseIsp = [netInfo.isp, netInfo.org].filter((v, i, a) => v && a.indexOf(v) === i).join(" / ") || "-";
      const ispStr = netInfo.connClass && netInfo.connClass !== "Unknown"
        ? `${netInfo.connClass} — ${baseIsp}`
        : baseIsp;

      const earlySnap = tracker.getSnapshotData();
      const payload = {
        ts: Date.now(),
        timeIST: getVisitISTTime(),
        visitorId: pc.visitorId,
        visitCount: pc.visitCount,
        ip: netInfo.ip || "Unknown",
        location: locationStr,
        isp: ispStr,
        deviceType: pc.deviceType,
        touchInfo: pc.touchInfo,
        maxTouchPoints: pc.maxTouchPoints,
        os: pc.os,
        browser: pc.browser,
        screen: pc.screen,
        viewport: pc.viewport,
        cpuCores: pc.cpuCores,
        ram: pc.ram,
        gpu: pc.gpu,
        network: pc.network,
        timezone: pc.timezone,
        ...earlySnap
      };

      try {
        const postResp = await fbWrite("mi_visit_logs", "POST", payload, { timeoutMs: 6500 });
        if (postResp.ok) {
          const resJson = await postResp.json();
          if (resJson && resJson.name) {
            tracker.bindLogTarget(fbUrl, resJson.name);
          }
        }
      } catch (_) {}
    }

    async function openPrivateLogsViewer(errorMsg = "", loadAll = false) {
      const esc = (v) => String(v ?? "-").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
      const VISITOR_ALIASES = {
        "PC-AZGHYI": "Nethen",
        "PC-APRR7K": "Nethen",
        "PC-TMGVYN": "Nethen",
        "PC-YV8U9G": "Nethen",
        "PC-FGVJM2": "Sachin",
        "PC-QE49Q0": "Nethen",
        "PC-VLY8WI": "CE Office",
        "PC-2GG6YL": "CE Office -2",
        "PC-B2MTX0": "CE Office -3",
        "PC-KKZMZD": "Nethen",
        "PC-OW6DS3": "CE Office -4",
        "PC-YR2TIR": "Susp.",
        "PC-GWLQ17": "CE Office -5",
        "PC-P3V16N": "Mlr Ofc -1",
        "PC-2Z2AJ6": "Mlr Ofc -2",
        "PC-JA747S": "CE Office -6",
        "PC-YKPVMO": "CE Office -7",
        "PC-RQTLQO": "Hn",
        "PC-JP6V8C": "Nethen",
        "PC-MD2KW8": "CE Ofc Sus",
        "PC-FTABLG": "Nethen"
      };
      const formatVisitorCell = (id, count) => {
        const alias = VISITOR_ALIASES[id];
        if (alias) {
          return `<b style="color:#1E40AF;">${esc(alias)}</b> <span style="color:#475569;">(#${esc(count)})</span><br><span style="color:#64748B;font-size:0.70rem;">${esc(id)}</span>`;
        }
        return `<b>${esc(id)}</b> <span style="color:#475569;">(#${esc(count)})</span>`;
      };

      const formatPageAndFlowCell = (r) => {
        const parts = [];
        if (r && r.maxScrollPct !== undefined && r.maxScrollPct !== null) {
          parts.push(`<div style="margin-bottom:4px;font-size:0.70rem;color:#334155;"><b>Max Scroll:</b> <span style="color:#1D4ED8;font-weight:800;">${esc(r.maxScrollPct)}%</span>${r.navTrail ? ` · <b>Flow:</b> <span style="color:#475569;">${esc(r.navTrail)}</span>` : ""}</div>`);
        }
        if (r && r.pageStats && typeof r.pageStats === "object") {
          const items = Object.values(r.pageStats).sort((a, b) => (a.order || 0) - (b.order || 0));
          items.forEach((p) => {
            const sec = Number(p.sec || 0);
            const minTxt = `${(sec / 60).toFixed(1)} min`;
            const durTxt = p.time || formatDurationShort(sec);
            const clk = Number(p.clicks || 0);
            const isLast = r.currentPage && p.label === r.currentPage;
            const scr = p.maxScroll ? ` · ${p.maxScroll}%` : "";
            const timeRange = p.firstTime ? `<span style="color:#64748B;font-size:0.67rem;"> (${esc(p.firstTime)}${p.lastTime && p.lastTime !== p.firstTime ? ` → ${esc(p.lastTime)}` : ""})</span>` : "";
            parts.push(`<div style="margin-bottom:3px;padding:3px 6px;border-radius:6px;background:${isLast ? "#EFF6FF" : "#F8FAFC"};border:1px solid ${isLast ? "#93C5FD" : "#E2E8F0"};line-height:1.32;">
              <b style="color:#1E3A8A;">${esc(p.label)}</b>: <b>${esc(durTxt)}</b> <span style="color:#475569;">(${esc(minTxt)})</span> · <span style="color:${clk > 0 ? "#047857" : "#64748B"};font-weight:700;">${clk} click${clk === 1 ? "" : "s"}</span>${esc(scr)}${timeRange}
            </div>`);
          });
        } else if (r && r.pageSummary) {
          parts.push(`<span style="font-size:0.72rem;">${esc(r.pageSummary)}</span>`);
        }
        return parts.length ? parts.join("") : `<span style="color:#94A3B8;">-</span>`;
      };

      const formatFiltersActionsCell = (r) => {
        const lines = [];
        if (r && r.filtersUsed && r.filtersUsed !== "-" && r.filtersUsed !== "Default (ALL)") {
          lines.push(`<div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#DBEAFE;color:#1E40AF;font-weight:800;font-size:0.68rem;">FILTERS</span> ${esc(r.filtersUsed)}</div>`);
        }
        if (r && r.exportsUsed && r.exportsUsed !== "-") {
          lines.push(`<div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#DCFCE7;color:#166534;font-weight:800;font-size:0.68rem;">EXPORTS</span> ${esc(r.exportsUsed)}</div>`);
        }
        if (r && r.aiSummary && r.aiSummary !== "-") {
          lines.push(`<div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#EDE9FE;color:#5B21B6;font-weight:800;font-size:0.68rem;">MI AI</span> ${esc(r.aiSummary)}</div>`);
        }
        const pArr = r && r.aiPromptLog
          ? (Array.isArray(r.aiPromptLog) ? r.aiPromptLog : (typeof r.aiPromptLog === "object" ? Object.values(r.aiPromptLog) : []))
          : [];
        if (pArr.length) {
          const pItemsHtml = pArr.map((item, idx) => {
            const qTxt = typeof item === "string" ? item : (item?.q || "");
            const tTxt = typeof item === "object" && item?.t ? `<span style="color:#64748B;font-size:0.65rem;">[${esc(item.t)}]</span> ` : "";
            return `<div style="margin-top:2px;padding:3px 6px;border-radius:5px;background:#F5F3FF;border-left:2.5px solid #7C3AED;color:#1E1B4B;font-size:0.70rem;line-height:1.32;word-break:break-word;"><b>${idx + 1}.</b> ${tTxt}${esc(qTxt)}</div>`;
          }).join("");
          lines.push(`<div style="margin-bottom:4px;max-height:145px;overflow-y:auto;">${pItemsHtml}</div>`);
        } else if (r && r.aiPromptsText && r.aiPromptsText !== "-") {
          lines.push(`<div style="margin-bottom:4px;padding:3px 6px;border-radius:5px;background:#F5F3FF;border-left:2.5px solid #7C3AED;color:#1E1B4B;font-size:0.70rem;line-height:1.32;">${esc(r.aiPromptsText)}</div>`);
        }
        if (r && r.actionsUsed && r.actionsUsed !== "-") {
          lines.push(`<div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 6px;border-radius:4px;background:#FEF3C7;color:#92400E;font-weight:800;font-size:0.68rem;">ACTIONS</span> ${esc(r.actionsUsed)}</div>`);
        }
        const metaBits = [];
        if (r && r.snapshotMode && r.snapshotMode !== "-") metaBits.push(r.snapshotMode);
        if (r && r.resyncInfo && r.resyncInfo !== "None" && r.resyncInfo !== "-") metaBits.push(`Resync: ${r.resyncInfo}`);
        if (metaBits.length) {
          lines.push(`<div style="color:#64748B;font-size:0.68rem;margin-top:2px;">${esc(metaBits.join(" | "))}</div>`);
        }
        return lines.length ? lines.join("") : `<span style="color:#94A3B8;">Default view</span>`;
      };

      let overlay = document.getElementById("mi-private-logs-overlay");
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "mi-private-logs-overlay";
        overlay.style.cssText = "position:fixed;inset:0;z-index:10000000;background:#F1F5F9;overflow:auto;padding:18px;font-family:Inter,system-ui,sans-serif;";
        document.body.appendChild(overlay);
      }

      const showLoginScreen = (msg = "") => {
        overlay.innerHTML = `<div style="max-width:420px;margin:12vh auto;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:14px;padding:24px;box-shadow:0 16px 40px rgba(15,23,42,0.14);">
          <div style="font-size:1.15rem;font-weight:800;color:#0F172A;margin-bottom:6px;">🔒 Private Visitor Logs</div>
          <div style="font-size:0.82rem;color:#475569;margin-bottom:16px;">Enter your Admin Password to view website visitor logs.</div>
          ${msg ? `<div style="background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;font-size:0.80rem;font-weight:700;padding:8px 10px;border-radius:8px;margin-bottom:12px;">${esc(msg)}</div>` : ""}
          <form id="vlog-auth-form" style="display:flex;flex-direction:column;gap:10px;">
            <input type="password" id="vlog-pass-input" placeholder="Admin Password" autocomplete="current-password" required style="padding:10px 12px;border-radius:9px;border:1.5px solid #94A3B8;font-size:0.92rem;outline:none;" />
            <div style="display:flex;gap:8px;">
              <button type="submit" style="flex:1;padding:10px;border-radius:9px;border:none;background:#1E3A8A;color:#FFFFFF;font-weight:800;cursor:pointer;">Unlock Logs</button>
              <button type="button" id="vlog-cancel-btn" style="padding:10px 14px;border-radius:9px;border:1px solid #CBD5E1;background:#F8FAFC;color:#334155;font-weight:700;cursor:pointer;">Back</button>
            </div>
          </form>
        </div>`;

        document.getElementById("vlog-pass-input")?.focus();
        document.getElementById("vlog-cancel-btn").onclick = () => {
          window.history.replaceState({}, "", window.location.pathname);
          overlay.remove();
        };
        document.getElementById("vlog-auth-form").onsubmit = (e) => {
          e.preventDefault();
          const val = (document.getElementById("vlog-pass-input")?.value || "").trim();
          if (!val) return;
          sessionStorage.setItem("mi_admin_pass", val);
          openPrivateLogsViewer();
        };
      };

      const adminPass = (sessionStorage.getItem("mi_admin_pass") || "").trim();
      if (!adminPass) {
        showLoginScreen(errorMsg);
        return;
      }

      overlay.innerHTML = `<div style="max-width:1680px;margin:0 auto;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;background:#0F172A;color:#fff;padding:14px 18px;border-radius:12px;">
          <div>
            <div style="font-size:1.1rem;font-weight:800;">Website Visitor Logs (Private Admin View)</div>
            <div id="vlog-meta" style="font-size:0.8rem;color:#CBD5E1;margin-top:2px;">Loading logs securely...</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button id="vlog-refresh-btn" style="padding:7px 12px;border-radius:8px;border:none;font-weight:700;cursor:pointer;background:#2563EB;color:#fff;">↻ Refresh</button>
            ${loadAll ? "" : `<button id="vlog-loadall-btn" style="padding:7px 12px;border-radius:8px;border:1px solid #38BDF8;font-weight:700;cursor:pointer;background:#0F172A;color:#38BDF8;">Load All</button>`}
            <button id="vlog-xlsx-btn" class="btn-primary" style="width:auto;padding:7px 12px;">Download Excel</button>
            <button id="vlog-clear-btn" style="padding:7px 12px;border-radius:8px;border:none;font-weight:700;cursor:pointer;background:#DC2626;color:#fff;">Clear Logs</button>
            <button id="vlog-close-btn" style="padding:7px 12px;border-radius:8px;border:1px solid #64748B;font-weight:700;cursor:pointer;background:transparent;color:#fff;">✕ Back to Dashboard</button>
          </div>
        </div>
        <div id="vlog-table-box" style="margin-top:12px;background:#fff;border-radius:12px;border:1px solid #CBD5E1;overflow:auto;max-height:80vh;"></div>
      </div>`;

      let logsList = [];
      try {
        const resp = await fetch(loadAll ? "/api/logs?all=1" : "/api/logs?limit=300", {
          method: "GET",
          headers: { "x-admin-pass": adminPass },
          cache: "no-store"
        });
        if (resp.status === 401 || resp.status === 403) {
          sessionStorage.removeItem("mi_admin_pass");
          showLoginScreen("Incorrect admin password. Please try again.");
          return;
        }
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const raw = await resp.json();
        if (raw && typeof raw === "object") {
          logsList = Object.values(raw).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        }
      } catch (e) {
        document.getElementById("vlog-meta").textContent = "Error loading logs from server.";
      }

      const uniquePCs = new Set(logsList.map((r) => r.visitorId)).size;
      const uniqueIPs = new Set(logsList.map((r) => r.ip)).size;
      document.getElementById("vlog-meta").textContent =
        `${loadAll ? "All Visits" : "Latest Visits (cap 300)"}: ${logsList.length} | Unique Devices: ${uniquePCs} | Unique IPs: ${uniqueIPs}`;

      const box = document.getElementById("vlog-table-box");
      if (!logsList.length) {
        box.innerHTML = `<div style="padding:30px;text-align:center;font-weight:700;color:#475569;">No visits recorded yet.</div>`;
      } else {
        box.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:0.78rem;color:#0F172A;">
          <thead>
            <tr style="background:#DBEAFE;position:sticky;top:0;">
              <th style="padding:8px;border:1px solid #94A3B8;">#</th>
              <th style="padding:8px;border:1px solid #94A3B8;">Date &amp; Time (IST)</th>
              <th style="padding:8px;border:1px solid #94A3B8;">Visitor ID</th>
              <th style="padding:8px;border:1px solid #94A3B8;">IP &amp; Location</th>
              <th style="padding:8px;border:1px solid #94A3B8;">ISP / Network</th>
              <th style="padding:8px;border:1px solid #94A3B8;">Device, OS &amp; Browser</th>
              <th style="padding:8px;border:1px solid #94A3B8;">PC Specs</th>
              <th style="padding:8px;border:1px solid #94A3B8;">Total Time &amp; Clicks</th>
              <th style="padding:8px;border:1px solid #94A3B8;min-width:255px;">Pages, Scroll &amp; Flow</th>
              <th style="padding:8px;border:1px solid #94A3B8;min-width:220px;">Filters, Exports, AI &amp; Data</th>
            </tr>
          </thead>
          <tbody>
            ${logsList.map((r, i) => `
              <tr style="background:${i % 2 === 0 ? "#FFFFFF" : "#F8FAFC"};">
                <td style="padding:7px;border:1px solid #CBD5E1;text-align:center;font-weight:700;">${i + 1}</td>
                <td style="padding:7px;border:1px solid #CBD5E1;white-space:nowrap;font-weight:700;">${esc(r.timeIST)}${r.lastActiveIST ? `<br><span style="color:#64748B;font-size:0.68rem;font-weight:600;">Last: ${esc(r.lastActiveIST)}</span>` : ""}</td>
                <td style="padding:7px;border:1px solid #CBD5E1;white-space:nowrap;">${formatVisitorCell(r.visitorId, r.visitCount)}</td>
                <td style="padding:7px;border:1px solid #CBD5E1;font-size:0.74rem;"><span style="font-family:monospace;font-weight:700;">${esc(r.ip)}</span><br><span style="color:#334155;">${esc(r.location)}</span></td>
                <td style="padding:7px;border:1px solid #CBD5E1;font-size:0.74rem;">${esc(r.isp)}</td>
                <td style="padding:7px;border:1px solid #CBD5E1;font-size:0.74rem;"><b>${esc(r.deviceType)}</b> · ${esc(r.browser)}<br><span style="color:#334155;">${esc(r.os)}</span><br><span style="color:#1D4ED8;font-size:0.70rem;font-weight:700;">${esc(r.touchInfo || "-")}</span></td>
                <td style="padding:7px;border:1px solid #CBD5E1;font-size:0.72rem;">${esc(r.screen)} | ${esc(r.cpuCores)} | ${esc(r.ram)}<br><span style="color:#475569;">${esc(r.gpu)}</span></td>
                <td style="padding:7px;border:1px solid #CBD5E1;white-space:nowrap;font-size:0.75rem;"><b>${esc(r.timeOnPage || "-")}</b><br><span style="color:${String(r.activeStatus || "").startsWith("Active") ? "#047857" : "#64748B"};font-weight:700;">${esc(r.activeStatus || "-")}</span></td>
                <td style="padding:6px;border:1px solid #CBD5E1;font-size:0.72rem;vertical-align:top;">${formatPageAndFlowCell(r)}</td>
                <td style="padding:6px;border:1px solid #CBD5E1;font-size:0.72rem;vertical-align:top;">${formatFiltersActionsCell(r)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>`;
      }

      document.getElementById("vlog-refresh-btn").onclick = () => openPrivateLogsViewer("", loadAll);
      const loadAllBtn = document.getElementById("vlog-loadall-btn");
      if (loadAllBtn) loadAllBtn.onclick = () => openPrivateLogsViewer("", true);
      document.getElementById("vlog-close-btn").onclick = () => {
        window.history.replaceState({}, "", window.location.pathname);
        overlay.remove();
      };
      document.getElementById("vlog-clear-btn").onclick = async () => {
        if (!confirm("Delete all recorded visitor logs permanently?")) return;
        const r = await fbWrite("mi_visit_logs", "DELETE", undefined, { adminPass });
        if (!r.ok) { alert("Incorrect admin password or delete failed."); return; }
        openPrivateLogsViewer();
      };
      document.getElementById("vlog-xlsx-btn").onclick = async () => {
        if (!logsList.length) return;
        if (typeof ensureXlsxLoaded === "function") await ensureXlsxLoaded();
        if (typeof XLSX === "undefined") return;
        const aoa = [
          [
            "#", "Date & Time (IST)", "Last Active (IST)", "Visitor ID", "Visit #", "IP Address",
            "Location", "ISP / Network", "Device", "OS", "Touch Capability", "Browser",
            "Screen", "CPU", "RAM", "GPU", "Connection", "Total Time", "Active Interaction",
            "Max Scroll (%)", "Last Page Viewed", "Navigation Trail", "Pages Visited (Time & Clicks)",
            "Filters & Mode Used", "Exports & Downloads", "MI AI Usage", "AI Prompts Asked", "Key Actions",
            "Snapshot Mode", "Manual Resyncs"
          ]
        ];
        logsList.forEach((r, i) => {
          let pagesText = r.pageSummary || "-";
          if (r.pageStats && typeof r.pageStats === "object") {
            const items = Object.values(r.pageStats).sort((a, b) => (a.order || 0) - (b.order || 0));
            if (items.length) {
              pagesText = items.map((p) => {
                const sec = Number(p.sec || 0);
                const mins = (sec / 60).toFixed(1);
                const dur = p.time || formatDurationShort(sec);
                const clk = Number(p.clicks || 0);
                const scr = p.maxScroll ? `, ${p.maxScroll}% scroll` : "";
                const span = p.firstTime ? ` [${p.firstTime}${p.lastTime && p.lastTime !== p.firstTime ? ` - ${p.lastTime}` : ""}]` : "";
                return `${p.label}: ${dur} (${mins} min, ${clk} clicks${scr})${span}`;
              }).join(" | ");
            }
          }
          let promptsText = r.aiPromptsText || "-";
          if (r.aiPromptLog) {
            const pArr = Array.isArray(r.aiPromptLog) ? r.aiPromptLog : (typeof r.aiPromptLog === "object" ? Object.values(r.aiPromptLog) : []);
            if (pArr.length) {
              promptsText = pArr.map((item, idx) => {
                const qTxt = typeof item === "string" ? item : (item?.q || "");
                const tTxt = typeof item === "object" && item?.t ? `[${item.t}] ` : "";
                return `${idx + 1}. ${tTxt}${qTxt}`;
              }).join(" | ");
            }
          }
          aoa.push([
            i + 1, r.timeIST, r.lastActiveIST || "-",
            VISITOR_ALIASES[r.visitorId] ? `${VISITOR_ALIASES[r.visitorId]} (${r.visitorId})` : r.visitorId,
            r.visitCount, r.ip, r.location, r.isp, r.deviceType, r.os, r.touchInfo || "-",
            r.browser, r.screen, r.cpuCores, r.ram, r.gpu, r.network,
            r.timeOnPage || "-", r.activeStatus || "-",
            r.maxScrollPct !== undefined && r.maxScrollPct !== null ? `${r.maxScrollPct}%` : "-",
            r.currentPage || "-", r.navTrail || "-", pagesText,
            r.filtersUsed || "-", r.exportsUsed || "-", r.aiSummary || "-", promptsText, r.actionsUsed || "-",
            r.snapshotMode || "-", r.resyncInfo || "-"
          ]);
        });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Visitor_Logs");
        XLSX.writeFile(wb, `Website_Visitor_Logs.xlsx`);
      };
    }

      // Start visit logger & engagement tracking immediately after parse (or open viewer if ?logs=1)
    (() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("autosync") === "1") return; // scheduled sync bot: never log as a visitor
      if (params.get("logs") === "1") {
        setTimeout(() => openPrivateLogsViewer(), 600);
      } else {
        // Attach tracker immediately so 0ms clicks/filters/AI actions are never missed
        try { localStorage.removeItem("mi_ignore_my_visits"); } catch (_) {}
        createEarlySessionTracker();
        window.__miWhenReady(() => logCurrentVisit());
      }
    })();
     // Keep "Controls" cleanly aligned beside the ☰ button
    (function fixSidebarHeaderLayout() {
      const apply = () => {
        const btn = Array.from(document.querySelectorAll("button")).find((b) => {
          const txt = (b.textContent || "").trim();
          const idCls = `${b.id || ""} ${b.className || ""} ${b.getAttribute("aria-label") || ""}`.toLowerCase();
          const r = b.getBoundingClientRect();
          const isTopLeft = r.width > 18 && r.width < 70 && r.left >= 0 && r.left < 90 && r.top >= 0 && r.top < 90;
          return isTopLeft && (
            txt.includes("☰") ||
            txt.includes("≡") ||
            idCls.includes("sidebar") ||
            idCls.includes("toggle") ||
            idCls.includes("menu") ||
            Boolean(b.querySelector("svg"))
          );
        });

        const candidates = Array.from(document.querySelectorAll("h1, h2, h3, h4, div, p")).filter((el) => {
          if (btn && (el === btn || el.contains(btn))) return false;
          const txt = (el.textContent || "").trim();
          return (txt.includes("Dashboard Controls") || txt === "Controls") && txt.length < 40;
        });

        const headerEl = candidates[candidates.length - 1];
        if (!headerEl) return;

        if ((headerEl.textContent || "").trim() !== "Controls") {
          headerEl.textContent = "Controls";
        }

        let padLeft = 52;
        if (btn) {
          const bRect = btn.getBoundingClientRect();
          const hRect = headerEl.getBoundingClientRect();
          if (hRect.width > 0 && hRect.left >= 0 && hRect.left < bRect.right) {
            padLeft = Math.min(72, Math.max(48, Math.ceil(bRect.right - hRect.left + 12)));
          }
          if (!btn.dataset.headerFixBound) {
            btn.dataset.headerFixBound = "1";
            btn.addEventListener("click", () => {
              setTimeout(apply, 60);
              setTimeout(apply, 350);
            });
          }
        }

        headerEl.style.setProperty("padding-left", `${padLeft}px`, "important");
        headerEl.style.setProperty("padding-top", "0", "important");
        headerEl.style.setProperty("padding-bottom", "12px", "important");
        headerEl.style.setProperty("margin-top", "0", "important");
        headerEl.style.setProperty("height", "42px", "important");
        headerEl.style.setProperty("min-height", "42px", "important");
        headerEl.style.setProperty("display", "flex", "important");
        headerEl.style.setProperty("align-items", "center", "important");
        headerEl.style.setProperty("font-size", "1.08rem", "important");
        headerEl.style.setProperty("font-weight", "800", "important");
        headerEl.style.setProperty("color", "#0F172A", "important");
        headerEl.style.setProperty("letter-spacing", "0.01em", "important");
        headerEl.style.setProperty("line-height", "1", "important");
        headerEl.style.setProperty("white-space", "nowrap", "important");
        headerEl.style.setProperty("box-sizing", "border-box", "important");
      };

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", apply);
      } else {
        apply();
      }
      window.addEventListener("load", apply);
      window.addEventListener("resize", apply);
    })();
  
  // Ensure "Row Rule:" text never reappears next to the timestamp
    
  // Replace "Download CSV (.csv)" with formatted A4 Landscape PDF export
  // Replace "Download CSV (.csv)" with fast A4 Landscape PDF print export (non-bold fonts)
    (function upgradeModalCsvToPdf() {
      function relabelCsvButton() {
        const dlg = document.querySelector(".odm-dialog");
        if (!dlg) return;
        dlg.querySelectorAll("button").forEach((btn) => {
          const txt = (btn.textContent || "").trim();
          if (/download\s*csv/i.test(txt)) {
            btn.textContent = "Download PDF (.pdf)";
            btn.dataset.odmPdfBtn = "1";
          }
        });
      }

      function exportModalToFormattedPdf() {
        const dlg = document.querySelector(".odm-dialog");
        if (!dlg) return;

        const tableEl = dlg.querySelector("table.odm-table");
        if (!tableEl || !tableEl.querySelector("tbody tr")) {
          alert("No rows available to export to PDF.");
          return;
        }

        // Grab modal title (excluding the Close button)
        const headerEl = dlg.querySelector(".odm-header, .odm-title, h2, h3");
        let titleText = "Overdue Works Report";
        if (headerEl) {
          const hClone = headerEl.cloneNode(true);
          hClone.querySelectorAll("button").forEach((b) => b.remove());
          const cleaned = (hClone.textContent || "").trim();
          if (cleaned) titleText = cleaned;
        }

        // Detect active tab accurately (e.g., Overdue Works (44), ETS Works (2), All Works (141))
        const tabBtns = Array.from(dlg.querySelectorAll("button")).filter((b) =>
          /^(overdue|ets|all)\s+works/i.test((b.textContent || "").trim())
        );
        const activeTabEl = tabBtns.find((b) => {
          const cls = (b.className || "").toLowerCase();
          const bg = window.getComputedStyle(b).backgroundColor || "";
          const isColored = bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "rgb(255, 255, 255)" && bg !== "transparent";
          return cls.includes("active") || cls.includes("selected") || isColored;
        });
        const rawTabText = activeTabEl ? (activeTabEl.textContent || "").trim() : "Overdue Works";
        const countMatch = rawTabText.match(/\((\d+)\)/);
        const countSuffix = countMatch ? ` (${countMatch[1]})` : "";

        const isEtsTab = /^ets\b/i.test(rawTabText) || (typeof ODM_STATE !== "undefined" && ODM_STATE.activeTab === "ets");
        const isAllTab = /^all\b/i.test(rawTabText) || (typeof ODM_STATE !== "undefined" && ODM_STATE.activeTab === "all");

        let activeTabText = `Overdue Without ETS${countSuffix}`;
        let centerStampText = "OVERDUE WITHOUT ETS — STATUS 'P' ONLY (ETS STRICTLY EXCLUDED)";
        let centerStampClass = "is-od";
        let rightBadgeClass = "is-od";

        if (isEtsTab) {
          activeTabText = `ETS Only${countSuffix}`;
          centerStampText = "ETS ONLY — ESTIMATION TO BE SANCTIONED (NOT COUNTED AS OVERDUE)";
          centerStampClass = "is-ets";
          rightBadgeClass = "is-ets";
        } else if (isAllTab) {
          activeTabText = `All Works${countSuffix}`;
          centerStampText = "ALL ASSIGNED WORKS — OVERDUE ('P') & ETS TRACKED SEPARATELY";
          centerStampClass = "is-all";
          rightBadgeClass = "is-all";
        }

        // Grab summary bar HTML
        const summaryHtml = dlg.querySelector("#odm-summary-bar")?.innerHTML || "";

        // Clone table, preserve cell colours, and keep Sl. No. & dates on one line
        const tableClone = tableEl.cloneNode(true);
        const origTds = tableEl.querySelectorAll("tbody td");
        const cloneTds = tableClone.querySelectorAll("tbody td");
        cloneTds.forEach((td, i) => {
          const origTd = origTds[i];
          if (origTd) {
            const col = window.getComputedStyle(origTd).color;
            if (col) td.style.color = col;
          }
          const txt = (td.textContent || "").trim();
          if (td.cellIndex === 0 || /^\d{2}-\d{2}-\d{4}$/.test(txt)) {
            td.style.whiteSpace = "nowrap";
          }
        });
        const tableHtml = tableClone.outerHTML;

        // Build filename & timestamp
        const now = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        const dateTag = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
        const timestamp = now.toLocaleString("en-IN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
        const safeFileName = `${titleText} - ${activeTabText} (${dateTag})`
          .replace(/[\\/:*?"<>|]+/g, "_")
          .replace(/\s+/g, " ")
          .trim();

        const printDocHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${safeFileName}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
  <style>
    @page {
      size: A4 landscape;
      margin: 7mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif;
      font-weight: 400;
      color: #0F172A;
      background: #FFFFFF;
    }
    .pdf-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      background: linear-gradient(90deg, #1E3A8A 0%, #1D4ED8 100%);
      color: #FFFFFF;
      padding: 9px 14px;
      border-radius: 6px 6px 0 0;
    }
    .pdf-banner-title {
      font-size: 12.5pt;
      line-height: 1.25;
      font-weight: 400;
      flex-shrink: 0;
    }
    .pdf-center-stamp {
      flex: 1;
      text-align: center;
      padding: 5px 12px;
      border-radius: 6px;
      font-size: 8.4pt;
      font-weight: 800 !important;
      letter-spacing: 0.35px;
      line-height: 1.25;
      text-transform: uppercase;
    }
    .pdf-center-stamp.is-od {
      background: #FEF08A;
      color: #7F1D1D;
      border: 1.5px solid #DC2626;
    }
    .pdf-center-stamp.is-ets {
      background: #D1FAE5;
      color: #064E3B;
      border: 1.5px solid #059669;
    }
    .pdf-center-stamp.is-all {
      background: #E0F2FE;
      color: #0F172A;
      border: 1.5px solid #93C5FD;
    }
    .pdf-banner-meta {
      text-align: right;
      font-size: 8.2pt;
      line-height: 1.35;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .pdf-tab-badge {
      display: inline-block;
      color: #FFFFFF;
      padding: 2.5px 9px;
      border-radius: 999px;
      font-size: 8pt;
      font-weight: 800 !important;
      margin-bottom: 2px;
    }
    .pdf-tab-badge.is-od {
      background: #DC2626;
    }
    .pdf-tab-badge.is-ets {
      background: #059669;
    }
    .pdf-tab-badge.is-all {
      background: #0F172A;
      border: 1px solid #93C5FD;
    }
    .pdf-summary {
      background: #F8FAFC;
      border: 1px solid #94A3B8;
      border-top: none;
      padding: 7px 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .pdf-disclaimer-strip {
      background: #FEF2F2;
      border: 1px solid #FCA5A5;
      border-top: none;
      border-left: 4.5px solid #B91C1C;
      padding: 5px 11px;
      margin-bottom: 8px;
      font-size: 7.4pt;
      line-height: 1.4;
      color: #7F1D1D;
    }
    .pdf-disclaimer-strip strong {
      font-weight: 800 !important;
      color: #991B1B;
    }
    .odm-chip-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 10px;
    }
    .odm-chip {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px;
      font-size: 8.5pt;
      font-weight: 400;
      color: #DC2626;
      padding-right: 10px;
      border-right: 1px solid #CBD5E1;
    }
    .odm-chip:last-child {
      border-right: none;
      padding-right: 0;
    }
    .odm-chip-label {
      color: #1E3A8A;
    }
    table.odm-table,
    table.odm-table * {
      font-weight: 400 !important;
    }
    table.odm-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      color: #0F172A;
    }
    table.odm-table thead {
      display: table-header-group;
    }
    table.odm-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    table.odm-table thead th {
      background: #DCE8F7 !important;
      color: #0F172A !important;
      text-align: center;
      padding: 6px 5px;
      border: 1px solid #64748B;
      line-height: 1.25;
      position: static !important;
    }
    table.odm-table td {
      padding: 5px 5px;
      border: 1px solid #94A3B8;
      text-align: center;
      vertical-align: middle;
      line-height: 1.35;
    }
    table.odm-table tbody tr:nth-child(even) {
      background: #F8FAFC;
    }
    table.odm-table td.odm-work-col {
      text-align: left;
      min-width: 180px;
      max-width: 280px;
      white-space: normal;
      line-height: 1.35;
    }
    .pkg-cell-box {
      background: #EFF6FF;
      border-left: 3px solid #2563EB;
      padding: 4px 6px;
      border-radius: 4px;
    }
    .pkg-header-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-bottom: 4px;
    }
    .pkg-count-pill,
    .pkg-code-pill {
      display: inline-block;
      background: #2563EB;
      color: #FFFFFF;
      font-size: 6.8pt;
      padding: 1.5px 6px;
      border-radius: 999px;
    }
    .pkg-works-list {
      margin: 0;
      padding-left: 16px;
      font-size: 7.5pt;
      line-height: 1.35;
    }
    .pkg-works-list li {
      margin-bottom: 2px;
    }
  </style>
</head>
<body>
  <div class="pdf-banner">
    <div class="pdf-banner-title">${titleText}</div>
    <div class="pdf-center-stamp ${centerStampClass}">${centerStampText}</div>
    <div class="pdf-banner-meta">
      <div class="pdf-tab-badge ${rightBadgeClass}">${activeTabText}</div>
      <div>Generated: ${timestamp}</div>
    </div>
  </div>
  <div class="pdf-summary">${summaryHtml}</div>
  <div class="pdf-disclaimer-strip">
    <strong>DATA SOURCE &amp; RESPONSIBILITY NOTICE:</strong> All figures and work statuses in this PDF are fetched directly from the <strong>MMR Progress Report Google Sheet</strong> without manual modification. Any incorrect date, wrong officer assignment, or outdated work status is the sole responsibility of the respective <strong>Division Data Entry Operator / Typist</strong>. Please correct errors directly in the source MMR spreadsheet.
  </div>
  ${tableHtml}
</body>
</html>`;

        // Hidden iframe for instant A4 Landscape print
        miPrintHtmlAsPdf(printDocHtml, safeFileName, "odm-pdf-print-frame");
      }

      document.addEventListener(
        "click",
        (e) => {
          const btn = e.target && e.target.closest ? e.target.closest("button") : null;
          if (!btn || !btn.closest(".odm-dialog")) return;
          const txt = (btn.textContent || "").trim();
          if (btn.dataset.odmPdfBtn === "1" || /download\s*csv/i.test(txt)) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            exportModalToFormattedPdf();
          }
        },
        true
      );

      let initialized = false;
   const init = () => {
     if (initialized) return;
     initialized = true;
     relabelCsvButton();
     const overlay = document.querySelector(".odm-overlay");
     if (overlay) {
       new MutationObserver(relabelCsvButton).observe(overlay, {
         attributes: true,
         childList: true,
         subtree: true
       });
     }
   };

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
      } else {
        init();
      }
      window.addEventListener("load", init);
    })();
  // Add 1-click "Download JPG" button to every Executive Leaderboard card
    (function addLeaderboardJpgExport() {
      function loadHtml2Canvas() {
        if (typeof window.html2canvas === "function") return Promise.resolve();
        return new Promise((resolve, reject) => {
          const src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
          const existing = document.querySelector(`script[src="${src}"]`);
          if (existing) {
            existing.addEventListener("load", () => resolve());
            existing.addEventListener("error", reject);
            return;
          }
          const s = document.createElement("script");
          s.src = src;
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("Failed to load html2canvas"));
          document.head.appendChild(s);
        });
      }

      async function downloadCardAsJpg(cardEl, titleText, btn) {
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Saving...";
        try {
          await loadHtml2Canvas();
          if (document.fonts && document.fonts.ready) {
            await Promise.race([
              document.fonts.ready,
              new Promise((r) => setTimeout(r, 800))
            ]);
          }

          const canvas = await window.html2canvas(cardEl, {
            scale: 2.5,
            useCORS: true,
            backgroundColor: "#DCE4EE",
            logging: false,
            ignoreElements: (el) => el.classList && el.classList.contains("lb-jpg-btn")
          });

          const now = new Date();
          const pad = (n) => String(n).padStart(2, "0");
          const dateTag = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
          const safeName = `${titleText} (${dateTag})`
            .replace(/[\\/:*?"<>|]+/g, "_")
            .replace(/\s+/g, " ")
            .trim();

          if (typeof canvas.toBlob === "function") {
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
            if (blob) miDownloadBlob(blob, `${safeName}.jpg`);
          } else {
            const link = document.createElement("a");
            link.download = `${safeName}.jpg`;
            link.href = canvas.toDataURL("image/jpeg", 0.95);
            document.body.appendChild(link);
            link.click();
            link.remove();
          }
        } catch (err) {
          console.error("JPG export failed:", err);
          alert("Could not save image. Please check your internet connection and try again.");
        } finally {
          btn.disabled = false;
          btn.textContent = origText;
        }
      }

      function injectButtons() {
        const wrap = document.getElementById("p2-leaderboards-wrap");
        if (!wrap) return;
        wrap.querySelectorAll(".exec-lb-title").forEach((el) => {
          const txt = (el.textContent || "").trim();
          if (!/^Top\s+\d+\s+.*?(Highest|Least)\s+Overdue/i.test(txt)) return;

          const headerEl = el.parentElement;
          const cardEl = headerEl && headerEl.parentElement;
          if (!headerEl || !cardEl || headerEl.querySelector(".lb-jpg-btn")) return;

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lb-jpg-btn";
          btn.textContent = "Download JPG";
          btn.title = "Save this leaderboard card as a JPG image";
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            downloadCardAsJpg(cardEl, txt, btn);
          });

          if (headerEl.children.length >= 2) {
            headerEl.insertBefore(btn, headerEl.lastElementChild);
          } else {
            headerEl.appendChild(btn);
          }
        });
      }

      let initialized = false;
   const init = () => {
     if (initialized) return;
     initialized = true;
     injectButtons();
     const wrap = document.getElementById("p2-leaderboards-wrap");
     if (!wrap) return;
     let timer = null;
     new MutationObserver(() => {
       clearTimeout(timer);
       timer = setTimeout(injectButtons, 120);
     }).observe(wrap, { childList: true, subtree: true });
   };

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
      } else {
        init();
      }
      window.addEventListener("load", init);
    })();
  // =========================================================================
    // BESCOM REGISTRATION PENDING (SCP & TSP BOREWELL — CF & CP, NON-OVERDUE)
    // =========================================================================
    let BESCOM_MODAL_STATE = {
      aeName: "",
      activeTab: "all", // "all" | "CF" | "CP"
      rows: []
    };

    function isBescomRegMissing(val) {
      const s = String(val ?? "").replace(/\s+/g, " ").trim().toUpperCase();
      return !s || ["-", "--", "---", "NIL", "NA", "N/A", "NONE", "NULL", "NAN", "0", "ಇಲ್ಲ", "ಖಾಲಿ"].includes(s);
    }

    function getBescomPendingRows() {
      const d = document.getElementById("f-div")?.value || ALL_OPTION;
      const s = document.getElementById("f-subdiv")?.value || ALL_OPTION;
      const ee = document.getElementById("f-ee")?.value || ALL_OPTION;
      const ta = document.getElementById("f-ta")?.value || ALL_OPTION;
      const asOff = document.getElementById("f-as")?.value || ALL_OPTION;

      return (STATE.masterRows || []).filter((r) => {
        const sheetLow = String(r.sheet_name || "").toLowerCase().trim();
        const isTargetSheet = sheetLow === "scp (borewell)" || sheetLow === "tsp (borewell)";
        if (!isTargetSheet) return false;

        if (d !== ALL_OPTION && r.division_name !== d) return false;
        if (s !== ALL_OPTION && r.subdivision_name !== s) return false;
        if (ee !== ALL_OPTION && r.ee_name !== ee) return false;
        if (ta !== ALL_OPTION && r.ta_name !== ta) return false;
        if (asOff !== ALL_OPTION && r.as_name !== asOff) return false;

        if (r.is_overdue) return false;
        const st = String(r.status_raw || "").toUpperCase().trim();
        if (st !== "CF" && st !== "CP") return false;

        return isBescomRegMissing(r.bescom_reg);
      });
    }

    function renderBescomPendingSection() {
      const kpiEl = document.getElementById("bescom-kpi-strip");
      const wrapEl = document.getElementById("bescom-ae-table-wrap");
      const metaEl = document.getElementById("bescom-meta-text");
      if (!kpiEl || !wrapEl) return;

      const allPending = getBescomPendingRows();
      const totalCf = allPending.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CF").length;
      const totalCp = allPending.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CP").length;

      // Group by AE
      const aeMap = new Map();
      allPending.forEach((r) => {
        const ae = r.so_name || UNASSIGNED_LABEL;
        if (!aeMap.has(ae)) {
          aeMap.set(ae, { ae, cf: 0, cp: 0, total: 0, divs: new Set(), aees: new Set(), rows: [] });
        }
        const g = aeMap.get(ae);
        const st = String(r.status_raw || "").toUpperCase().trim();
        if (st === "CF") g.cf += 1;
        if (st === "CP") g.cp += 1;
        g.total += 1;
        if (r.division_name) g.divs.add(r.division_name);
        if (r.aee_name && r.aee_name !== UNASSIGNED_LABEL) g.aees.add(r.aee_name);
        g.rows.push(r);
      });

      const aeList = Array.from(aeMap.values()).sort(
        (a, b) => (b.total - a.total) || (b.cf - a.cf) || (b.cp - a.cp) || a.ae.localeCompare(b.ae)
      );

      kpiEl.innerHTML = `
        <div class="kpi-card kpi-amber">
          <div class="kpi-label">AEs with Pending BESCOM Reg.</div>
          <div class="kpi-val">${aeList.length.toLocaleString()}</div>
        </div>
        <div class="kpi-card kpi-teal">
          <div class="kpi-label">Total</div>
          <div class="kpi-val">${allPending.length.toLocaleString()}</div>
        </div>
        <div class="kpi-card kpi-rose">
          <div class="kpi-label">CF Works (Empty BESCOM Reg.)</div>
          <div class="kpi-val">${totalCf.toLocaleString()}</div>
        </div>
        <div class="kpi-card kpi-sky">
          <div class="kpi-label">CP Works (Empty BESCOM Reg.)</div>
          <div class="kpi-val">${totalCp.toLocaleString()}</div>
        </div>
      `;

      const searchVal = (document.getElementById("bescom-ae-search")?.value || "").trim().toLowerCase();
      const filteredAEs = searchVal
        ? aeList.filter((g) => g.ae.toLowerCase().includes(searchVal) || Array.from(g.divs).some((x) => x.toLowerCase().includes(searchVal)))
        : aeList;

      if (metaEl) {
        metaEl.textContent = `Showing ${filteredAEs.length} of ${aeList.length} AEs • Sheets: SCP (Borewell) & TSP (Borewell)`;
      }

      if (!filteredAEs.length) {
        wrapEl.innerHTML = `<div class="filter-card" style="padding:14px;font-weight:700;text-align:center;">No pending CF / CP borewell works without BESCOM Registration Number found in the current scope.</div>`;
        return;
      }

      const tbodyHtml = filteredAEs.map((g, idx) => `
        <tr>
          <td class="ce-sl-cell">${idx + 1}</td>
          <td style="text-align:left;">
            <button type="button" class="bescom-ae-btn" data-bescom-ae="${escapeHtml(g.ae)}">
              <span>${escapeHtml(g.ae)}</span>
              <span style="font-size:0.70rem;opacity:0.8;">View →</span>
            </button>
          </td>
          <td class="ce-wrap-cell">${escapeHtml(Array.from(g.divs).join(", ") || "-")}</td>
          <td class="ce-wrap-cell">${escapeHtml(Array.from(g.aees).join(", ") || "-")}</td>
          <td><span class="bescom-badge-cf">${g.cf}</span></td>
          <td><span class="bescom-badge-cp">${g.cp}</span></td>
          <td style="font-weight:800;color:#991B1B;">${g.total}</td>
        </tr>
      `).join("");

      wrapEl.innerHTML = `
        <div class="ce-table-wrapper" style="max-height:480px;">
          <table class="ce-overdue-table">
            <thead>
              <tr>
                <th>Sl. No.</th>
                <th style="text-align:left;">Assistant Engineer (Click Name)</th>
                <th>Division</th>
                <th>Assistant Executive Engineer (AEE)</th>
                <th>CF (No BESCOM Reg.)</th>
                <th>CP (No BESCOM Reg.)</th>
                <th>Total Pending</th>
              </tr>
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
        </div>
      `;

      // Bind click & search once
      if (!wrapEl.dataset.bescomBound) {
        wrapEl.dataset.bescomBound = "1";
        wrapEl.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-bescom-ae]");
          if (!btn) return;
          openBescomAeModal(btn.getAttribute("data-bescom-ae"));
        });
      }
      const searchEl = document.getElementById("bescom-ae-search");
      if (searchEl && !searchEl.dataset.bescomBound) {
        searchEl.dataset.bescomBound = "1";
        let bescomTimer = null;
     searchEl.addEventListener("input", () => {
       clearTimeout(bescomTimer);
       bescomTimer = setTimeout(renderBescomPendingSection, 120);
     });
      }
    }

    function openBescomAeModal(aeName) {
      const rows = getBescomPendingRows().filter((r) => (r.so_name || UNASSIGNED_LABEL) === aeName);
      BESCOM_MODAL_STATE = { aeName, activeTab: "all", rows };
      renderBescomAeModal();
      const modal = document.getElementById("bescom-detail-modal");
      if (modal) {
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";
      }
    }

    function closeBescomAeModal() {
      const modal = document.getElementById("bescom-detail-modal");
      if (modal) {
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";
      }
    }

    function getBescomModalActiveRows() {
      if (BESCOM_MODAL_STATE.activeTab === "CF") {
        return BESCOM_MODAL_STATE.rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CF");
      }
      if (BESCOM_MODAL_STATE.activeTab === "CP") {
        return BESCOM_MODAL_STATE.rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CP");
      }
      return BESCOM_MODAL_STATE.rows;
    }

    function renderBescomAeModal() {
      const { aeName, activeTab, rows } = BESCOM_MODAL_STATE;
      const cfCnt = rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CF").length;
      const cpCnt = rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CP").length;
      const divs = Array.from(new Set(rows.map((r) => r.division_name).filter(Boolean))).join(", ") || "-";
      const aees = Array.from(new Set(rows.map((r) => r.aee_name).filter((x) => x && x !== UNASSIGNED_LABEL))).join(", ") || "-";

      document.getElementById("bdm-title").textContent = `BESCOM Registration Pending — AE: ${aeName}`;
      document.getElementById("bdm-summary-bar").innerHTML = `
        <div class="odm-chip-row">
          <span class="odm-chip"><span class="odm-chip-label">Assistant Engineer:</span> ${escapeHtml(aeName)}</span>
          <span class="odm-chip"><span class="odm-chip-label">Division:</span> ${escapeHtml(divs)}</span>
          <span class="odm-chip"><span class="odm-chip-label">AEE:</span> ${escapeHtml(aees)}</span>
        </div>
        <div class="odm-chip-row">
          <span class="odm-chip"><span class="odm-chip-label">CF Works (No BESCOM Reg.):</span> ${cfCnt}</span>
          <span class="odm-chip"><span class="odm-chip-label">CP Works (No BESCOM Reg.):</span> ${cpCnt}</span>
          <span class="odm-chip"><span class="odm-chip-label">Total Pending:</span> ${rows.length}</span>
          <span class="odm-chip"><span class="odm-chip-label">Sheets:</span> SCP (Borewell), TSP (Borewell)</span>
        </div>
      `;

      const tAll = document.getElementById("bdm-tab-all");
      const tCf = document.getElementById("bdm-tab-cf");
      const tCp = document.getElementById("bdm-tab-cp");
      if (tAll) { tAll.textContent = `All Pending (${rows.length})`; tAll.className = "odm-tab-btn" + (activeTab === "all" ? " active" : ""); }
      if (tCf) { tCf.textContent = `CF Works (${cfCnt})`; tCf.className = "odm-tab-btn" + (activeTab === "CF" ? " active-od" : ""); }
      if (tCp) { tCp.textContent = `CP Works (${cpCnt})`; tCp.className = "odm-tab-btn" + (activeTab === "CP" ? " active" : ""); }

      const activeRows = getBescomModalActiveRows();
      const bodyEl = document.getElementById("bdm-body");
      if (!activeRows.length) {
        bodyEl.innerHTML = `<div style="padding:24px;text-align:center;font-weight:700;color:#475569;">No works in this tab.</div>`;
        return;
      }

      const tbodyHtml = activeRows.map((r, idx) => {
        const st = String(r.status_raw || "").toUpperCase().trim();
        const badgeCls = st === "CF" ? "bescom-badge-cf" : "bescom-badge-cp";
        return `
          <tr>
            <td>${idx + 1}</td>
            <td class="odm-work-col">${escapeHtml(r.work_name || "-")}</td>
            <td><span class="${badgeCls}">${escapeHtml(st)}</span></td>
            <td>${escapeHtml(r.aee_name || "-")}</td>
            <td>${escapeHtml(r.sheet_name || "-")}</td>
            <td>${escapeHtml(r.division_name || "-")}</td>
            <td>${escapeHtml(r.subdivision_name || "-")}</td>
          </tr>
        `;
      }).join("");

      bodyEl.innerHTML = `
        <table class="odm-table">
          <thead>
            <tr>
              <th>Sl. No.</th>
              <th>ಕಾಮಗಾರಿ ಹೆಸರು (Work Name)</th>
              <th>Progress Status</th>
              <th>AEE Name</th>
              <th>Scheme Sheet</th>
              <th>Division</th>
              <th>Sub-division</th>
            </tr>
          </thead>
          <tbody>${tbodyHtml}</tbody>
        </table>
      `;
      bodyEl.scrollTop = 0;
    }

    async function exportBescomModalExcel() {
      const rows = getBescomModalActiveRows();
      if (!rows.length) return;
      try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
      const aoa = [
        ["Sl. No.", "Work Name", "Progress Status", "AEE Name", "Scheme Sheet", "Division", "Sub-division"]
      ];
      rows.forEach((r, i) => aoa.push([
        i + 1, r.work_name || "-", r.status_raw || "-", r.aee_name || "-", r.sheet_name || "-", r.division_name || "-", r.subdivision_name || "-"
      ]));
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = [{ wch: 8 }, { wch: 52 }, { wch: 15 }, { wch: 24 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "BESCOM_Pending");
      const safeAe = BESCOM_MODAL_STATE.aeName.replace(/[\\/:*?"<>|]/g, "_").slice(0, 35) || "AE";
      XLSX.writeFile(wb, `${safeAe}_BESCOM_Pending_${BESCOM_MODAL_STATE.activeTab}_${STATE.todayStr}.xlsx`);
    }

    function exportBescomModalPdf() {
      const dlg = document.querySelector("#bescom-detail-modal .odm-dialog");
      const tableEl = dlg?.querySelector("table.odm-table");
      if (!tableEl) return;

      const titleText = document.getElementById("bdm-title")?.textContent || "BESCOM Pending Works";
      const summaryHtml = document.getElementById("bdm-summary-bar")?.innerHTML || "";
      const safeName = titleText.replace(/[\\/:*?"<>|]+/g, "_").trim();
      const timestamp = new Date().toLocaleString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });

      const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${safeName}</title>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
        <style>
          @page { size: A4 landscape; margin: 7mm; }
          * { box-sizing: border-box; font-weight: 400 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { margin: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", sans-serif; color: #0F172A; }
          .pdf-banner { display:flex; justify-content:space-between; align-items:center; background:#B45309; color:#FFF; padding:8px 14px; border-radius:6px 6px 0 0; font-size:12pt; }
          .pdf-summary { background:#F8FAFC; border:1px solid #94A3B8; border-top:none; padding:6px 12px; margin-bottom:8px; font-size:8.5pt; }
          .odm-chip-row { display:flex; flex-wrap:wrap; gap:4px 12px; margin-bottom:3px; }
          .odm-chip { color:#DC2626; } .odm-chip-label { color:#1E3A8A; }
          table { width:100%; border-collapse:collapse; font-size:8pt; }
          thead { display:table-header-group; }
          th { background:#DCE8F7; border:1px solid #64748B; padding:6px 5px; text-align:center; }
          td { border:1px solid #94A3B8; padding:5px; text-align:center; vertical-align:middle; }
          td.odm-work-col { text-align:left; min-width:220px; }
        </style></head><body>
        <div class="pdf-banner"><div>${escapeHtml(titleText)}</div><div style="font-size:8pt;">Generated: ${timestamp}</div></div>
        <div class="pdf-summary">${summaryHtml}</div>
        ${tableEl.outerHTML}
      </body></html>`;

      miPrintHtmlAsPdf(html, titleText, "bdm-pdf-frame");
    }

    document.getElementById("bdm-close-btn")?.addEventListener("click", closeBescomAeModal);
    document.getElementById("bescom-detail-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "bescom-detail-modal") closeBescomAeModal();
    });
    document.getElementById("bdm-tab-all")?.addEventListener("click", () => { BESCOM_MODAL_STATE.activeTab = "all"; renderBescomAeModal(); });
    document.getElementById("bdm-tab-cf")?.addEventListener("click", () => { BESCOM_MODAL_STATE.activeTab = "CF"; renderBescomAeModal(); });
    document.getElementById("bdm-tab-cp")?.addEventListener("click", () => { BESCOM_MODAL_STATE.activeTab = "CP"; renderBescomAeModal(); });
    document.getElementById("bdm-dl-xlsx-btn")?.addEventListener("click", exportBescomModalExcel);
    document.getElementById("bdm-dl-pdf-btn")?.addEventListener("click", exportBescomModalPdf);
    // =========================================================================
    // SCP & TSP — WEEKLY TARGETS AND PROGRESS (FIREBASE BASELINE + AUTOSAVE REMARKS)
    // =========================================================================
    const SCP_TSP_STORAGE_KEY = "mi_scp_tsp_weekly_v1_local";
    let SCP_TSP_STATE = {
      loadedFromCloud: false,
      cloudLoadPromise: null,
      cloudFetchOk: false,
      cloudBaselineExists: false,
      activeWeekNo: 1,   // Live tracking week (only advances via Close Week & Next)
      weekNo: 1,         // Currently viewed week in dropdown (1..10)
      weekCommencing: "",
      weekDates: {},     // { "1": "YYYY-MM-DD", "2": "YYYY-MM-DD", ... }
      baselineDate: "",
      baseline: {},      // { safeKey: { scp: num, tsp: num } } — STRICTLY CONSTANT
      prevProgress: {},  // Fallback snapshot for activeWeekNo - 1
      weekHistory: {},   // { "w1": { weekCommencing, closedAt, cumProgress: { ... } } }
      remarks: {},       // { safeKey: "text" }
      renderedRows: [],
      grandTotal: null
    };

    function shiftIsoDays(isoStr, days) {
      if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return getScpTspTodayIso();
      const dt = new Date(`${isoStr}T00:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + days);
      return dt.toISOString().slice(0, 10);
    }

    function scpTspSafeKey(str) {
      let hash = 0;
      const s = String(str || "");
      for (let i = 0; i < s.length; i++) {
        hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
      }
      const ascii = s.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
      return `k_${Math.abs(hash).toString(36)}_${ascii || "row"}`;
    }

    function isScpWorkRow(r) {
      const h = String(r.hoa || "").toUpperCase().trim();
      const sh = String(r.sheet_name || "").toUpperCase().trim();
      return h.startsWith("SCP") || sh.startsWith("SCP");
    }

    function isTspWorkRow(r) {
      const h = String(r.hoa || "").toUpperCase().trim();
      const sh = String(r.sheet_name || "").toUpperCase().trim();
      return h.startsWith("TSP") || sh.startsWith("TSP");
    }

    function getScpTspTodayIso() {
      const d = new Date(Date.now() + 19800000);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const day = String(d.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
      function formatIsoToDDMMYYYY(isoStr) {
   if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || "-";
   const [y, m, d] = isoStr.split("-");
   return `${d}-${m}-${y}`;
 }
    function formatIsoToSlashDate(isoStr) {
      if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return "-";
      const [y, m, d] = isoStr.split("-");
      return `${d}/${m}/${y}`;
    }

    function formatScpTspWeekRange(isoStr) {
      if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return formatIsoToDDMMYYYY(isoStr);
      const endIso = shiftIsoDays(isoStr, 6);
      return `${formatIsoToSlashDate(isoStr)} to ${formatIsoToSlashDate(endIso)}`;
    }

    function updateScpTspWeekEndLabel(isoStr) {
      const el = document.getElementById("scp-tsp-week-end-lbl");
      if (!el) return;
      if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
        el.textContent = "";
        return;
      }
      const endIso = shiftIsoDays(isoStr, 6);
      el.textContent = formatIsoToSlashDate(endIso);
    }

    function setScpTspSaveBadge(text, state = "ok") {
      const el = document.getElementById("scp-tsp-save-status");
      if (!el) return;
      el.textContent = text;
      el.style.background = state === "saving" ? "#FEF3C7" : (state === "err" ? "#FEE2E2" : "#DCFCE7");
      el.style.color = state === "saving" ? "#92400E" : (state === "err" ? "#991B1B" : "#166534");
      el.style.borderColor = state === "saving" ? "#F59E0B" : (state === "err" ? "#F87171" : "#86EFAC");
    }

    function saveScpTspLocalBackup() {
      try {
        localStorage.setItem(SCP_TSP_STORAGE_KEY, JSON.stringify({
          activeWeekNo: SCP_TSP_STATE.activeWeekNo,
          weekNo: SCP_TSP_STATE.weekNo,
          weekCommencing: SCP_TSP_STATE.weekCommencing,
          weekDates: SCP_TSP_STATE.weekDates,
          baselineDate: SCP_TSP_STATE.baselineDate,
          baseline: SCP_TSP_STATE.baseline,
          prevProgress: SCP_TSP_STATE.prevProgress,
          weekHistory: SCP_TSP_STATE.weekHistory,
          remarks: SCP_TSP_STATE.remarks
        }));
      } catch (_) {}
    }

    function loadScpTspLocalBackup() {
      try {
        const raw = localStorage.getItem(SCP_TSP_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    }

    async function loadScpTspCloudState() {
      if (SCP_TSP_STATE.loadedFromCloud) return;
      if (SCP_TSP_STATE.cloudLoadPromise) return SCP_TSP_STATE.cloudLoadPromise;

      SCP_TSP_STATE.cloudLoadPromise = (async () => {
        const local = loadScpTspLocalBackup();
        if (local) {
          SCP_TSP_STATE.activeWeekNo = Number(local.activeWeekNo || local.weekNo) || 1;
          SCP_TSP_STATE.weekNo = SCP_TSP_STATE.activeWeekNo;
          SCP_TSP_STATE.weekCommencing = local.weekCommencing || getScpTspTodayIso();
          SCP_TSP_STATE.weekDates = local.weekDates || {};
          SCP_TSP_STATE.baselineDate = local.baselineDate || "";
          SCP_TSP_STATE.baseline = local.baseline || {};
          SCP_TSP_STATE.prevProgress = local.prevProgress || {};
          SCP_TSP_STATE.weekHistory = local.weekHistory || {};
          SCP_TSP_STATE.remarks = local.remarks || {};
        } else {
          SCP_TSP_STATE.weekCommencing = getScpTspTodayIso();
        }

        const fbUrl = typeof getFirebaseBaseUrl === "function" ? getFirebaseBaseUrl() : "";
        if (fbUrl) {
          try {
            const resp = await fetchWithTimeout(`${fbUrl}/mi_scp_tsp_weekly_v1.json`, { cache: "no-store" }, 7000);
            if (resp.ok) {
              SCP_TSP_STATE.cloudFetchOk = true;
              const cloud = await resp.json();
              if (cloud && typeof cloud === "object") {
                if (cloud.baseline && typeof cloud.baseline === "object" && Object.keys(cloud.baseline).length > 0) {
               SCP_TSP_STATE.baseline = cloud.baseline;
               SCP_TSP_STATE.cloudBaselineExists = true;
             }
             if (cloud.baselineWorks && typeof cloud.baselineWorks === "object") SCP_TSP_STATE.baselineWorks = cloud.baselineWorks;
                if (cloud.prevProgress && typeof cloud.prevProgress === "object") SCP_TSP_STATE.prevProgress = cloud.prevProgress;
                if (cloud.weekHistory && typeof cloud.weekHistory === "object") SCP_TSP_STATE.weekHistory = cloud.weekHistory;
                if (cloud.remarks && typeof cloud.remarks === "object") SCP_TSP_STATE.remarks = cloud.remarks;

                const hasPrevNonZero = Object.values(SCP_TSP_STATE.prevProgress || {}).some((p) => (Number(p?.scp) || 0) !== 0 || (Number(p?.tsp) || 0) !== 0);
                if (cloud.meta) {
                  let cloudActive = Number(cloud.meta.activeWeekNo || cloud.meta.weekNo) || 1;
                  // Auto-recover if Week 1 was closed before weekHistory existed
                  if (!cloud.meta.activeWeekNo && cloudActive === 1 && hasPrevNonZero) cloudActive = 2;
                  SCP_TSP_STATE.activeWeekNo = Math.max(1, Math.min(10, cloudActive));
                  SCP_TSP_STATE.weekNo = SCP_TSP_STATE.activeWeekNo;
                  SCP_TSP_STATE.weekCommencing = cloud.meta.weekCommencing || SCP_TSP_STATE.weekCommencing || getScpTspTodayIso();
                  SCP_TSP_STATE.weekDates = (cloud.meta.weekDates && typeof cloud.meta.weekDates === "object") ? cloud.meta.weekDates : {};
                  SCP_TSP_STATE.baselineDate = cloud.meta.baselineDate || SCP_TSP_STATE.baselineDate || "";
                }
                if (!SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo)]) {
                  SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo)] = SCP_TSP_STATE.weekCommencing;
                }
                if (SCP_TSP_STATE.activeWeekNo > 1) {
                  const prevKey = `w${SCP_TSP_STATE.activeWeekNo - 1}`;
                  if (!SCP_TSP_STATE.weekHistory[prevKey] && hasPrevNonZero) {
                    SCP_TSP_STATE.weekHistory[prevKey] = {
                      weekCommencing: SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo - 1)] || shiftIsoDays(SCP_TSP_STATE.weekCommencing, -7),
                      cumProgress: SCP_TSP_STATE.prevProgress
                    };
                  }
                }
                saveScpTspLocalBackup();
              }
            }
          } catch (e) {
            console.warn("SCP/TSP cloud load fallback to local (baseline protected):", e);
          }
        }

        SCP_TSP_STATE.loadedFromCloud = true;
        SCP_TSP_STATE.cloudLoadPromise = null;
      })();

      return SCP_TSP_STATE.cloudLoadPromise;
    }

    async function saveScpTspCloudPath(subPath, payload) {
      saveScpTspLocalBackup();
      const fbUrl = typeof getFirebaseBaseUrl === "function" ? getFirebaseBaseUrl() : "";
      if (!fbUrl) {
        setScpTspSaveBadge("Saved Locally", "ok");
        return false;
      }
      const adminPass = typeof window.getMiAdminPass === "function"
        ? window.getMiAdminPass("save SCP/TSP changes")
        : "";
      if (!adminPass) {
        setScpTspSaveBadge("Admin password required", "err");
        return false;
      }
      setScpTspSaveBadge("Saving...", "saving");
      try {
        const resp = await fbWrite(`mi_scp_tsp_weekly_v1/${subPath}`, "PUT", payload, { timeoutMs: 8000, adminPass });
        if (resp.ok) {
          setScpTspSaveBadge("Autosaved ✓", "ok");
          return true;
        }
        if (resp.status === 403) {
          if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
          setScpTspSaveBadge("Wrong admin password", "err");
          alert("Incorrect admin password. Changes were not saved to cloud.");
          return false;
        }
        setScpTspSaveBadge("Saved Locally (Cloud retry)", "err");
        return false;
      } catch (_) {
        setScpTspSaveBadge("Saved Locally (Offline)", "err");
        return false;
      }
    }

    function aggregateCurrentScpTspGroups(sourceRows, includeLockedBaseline = true) {
      const clean = (v) => {
        const s = String(v ?? "").trim();
        if (!s || s === UNSPECIFIED_LABEL || s === UNASSIGNED_LABEL) return "-";
        return s;
      };
      // Read raw uncollapsed rows so mixed-status packages count only works with Status = "CP"
      const rawPool = (Array.isArray(STATE.masterRows) && STATE.masterRows.length)
        ? STATE.masterRows
        : (sourceRows || []);
      const lockedMap = (includeLockedBaseline && SCP_TSP_STATE && SCP_TSP_STATE.baseline)
        ? SCP_TSP_STATE.baseline
        : {};
      const map = new Map();

      rawPool.forEach((r) => {
        const isScp = isScpWorkRow(r);
        const isTsp = isTspWorkRow(r);
        if (!isScp && !isTsp) return;

        const statusUp = String(r.status_raw || "").toUpperCase().trim();
     const isEligible = statusUp !== "CF";

     const div = clean(r.division_name);
     const sub = clean(r.subdivision_name);
     const ae = clean(r.so_name);
     const aee = clean(r.aee_name);
     const ee = clean(r.ee_name);
     const safeKey = scpTspSafeKey(`${div}||${sub}||${ae}||${aee}`);

     const lockedBase = lockedMap[safeKey];
     const hasLockedBase = Boolean(
       lockedBase && ((Number(lockedBase.scp) || 0) !== 0 || (Number(lockedBase.tsp) || 0) !== 0)
     );
     if (!isEligible && !hasLockedBase) return;

     if (!map.has(safeKey)) {
       map.set(safeKey, {
         safeKey, div, sub, ae, aee, ee,
         curScpBal: 0, curTspBal: 0, scpCnt: 0, tspCnt: 0
       });
     }
     const g = map.get(safeKey);
     if (g.ee === "-" && ee !== "-") g.ee = ee;
     if (isEligible) {
       const bal = (Number(r.bal_to_complete) || 0) - (Number(r.pending_bill) || 0);
       if (isScp) { g.curScpBal += bal; g.scpCnt += 1; }
       if (isTsp) { g.curTspBal += bal; g.tspCnt += 1; }
     }
      });

      const hasNonZeroVal = (v) => Math.abs(Number(v) || 0) >= 0.005;
      return Array.from(map.values())
        .filter((g) => {
          if (hasNonZeroVal(g.curScpBal) || hasNonZeroVal(g.curTspBal)) return true;
          if (includeLockedBaseline) {
            const lb = lockedMap[g.safeKey];
            if (lb && (hasNonZeroVal(lb.scp) || hasNonZeroVal(lb.tsp))) return true;
          }
          return false;
        })
        .sort((a, b) =>
          a.div.localeCompare(b.div) ||
          scpTspNormName(a.ee).localeCompare(scpTspNormName(b.ee)) ||
          scpTspNormName(a.aee).localeCompare(scpTspNormName(b.aee)) ||
          scpTspNormName(a.ae).localeCompare(scpTspNormName(b.ae)) ||
          a.sub.localeCompare(b.sub)
        );
    }

    function scpTspNormName(s) {
      return String(s || "")
        .replace(/^(?:ಶ್ರೀಮತಿ|ಶ್ರೀ|sri|smt|mr|ms|dr)[\s.\-,]*/i, "")
        .replace(/[\s.,\-_]+/g, " ")
        .trim()
        .toLowerCase();
    }
    function isScpTspEmptyName(s) {
   const raw = String(s ?? "").trim();
   if (!raw || raw === "-" || raw === "—" || raw === "–") return true;
   if (/^(?:unassigned|not\s+specified|nil|na|n\/a|none|nan|null|0|ಇಲ್ಲ|ಖಾಲಿ)\b/i.test(raw)) return true;
   return scpTspNormName(raw) === "";
 }

 function countUniqueScpTspOfficers(rows) {
   const uniqueNames = new Set();
   (rows || []).forEach((r) => {
     if (!r || isScpTspEmptyName(r.ae)) return;
     const norm = scpTspNormName(r.ae);
     if (norm) uniqueNames.add(norm);
   });
   return uniqueNames.size;
 }

    function buildScpTspEeAeeSubtotalBlocks(rows) {
      const r2 = (n) => Number((Number(n) || 0).toFixed(2));
      const makeSum = (div, extra) => ({
        div,
        ...extra,
        subs: [],
        divSub: "",
        aeSet: new Set(),
        aeCount: 0,
        aeeCount: 0,
        baseScp: 0, baseTsp: 0,
        prevScpTgt: 0, prevScpPrg: 0, prevTspTgt: 0, prevTspPrg: 0,
        prevRemScp: 0, prevRemTsp: 0,
        wkScpTgt: 0, wkScpPrg: 0, wkTspTgt: 0, wkTspPrg: 0,
        cumScpTgt: 0, cumScpPrg: 0, cumTspTgt: 0, cumTspPrg: 0,
        curScpBal: 0, curTspBal: 0,
        combTgt: 0, combPrg: 0, combRemBal: 0, combPct: 0
      });

      const addRowToSum = (s, r) => {
        if (!isScpTspEmptyName(r.ae)) {
     s.aeSet.add(scpTspNormName(r.ae));
     s.aeCount = s.aeSet.size;
   }
        if (r.sub && r.sub !== "-" && !s.subs.includes(r.sub)) s.subs.push(r.sub);
        s.divSub = `${s.div} / ${s.subs.length ? s.subs.join(", ") : "-"}`;
        s.baseScp = r2(s.baseScp + r.baseScp);
        s.baseTsp = r2(s.baseTsp + r.baseTsp);
        s.prevScpTgt = r2(s.prevScpTgt + r.prevScpTgt);
        s.prevScpPrg = r2(s.prevScpPrg + r.prevScpPrg);
        s.prevTspTgt = r2(s.prevTspTgt + r.prevTspTgt);
        s.prevTspPrg = r2(s.prevTspPrg + r.prevTspPrg);
        s.prevRemScp = r2(s.prevRemScp + r.prevRemScp);
        s.prevRemTsp = r2(s.prevRemTsp + r.prevRemTsp);
        s.wkScpTgt = r2(s.wkScpTgt + r.wkScpTgt);
        s.wkScpPrg = r2(s.wkScpPrg + r.wkScpPrg);
        s.wkTspTgt = r2(s.wkTspTgt + r.wkTspTgt);
        s.wkTspPrg = r2(s.wkTspPrg + r.wkTspPrg);
        s.cumScpTgt = r2(s.cumScpTgt + r.cumScpTgt);
        s.cumScpPrg = r2(s.cumScpPrg + r.cumScpPrg);
        s.cumTspTgt = r2(s.cumTspTgt + r.cumTspTgt);
        s.cumTspPrg = r2(s.cumTspPrg + r.cumTspPrg);
        s.curScpBal = r2(s.curScpBal + r.curScpBal);
        s.curTspBal = r2(s.curTspBal + r.curTspBal);
        s.combTgt = r2(s.combTgt + r.combTgt);
        s.combPrg = r2(s.combPrg + r.combPrg);
        s.combRemBal = r2(s.combRemBal + r.combRemBal);
      };

      const eeBlocks = [];
      let curEe = null;
      let curAee = null;

      const closeAee = () => {
        if (!curAee) return;
        curAee.sub.combPct = curAee.sub.combTgt > 0 ? r2((curAee.sub.combPrg / curAee.sub.combTgt) * 100) : 0;
        if (curEe) {
          curEe.aeeBlocks.push(curAee);
          curEe.sub.aeeCount = curEe.aeeBlocks.length;
        }
        curAee = null;
      };

      const closeEe = () => {
        closeAee();
        if (!curEe) return;
        curEe.sub.combPct = curEe.sub.combTgt > 0 ? r2((curEe.sub.combPrg / curEe.sub.combTgt) * 100) : 0;
        eeBlocks.push(curEe);
        curEe = null;
      };

      (rows || []).forEach((r) => {
        const eeName = r.ee || "-";
        const eeKey = `${r.div}||${scpTspNormName(eeName)}`;
        const aeeKey = `${eeKey}||${scpTspNormName(r.aee)}`;

        if (!curEe || curEe.eeKey !== eeKey) {
          closeEe();
          curEe = { eeKey, aeeBlocks: [], sub: makeSum(r.div, { ee: eeName }) };
        }
        if (!curAee || curAee.aeeKey !== aeeKey) {
          closeAee();
          curAee = { aeeKey, rows: [], sub: makeSum(r.div, { aee: r.aee, ee: eeName }) };
        }

        curAee.rows.push(r);
        addRowToSum(curAee.sub, r);
        addRowToSum(curEe.sub, r);
      });

      closeEe();
      return eeBlocks;
    }

    async function ensureScpTspBaselineInitialized(forceRelock = false) {
      const hasLocalBaseline = SCP_TSP_STATE.baseline && Object.keys(SCP_TSP_STATE.baseline).length > 0;
      if (!forceRelock) {
        if (hasLocalBaseline || SCP_TSP_STATE.cloudBaselineExists || !SCP_TSP_STATE.cloudFetchOk) return true;
      }

      const allGroups = aggregateCurrentScpTspGroups(STATE.masterRows || [], !forceRelock);
      if (!allGroups.length) {
        if (forceRelock) {
          alert("No eligible SCP/TSP works (all statuses except 'CF') were found in the loaded data. Make sure data has finished loading.");
        }
        return false;
      }

      const newBaseline = {};
      const newBaselineWorks = {};
      const newPrev = {};
      const keyByGroup = new Map();
      const normKey = (d, s, ae, aee) => [d, s, ae, aee].map((v) => String(v || "").trim() || "-").join("||");
      allGroups.forEach((g) => {
        newBaseline[g.safeKey] = {
          scp: Number(g.curScpBal.toFixed(2)),
          tsp: Number(g.curTspBal.toFixed(2))
        };
        newBaselineWorks[g.safeKey] = [];
        newPrev[g.safeKey] = { scp: 0, tsp: 0 };
        keyByGroup.set(normKey(g.div, g.sub, g.ae, g.aee), g.safeKey);
      });
      (STATE.masterRows || []).forEach((m) => {
        if (!m || String(m.status_raw || "").toUpperCase().trim() === "CF") return;
        const sk = keyByGroup.get(normKey(m.division_name, m.subdivision_name, m.so_name, m.aee_name));
        if (!sk) return;
        const isScp = (typeof isScpWorkRow === "function") ? isScpWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("SCP") || String(m.sheet_name || "").toUpperCase().startsWith("SCP"));
        const isTsp = (typeof isTspWorkRow === "function") ? isTspWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("TSP") || String(m.sheet_name || "").toUpperCase().startsWith("TSP"));
        if (!isScp && !isTsp) return;
        const b = Number((Number(m.bal_to_complete) || 0).toFixed(2));
        const p = Number((Number(m.pending_bill) || 0).toFixed(2));
        const n = Number((b - p).toFixed(2));
        if (isScp) newBaselineWorks[sk].push(["S", String(m.hoa || "-"), String(m.work_name || "-"), String(m.status_raw || "-"), b, p, n]);
        if (isTsp) newBaselineWorks[sk].push(["T", String(m.hoa || "-"), String(m.work_name || "-"), String(m.status_raw || "-"), b, p, n]);
      });

      SCP_TSP_STATE.baseline = newBaseline;
      SCP_TSP_STATE.baselineWorks = newBaselineWorks;
      SCP_TSP_STATE.cloudBaselineExists = true;
      SCP_TSP_STATE.baselineDate = STATE.todayStr || formatIsoToDDMMYYYY(getScpTspTodayIso());
      if (forceRelock) {
        const todayIso = getScpTspTodayIso();
        SCP_TSP_STATE.activeWeekNo = 1;
        SCP_TSP_STATE.weekNo = 1;
        SCP_TSP_STATE.weekCommencing = todayIso;
        SCP_TSP_STATE.weekDates = { "1": todayIso };
        SCP_TSP_STATE.prevProgress = newPrev;
        SCP_TSP_STATE.weekHistory = {};
      }

      await Promise.all([
        saveScpTspCloudPath("baseline", SCP_TSP_STATE.baseline),
        saveScpTspCloudPath("baselineWorks", SCP_TSP_STATE.baselineWorks),
        saveScpTspCloudPath("prevProgress", SCP_TSP_STATE.prevProgress),
        saveScpTspCloudPath("weekHistory", SCP_TSP_STATE.weekHistory),
        saveScpTspCloudPath("meta", {
          activeWeekNo: SCP_TSP_STATE.activeWeekNo,
          weekNo: SCP_TSP_STATE.activeWeekNo,
          weekCommencing: SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo)] || SCP_TSP_STATE.weekCommencing || getScpTspTodayIso(),
          weekDates: SCP_TSP_STATE.weekDates,
          baselineDate: SCP_TSP_STATE.baselineDate
        })
      ]);
      return true;
    }

    async function renderScpTspWeeklySection() {
      const wrap = document.getElementById("scp-tsp-table-wrap");
      if (!wrap) return;

      await loadScpTspCloudState();
      await ensureScpTspBaselineInitialized(false);

      const weekIdx = Math.max(1, Math.min(10, Number(SCP_TSP_STATE.weekNo) || 1));
      const activeIdx = Math.max(1, Math.min(10, Number(SCP_TSP_STATE.activeWeekNo) || 1));
      const closedSnap = SCP_TSP_STATE.weekHistory?.[`w${weekIdx}`] || null;
      const isViewingClosedWeek = Boolean(weekIdx < activeIdx && closedSnap && closedSnap.cumProgress);

      const activeDate = SCP_TSP_STATE.weekDates?.[String(activeIdx)] || SCP_TSP_STATE.weekCommencing || getScpTspTodayIso();
      const displayWeekDate = isViewingClosedWeek
        ? (closedSnap.weekCommencing || SCP_TSP_STATE.weekDates?.[String(weekIdx)] || shiftIsoDays(activeDate, (weekIdx - activeIdx) * 7))
        : (SCP_TSP_STATE.weekDates?.[String(weekIdx)] || shiftIsoDays(activeDate, (weekIdx - activeIdx) * 7));
      SCP_TSP_STATE.weekCommencing = displayWeekDate;

      const weekSel = document.getElementById("scp-tsp-week-no");
      const dateInp = document.getElementById("scp-tsp-week-date");
      const rollBtn = document.getElementById("scp-tsp-rollover-btn");
      if (weekSel && Number(weekSel.value) !== weekIdx) weekSel.value = String(weekIdx);
      if (dateInp) {
        dateInp.value = displayWeekDate;
        dateInp.disabled = isViewingClosedWeek;
      }
      updateScpTspWeekEndLabel(displayWeekDate);
      if (rollBtn) {
        rollBtn.textContent = weekIdx !== activeIdx
          ? `Go to Live Week ${activeIdx} →`
          : `🔒 Close Week ${activeIdx} & Next →`;
      }

      if (!window._awCollapsedCache || window._awCollapsedCache.ref !== STATE.masterRows) {
     window._awCollapsedCache = {
       ref: STATE.masterRows,
       rows: typeof collapsePackageRows === "function" ? collapsePackageRows(STATE.masterRows || []) : (STATE.masterRows || [])
     };
   }
   const scopeRows = window._awCollapsedCache.rows;
      const groups = aggregateCurrentScpTspGroups(scopeRows);

      const divSel = document.getElementById("scp-tsp-div-filter");
   const allDivs = Array.from(new Set(groups.map((g) => String(g.div || "").trim()).filter((d) => d && d !== "-"))).sort((a, b) => a.localeCompare(b));
   let pickedDiv = divSel?.value || "ALL";
   if (pickedDiv !== "ALL" && !allDivs.includes(pickedDiv)) pickedDiv = "ALL";
   if (divSel) {
     divSel.innerHTML = [`<option value="ALL">All Divisions (${allDivs.length})</option>`, ...allDivs.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`)].join("");
     divSel.value = pickedDiv;
     divSel.parentElement?.classList.toggle("is-filtered", pickedDiv !== "ALL");
   }
   const filteredGroups = pickedDiv !== "ALL" ? groups.filter((g) => String(g.div || "").trim() === pickedDiv) : groups;

      const r2 = (n) => Number((Number(n) || 0).toFixed(2));
      const prevWeekSnapMap = weekIdx === 1
        ? null
        : (SCP_TSP_STATE.weekHistory?.[`w${weekIdx - 1}`]?.cumProgress || (weekIdx === activeIdx ? SCP_TSP_STATE.prevProgress : null));

      const gt = {
        baseScp: 0, baseTsp: 0,
        prevScpTgt: 0, prevScpPrg: 0, prevTspTgt: 0, prevTspPrg: 0,
        wkScpTgt: 0, wkScpPrg: 0, wkTspTgt: 0, wkTspPrg: 0,
        cumScpTgt: 0, cumScpPrg: 0, cumTspTgt: 0, cumTspPrg: 0,
        combTgt: 0, combPrg: 0,
        curScpBal: 0, curTspBal: 0, prevRemScp: 0, prevRemTsp: 0
      };

      const computed = filteredGroups.map((g, idx) => {
        const baseObj = SCP_TSP_STATE.baseline[g.safeKey] || { scp: g.curScpBal, tsp: g.curTspBal };
        // STRICT RULE: Week 1 NEVER has a previous week (always 0.00)
        const prevObj = weekIdx === 1
          ? { scp: 0, tsp: 0 }
          : (prevWeekSnapMap?.[g.safeKey] || { scp: 0, tsp: 0 });

        const baseScp = r2(baseObj.scp);
        const baseTsp = r2(baseObj.tsp);
        const wk1Scp = r2((baseScp / 10) / 2);
        const wk1Tsp = r2((baseTsp / 10) / 2);
        const remAfterWk1Scp = Math.max(0, r2(baseScp - wk1Scp));
        const remAfterWk1Tsp = Math.max(0, r2(baseTsp - wk1Tsp));

        const calcCumTarget = (baseVal, wk1Val, remVal, w) => {
          if (w <= 0) return 0;
          if (w === 1) return wk1Val;
          if (w >= 10) return baseVal;
          return r2(Math.min(baseVal, wk1Val + (remVal * (w - 1)) / 9));
        };

        const prevScpTgt = weekIdx === 1 ? 0 : calcCumTarget(baseScp, wk1Scp, remAfterWk1Scp, weekIdx - 1);
        const prevTspTgt = weekIdx === 1 ? 0 : calcCumTarget(baseTsp, wk1Tsp, remAfterWk1Tsp, weekIdx - 1);
        const cumScpTgt = calcCumTarget(baseScp, wk1Scp, remAfterWk1Scp, weekIdx);
        const cumTspTgt = calcCumTarget(baseTsp, wk1Tsp, remAfterWk1Tsp, weekIdx);
        const baseWkScp = weekIdx === 1 ? wk1Scp : r2(cumScpTgt - prevScpTgt);
        const baseWkTsp = weekIdx === 1 ? wk1Tsp : r2(cumTspTgt - prevTspTgt);

        const prevScpPrg = weekIdx === 1 ? 0 : r2(prevObj.scp);
        const prevTspPrg = weekIdx === 1 ? 0 : r2(prevObj.tsp);
        const prevRemScp = r2(baseScp - prevScpPrg);
        const prevRemTsp = r2(baseTsp - prevTspPrg);

        const scpShortfall = r2(Math.max(0, prevScpTgt - prevScpPrg));
        const tspShortfall = r2(Math.max(0, prevTspTgt - prevTspPrg));

        const wkScpTgt = r2(Math.min(Math.max(0, baseScp - prevScpPrg), baseWkScp + scpShortfall));
        const wkTspTgt = r2(Math.min(Math.max(0, baseTsp - prevTspPrg), baseWkTsp + tspShortfall));

        // Closed past week -> frozen end-of-week snapshot; active week -> live MMR balance
        let cumScpPrg, cumTspPrg, curScpBal, curTspBal;
        if (isViewingClosedWeek) {
          const snapObj = closedSnap.cumProgress[g.safeKey] || { scp: 0, tsp: 0 };
          cumScpPrg = r2(snapObj.scp);
          cumTspPrg = r2(snapObj.tsp);
          curScpBal = r2(baseScp - cumScpPrg);
          curTspBal = r2(baseTsp - cumTspPrg);
        } else {
          curScpBal = r2(g.curScpBal);
          curTspBal = r2(g.curTspBal);
          cumScpPrg = r2(baseScp - curScpBal);
          cumTspPrg = r2(baseTsp - curTspBal);
        }

        const wkScpPrg = r2(cumScpPrg - prevScpPrg);
        const wkTspPrg = r2(cumTspPrg - prevTspPrg);

        const combTgt = r2(cumScpTgt + cumTspTgt);
        const combPrg = r2(cumScpPrg + cumTspPrg);
        const combRemBal = r2(curScpBal + curTspBal);
        const combPct = combTgt > 0 ? r2((combPrg / combTgt) * 100) : 0;

        gt.baseScp += baseScp; gt.baseTsp += baseTsp;
        gt.prevScpTgt += prevScpTgt; gt.prevScpPrg += prevScpPrg;
        gt.prevTspTgt += prevTspTgt; gt.prevTspPrg += prevTspPrg;
        gt.wkScpTgt += wkScpTgt; gt.wkScpPrg += wkScpPrg;
        gt.wkTspTgt += wkTspTgt; gt.wkTspPrg += wkTspPrg;
        gt.cumScpTgt += cumScpTgt; gt.cumScpPrg += cumScpPrg;
        gt.cumTspTgt += cumTspTgt; gt.cumTspPrg += cumTspPrg;
        gt.combTgt += combTgt; gt.combPrg += combPrg;
        gt.curScpBal += curScpBal; gt.curTspBal += curTspBal;
        gt.prevRemScp += prevRemScp; gt.prevRemTsp += prevRemTsp;

        return {
          sl: idx + 1, safeKey: g.safeKey,
          div: g.div, sub: g.sub, ae: g.ae, aee: g.aee, ee: g.ee || "-",
          baseScp, baseTsp, baseWkScp, baseWkTsp, scpShortfall, tspShortfall,
          prevScpTgt, prevScpPrg, prevTspTgt, prevTspPrg, prevRemScp, prevRemTsp,
          wkScpTgt, wkScpPrg, wkTspTgt, wkTspPrg,
          cumScpTgt, cumScpPrg, cumTspTgt, cumTspPrg,
          curScpBal, curTspBal, combRemBal, combTgt, combPrg, combPct,
          remark: SCP_TSP_STATE.remarks[g.safeKey] || ""
        };
      }).filter((r) => (
        Math.abs(r.baseScp) >= 0.005 || Math.abs(r.baseTsp) >= 0.005 ||
        Math.abs(r.curScpBal) >= 0.005 || Math.abs(r.curTspBal) >= 0.005 ||
        Math.abs(r.prevScpPrg) >= 0.005 || Math.abs(r.prevTspPrg) >= 0.005 ||
        Math.abs(r.wkScpTgt) >= 0.005 || Math.abs(r.wkScpPrg) >= 0.005 ||
        Math.abs(r.wkTspTgt) >= 0.005 || Math.abs(r.wkTspPrg) >= 0.005 ||
        Math.abs(r.cumScpPrg) >= 0.005 || Math.abs(r.cumTspPrg) >= 0.005 ||
        Math.abs(r.combTgt) >= 0.005 || Math.abs(r.combPrg) >= 0.005
      )).map((r, i) => ({ ...r, sl: i + 1 }));

      gt.combPct = gt.combTgt > 0 ? r2((gt.combPrg / gt.combTgt) * 100) : 0;
      SCP_TSP_STATE.renderedRows = computed;
      SCP_TSP_STATE.grandTotal = gt;

      const metaEl = document.getElementById("scp-tsp-meta-info");
   if (metaEl) {
     const prgChipCls = gt.combPrg < -0.004 ? "neg" : "prg";
     metaEl.innerHTML = `
       <span class="st-meta-chip">Officers <b>${countUniqueScpTspOfficers(computed)}</b></span>
       <span class="st-meta-chip">Baseline <b>${escapeHtml(SCP_TSP_STATE.baselineDate || "-")}</b></span>
       <span class="st-meta-chip">Status <b>All Excl. CF</b></span>
       <span class="st-meta-chip accent">Combined Target <b>₹${gt.combTgt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L</b></span>
       <span class="st-meta-chip ${prgChipCls}">Combined Progress <b>₹${gt.combPrg.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L (${gt.combPct.toFixed(1)}%)</b></span>`;
   }

      if (!computed.length) {
        wrap.innerHTML = `<div class="filter-card" style="padding:14px;font-weight:700;">No SCP / TSP works match the current dashboard filters.</div>`;
        return;
      }

      const f2 = (n) => Number(n || 0).toFixed(2);
      const fmtNum = (n) => {
        const v = Number(n || 0);
        if (Math.abs(v) < 0.004) return `<span class="st-zero-val">0.00</span>`;
        if (v < -0.004) return `<span class="st-neg-val">${f2(v)}</span>`;
        return f2(v);
      };
      const fmtPctPill = (pct) => {
        const p = Number(pct || 0);
        const cls = p < -0.04 ? "neg" : (p >= 75 ? "high" : (p >= 35 ? "mid" : (p > 0.04 ? "low" : "zero")));
        return `<span class="st-pct-pill ${cls}">${p.toFixed(1)}%</span>`;
      };
      const bDateLbl = SCP_TSP_STATE.baselineDate || STATE.todayStr || "Baseline";

      const fmtPrgCell = (prg, remBal, showBal) => {
        if (!showBal) return fmtNum(prg);
        const v = Number(prg || 0);
        const valCls = v < -0.004 ? "st-neg-val" : (v > 0.004 ? "st-pos-val" : "");
        return `<div class="${valCls}">${f2(v)}</div><div class="st-bal-sub">(${f2(remBal)} bal.)</div>`;
      };
      const fmtWkTgtCell = (tgt, baseWk, shortfall) => {
        if (shortfall > 0.004) {
          return `<div><b>${f2(tgt)}</b></div><div class="st-cf-sub">(${f2(baseWk)}+${f2(shortfall)} c/f)</div>`;
        }
        return fmtNum(tgt);
      };

      const renderSubtotalCells = (s) => `
        <td>${fmtNum(s.baseScp)}</td>
        <td class="st-grp-end">${fmtNum(s.baseTsp)}</td>
        <td>${fmtNum(s.prevScpTgt)}</td>
        <td>${fmtPrgCell(s.prevScpPrg, s.prevRemScp, s.prevScpPrg !== 0)}</td>
        <td>${fmtNum(s.prevTspTgt)}</td>
        <td class="st-grp-end">${fmtPrgCell(s.prevTspPrg, s.prevRemTsp, s.prevTspPrg !== 0)}</td>
        <td>${fmtNum(s.wkScpTgt)}</td>
        <td>${fmtPrgCell(s.wkScpPrg, s.curScpBal, s.wkScpPrg !== 0)}</td>
        <td>${fmtNum(s.wkTspTgt)}</td>
        <td class="st-grp-end">${fmtPrgCell(s.wkTspPrg, s.curTspBal, s.wkTspPrg !== 0)}</td>
        <td>${fmtNum(s.cumScpTgt)}</td>
        <td>${fmtPrgCell(s.cumScpPrg, s.curScpBal, s.cumScpPrg !== 0)}</td>
        <td>${fmtNum(s.cumTspTgt)}</td>
        <td class="st-grp-end">${fmtPrgCell(s.cumTspPrg, s.curTspBal, s.cumTspPrg !== 0)}</td>
        <td>${fmtNum(s.combTgt)}</td>
        <td>${fmtPrgCell(s.combPrg, s.combRemBal, s.combPrg !== 0)}</td>
        <td class="st-grp-end">${fmtPctPill(s.combPct)}</td>
      `;

      const eeBlocks = buildScpTspEeAeeSubtotalBlocks(computed);
      const tbodyHtml = eeBlocks.map((eeBlk) => {
        const aeeSectionsHtml = eeBlk.aeeBlocks.map((blk) => {
          const cAttr = (r, col, extraCls = "") => {
            const v = Number(r[col] || 0);
            const isZero = col === "combPct" ? Math.abs(v) < 0.04 : Math.abs(v) < 0.004;
            if (isZero) return extraCls ? `class="${extraCls}"` : "";
            return `class="${extraCls ? extraCls + " " : ""}st-audit-cell" data-st-key="${escapeHtml(r.safeKey)}" data-st-col="${col}" title="Click for proof"`;
          };
          const aeRowsHtml = blk.rows.map((r) => `
            <tr>
              <td class="st-sl">${r.sl}</td>
              <td class="st-officer st-grp-end">
                <div class="st-div-line">${escapeHtml(r.div)} / ${escapeHtml(r.sub)}</div>
                <div class="st-role-row st-ae-line"><span class="st-role-tag ae">AE</span><span>${escapeHtml(r.ae)}</span></div>
                <div class="st-aee-line"><span class="st-sub-role-lbl">AEE:</span> ${escapeHtml(r.aee)}</div>
                <div class="st-ee-line"><span class="st-sub-role-lbl">EE:</span> ${escapeHtml(r.ee)}</div>
              </td>
              <td ${cAttr(r, "baseScp", "st-base")}>${fmtNum(r.baseScp)}</td>
              <td ${cAttr(r, "baseTsp", "st-base st-grp-end")}>${fmtNum(r.baseTsp)}</td>
              <td ${cAttr(r, "prevScpTgt")}>${fmtNum(r.prevScpTgt)}</td>
              <td ${cAttr(r, "prevScpPrg")}>${fmtPrgCell(r.prevScpPrg, r.prevRemScp, r.prevScpPrg !== 0)}</td>
              <td ${cAttr(r, "prevTspTgt")}>${fmtNum(r.prevTspTgt)}</td>
              <td ${cAttr(r, "prevTspPrg", "st-grp-end")}>${fmtPrgCell(r.prevTspPrg, r.prevRemTsp, r.prevTspPrg !== 0)}</td>
              <td ${cAttr(r, "wkScpTgt", "st-wk-col")}>${fmtWkTgtCell(r.wkScpTgt, r.baseWkScp, r.scpShortfall)}</td>
              <td ${cAttr(r, "wkScpPrg", "st-wk-col st-prg")}>${fmtPrgCell(r.wkScpPrg, r.curScpBal, r.wkScpPrg !== 0)}</td>
              <td ${cAttr(r, "wkTspTgt", "st-wk-col")}>${fmtWkTgtCell(r.wkTspTgt, r.baseWkTsp, r.tspShortfall)}</td>
              <td ${cAttr(r, "wkTspPrg", "st-wk-col st-prg st-grp-end")}>${fmtPrgCell(r.wkTspPrg, r.curTspBal, r.wkTspPrg !== 0)}</td>
              <td ${cAttr(r, "cumScpTgt", "st-cum")}>${fmtNum(r.cumScpTgt)}</td>
              <td ${cAttr(r, "cumScpPrg", "st-cum")}>${fmtPrgCell(r.cumScpPrg, r.curScpBal, r.cumScpPrg !== 0)}</td>
              <td ${cAttr(r, "cumTspTgt", "st-cum")}>${fmtNum(r.cumTspTgt)}</td>
              <td ${cAttr(r, "cumTspPrg", "st-cum st-grp-end")}>${fmtPrgCell(r.cumTspPrg, r.curTspBal, r.cumTspPrg !== 0)}</td>
              <td ${cAttr(r, "combTgt", "st-comb")}>${fmtNum(r.combTgt)}</td>
              <td ${cAttr(r, "combPrg", "st-comb")}>${fmtPrgCell(r.combPrg, r.combRemBal, r.combPrg !== 0)}</td>
              <td ${cAttr(r, "combPct", "st-pct st-grp-end")}>${fmtPctPill(r.combPct)}</td>
            </tr>
          `).join("");

          const s = blk.sub;
       const aeeSubHtml = `
         <tr class="st-aee-subtotal-row">
           <td></td>
           <td class="st-officer st-grp-end" style="padding-left:10px;">
             <div class="st-role-row"><span class="st-role-tag aee">AEE</span><span style="color:#B45309;font-size:0.68rem;font-weight:700;">Subtotal (${s.aeCount} ${s.aeCount === 1 ? "AE" : "AEs"})</span></div>
             <div style="color:#92400E;font-size:0.83rem;font-weight:800;line-height:1.32;margin:4px 0 3px 0;padding-left:7px;border-left:3px solid #D97706;">${escapeHtml(s.aee)}</div>
             <div style="color:#78350F;font-size:0.69rem;font-weight:600;padding-left:10px;">${escapeHtml(s.divSub)}</div>
           </td>
           ${renderSubtotalCells(s)}
         </tr>
       `;
       return aeRowsHtml + aeeSubHtml;
     }).join("");

     const eSub = eeBlk.sub;
     const eeSubHtml = `
       <tr class="st-ee-subtotal-row">
         <td></td>
         <td class="st-officer st-grp-end" style="padding-left:10px;">
           <div class="st-role-row"><span class="st-role-tag ee">EE</span><span style="color:#3730A3;font-size:0.68rem;font-weight:700;">Subtotal (${eSub.aeeCount} ${eSub.aeeCount === 1 ? "AEE" : "AEEs"}, ${eSub.aeCount} ${eSub.aeCount === 1 ? "AE" : "AEs"})</span></div>
           <div style="color:#312E81;font-size:0.83rem;font-weight:800;line-height:1.32;margin:4px 0 3px 0;padding-left:7px;border-left:3px solid #4F46E5;">${escapeHtml(eSub.ee)}</div>
           <div style="color:#4338CA;font-size:0.69rem;font-weight:600;padding-left:10px;">${escapeHtml(eSub.div)}</div>
         </td>
         ${renderSubtotalCells(eSub)}
       </tr>
     `;
        return aeeSectionsHtml + eeSubHtml;
      }).join("");

      const totRowHtml = `
        <tr class="st-total-row">
          <td></td>
          <td class="st-grp-end" style="text-align:left;padding-left:10px;">
            <div>GRAND TOTAL (${countUniqueScpTspOfficers(computed)} Officers)</div>
            <div style="font-size:0.64rem;color:#93C5FD;font-weight:700;">All amounts in ₹ Lakhs</div>
          </td>
          <td>${fmtNum(gt.baseScp)}</td>
          <td class="st-grp-end">${fmtNum(gt.baseTsp)}</td>
          <td>${fmtNum(gt.prevScpTgt)}</td>
          <td>${fmtPrgCell(gt.prevScpPrg, gt.prevRemScp, gt.prevScpPrg !== 0)}</td>
          <td>${fmtNum(gt.prevTspTgt)}</td>
          <td class="st-grp-end">${fmtPrgCell(gt.prevTspPrg, gt.prevRemTsp, gt.prevTspPrg !== 0)}</td>
          <td>${fmtNum(gt.wkScpTgt)}</td>
          <td>${fmtPrgCell(gt.wkScpPrg, gt.curScpBal, gt.wkScpPrg !== 0)}</td>
          <td>${fmtNum(gt.wkTspTgt)}</td>
          <td class="st-grp-end">${fmtPrgCell(gt.wkTspPrg, gt.curTspBal, gt.wkTspPrg !== 0)}</td>
          <td>${fmtNum(gt.cumScpTgt)}</td>
          <td>${fmtPrgCell(gt.cumScpPrg, gt.curScpBal, gt.cumScpPrg !== 0)}</td>
          <td>${fmtNum(gt.cumTspTgt)}</td>
          <td class="st-grp-end">${fmtPrgCell(gt.cumTspPrg, gt.curTspBal, gt.cumTspPrg !== 0)}</td>
          <td>${fmtNum(gt.combTgt)}</td>
          <td>${fmtPrgCell(gt.combPrg, gt.curScpBal + gt.curTspBal, gt.combPrg !== 0)}</td>
          <td class="st-grp-end">${fmtPctPill(gt.combPct)}</td>
        </tr>
      `;

      wrap.innerHTML = `
        <div class="ce-table-wrapper" style="max-height:620px;">
          <table class="scp-tsp-table">
            <thead>
              <tr class="st-hdr-top">
                <th rowspan="3" style="min-width:34px;width:34px;">Sl.<br>No.</th>
                <th rowspan="3" class="st-grp-end" style="min-width:168px;width:180px;">Division / Sub-Division<br>Name of AE / AEE / EE</th>
                <th colspan="2" rowspan="2" class="st-grp-end">Value of balance works<br>as on ${escapeHtml(bDateLbl)}<br><span class="st-hdr-unit">(₹ in Lakhs)</span></th>
                <th colspan="4" class="st-grp-end">Cumulative up to previous week<br><span class="st-hdr-unit">(₹ in Lakhs)</span></th>
                <th colspan="4" class="st-hdr-active st-grp-end"><span id="scp-tsp-cur-wk-title">Current week - Week ${weekIdx} (${escapeHtml(formatScpTspWeekRange(displayWeekDate))})</span><br><span class="st-hdr-unit">(₹ in Lakhs)</span></th>
                <th colspan="4" class="st-grp-end">Cumulative up to this week<br><span class="st-hdr-unit">(₹ in Lakhs)</span></th>
                <th colspan="3" rowspan="2" class="st-hdr-comb st-grp-end">Combined SCP + TSP<br>up to this week<br><span class="st-hdr-unit">(₹ in Lakhs)</span></th>
              </tr>
              <tr class="st-hdr-mid">
                <th colspan="2">SCP</th><th colspan="2" class="st-mid-tsp st-grp-end">TSP</th>
                <th colspan="2">SCP</th><th colspan="2" class="st-mid-tsp st-grp-end">TSP</th>
                <th colspan="2">SCP</th><th colspan="2" class="st-mid-tsp st-grp-end">TSP</th>
              </tr>
              <tr class="st-hdr-sub">
                <th>SCP</th><th class="st-grp-end">TSP</th>
                <th>Target</th><th>Progress</th><th>Target</th><th class="st-grp-end">Progress</th>
                <th>Target</th><th>Progress</th><th>Target</th><th class="st-grp-end">Progress</th>
                <th>Target</th><th>Progress</th><th>Target</th><th class="st-grp-end">Progress</th>
                <th>Target</th><th>Progress</th><th class="st-grp-end">%</th>
              </tr>
            </thead>
            <tbody>${tbodyHtml}${totRowHtml}</tbody>
          </table>
        </div>
      `;
    }

    async function exportScpTspWeeklyExcel() {
      const rows = SCP_TSP_STATE.renderedRows || [];
      const gt = SCP_TSP_STATE.grandTotal;
      if (!rows.length) {
        alert("No SCP & TSP rows available to export.");
        return;
      }
      try { await ensureXlsxLoaded(); } catch (e) { alert(e.message); return; }
      const bDate = SCP_TSP_STATE.baselineDate || STATE.todayStr || "-";
      const wkRange = formatScpTspWeekRange(SCP_TSP_STATE.weekCommencing);
      const wkNo = SCP_TSP_STATE.weekNo || 1;

      const aoa = [
        ["SCP & TSP — Weekly Targets and Progress (₹ in Lakhs)", ...new Array(19).fill("")],
        ["Week commencing", wkRange, "", "", "Current Week", `Week ${wkNo} of 10`, "", "", "Amount unit", "₹ in Lakhs", ...new Array(10).fill("")],
        [
          "Sl. No.", "Division / Sub-Division & Name of AE / AEE / EE",
          `Value of balance works as on ${bDate} (₹ Lakhs)`, "",
          "Cumulative target and progress up to previous week (₹ Lakhs)", "", "", "",
          `Current week - Week ${wkNo} (${wkRange}) (₹ Lakhs)`, "", "", "",
          "Cumulative target and progress up to this week (₹ Lakhs)", "", "", "",
          "Combined SCP + TSP up to this week (₹ Lakhs)", "", "",
          "Remarks"
        ],
        [
          "", "", "", "",
          "SCP", "", "TSP", "",
          "SCP", "", "TSP", "",
          "SCP", "", "TSP", "",
          "", "", "", ""
        ],
        [
          "", "", "SCP", "TSP",
          "Target", "Progress", "Target", "Progress",
          "Target", "Progress", "Target", "Progress",
          "Target", "Progress", "Target", "Progress",
          "Target", "Progress", "%", ""
        ]
      ];
      const rowTypes = ["title", "meta", "h1", "h2", "h3"];

      const pushNumericRow = (sl, label, s, remark, type) => {
        aoa.push([
          sl, label,
          Number((s.baseScp || 0).toFixed(2)), Number((s.baseTsp || 0).toFixed(2)),
          Number((s.prevScpTgt || 0).toFixed(2)), Number((s.prevScpPrg || 0).toFixed(2)),
          Number((s.prevTspTgt || 0).toFixed(2)), Number((s.prevTspPrg || 0).toFixed(2)),
          Number((s.wkScpTgt || 0).toFixed(2)), Number((s.wkScpPrg || 0).toFixed(2)),
          Number((s.wkTspTgt || 0).toFixed(2)), Number((s.wkTspPrg || 0).toFixed(2)),
          Number((s.cumScpTgt || 0).toFixed(2)), Number((s.cumScpPrg || 0).toFixed(2)),
          Number((s.cumTspTgt || 0).toFixed(2)), Number((s.cumTspPrg || 0).toFixed(2)),
          Number((s.combTgt || 0).toFixed(2)), Number((s.combPrg || 0).toFixed(2)),
          `${Number(s.combPct || 0).toFixed(1)}%`,
          remark
        ]);
        rowTypes.push(type);
      };

      const eeBlocksExcel = buildScpTspEeAeeSubtotalBlocks(rows);
      eeBlocksExcel.forEach((eeBlk) => {
        eeBlk.aeeBlocks.forEach((blk) => {
          blk.rows.forEach((r) => {
            pushNumericRow(
              r.sl,
              `${r.div} / ${r.sub}\n[AE]  ${r.ae}\n[AEE] ${r.aee}\n[EE]  ${r.ee || "-"}`,
              r,
              r.remark || "",
              "ae"
            );
          });
          const s = blk.sub;
          pushNumericRow(
            "",
            `[AEE SUBTOTAL - ${s.aeCount} ${s.aeCount === 1 ? "AE" : "AEs"}] ${s.aee}\n${s.divSub}`,
            s,
            "",
            "aee-sub"
          );
        });
        const eSub = eeBlk.sub;
        pushNumericRow(
          "",
          `[EE SUBTOTAL - ${eSub.aeeCount} ${eSub.aeeCount === 1 ? "AEE" : "AEEs"}, ${eSub.aeCount} ${eSub.aeCount === 1 ? "AE" : "AEs"}] ${eSub.ee}\n${eSub.div}`,
          eSub,
          "",
          "ee-sub"
        );
      });

      if (gt) {
        pushNumericRow("", `GRAND TOTAL (${countUniqueScpTspOfficers(rows)} Officers) — ₹ Lakhs`, gt, "", "total");
      }

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 19 } },
        { s: { r: 1, c: 1 }, e: { r: 1, c: 3 } },
        { s: { r: 1, c: 5 }, e: { r: 1, c: 7 } },
        { s: { r: 1, c: 9 }, e: { r: 1, c: 19 } },
        { s: { r: 2, c: 0 }, e: { r: 4, c: 0 } },
        { s: { r: 2, c: 1 }, e: { r: 4, c: 1 } },
        { s: { r: 2, c: 2 }, e: { r: 3, c: 3 } },
        { s: { r: 2, c: 4 }, e: { r: 2, c: 7 } },
        { s: { r: 2, c: 8 }, e: { r: 2, c: 11 } },
        { s: { r: 2, c: 12 }, e: { r: 2, c: 15 } },
        { s: { r: 2, c: 16 }, e: { r: 3, c: 18 } },
        { s: { r: 2, c: 19 }, e: { r: 4, c: 19 } },
        { s: { r: 3, c: 4 }, e: { r: 3, c: 5 } },
        { s: { r: 3, c: 6 }, e: { r: 3, c: 7 } },
        { s: { r: 3, c: 8 }, e: { r: 3, c: 9 } },
        { s: { r: 3, c: 10 }, e: { r: 3, c: 11 } },
        { s: { r: 3, c: 12 }, e: { r: 3, c: 13 } },
        { s: { r: 3, c: 14 }, e: { r: 3, c: 15 } }
      ];

      ws["!cols"] = [
        { wch: 7 }, { wch: 36 },
        { wch: 11 }, { wch: 11 },
        { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
        { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
        { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
        { wch: 11 }, { wch: 11 }, { wch: 8 }, { wch: 28 }
      ];
      ws["!rows"] = rowTypes.map((t) => {
        if (t === "title") return { hpt: 28 };
        if (t === "meta") return { hpt: 22 };
        if (t === "h1") return { hpt: 32 };
        if (t === "h2") return { hpt: 20 };
        if (t === "h3") return { hpt: 22 };
        if (t === "ae") return { hpt: 54 };
        if (t === "aee-sub" || t === "ee-sub") return { hpt: 32 };
        return { hpt: 26 };
      });

      const border = {
        top: { style: "thin", color: { rgb: "94A3B8" } },
        bottom: { style: "thin", color: { rgb: "94A3B8" } },
        left: { style: "thin", color: { rgb: "94A3B8" } },
        right: { style: "thin", color: { rgb: "94A3B8" } }
      };

      const range = XLSX.utils.decode_range(ws["!ref"]);
      for (let R = range.s.r; R <= range.e.r; R++) {
        const rType = rowTypes[R] || "ae";
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          if (!ws[addr]) ws[addr] = { t: "s", v: "" };
          let fillRgb = R % 2 === 0 ? "F8FAFC" : "FFFFFF";
          let fontRgb = "0F172A";
          let bold = false;
          let hAlign = (R >= 5 && (C === 1 || C === 19)) ? "left" : "center";

          if (rType === "title" || rType === "h1") { fillRgb = "162E66"; fontRgb = "FFFFFF"; bold = true; hAlign = "center"; }
          else if (rType === "meta") { fillRgb = "EFF6FF"; fontRgb = "1E3A8A"; bold = true; }
          else if (rType === "h2") { fillRgb = "E0ECFF"; fontRgb = "1E3A8A"; bold = true; }
          else if (rType === "h3") { fillRgb = "F1F5F9"; fontRgb = "334155"; bold = true; }
          else if (rType === "aee-sub") { fillRgb = "FFFDF0"; fontRgb = "92400E"; bold = true; }
          else if (rType === "ee-sub") { fillRgb = "EEF2FF"; fontRgb = "3730A3"; bold = true; }
          else if (rType === "total") { fillRgb = "0F172A"; fontRgb = "FFFFFF"; bold = true; }

          ws[addr].s = {
            font: { name: "Calibri", sz: rType === "title" ? 12 : 9.5, bold, color: { rgb: fontRgb } },
            fill: { fgColor: { rgb: fillRgb } },
            border,
            alignment: { horizontal: hAlign, vertical: "center", wrapText: true }
          };
          if (R >= 5 && C >= 2 && C <= 17 && typeof ws[addr].v === "number") {
            ws[addr].z = "0.00";
          }
        }
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `SCP_TSP_Week_${wkNo}`);
      XLSX.writeFile(wb, `SCP_TSP_Weekly_Targets_Progress_W${wkNo}_${STATE.todayStr || "Report"}.xlsx`);
    }

    function exportScpTspWeeklyPdf() {
      const rows = SCP_TSP_STATE.renderedRows || [];
      const gt = SCP_TSP_STATE.grandTotal;
      if (!rows.length) {
        alert("No SCP & TSP rows available to export.");
        return;
      }
      const bDate = SCP_TSP_STATE.baselineDate || STATE.todayStr || "-";
      const wkRange = formatScpTspWeekRange(SCP_TSP_STATE.weekCommencing);
      const wkNo = SCP_TSP_STATE.weekNo || 1;
      const f2 = (n) => Number(n || 0).toFixed(2);
      const nowStr = new Date().toLocaleString("en-IN", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true
      });

      const eeBlocksPdf = buildScpTspEeAeeSubtotalBlocks(rows);
      const bodyRows = eeBlocksPdf.map((eeBlk) => {
        const aeeSectionsHtml = eeBlk.aeeBlocks.map((blk) => {
          const aeRowsHtml = blk.rows.map((r) => `
            <tr>
              <td>${r.sl}</td>
              <td class="left grp-end">
                <div style="color:#1E3A8A;font-weight:700;">${escapeHtml(r.div)} / ${escapeHtml(r.sub)}</div>
                <div><span class="badge ae">AE</span> <b>${escapeHtml(r.ae)}</b></div>
                <div style="color:#475569;">AEE: ${escapeHtml(r.aee)} &nbsp;|&nbsp; EE: ${escapeHtml(r.ee)}</div>
              </td>
              <td>${f2(r.baseScp)}</td><td class="grp-end">${f2(r.baseTsp)}</td>
              <td>${f2(r.prevScpTgt)}</td><td>${f2(r.prevScpPrg)}</td><td>${f2(r.prevTspTgt)}</td><td class="grp-end">${f2(r.prevTspPrg)}</td>
              <td>${f2(r.wkScpTgt)}</td><td>${f2(r.wkScpPrg)}</td><td>${f2(r.wkTspTgt)}</td><td class="grp-end">${f2(r.wkTspPrg)}</td>
              <td>${f2(r.cumScpTgt)}</td><td>${f2(r.cumScpPrg)}</td><td>${f2(r.cumTspTgt)}</td><td class="grp-end">${f2(r.cumTspPrg)}</td>
              <td>${f2(r.combTgt)}</td><td>${f2(r.combPrg)}</td><td class="grp-end"><b>${Number(r.combPct || 0).toFixed(1)}%</b></td>
            </tr>
          `).join("");

          const s = blk.sub;
          const aeeSubHtml = `
            <tr class="subtot">
              <td></td>
              <td class="left grp-end"><span class="badge aee">AEE</span> Subtotal (${s.aeCount} ${s.aeCount === 1 ? "AE" : "AEs"}): ${escapeHtml(s.aee)}<br><span style="color:#1E3A8A;font-weight:700;">${escapeHtml(s.divSub)}</span></td>
              <td>${f2(s.baseScp)}</td><td class="grp-end">${f2(s.baseTsp)}</td>
              <td>${f2(s.prevScpTgt)}</td><td>${f2(s.prevScpPrg)}</td><td>${f2(s.prevTspTgt)}</td><td class="grp-end">${f2(s.prevTspPrg)}</td>
              <td>${f2(s.wkScpTgt)}</td><td>${f2(s.wkScpPrg)}</td><td>${f2(s.wkTspTgt)}</td><td class="grp-end">${f2(s.wkTspPrg)}</td>
              <td>${f2(s.cumScpTgt)}</td><td>${f2(s.cumScpPrg)}</td><td>${f2(s.cumTspTgt)}</td><td class="grp-end">${f2(s.cumTspPrg)}</td>
              <td>${f2(s.combTgt)}</td><td>${f2(s.combPrg)}</td><td class="grp-end">${s.combPct.toFixed(1)}%</td>
            </tr>
          `;
          return aeRowsHtml + aeeSubHtml;
        }).join("");

        const eSub = eeBlk.sub;
        const eeSubHtml = `
          <tr class="eesubtot">
            <td></td>
            <td class="left grp-end"><span class="badge ee">EE</span> Subtotal (${eSub.aeeCount} ${eSub.aeeCount === 1 ? "AEE" : "AEEs"}, ${eSub.aeCount} ${eSub.aeCount === 1 ? "AE" : "AEs"}): ${escapeHtml(eSub.ee)}<br><span style="color:#1E3A8A;font-weight:700;">${escapeHtml(eSub.div)}</span></td>
            <td>${f2(eSub.baseScp)}</td><td class="grp-end">${f2(eSub.baseTsp)}</td>
            <td>${f2(eSub.prevScpTgt)}</td><td>${f2(eSub.prevScpPrg)}</td><td>${f2(eSub.prevTspTgt)}</td><td class="grp-end">${f2(eSub.prevTspPrg)}</td>
            <td>${f2(eSub.wkScpTgt)}</td><td>${f2(eSub.wkScpPrg)}</td><td>${f2(eSub.wkTspTgt)}</td><td class="grp-end">${f2(eSub.wkTspPrg)}</td>
            <td>${f2(eSub.cumScpTgt)}</td><td>${f2(eSub.cumScpPrg)}</td><td>${f2(eSub.cumTspTgt)}</td><td class="grp-end">${f2(eSub.cumTspPrg)}</td>
            <td>${f2(eSub.combTgt)}</td><td>${f2(eSub.combPrg)}</td><td class="grp-end">${eSub.combPct.toFixed(1)}%</td>
          </tr>
        `;
        return aeeSectionsHtml + eeSubHtml;
      }).join("");

      const totHtml = gt ? `
        <tr class="tot">
          <td></td>
          <td class="left grp-end">GRAND TOTAL (${countUniqueScpTspOfficers(rows)} Officers) — ₹ Lakhs</td>
          <td>${f2(gt.baseScp)}</td><td class="grp-end">${f2(gt.baseTsp)}</td>
          <td>${f2(gt.prevScpTgt)}</td><td>${f2(gt.prevScpPrg)}</td><td>${f2(gt.prevTspTgt)}</td><td class="grp-end">${f2(gt.prevTspPrg)}</td>
          <td>${f2(gt.wkScpTgt)}</td><td>${f2(gt.wkScpPrg)}</td><td>${f2(gt.wkTspTgt)}</td><td class="grp-end">${f2(gt.wkTspPrg)}</td>
          <td>${f2(gt.cumScpTgt)}</td><td>${f2(gt.cumScpPrg)}</td><td>${f2(gt.cumTspTgt)}</td><td class="grp-end">${f2(gt.cumTspPrg)}</td>
          <td>${f2(gt.combTgt)}</td><td>${f2(gt.combPrg)}</td><td class="grp-end">${gt.combPct.toFixed(1)}%</td>
        </tr>` : "";

      const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>SCP_TSP_Weekly_Targets_Progress_W${wkNo}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
<style>
  @page { size: A4 landscape; margin: 5mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif; color: #0F172A; }
  .banner { background: #0F172A; color: #FFFFFF; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 10.5pt; border-bottom: 2px solid #2563EB; }
  .subbar { background: #F8FAFC; color: #1E3A8A; padding: 5px 12px; font-size: 7.5pt; font-weight: 700; border: 0.8px solid #94A3B8; border-top: none; margin-bottom: 6px; display: flex; justify-content: space-between; }
  table { width: 100%; border-collapse: collapse; font-size: 6pt; font-variant-numeric: tabular-nums; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { border: 0.7px solid #94A3B8; padding: 3px 2.5px; text-align: center; vertical-align: middle; line-height: 1.28; }
  th.grp-end, td.grp-end { border-right: 1.4px solid #475569; }
  tr.h1 th { background: #162E66; color: #FFFFFF; font-weight: 700; }
  tr.h1 th.h1-active { background: #1D4ED8; }
  tr.h1 th.h1-comb { background: #0F172A; }
  tr.h2 th { background: #E0ECFF; color: #1E3A8A; font-weight: 700; }
  tr.h2 th.h2-tsp { background: #E8E7FE; color: #3730A3; }
  tr.h3 th { background: #F1F5F9; color: #334155; font-weight: 700; }
  td.left { text-align: left; white-space: normal; }
  tbody tr:nth-child(even) td { background: #F8FAFC; }
  tr.subtot td { background: #FFFDF0 !important; font-weight: 800; border-top: 1px solid #F59E0B; border-bottom: 1px solid #F59E0B; }
  tr.eesubtot td { background: #EEF2FF !important; font-weight: 800; border-top: 1.2px solid #4F46E5; border-bottom: 1.2px solid #4F46E5; }
  tr.tot td { background: #0F172A !important; color: #FFFFFF !important; font-weight: 800; border-top: 1.5px solid #2563EB; }
  .badge { display: inline-block; min-width: 19px; text-align: center; padding: 0.5px 3px; border-radius: 3px; font-size: 5.2pt; font-weight: 800; }
  .badge.ae { background: #0F172A; color: #FFFFFF; }
  .badge.aee { background: #FEF3C7; color: #92400E; border: 0.5px solid #F59E0B; }
  .badge.ee { background: #E0E7FF; color: #3730A3; border: 0.5px solid #818CF8; }
</style></head><body>
  <div class="banner">
    <span>SCP &amp; TSP — Weekly Targets and Progress</span>
    <span style="font-size:7.5pt;">Generated: ${escapeHtml(nowStr)}</span>
  </div>
  <div class="subbar">
    <span>Week Commencing: ${escapeHtml(wkRange)} &nbsp;|&nbsp; Week ${wkNo} of 10</span>
    <span>Baseline As On: ${escapeHtml(bDate)} &nbsp;|&nbsp; Status: <b>All Excl. CF</b> &nbsp;|&nbsp; <b>Unit: ₹ in Lakhs</b></span>
  </div>
  <table>
    <thead>
      <tr class="h1">
        <th rowspan="3">Sl. No.</th>
        <th rowspan="3" class="grp-end" style="width:17%;">Division / Sub-Division<br>Name of AE / AEE / EE</th>
        <th colspan="2" rowspan="2" class="grp-end">Value of balance works<br>as on ${escapeHtml(bDate)}<br>(₹ in Lakhs)</th>
        <th colspan="4" class="grp-end">Cumulative up to previous week (₹ Lakhs)</th>
        <th colspan="4" class="h1-active grp-end">Current week - Week ${wkNo} (${escapeHtml(wkRange)})<br>(₹ Lakhs)</th>
        <th colspan="4" class="grp-end">Cumulative up to this week (₹ Lakhs)</th>
        <th colspan="3" rowspan="2" class="h1-comb grp-end">Combined SCP + TSP<br>up to this week<br>(₹ in Lakhs)</th>
      </tr>
      <tr class="h2">
        <th colspan="2">SCP</th><th colspan="2" class="h2-tsp grp-end">TSP</th>
        <th colspan="2">SCP</th><th colspan="2" class="h2-tsp grp-end">TSP</th>
        <th colspan="2">SCP</th><th colspan="2" class="h2-tsp grp-end">TSP</th>
      </tr>
      <tr class="h3">
        <th>SCP</th><th class="grp-end">TSP</th>
        <th>Target</th><th>Progress</th><th>Target</th><th class="grp-end">Progress</th>
        <th>Target</th><th>Progress</th><th>Target</th><th class="grp-end">Progress</th>
        <th>Target</th><th>Progress</th><th>Target</th><th class="grp-end">Progress</th>
        <th>Target</th><th>Progress</th><th class="grp-end">%</th>
      </tr>
    </thead>
    <tbody>${bodyRows}${totHtml}</tbody>
  </table>
</body></html>`;

      miPrintHtmlAsPdf(html, `SCP_TSP_Weekly_Targets_Progress_W${wkNo}`, "scp-tsp-pdf-frame");
    }

    window.getMiAdminPass = function (actionLabel = "perform this admin action", forcePrompt = false) {
      if (!forcePrompt) {
        const saved = sessionStorage.getItem("mi_admin_pass");
        if (saved) return saved;
      }
      const entered = prompt(`Admin Password Required to ${actionLabel}:`);
      if (entered === null || !String(entered).trim()) return "";
      const clean = String(entered).trim();
      sessionStorage.setItem("mi_admin_pass", clean);
      return clean;
    };

    window.clearMiAdminPass = function () {
      try { sessionStorage.removeItem("mi_admin_pass"); } catch (_) {}
    };

    async function verifyScpTspAdmin(actionLabel) {
      const pass = window.getMiAdminPass(actionLabel);
      if (!pass) return false;
      try {
        const resp = await fetch("/api/logs?verify=1", {
          method: "GET",
          headers: { "x-admin-pass": pass },
          cache: "no-store"
        });
        if (resp.ok) return true;
        window.clearMiAdminPass();
        alert("Incorrect password. Only the administrator can perform this action.");
        return false;
      } catch (_) {
        alert("Could not verify password with server. Please try again.");
        return false;
      }
    }
    (function bindScpTspWeeklyEvents() {
      let remarkTimers = {};

      document.getElementById("scp-tsp-table-wrap")?.addEventListener("input", (e) => {
        const ta = e.target.closest(".st-remark-input");
        if (!ta) return;
        const key = ta.getAttribute("data-st-remark-key");
        if (!key) return;
        const val = ta.value;
        SCP_TSP_STATE.remarks[key] = val;
        const hit = SCP_TSP_STATE.renderedRows.find((r) => r.safeKey === key);
        if (hit) hit.remark = val;
        saveScpTspLocalBackup();
        setScpTspSaveBadge("Typing...", "saving");

        clearTimeout(remarkTimers[key]);
        remarkTimers[key] = setTimeout(() => {
          saveScpTspCloudPath(`remarks/${key}`, val);
        }, 550);
      });

      document.getElementById("scp-tsp-table-wrap")?.addEventListener("blur", (e) => {
        const ta = e.target.closest(".st-remark-input");
        if (!ta) return;
        const key = ta.getAttribute("data-st-remark-key");
        if (!key) return;
        clearTimeout(remarkTimers[key]);
        saveScpTspCloudPath(`remarks/${key}`, ta.value);
      }, true);

      let stSearchTimer = null;
      document.getElementById("scp-tsp-div-filter")?.addEventListener("change", () => renderScpTspWeeklySection());

      if (!window.__stAuditInit) {
        window.__stAuditInit = true;
        const stAuditStyle = document.createElement("style");
        stAuditStyle.textContent = `
          #scp-tsp-weekly-section td.st-audit-cell { cursor: pointer; transition: background 0.12s ease, box-shadow 0.12s ease; }
          #scp-tsp-weekly-section td.st-audit-cell:hover { background: #DBEAFE !important; box-shadow: inset 0 0 0 1.5px #2563EB; }
          #st-audit-modal .st-audit-box { background:#fff; border-radius:14px; width:min(1260px, 96vw); max-height:92vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 20px 50px rgba(15,23,42,0.32); }
          #st-audit-modal .st-audit-head { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:12px 18px; background:linear-gradient(135deg,#0F172A,#1E3A8A); color:#fff; }
          #st-audit-modal .st-audit-body { padding:14px 18px; overflow-y:auto; overscroll-behavior:contain; font-size:0.83rem; color:#0F172A; }
          #st-audit-modal .st-formula-card { background:#EFF6FF; border:1px solid #93C5FD; border-left:4px solid #1D4ED8; border-radius:9px; padding:10px 14px; margin-bottom:12px; line-height:1.55; }
          #st-audit-modal .st-cf-box { background:#FFF7ED; border:1px solid #FDBA74; border-left:4px solid #EA580C; border-radius:9px; padding:10px 14px; margin-bottom:12px; line-height:1.55; color:#7C2D12; }
          #st-audit-modal .st-warn-card { background:#FFFBEB; border:1px solid #FCD34D; border-left:4px solid #D97706; border-radius:8px; padding:8px 12px; margin-bottom:10px; font-size:0.77rem; color:#92400E; }
          #st-audit-modal table { width:100%; border-collapse:collapse; font-size:0.78rem; }
          #st-audit-modal th { background:#F1F5F9; color:#1E293B; text-align:left; padding:8px 8px; border:1px solid #CBD5E1; position:sticky; top:0; z-index:2; line-height:1.3; }
          #st-audit-modal td { padding:7px 8px; border:1px solid #E2E8F0; vertical-align:top; }
          #st-audit-modal td.num, #st-audit-modal th.num { text-align:right; white-space:nowrap; }
          #st-audit-modal td.base-c { background:#F8FAFC; font-weight:700; color:#334155; }
          #st-audit-modal td.deduct { color:#B45309; font-weight:700; background:#FFFBEB; }
          #st-audit-modal td.ans { color:#1E3A8A; font-weight:800; background:#EFF6FF; }
          #st-audit-modal td.prg-pos { color:#047857; font-weight:800; background:#ECFDF5; }
          #st-audit-modal td.prg-neg { color:#BE123C; font-weight:800; background:#FFF1F2; }
          #st-audit-modal tr.st-wk-active td { background:#DBEAFE !important; font-weight:800; color:#1E3A8A; }
          #st-audit-modal .st-tag { display:inline-block; padding:1px 5px; border-radius:4px; font-size:0.66rem; font-weight:800; margin-left:4px; vertical-align:middle; }
          #st-audit-modal .st-tag-new { background:#FEE2E2; color:#991B1B; }
          #st-audit-modal .st-tag-cf { background:#DCFCE7; color:#166534; }
          #st-audit-modal tfoot td { background:#F8FAFC; font-weight:800; border-top:2px solid #94A3B8; }
        `;
        document.head.appendChild(stAuditStyle);

        const openStAuditModal = (r, col) => {
          const f2 = (n) => Number(n || 0).toFixed(2);
          const r2 = (n) => Number((Number(n) || 0).toFixed(2));
          const isScpCol = /Scp/.test(col);
          const isTspCol = /Tsp/.test(col);
          const schemeLbl = isScpCol ? "SCP" : (isTspCol ? "TSP" : "SCP + TSP");
          const weekIdx = Math.max(1, Math.min(10, Number(SCP_TSP_STATE.weekNo) || 1));
          const prevWk = Math.max(1, weekIdx - 1);
          const prevLbl = prevWk === 1 ? "Week 1" : `Weeks 1–${prevWk}`;
          const bDate = SCP_TSP_STATE.baselineDate || "-";

          const isBaseMode = col === "baseScp" || col === "baseTsp";
          const isTgtMode = /Tgt$/.test(col);
          const isPrevCol = /^prev/.test(col);
          const isWkCol = /^wk/.test(col);

          const titles = {
            baseScp: ["Baseline SCP Balance", `₹${f2(r.baseScp)} L`],
            baseTsp: ["Baseline TSP Balance", `₹${f2(r.baseTsp)} L`],
            prevScpTgt: [`Previous Week SCP Target (${prevLbl})`, `₹${f2(r.prevScpTgt)} L`],
            prevScpPrg: [`Previous Week SCP Progress (${prevLbl})`, `₹${f2(r.prevScpPrg)} L`],
            prevTspTgt: [`Previous Week TSP Target (${prevLbl})`, `₹${f2(r.prevTspTgt)} L`],
            prevTspPrg: [`Previous Week TSP Progress (${prevLbl})`, `₹${f2(r.prevTspPrg)} L`],
            wkScpTgt: [`Week ${weekIdx} SCP Target`, `₹${f2(r.wkScpTgt)} L`],
            wkScpPrg: [`Week ${weekIdx} SCP Progress`, `₹${f2(r.wkScpPrg)} L`],
            wkTspTgt: [`Week ${weekIdx} TSP Target`, `₹${f2(r.wkTspTgt)} L`],
            wkTspPrg: [`Week ${weekIdx} TSP Progress`, `₹${f2(r.wkTspPrg)} L`],
            cumScpTgt: [`Cumulative SCP Target (W1–W${weekIdx})`, `₹${f2(r.cumScpTgt)} L`],
            cumScpPrg: [`Cumulative SCP Progress (W1–W${weekIdx})`, `₹${f2(r.cumScpPrg)} L`],
            cumTspTgt: [`Cumulative TSP Target (W1–W${weekIdx})`, `₹${f2(r.cumTspTgt)} L`],
            cumTspPrg: [`Cumulative TSP Progress (W1–W${weekIdx})`, `₹${f2(r.cumTspPrg)} L`],
            combTgt: [`Combined Target (SCP + TSP, W1–W${weekIdx})`, `₹${f2(r.combTgt)} L`],
            combPrg: [`Combined Progress (SCP + TSP, W1–W${weekIdx})`, `₹${f2(r.combPrg)} L`],
            combPct: [`Combined Achievement %`, `${Number(r.combPct || 0).toFixed(1)}%`]
          };
          const [title, valStr] = titles[col] || [col, "-"];

          const parseSavedWorks = (raw) => {
            const arr = Array.isArray(raw) ? raw : (raw && typeof raw === "object" ? Object.values(raw) : []);
            return arr
              .filter((x) => Array.isArray(x) && ((isScpCol && x[0] === "S") || (isTspCol && x[0] === "T") || (!isScpCol && !isTspCol)))
              .map((x) => ({ sc: x[0], hoa: x[1] || "-", name: x[2] || "-", st: x[3] || "-", b: Number(x[4]) || 0, p: Number(x[5]) || 0, net: Number(x[6]) || 0 }));
          };
          const getFrozenBaseWorks = () => parseSavedWorks(SCP_TSP_STATE.baselineWorks?.[r.safeKey]);

          const getLiveWorks = () => {
            const norm = (v) => String(v || "").trim() || "-";
            const all = (STATE.masterRows || []).filter((m) => {
              if (!m) return false;
              if (norm(m.division_name) !== norm(r.div) || norm(m.subdivision_name) !== norm(r.sub)) return false;
              if (norm(m.so_name) !== norm(r.ae) || norm(m.aee_name) !== norm(r.aee)) return false;
              const scp = (typeof isScpWorkRow === "function") ? isScpWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("SCP") || String(m.sheet_name || "").toUpperCase().startsWith("SCP"));
              const tsp = (typeof isTspWorkRow === "function") ? isTspWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("TSP") || String(m.sheet_name || "").toUpperCase().startsWith("TSP"));
              return isScpCol ? scp : (isTspCol ? tsp : (scp || tsp));
            });
            const active = [];
            const cf = [];
            all.forEach((m) => {
              const isCf = String(m.status_raw || "").toUpperCase().trim() === "CF";
              const scp = (typeof isScpWorkRow === "function") ? isScpWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("SCP") || String(m.sheet_name || "").toUpperCase().startsWith("SCP"));
              const tsp = (typeof isTspWorkRow === "function") ? isTspWorkRow(m) : (String(m.hoa || "").toUpperCase().startsWith("TSP") || String(m.sheet_name || "").toUpperCase().startsWith("TSP"));
              const b = r2(m.bal_to_complete);
              const p = r2(m.pending_bill);
              const pushOne = (sc) => {
                const item = { sc, hoa: m.hoa || "-", name: m.work_name || "-", st: m.status_raw || "-", b, p, net: r2(b - p) };
                (isCf ? cf : active).push(item);
              };
              if (isScpCol) pushOne("S");
              else if (isTspCol) pushOne("T");
              else { if (scp) pushOne("S"); if (tsp) pushOne("T"); }
            });
            return { active, cf };
          };

          let bodyHtml = "";
          let copyLines = [
            `*SCP/TSP Proof — ${title}: ${valStr}*`,
            `Division: ${r.div} / ${r.sub}`,
            `AE: ${r.ae} | AEE: ${r.aee}`
          ];

          if (isTgtMode) {
            const buildSchedHtml = (lbl, baseVal, wkTgt, baseWk, shortfall, prevTgt, prevPrg, cumTgt) => {
              const wk1 = r2((baseVal / 10) / 2);
              const rem = Math.max(0, r2(baseVal - wk1));
              const calcCum = (w) => (w <= 0 ? 0 : (w === 1 ? wk1 : (w >= 10 ? baseVal : r2(Math.min(baseVal, wk1 + (rem * (w - 1)) / 9)))));
              const activeHighlightWk = isPrevCol ? prevWk : weekIdx;
              const rawSum = r2(baseWk + shortfall);
              const remCap = Math.max(0, r2(baseVal - prevPrg));
              const isCapped = isWkCol && weekIdx > 1 && rawSum > remCap + 0.004;

              const wkRows = [];
              let prevC = 0;
              for (let w = 1; w <= 10; w++) {
                const c = calcCum(w);
                const bw = w === 1 ? wk1 : r2(c - prevC);
                const pct = baseVal !== 0 ? ((c / baseVal) * 100).toFixed(1) : "0.0";
                const isRowActive = w === activeHighlightWk;
                const rowTag = isRowActive ? (isPrevCol ? " (Previous Week)" : " (Selected)") : "";
                const showCfInRow = isRowActive && isWkCol && weekIdx > 1 && shortfall > 0.004;
                const ruleTxt = w === 1
                  ? "50% × (Baseline ÷ 10)  [5.0%]"
                  : (w === 10 ? "Final Balance to reach 100%" : "Remaining 95% ÷ 9  [10.56%]");
                const wkCellHtml = showCfInRow
                  ? `<span style="color:#9A3412;font-weight:700;">${f2(bw)} + ${f2(shortfall)} c/f =</span> <b>₹${f2(wkTgt)} L</b>`
                  : `₹${f2(bw)} L`;
                wkRows.push(`
                  <tr class="${isRowActive ? "st-wk-active" : ""}">
                    <td>Week ${w}${rowTag}</td>
                    <td>${ruleTxt}${showCfInRow ? ` <b style="color:#9A3412;">+ Left-out from ${prevLbl}</b>` : ""}</td>
                    <td class="num">${wkCellHtml}</td>
                    <td class="num ans">₹${f2(c)} L (${pct}%)</td>
                  </tr>`);
                prevC = c;
              }

              const negNote = baseVal < -0.004
                ? `<div class="st-warn-card"><b>Why is this negative?</b> Locked Baseline (${lbl}) is <b>₹${f2(baseVal)} L</b> because pending bills (B) exceeded balance to complete (A) on ${escapeHtml(bDate)}.</div>`
                : "";

              let topCardHtml = "";
              if (isPrevCol) {
                copyLines.push(`${lbl} Baseline (${bDate}): ₹${f2(baseVal)} L | Previous (${prevLbl}) Cum. Target: ₹${f2(prevTgt)} L`);
                topCardHtml = `
                  <div class="st-formula-card">
                    <b>Previous Week ${lbl} Target Proof (${prevLbl} — from Locked Baseline on ${escapeHtml(bDate)}):</b><br>
                    • <b>Locked Baseline (${lbl}):</b> ₹${f2(baseVal)} L &nbsp;
                      <button type="button" class="st-jump-base-btn" data-jump-col="${lbl === "SCP" ? "baseScp" : "baseTsp"}" style="padding:2px 8px;border-radius:6px;border:1px solid #2563EB;background:#fff;color:#1D4ED8;font-size:0.72rem;font-weight:700;cursor:pointer;">View Baseline Works →</button><br>
                    • <b>Week 1 Rule (5%):</b> 50% × (₹${f2(baseVal)} L ÷ 10) = <b>₹${f2(wk1)} L</b><br>
                    ${prevWk > 1 ? `• <b>Weeks 2–${prevWk} Rule (95% ÷ 9):</b> ₹${f2(wk1)} L + (${prevWk - 1} × ₹${f2(rem / 9)} L) = <b>₹${f2(prevTgt)} L</b><br>` : ""}
                    • <b>Cumulative Target up to Previous Week (${prevLbl}):</b> <b style="color:#1E3A8A;">₹${f2(prevTgt)} L</b>
                  </div>`;
              } else {
                const cfBoxHtml = (isWkCol && weekIdx > 1)
                  ? `<div class="st-cf-box">
                      <b>Week ${weekIdx} Target Calculation (Scheduled + Left-out Carry-Forward):</b><br>
                      1. <b>Left-out Target from ${prevLbl}:</b> Prev. Cum. Target (<b>₹${f2(prevTgt)} L</b>) − Prev. Cum. Progress (<b>₹${f2(prevPrg)} L</b>) = <b>₹${f2(shortfall)} L</b>${shortfall <= 0.004 ? " <i>(No shortfall — previous target achieved)</i>" : ""}<br>
                      2. <b>Scheduled Week ${weekIdx} Base Target:</b> <b>₹${f2(baseWk)} L</b> <i>(Remaining 95% ÷ 9)</i><br>
                      3. <b>Final Week ${weekIdx} Target:</b> ₹${f2(baseWk)} L (Scheduled) + ₹${f2(shortfall)} L (Left-out c/f) = <b style="color:#9A3412;font-size:0.90rem;">₹${f2(wkTgt)} L</b>${isCapped ? ` <i>(capped at remaining balance ₹${f2(remCap)} L)</i>` : ""}
                    </div>`
                  : "";
                copyLines.push(`${lbl} Baseline (${bDate}): ₹${f2(baseVal)} L | W${weekIdx} Base: ₹${f2(baseWk)} L + Left-out c/f (${f2(prevTgt)}−${f2(prevPrg)}=${f2(shortfall)}) = ₹${f2(wkTgt)} L | Cum. Target: ₹${f2(cumTgt)} L`);
                topCardHtml = `
                  ${cfBoxHtml}
                  <div class="st-formula-card">
                    <b>${lbl} 10-Week Schedule (from Locked Baseline on ${escapeHtml(bDate)}):</b><br>
                    • <b>Locked Baseline (${lbl}):</b> ₹${f2(baseVal)} L &nbsp;
                      <button type="button" class="st-jump-base-btn" data-jump-col="${lbl === "SCP" ? "baseScp" : "baseTsp"}" style="padding:2px 8px;border-radius:6px;border:1px solid #2563EB;background:#fff;color:#1D4ED8;font-size:0.72rem;font-weight:700;cursor:pointer;">View Baseline Works →</button><br>
                    • <b>Week 1 Rule (5%):</b> 50% × (₹${f2(baseVal)} L ÷ 10) = <b>₹${f2(wk1)} L</b> &nbsp;|&nbsp; <b>Weeks 2–10 (95% ÷ 9):</b> ₹${f2(rem)} L ÷ 9 = <b>₹${f2(rem / 9)} L / week</b><br>
                    • <b>Prev. Cum. Target (${prevLbl}):</b> ₹${f2(prevTgt)} L &nbsp;|&nbsp; <b>Week ${weekIdx} Effective Target:</b> <b>₹${f2(wkTgt)} L</b> &nbsp;|&nbsp; <b>Cum. Target (W1–W${weekIdx}):</b> <b style="color:#1E3A8A;">₹${f2(cumTgt)} L</b>
                  </div>`;
              }

              return `
                ${negNote}
                ${topCardHtml}
                <div style="border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;margin-bottom:12px;">
                  <table>
                    <thead><tr><th>Week</th><th>Formula Rule</th><th class="num">${isWkCol && weekIdx > 1 && shortfall > 0.004 ? "Weekly Target (Base + c/f)" : "Weekly Base Target"}</th><th class="num">Cumulative Target</th></tr></thead>
                    <tbody>${wkRows.join("")}</tbody>
                  </table>
                </div>`;
            };

            if (col === "combTgt") {
              const wk1S = r2((r.baseScp / 10) / 2), remS = Math.max(0, r2(r.baseScp - wk1S));
              const wk1T = r2((r.baseTsp / 10) / 2), remT = Math.max(0, r2(r.baseTsp - wk1T));
              const calcC = (b, w1, rem, w) => (w <= 0 ? 0 : (w === 1 ? w1 : (w >= 10 ? b : r2(Math.min(b, w1 + (rem * (w - 1)) / 9)))));
              const combBase = r2(r.baseScp + r.baseTsp);
              const fmtEq = (s, t) => `${f2(s)} ${t < -0.004 ? "− " + f2(Math.abs(t)) : "+ " + f2(t)} =`;
              const wkRows = [];
              let prevS = 0, prevT = 0;
              for (let w = 1; w <= 10; w++) {
                const cS = calcC(r.baseScp, wk1S, remS, w), cT = calcC(r.baseTsp, wk1T, remT, w);
                const bwS = w === 1 ? wk1S : r2(cS - prevS), bwT = w === 1 ? wk1T : r2(cT - prevT);
                const bwTot = r2(bwS + bwT), cTot = r2(cS + cT);
                const pct = combBase !== 0 ? ((cTot / combBase) * 100).toFixed(1) : "0.0";
                wkRows.push(`
                  <tr class="${w === weekIdx ? "st-wk-active" : ""}">
                    <td>Week ${w}${w === weekIdx ? " (Selected)" : ""}</td>
                    <td>${w === 1 ? "50% × (Baseline ÷ 10)  [5.0%]" : (w === 10 ? "Final Balance to reach 100%" : "Remaining 95% ÷ 9  [10.56%]")}</td>
                    <td class="num"><span style="color:#475569;font-weight:600;">${fmtEq(bwS, bwT)}</span> <b>₹${f2(bwTot)} L</b></td>
                    <td class="num ans"><span style="color:#475569;font-weight:600;">${fmtEq(cS, cT)}</span> <b>₹${f2(cTot)} L</b> (${pct}%)</td>
                  </tr>`);
                prevS = cS; prevT = cT;
              }
              const negNote = (r.baseScp < -0.004 || r.baseTsp < -0.004)
                ? `<div class="st-warn-card"><b>Note:</b> One of the locked baselines is negative (SCP: ₹${f2(r.baseScp)} L, TSP: ₹${f2(r.baseTsp)} L) because pending bills (B) exceeded balance to complete (A) on ${escapeHtml(bDate)}.</div>`
                : "";
              copyLines.push(`Combined Baseline (${bDate}): ${f2(r.baseScp)} + ${f2(r.baseTsp)} = ₹${f2(combBase)} L`);
              copyLines.push(`Cum. Target (W1–W${weekIdx}): ${f2(r.cumScpTgt)} + ${f2(r.cumTspTgt)} = ₹${f2(r.combTgt)} L`);
              bodyHtml = `
                ${negNote}
                <div class="st-formula-card">
                  <b>Combined Target Formula (SCP + TSP from Locked Baseline on ${escapeHtml(bDate)}):</b><br>
                  • <b>Locked Baseline (SCP + TSP):</b> ${fmtEq(r.baseScp, r.baseTsp)} <b>₹${f2(combBase)} L</b> &nbsp;
                    <button type="button" class="st-jump-base-btn" data-jump-col="baseScp" style="padding:2px 8px;border-radius:6px;border:1px solid #2563EB;background:#fff;color:#1D4ED8;font-size:0.72rem;font-weight:700;cursor:pointer;">SCP Works →</button>
                    <button type="button" class="st-jump-base-btn" data-jump-col="baseTsp" style="padding:2px 8px;border-radius:6px;border:1px solid #B45309;background:#fff;color:#B45309;font-size:0.72rem;font-weight:700;cursor:pointer;">TSP Works →</button><br>
                  • <b>Week 1 Rule (5%):</b> ${fmtEq(wk1S, wk1T)} <b>₹${f2(r2(wk1S + wk1T))} L</b> &nbsp;|&nbsp; <b>Weeks 2–10 (95% ÷ 9):</b> ${fmtEq(remS / 9, remT / 9)} <b>₹${f2(r2((remS + remT) / 9))} L / week</b><br>
                  • <b>Combined Target up to Week ${weekIdx}:</b> Cum. SCP (₹${f2(r.cumScpTgt)} L) + Cum. TSP (₹${f2(r.cumTspTgt)} L) = <b style="color:#1E3A8A;">₹${f2(r.combTgt)} L</b>
                </div>
                <div style="border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;">
                  <table>
                    <thead>
                      <tr>
                        <th>Week</th>
                        <th>Formula Rule</th>
                        <th class="num">SCP + TSP Weekly Base Target</th>
                        <th class="num">SCP + TSP Cumulative Target</th>
                      </tr>
                    </thead>
                    <tbody>${wkRows.join("")}</tbody>
                  </table>
                </div>`;
            } else if (isScpCol) {
              bodyHtml = buildSchedHtml("SCP", r.baseScp, r.wkScpTgt, r.baseWkScp, r.scpShortfall, r.prevScpTgt, r.prevScpPrg, r.cumScpTgt);
            } else {
              bodyHtml = buildSchedHtml("TSP", r.baseTsp, r.wkTspTgt, r.baseWkTsp, r.tspShortfall, r.prevTspTgt, r.prevTspPrg, r.cumTspTgt);
            }
          } else if (isBaseMode) {
            const frozen = getFrozenBaseWorks();
            const hasSaved = Boolean(SCP_TSP_STATE.baselineWorks && SCP_TSP_STATE.baselineWorks[r.safeKey]);
            const list = hasSaved ? frozen : getLiveWorks().active;
            const bSum = list.reduce((s, w) => s + w.b, 0);
            const pSum = list.reduce((s, w) => s + w.p, 0);
            const nSum = list.reduce((s, w) => s + w.net, 0);
            const lockedVal = isScpCol ? r.baseScp : r.baseTsp;

            const warnHtml = !hasSaved
              ? `<div class="st-warn-card"><b>Frozen Baseline work-list not saved in Firebase yet:</b> Click <b>Re-lock Baseline</b> once to save the exact Baseline works snapshot in Firebase. Showing live sheet works below for now.</div>`
              : "";

            const rowsHtml = list.length
              ? list.map((w, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td style="white-space:nowrap;">${escapeHtml(w.hoa)}</td>
                    <td>${escapeHtml(w.name)}</td>
                    <td style="white-space:nowrap;">${escapeHtml(w.st)}</td>
                    <td class="num">${f2(w.b)}</td>
                    <td class="num ${w.p > 0.004 ? "deduct" : ""}">${w.p > 0.004 ? `− ${f2(w.p)}` : "0.00"}</td>
                    <td class="num ans">= ${f2(w.net)}</td>
                  </tr>`).join("")
              : `<tr><td colspan="7" style="text-align:center;color:#64748B;">No active ${schemeLbl} works in Baseline.</td></tr>`;

            bodyHtml = `
              ${warnHtml}
              <div class="st-formula-card">
                <b>Frozen Baseline Proof (Locked on ${escapeHtml(bDate)}):</b>
                Sum of <b>ಕಾಮಗಾರಿಯನ್ನು ಮುಕ್ತಾಯಗೊಳಿಸಲು ಬೇಕಾದ ಬಾಕಿ ಮೊತ್ತ (A) − ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (B)</b> for <b>${list.length} Active ${schemeLbl} Works</b> (Status ≠ CF).<br>
                <b>Baseline Total:</b> ₹${f2(bSum)} L − <b style="color:#B45309;">₹${f2(pSum)} L</b> = <b style="color:#1E3A8A;">₹${f2(nSum)} L</b>
                ${Math.abs(nSum - lockedVal) > 0.02 ? ` &nbsp;<i>(Locked table value: ₹${f2(lockedVal)} L)</i>` : ""}
              </div>
              <div style="max-height:60vh;overflow:auto;border:1px solid #CBD5E1;border-radius:8px;">
                <table>
                  <thead>
                    <tr>
                      <th style="width:36px;">#</th>
                      <th>H.O.A.</th>
                      <th>Work Name</th>
                      <th>Status</th>
                      <th class="num" style="min-width:150px;">ಕಾಮಗಾರಿಯನ್ನು ಮುಕ್ತಾಯಗೊಳಿಸಲು ಬೇಕಾದ ಬಾಕಿ ಮೊತ್ತ (A)</th>
                      <th class="num" style="min-width:115px;">− ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (B)</th>
                      <th class="num" style="min-width:110px;">= Net Bal (A − B)</th>
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                  <tfoot>
                    <tr>
                      <td colspan="4" style="text-align:right;">Baseline Total (${list.length} Works):</td>
                      <td class="num">₹${f2(bSum)} L</td>
                      <td class="num" style="color:#B45309;">− ₹${f2(pSum)} L</td>
                      <td class="num" style="color:#1E3A8A;">= ₹${f2(nSum)} L</td>
                    </tr>
                  </tfoot>
                </table>
              </div>`;

            copyLines.push(`Locked Baseline (${bDate}) — ${list.length} ${schemeLbl} Works:`);
            list.forEach((w, i) => copyLines.push(`${i + 1}. [${w.hoa}] ${w.name} (${w.st}): ${f2(w.b)} − ${f2(w.p)} = ₹${f2(w.net)} L`));
            copyLines.push(`*Baseline Total: ₹${f2(bSum)} L − ₹${f2(pSum)} L = ₹${f2(nSum)} L*`);
          } else {
            // PROGRESS & % MODE (Handles Previous Week frozen values separately from Current Week live values)
            const hasSaved = Boolean(SCP_TSP_STATE.baselineWorks && SCP_TSP_STATE.baselineWorks[r.safeKey]);
            const frozen = hasSaved ? getFrozenBaseWorks() : [];
            const { active: liveActive, cf: liveCf } = getLiveWorks();

            const baseTotal = isScpCol ? r.baseScp : (isTspCol ? r.baseTsp : r2(r.baseScp + r.baseTsp));
            const liveTotal = isScpCol ? r.curScpBal : (isTspCol ? r.curTspBal : r.combRemBal);
            const cumPrgVal = isScpCol ? r.cumScpPrg : (isTspCol ? r.cumTspPrg : r.combPrg);
            const prevPrgVal = isScpCol ? r.prevScpPrg : (isTspCol ? r.prevTspPrg : r2(r.prevScpPrg + r.prevTspPrg));
            const prevRemVal = isScpCol ? r.prevRemScp : (isTspCol ? r.prevRemTsp : r2(r.prevRemScp + r.prevRemTsp));
            const wkPrgVal = isScpCol ? r.wkScpPrg : (isTspCol ? r.wkTspPrg : r2(r.wkScpPrg + r.wkTspPrg));

            const prevSnapRaw = SCP_TSP_STATE.weekHistory?.[`w${prevWk}`]?.works?.[r.safeKey];
            const hasPrevSnap = Boolean(isPrevCol && prevSnapRaw);
            const liveMatchesPrev = isPrevCol && Math.abs(liveTotal - prevRemVal) < 0.02;
            const compareWorks = hasPrevSnap ? parseSavedWorks(prevSnapRaw) : liveActive;
            const endLbl = isPrevCol ? `End of ${prevLbl}` : "Current Live";
            const shownEndBal = isPrevCol ? prevRemVal : liveTotal;
            const shownPrg = isPrevCol ? prevPrgVal : cumPrgVal;

            const cfNames = new Set(liveCf.map((w) => `${w.sc}|${w.hoa}|${w.name}`));
            const makeIdxMap = (arr) => {
              const cnt = new Map();
              const out = new Map();
              arr.forEach((w) => {
                const k0 = `${w.sc}|${w.hoa}|${w.name}`;
                const n = cnt.get(k0) || 0;
                cnt.set(k0, n + 1);
                out.set(`${k0}#${n}`, w);
              });
              return out;
            };
            const baseMap = makeIdxMap(frozen);
            const endMap = makeIdxMap(compareWorks);
            const allKeys = Array.from(new Set([...baseMap.keys(), ...endMap.keys()]));

            const merged = allKeys.map((k) => {
              const bw = baseMap.get(k);
              const lw = endMap.get(k);
              const ref = lw || bw;
              const baseNet = hasSaved ? (bw ? bw.net : 0) : null;
              const curB = lw ? lw.b : 0;
              const curP = lw ? lw.p : 0;
              const curNet = lw ? lw.net : 0;
              const prg = hasSaved ? r2(baseNet - curNet) : null;
              const isNew = hasSaved && !bw && Boolean(lw);
              const isRemoved = hasSaved && Boolean(bw) && !lw;
              const isNowCf = isRemoved && cfNames.has(`${ref.sc}|${ref.hoa}|${ref.name}`);
              return { hoa: ref.hoa, name: ref.name, st: lw ? lw.st : (isNowCf ? "CF" : "Removed"), baseNet, curB, curP, curNet, prg, isNew, isRemoved, isNowCf };
            });

            if (hasSaved) {
              merged.sort((a, b) => Math.abs(b.prg || 0) - Math.abs(a.prg || 0));
            }

            const sumB0 = hasSaved ? merged.reduce((s, x) => s + (x.baseNet || 0), 0) : baseTotal;
            const sumA = merged.reduce((s, x) => s + x.curB, 0);
            const sumB = merged.reduce((s, x) => s + x.curP, 0);
            const sumNet = merged.reduce((s, x) => s + x.curNet, 0);
            const sumPrg = r2(sumB0 - sumNet);

            const extraLine = col === "combPct"
              ? `<br>• <b>Achievement %:</b> (Combined Progress ₹${f2(r.combPrg)} L ÷ Combined Target ₹${f2(r.combTgt)} L) × 100 = <b style="color:#1E3A8A;">${Number(r.combPct || 0).toFixed(1)}%</b>`
              : (isWkCol && weekIdx > 1
                ? `<br>• <b>Week ${weekIdx} Progress:</b> Cum. Progress (₹${f2(cumPrgVal)} L) − Prev. Week (${prevLbl}) Progress (₹${f2(prevPrgVal)} L) = <b style="color:#1E3A8A;">₹${f2(wkPrgVal)} L</b> <i>(End of ${prevLbl} Bal ₹${f2(prevRemVal)} L − Live Bal ₹${f2(liveTotal)} L)</i>`
                : "");

            let warnHtml = "";
            if (!hasSaved) {
              warnHtml = `<div class="st-warn-card"><b>Per-work Baseline not saved yet:</b> Click <b>Re-lock Baseline</b> once to save work-level Baseline values in Firebase. Officer total subtraction (<b>₹${f2(baseTotal)} L − ₹${f2(shownEndBal)} L = ₹${f2(shownPrg)} L</b>) is verified below.</div>`;
            } else if (isPrevCol && !hasPrevSnap && !liveMatchesPrev) {
              warnHtml = `<div class="st-warn-card"><b>Note (${prevLbl} Frozen Progress = ₹${f2(prevPrgVal)} L):</b> Live sheet has since moved by <b>₹${f2(wkPrgVal)} L</b> in Week ${weekIdx} (Live Bal: ₹${f2(liveTotal)} L vs. Frozen ${endLbl} Bal: ₹${f2(prevRemVal)} L). The table below shows live work rows for reference.</div>`;
            }

            const rowsHtml = merged.length
              ? merged.map((w, i) => {
                  const tag = w.isNew ? `<span class="st-tag st-tag-new">NEW</span>` : (w.isNowCf ? `<span class="st-tag st-tag-cf">CF</span>` : (w.isRemoved ? `<span class="st-tag st-tag-cf">OUT</span>` : ""));
                  const pCls = w.prg === null ? "" : (w.prg > 0.004 ? "prg-pos" : (w.prg < -0.004 ? "prg-neg" : ""));
                  return `
                  <tr>
                    <td>${i + 1}</td>
                    <td style="white-space:nowrap;">${escapeHtml(w.hoa)}</td>
                    <td>${escapeHtml(w.name)}${tag}</td>
                    <td style="white-space:nowrap;">${escapeHtml(w.st)}</td>
                    <td class="num base-c">${w.baseNet === null ? "—" : f2(w.baseNet)}</td>
                    <td class="num">${f2(w.curB)}</td>
                    <td class="num ${w.curP > 0.004 ? "deduct" : ""}">${w.curP > 0.004 ? `− ${f2(w.curP)}` : "0.00"}</td>
                    <td class="num ans">= ${f2(w.curNet)}</td>
                    <td class="num ${pCls}">${w.prg === null ? "—" : f2(w.prg)}</td>
                  </tr>`;
                }).join("")
              : `<tr><td colspan="9" style="text-align:center;color:#64748B;">No ${schemeLbl} works found.</td></tr>`;

            const tblEndLabel = (isPrevCol && (hasPrevSnap || liveMatchesPrev)) ? `${endLbl} Net (A − B)` : "Live Net (A − B)";
            bodyHtml = `
              ${warnHtml}
              <div class="st-formula-card">
                <b>${isPrevCol ? `Previous Week Progress Formula (${prevLbl})` : "Progress Formula"}:</b> <b>Baseline (${escapeHtml(bDate)}) − ${endLbl} Net (A − B)</b><br>
                • <b>Locked Baseline:</b> ₹${f2(baseTotal)} L &nbsp;−&nbsp; <b>${endLbl} Net Balance:</b> ₹${f2(shownEndBal)} L &nbsp;=&nbsp;
                <b style="color:${shownPrg < -0.004 ? "#BE123C" : "#047857"};">₹${f2(shownPrg)} L</b>
                ${extraLine}
                ${hasSaved ? `<div style="font-size:0.73rem;color:#475569;margin-top:3px;">Works with changes (NEW / CF / Modified) are sorted to the top so you can spot the exact reason immediately.</div>` : ""}
              </div>
              <div style="max-height:56vh;overflow:auto;border:1px solid #CBD5E1;border-radius:8px;">
                <table>
                  <thead>
                    <tr>
                      <th style="width:34px;">#</th>
                      <th>H.O.A.</th>
                      <th>Work Name</th>
                      <th>Status</th>
                      <th class="num" style="min-width:95px;">Baseline Data (B0)</th>
                      <th class="num" style="min-width:140px;">ಕಾಮಗಾರಿಯನ್ನು ಮುಕ್ತಾಯಗೊಳಿಸಲು ಬೇಕಾದ ಬಾಕಿ ಮೊತ್ತ (A)</th>
                      <th class="num" style="min-width:105px;">− ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (B)</th>
                      <th class="num" style="min-width:105px;">= ${tblEndLabel}</th>
                      <th class="num" style="min-width:120px;">Baseline − Net (A − B)</th>
                    </tr>
                  </thead>
                  <tbody>${rowsHtml}</tbody>
                  <tfoot>
                    <tr>
                      <td colspan="4" style="text-align:right;">Total (${merged.length} Works):</td>
                      <td class="num">₹${f2(sumB0)} L</td>
                      <td class="num">₹${f2(sumA)} L</td>
                      <td class="num" style="color:#B45309;">− ₹${f2(sumB)} L</td>
                      <td class="num" style="color:#1E3A8A;">= ₹${f2(sumNet)} L</td>
                      <td class="num" style="color:${sumPrg < -0.004 ? "#BE123C" : "#047857"};">= ₹${f2(sumPrg)} L</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div style="margin-top:8px;padding:7px 10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;font-size:0.75rem;color:#475569;">
                <b>Live Completed Works (Status = CF):</b> ${liveCf.length} work(s) — excluded from Net (A − B).
              </div>`;

            copyLines.push(`Formula: Baseline (${bDate}) ₹${f2(baseTotal)} L − ${endLbl} Net ₹${f2(shownEndBal)} L = ₹${f2(shownPrg)} L`);
            merged.filter((w) => !hasSaved || Math.abs(w.prg || 0) > 0.004).slice(0, 30).forEach((w, i) => {
              copyLines.push(`${i + 1}. [${w.hoa}] ${w.name} (${w.st}): Base ${w.baseNet === null ? "-" : f2(w.baseNet)} | Net (${f2(w.curB)}−${f2(w.curP)}=${f2(w.curNet)}) | Diff=${w.prg === null ? "-" : f2(w.prg)}`);
            });
            copyLines.push(`*Total: Base ₹${f2(sumB0)} L − Net ₹${f2(sumNet)} L = ₹${f2(sumPrg)} L*`);
          }

          let modal = document.getElementById("st-audit-modal");
          if (!modal) {
            modal = document.createElement("div");
            modal.id = "st-audit-modal";
            modal.className = "odm-overlay";
            modal.addEventListener("click", (ev) => { if (ev.target === modal) modal.classList.remove("open"); });
            document.body.appendChild(modal);
          }

          modal.innerHTML = `
            <div class="st-audit-box">
              <div class="st-audit-head">
                <div>
                  <div style="font-size:0.98rem;font-weight:800;">Spreadsheet Proof — ${escapeHtml(title)}: ${escapeHtml(valStr)}</div>
                  <div style="font-size:0.75rem;opacity:0.9;">${escapeHtml(r.div)} / ${escapeHtml(r.sub)} • AE: ${escapeHtml(r.ae)} • AEE: ${escapeHtml(r.aee)}</div>
                </div>
                <div style="display:flex;gap:8px;align-items:center;">
                  <button type="button" id="st-audit-copy-btn" style="padding:6px 12px;border-radius:7px;border:1px solid #93C5FD;background:#2563EB;color:#fff;font-size:0.75rem;font-weight:700;cursor:pointer;">Copy in TEXT form</button>
                  <button type="button" id="st-audit-close-btn" style="width:30px;height:30px;border-radius:7px;border:none;background:rgba(255,255,255,0.18);color:#fff;font-size:1rem;cursor:pointer;">✕</button>
                </div>
              </div>
              <div class="st-audit-body">${bodyHtml}</div>
            </div>
          `;

          modal.querySelector("#st-audit-close-btn")?.addEventListener("click", () => modal.classList.remove("open"));
          modal.querySelectorAll(".st-jump-base-btn").forEach((btn) => {
            btn.addEventListener("click", () => openStAuditModal(r, btn.getAttribute("data-jump-col")));
          });
          modal.querySelector("#st-audit-copy-btn")?.addEventListener("click", (ev) => {
            navigator.clipboard?.writeText(copyLines.join("\n"));
            ev.target.textContent = "Copied ✓";
            setTimeout(() => { ev.target.textContent = "Copy in TEXT form"; }, 1500);
          });
          modal.classList.add("open");
        };

        document.addEventListener("click", (e) => {
          const td = e.target.closest("#scp-tsp-weekly-section td.st-audit-cell");
          if (!td) return;
          const key = td.getAttribute("data-st-key");
          const col = td.getAttribute("data-st-col");
          const r = (SCP_TSP_STATE.renderedRows || []).find((x) => x.safeKey === key);
          if (!r) return;
          openStAuditModal(r, col);
        });
      }

      document.getElementById("scp-tsp-week-date")?.addEventListener("change", (e) => {
        const wk = String(SCP_TSP_STATE.weekNo || 1);
        SCP_TSP_STATE.weekCommencing = e.target.value;
        SCP_TSP_STATE.weekDates[wk] = e.target.value;
        updateScpTspWeekEndLabel(e.target.value);
        const hdrEl = document.getElementById("scp-tsp-cur-wk-title");
        if (hdrEl) hdrEl.textContent = `Current week - Week ${wk} (${formatScpTspWeekRange(e.target.value)})`;
        saveScpTspCloudPath("meta", {
          activeWeekNo: SCP_TSP_STATE.activeWeekNo,
          weekNo: SCP_TSP_STATE.activeWeekNo,
          weekCommencing: SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo)] || SCP_TSP_STATE.weekCommencing,
          weekDates: SCP_TSP_STATE.weekDates,
          baselineDate: SCP_TSP_STATE.baselineDate
        });
      });

      // Dropdown switches VIEW only (inspect past weeks without changing activeWeekNo in Firebase)
      document.getElementById("scp-tsp-week-no")?.addEventListener("change", (e) => {
        SCP_TSP_STATE.weekNo = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1));
        renderScpTspWeeklySection();
      });

      document.getElementById("scp-tsp-rollover-btn")?.addEventListener("click", async () => {
        if (SCP_TSP_STATE.weekNo !== SCP_TSP_STATE.activeWeekNo) {
          SCP_TSP_STATE.weekNo = SCP_TSP_STATE.activeWeekNo;
          renderScpTspWeeklySection();
          return;
        }
        if (SCP_TSP_STATE.activeWeekNo >= 10) {
          alert("Already at Week 10 of 10.");
          return;
        }
        const curWk = SCP_TSP_STATE.activeWeekNo;
        if (!(await verifyScpTspAdmin(`Close Week ${curWk} & Move to Week ${curWk + 1}`))) return;
        if (!confirm(`Close Week ${curWk} and carry current cumulative progress into Week ${curWk + 1}?`)) return;

        const allMaster = typeof collapsePackageRows === "function"
          ? collapsePackageRows(STATE.masterRows || [])
          : (STATE.masterRows || []);
        const allGroups = aggregateCurrentScpTspGroups(allMaster);
        const snapCum = {};
        allGroups.forEach((g) => {
          const b = SCP_TSP_STATE.baseline[g.safeKey] || { scp: g.curScpBal, tsp: g.curTspBal };
          snapCum[g.safeKey] = {
            scp: Number((b.scp - g.curScpBal).toFixed(2)),
            tsp: Number((b.tsp - g.curTspBal).toFixed(2))
          };
        });

        const curDate = SCP_TSP_STATE.weekDates[String(curWk)] || SCP_TSP_STATE.weekCommencing || getScpTspTodayIso();
        const nextDate = shiftIsoDays(curDate, 7);

        SCP_TSP_STATE.weekHistory[`w${curWk}`] = {
          weekCommencing: curDate,
          closedAt: new Date().toISOString(),
          cumProgress: snapCum
        };
        SCP_TSP_STATE.prevProgress = snapCum;
        SCP_TSP_STATE.weekDates[String(curWk)] = curDate;
        SCP_TSP_STATE.activeWeekNo = curWk + 1;
        SCP_TSP_STATE.weekNo = SCP_TSP_STATE.activeWeekNo;
        SCP_TSP_STATE.weekCommencing = nextDate;
        SCP_TSP_STATE.weekDates[String(SCP_TSP_STATE.activeWeekNo)] = nextDate;

        await saveScpTspCloudPath(`weekHistory/w${curWk}`, SCP_TSP_STATE.weekHistory[`w${curWk}`]);
        await saveScpTspCloudPath("prevProgress", SCP_TSP_STATE.prevProgress);
        await saveScpTspCloudPath("meta", {
          activeWeekNo: SCP_TSP_STATE.activeWeekNo,
          weekNo: SCP_TSP_STATE.activeWeekNo,
          weekCommencing: nextDate,
          weekDates: SCP_TSP_STATE.weekDates,
          baselineDate: SCP_TSP_STATE.baselineDate
        });
        renderScpTspWeeklySection();
      });

      document.getElementById("scp-tsp-relock-btn")?.addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        try {
          if (!(await verifyScpTspAdmin("Re-lock Baseline"))) return;
          if (!confirm("Re-lock the constant baseline using today's live balance values for all statuses except CF (Balance - Pending Bill)? This resets week history and restarts at Week 1.")) return;
          if (btn) { btn.disabled = true; btn.textContent = "Re-locking..."; }
          const ok = await ensureScpTspBaselineInitialized(true);
          if (ok) await renderScpTspWeeklySection();
        } catch (err) {
          console.error("Re-lock Baseline failed:", err);
          alert("Re-lock Baseline error: " + (err?.message || err));
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = "🔒 Re-lock Baseline"; }
        }
      });

      document.getElementById("scp-tsp-dl-xlsx-btn")?.addEventListener("click", exportScpTspWeeklyExcel);
      document.getElementById("scp-tsp-dl-pdf-btn")?.addEventListener("click", exportScpTspWeeklyPdf);
    })();
    // =========================================================================
    // SCROLL-FLOW SECTION INDEX (CLEAN SINGLE-STREAM RIBBON + 1s AUTO-FADE)
    // =========================================================================
    (function initScrollFlowNav() {
      const isPhone = Boolean(
        document.documentElement.classList.contains("is-mobile-device") ||
        (window.matchMedia && window.matchMedia("(pointer: coarse)").matches)
      );
      if (isPhone) return;

      const nav = document.createElement("div");
      nav.id = "scroll-flow-nav";
      nav.innerHTML = `
        <div class="sfn-top-zone">
          <div id="sfn-passed"></div>
          <div id="sfn-active" class="sfn-active-slot"></div>
        </div>
        <div id="sfn-upcoming" class="sfn-bottom-zone"></div>
      `;
      document.body.appendChild(nav);

      const passedEl = document.getElementById("sfn-passed");
      const activeEl = document.getElementById("sfn-active");
      const upcomingEl = document.getElementById("sfn-upcoming");

      let currentPageKey = "";
      let currentIdx = -1;
      let currentLabel = "";
      let hideTimer = null;
      let settleTimer = null;
      let isHovering = false;
      let animGen = 0;
      let activeAnims = [];
      let activeFlightNodes = [];
      let rafPending = false;
      let lastScrollY = window.scrollY || 0;
      let lastFlightStart = 0;

      function getPageSections() {
        const page = typeof STATE !== "undefined" ? STATE.activePage : "dashboard";
        const specsByPage = {
          dashboard: [
            { label: "KPI Overview", el: () => document.getElementById("p1-kpi-grid") },
            { label: "Officer Chart", el: () => document.getElementById("p1-chart-title")?.closest(".exec-section-banner") || document.getElementById("p1-bar-chart") },
            { label: "Summary Table", el: () => document.getElementById("p1-summary-table-wrap")?.previousElementSibling || document.getElementById("p1-summary-table-wrap") },
            { label: "BESCOM Pending RR NO.", el: () => document.getElementById("bescom-pending-section") }   
          ],
          analytics: [
            { label: "Officer Analytics", el: () => document.getElementById("p2-truth-verdict-box")?.closest(".filter-card") },
            { label: "Leaderboards", el: () => document.getElementById("p2-leaderboards-wrap") }
          ],
          abstract: [
            { label: "Filters", el: () => document.querySelector("#page-abstract .filter-grid-5") },
            { label: "Comparison Table", el: () => document.getElementById("p3-compare-table-wrap") }
          ],
          allworks: [
          { label: "Filters", el: () => document.querySelector("#page-allworks .filter-grid-5") },
          { label: "MMR Abstract", el: () => document.getElementById("p4-allworks-table-wrap") }
        ],
        scptsp: [
          { label: "SCP & TSP Weekly", el: () => document.getElementById("scp-tsp-weekly-section") }
        ]
        };

        const specs = specsByPage[page] || [];
        return {
          page,
          items: specs
            .map((s) => ({ label: s.label, el: s.el() }))
            .filter((s) => s.el && s.el.offsetParent !== null)
        };
      }

      function clearFlights() {
        animGen++;
        activeAnims.forEach((a) => {
          try { a.cancel(); } catch (_) {}
        });
        activeAnims = [];
        activeFlightNodes.forEach((n) => n.remove());
        activeFlightNodes = [];
        if (currentLabel) activeEl.textContent = currentLabel;
        activeEl.style.opacity = "1";
        nav.querySelectorAll(".sfn-item").forEach((el) => {
          el.style.opacity = "";
        });
      }

      function scheduleHide() {
        clearTimeout(hideTimer);
        if (isHovering) return;
        hideTimer = setTimeout(() => {
          if (!isHovering) nav.classList.remove("is-visible");
        }, 1000);
      }

      function showNav() {
        nav.classList.add("is-visible");
        scheduleHide();
      }

      function measureActiveChars(label) {
        const chars = Array.from(label);
        activeEl.innerHTML = chars
          .map((ch) => `<span style="display:inline-block;">${ch === " " ? "&nbsp;" : escapeHtml(ch)}</span>`)
          .join("");
        const rects = Array.from(activeEl.querySelectorAll("span")).map((sp) => sp.getBoundingClientRect());
        return { chars, rects };
      }

      function renderStacks(items, activeIdx) {
        passedEl.innerHTML = "";
        upcomingEl.innerHTML = "";

        items.forEach((sec, idx) => {
          if (idx === activeIdx) return;
          const div = document.createElement("div");
          div.className = "sfn-item";
          div.textContent = sec.label;
          div.dataset.sfnIdx = String(idx);
          div.addEventListener("click", () => {
            if (idx === 0) {
              window.scrollTo({ top: 0, behavior: "smooth" });
            } else {
              const targetTop = Math.max(0, sec.el.getBoundingClientRect().top + window.scrollY - 12);
              window.scrollTo({ top: targetTop, behavior: "smooth" });
            }
          });
          if (idx < activeIdx) passedEl.appendChild(div);
          else upcomingEl.appendChild(div);
        });

        currentLabel = items[activeIdx]?.label || "";
        activeEl.textContent = currentLabel;
      }

      function launchCleanFlight({
        inLabel,
        inFromRect,
        outLabel,
        outCharData,
        outDestNode,
        goingDown,
        fastMode
      }) {
        clearFlights();
        if (typeof Element.prototype.animate !== "function") return;

        const myGen = animGen;
        const duration = fastMode ? 260 : 350;
        let pendingCount = 0;

        const onOneDone = () => {
          if (myGen !== animGen) return;
          pendingCount--;
          if (pendingCount <= 0) clearFlights();
        };

        if (goingDown) {
          // SCROLL DOWN: incoming title sweeps cleanly UP from bottom stack into bold active slot
          const inData = measureActiveChars(inLabel);
          const total = inData.chars.length;
          const stagger = Math.min(fastMode ? 9 : 13, (fastMode ? 95 : 135) / Math.max(1, total));
          activeEl.style.opacity = "0";

          // Subtle settle on the newly-passed item in top stack
          const lastPassed = passedEl.lastElementChild;
          if (lastPassed) {
            const pAnim = lastPassed.animate(
              [
                { transform: "translateY(8px)", opacity: 0.4 },
                { transform: "translateY(0)", opacity: 1 }
              ],
              { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
            );
            activeAnims.push(pAnim);
          }

          inData.chars.forEach((ch, i) => {
            if (ch === " ") return;
            const tRect = inData.rects[i];
            if (!tRect || tRect.width === 0) return;

            const fly = document.createElement("span");
            fly.className = "sfn-fly-char";
            fly.textContent = ch;
            fly.style.left = `${tRect.left}px`;
            fly.style.top = `${tRect.top}px`;
            nav.appendChild(fly);
            activeFlightNodes.push(fly);

            const startX = inFromRect
              ? (inFromRect.left + (i / Math.max(1, total)) * inFromRect.width) - tRect.left
              : 10;
            const startY = inFromRect ? inFromRect.top - tRect.top : 240;
            const midX = startX * 0.35 + 16;
            const midY = startY * 0.46;

            pendingCount++;
            const anim = fly.animate(
              [
                { transform: `translate3d(${startX.toFixed(1)}px, ${startY.toFixed(1)}px, 0) scale(0.68) rotate(-6deg)`, opacity: 0.45 },
                { transform: `translate3d(${midX.toFixed(1)}px, ${midY.toFixed(1)}px, 0) scale(0.90) rotate(-14deg)`, opacity: 0.92, offset: 0.50 },
                { transform: "translate3d(0px, 0px, 0) scale(1) rotate(0deg)", opacity: 1 }
              ],
              {
                duration,
                delay: i * stagger,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "both"
              }
            );
            activeAnims.push(anim);
            anim.onfinish = onOneDone;
          });

          setTimeout(() => {
            if (myGen === animGen) clearFlights();
          }, duration + total * stagger + 100);
        } else {
          // SCROLL UP: calm step-down for the incoming top title + single clean downward ribbon for outgoing title
          const aAnim = activeEl.animate(
            [
              { transform: "translateY(-10px) scale(0.92)", opacity: 0.35 },
              { transform: "translateY(0px) scale(1)", opacity: 1 }
            ],
            { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
          );
          activeAnims.push(aAnim);

          if (outLabel && outCharData && outDestNode) {
            const outToRect = outDestNode.getBoundingClientRect();
            if (outToRect && outToRect.width > 0) {
              outDestNode.style.opacity = "0";
              const total = outCharData.chars.length;
              const stagger = Math.min(fastMode ? 8 : 11, (fastMode ? 85 : 120) / Math.max(1, total));

              outCharData.chars.forEach((ch, i) => {
                if (ch === " ") return;
                const sRect = outCharData.rects[i];
                if (!sRect || sRect.width === 0) return;

                const fly = document.createElement("span");
                fly.className = "sfn-fly-char";
                fly.textContent = ch;
                fly.style.left = `${sRect.left}px`;
                fly.style.top = `${sRect.top}px`;
                nav.appendChild(fly);
                activeFlightNodes.push(fly);

                const endX = (outToRect.left + (i / Math.max(1, total)) * outToRect.width) - sRect.left;
                const endY = outToRect.top - sRect.top;
                const midX = endX * 0.35 + 14;
                const midY = endY * 0.48;

                pendingCount++;
                const anim = fly.animate(
                  [
                    { transform: "translate3d(0px, 0px, 0) scale(0.96) rotate(0deg)", opacity: 0.80 },
                    { transform: `translate3d(${midX.toFixed(1)}px, ${midY.toFixed(1)}px, 0) scale(0.80) rotate(12deg)`, opacity: 0.65, offset: 0.50 },
                    { transform: `translate3d(${endX.toFixed(1)}px, ${endY.toFixed(1)}px, 0) scale(0.66) rotate(4deg)`, opacity: 0.38 }
                  ],
                  {
                    duration,
                    delay: (total - 1 - i) * stagger,
                    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                    fill: "both"
                  }
                );
                activeAnims.push(anim);
                anim.onfinish = onOneDone;
              });

              setTimeout(() => {
                if (myGen === animGen) clearFlights();
              }, duration + total * stagger + 100);
            }
          }
        }

        if (pendingCount === 0 && goingDown) clearFlights();
      }

      function computeActiveIndex(items) {
        if ((window.scrollY || 0) <= 40) {
          return 0;
        }
        const docH = document.documentElement.scrollHeight;
        if (window.innerHeight + window.scrollY >= docH - 24) {
          return items.length - 1;
        }
        const triggerY = Math.min(120, window.innerHeight * 0.16);
        let idx = 0;
        for (let i = 0; i < items.length; i++) {
          if (items[i].el.getBoundingClientRect().top <= triggerY) idx = i;
        }
        return idx;
      }

      function commitSectionChange(items, nextIdx, animate, fastMode) {
        const oldIdx = currentIdx;
        const oldLabel = currentLabel;
        const goingDown = nextIdx > oldIdx;

        const srcNode = nav.querySelector(`.sfn-item[data-sfn-idx="${nextIdx}"]`);
        const inFromRect = srcNode ? srcNode.getBoundingClientRect() : null;
        let outCharData = null;

        if (animate && !goingDown && oldLabel) {
          clearFlights();
          outCharData = measureActiveChars(oldLabel);
        }

        currentIdx = nextIdx;
        renderStacks(items, currentIdx);

        if (!animate) {
          clearFlights();
          return;
        }

        lastFlightStart = performance.now();
        const outDestNode = !goingDown
          ? upcomingEl.querySelector(`.sfn-item[data-sfn-idx="${oldIdx}"]`)
          : null;

        launchCleanFlight({
          inLabel: items[currentIdx].label,
          inFromRect,
          outLabel: oldLabel,
          outCharData,
          outDestNode,
          goingDown,
          fastMode
        });
      }

      function updateOnScroll(isUserScroll = true) {
        const { page, items } = getPageSections();
        if (items.length < 2) {
          nav.classList.remove("is-visible");
          return;
        }

        const nextIdx = computeActiveIndex(items);
        if (isUserScroll) showNav();

        if (page !== currentPageKey) {
          clearTimeout(settleTimer);
          currentPageKey = page;
          currentIdx = nextIdx;
          renderStacks(items, currentIdx);
          clearFlights();
          return;
        }

        const curScrollY = window.scrollY || 0;
        const stepPx = Math.abs(curScrollY - lastScrollY);
        lastScrollY = curScrollY;

        if (nextIdx === currentIdx) return;

        if (!isUserScroll) {
          commitSectionChange(items, nextIdx, false, false);
          return;
        }

        const isFastScroll = stepPx > 140 || (performance.now() - lastFlightStart) < 120;
        clearTimeout(settleTimer);

        if (isFastScroll) {
          settleTimer = setTimeout(() => {
            const latest = getPageSections();
            if (latest.page !== currentPageKey || latest.items.length < 2) return;
            const settledIdx = computeActiveIndex(latest.items);
            if (settledIdx !== currentIdx) {
              commitSectionChange(latest.items, settledIdx, true, true);
            }
          }, 70);
        } else {
          commitSectionChange(items, nextIdx, true, false);
        }
      }

      nav.addEventListener("mouseenter", () => {
        isHovering = true;
        clearTimeout(hideTimer);
      });
      nav.addEventListener("mouseleave", () => {
        isHovering = false;
        scheduleHide();
      });

      window.addEventListener("scroll", () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          updateOnScroll(true);
        });
      }, { passive: true });

      ["page-switch-btn", "abstract-switch-btn", "allworks-switch-btn", "scptsp-switch-btn", "ets-switch-btn"].forEach((id) => {
        document.getElementById(id)?.addEventListener("click", () => {
          setTimeout(() => updateOnScroll(false), 120);
        });
      });

      setTimeout(() => updateOnScroll(false), 1400);
    })();
    // =========================================================================
    // MI DASHBOARD AI ASSISTANT (FULL MMR FILTER ENGINE + TABLE POPUP + EXPORTS)
    // =========================================================================
    (function initMiDashboardAi() {
      const esc = (s) =>
        String(s ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");

      const chatHistory = [];
      const aiExportPacks = new Map();
      const aiResultModalPacks = new Map();
      let aiPackSeq = 0;
      let lastContextOfficer = null;
      let lastResultActionOpts = null;

      function formatAiMarkdown(text) {
        return esc(text)
          .replace(/^###\s+(.+)$/gm, '<div style="font-weight:800;color:#0F172A;margin:8px 0 3px 0;font-size:0.84rem;">$1</div>')
          .replace(/^##\s+(.+)$/gm, '<div style="font-weight:800;color:#1E3A8A;margin:9px 0 4px 0;font-size:0.88rem;">$1</div>')
          .replace(/^---$/gm, '<hr style="border:none;border-top:1px solid #CBD5E1;margin:8px 0;">')
          .replace(/^\s*[-*•]\s+/gm, "• ")
          .replace(/\*\*([^*]+?)\*\*/g, "<b>$1</b>")
          .replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>")
          .replace(/\*/g, "")
          .replace(/\n/g, "<br>");
      }

      // 1. KANNADA -> ENGLISH CONVERTER WITH PROPER ENGLISH INITIALS
      const KN_VOWELS = {
        "ಅ": "a", "ಆ": "aa", "ಇ": "i", "ಈ": "ee", "ಉ": "u", "ಊ": "oo",
        "ಋ": "ru", "ಎ": "e", "ಏ": "e", "ಐ": "ai", "ಒ": "o", "ಓ": "o", "ಔ": "au"
      };
      const KN_CONS = {
        "ಕ": "k", "ಖ": "kh", "ಗ": "g", "ಘ": "gh", "ಙ": "ng",
        "ಚ": "ch", "ಛ": "chh", "ಜ": "j", "ಝ": "jh", "ಞ": "ny",
        "ಟ": "t", "ಠ": "th", "ಡ": "d", "ಢ": "dh", "ಣ": "n",
        "ತ": "t", "ಥ": "th", "ದ": "d", "ಧ": "dh", "ನ": "n",
        "ಪ": "p", "ಫ": "ph", "ಬ": "b", "ಭ": "bh", "ಮ": "m",
        "ಯ": "y", "ರ": "r", "ಱ": "r", "ಲ": "l", "ಳ": "l",
        "ವ": "v", "ಶ": "sh", "ಷ": "sh", "ಸ": "s", "ಹ": "h"
      };
      const KN_MATRAS = {
        "ಾ": "a", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo",
        "ೃ": "ru", "ೄ": "roo", "ೆ": "e", "ೇ": "e", "ೈ": "ai",
        "ೊ": "o", "ೋ": "o", "ೌ": "au"
      };

      const KN_INITIALS = {
        "ಎ": "A", "ಏ": "A", "ಬಿ": "B", "ಬೀ": "B", "ಸಿ": "C", "ಸೀ": "C",
        "ಡಿ": "D", "ಡೀ": "D", "ಇ": "E", "ಈ": "E",
        "ಎಫ್": "F", "ಯಫ್": "F", "ಎಫ": "F", "ಜಿ": "G", "ಜೀ": "G",
        "ಹೆಚ್": "H", "ಎಚ್": "H", "ಹೆಚ್ಚ್": "H", "ಹೆಚ": "H", "ಐ": "I",
        "ಜೆ": "J", "ಜೇ": "J", "ಕೆ": "K", "ಕೇ": "K",
        "ಎಲ್": "L", "ಯಲ್": "L", "ಎಲ": "L",
        "ಎಂ": "M", "ಎಮ್": "M", "ಯಂ": "M", "ಯಮ್": "M", "ಎಮ": "M",
        "ಎನ್": "N", "ಯನ್": "N", "ಎನ": "N", "ಒ": "O", "ಓ": "O",
        "ಪಿ": "P", "ಪೀ": "P", "ಕ್ಯೂ": "Q", "ಕ್ಯು": "Q",
        "ಆರ್": "R", "ಆರ": "R", "ಎಸ್": "S", "ಯಸ್": "S", "ಎಸ": "S",
        "ಟಿ": "T", "ಟೀ": "T", "ಯು": "U", "ಯೂ": "U", "ವಿ": "V", "ವೀ": "V",
        "ಡಬ್ಲ್ಯೂ": "W", "ಡಬ್ಲ್ಯು": "W", "ಡಬಲ್ಯೂ": "W",
        "ಎಕ್ಸ್": "X", "ವೈ": "Y", "ಝಡ್": "Z", "ಜೆಡ್": "Z"
      };

      const KN_HONORIFICS = {
        "ಶ್ರೀ": "Sri", "ಶ್ರೀಮತಿ": "Smt.", "ಕುಮಾರಿ": "Kum.", "ಕು": "Kum.", "ಡಾ": "Dr."
      };

      const KN_PLACE_SPELLING = {
        "ಮೈಸೂರು": "Mysuru",
        "ಹಾಸನ": "Hassan",
        "ಬೆಂಗಳೂರು": "Bengaluru",
        "ಮಂಗಳೂರು": "Mangaluru",
        "ತುಮಕೂರು": "Tumakuru",
        "ಕೋಲಾರ": "Kolar",
        "ಚಿಕ್ಕಮಗಳೂರು": "Chikkamagaluru",
        "ಚಿಕ್ಕಬಳ್ಳಾಪುರ": "Chikkaballapura",
        "ಚಿತ್ರದುರ್ಗ": "Chitradurga",
        "ಮಂಡ್ಯ": "Mandya",
        "ಶಿವಮೊಗ್ಗ": "Shivamogga",
        "ರಾಮನಗರ": "Ramanagara",
        "ಚಾಮರಾಜನಗರ": "Chamarajanagara",
        "ಕೊಡಗು": "Kodagu",
        "ಉಡುಪಿ": "Udupi",
        "ದಾವಣಗೆರೆ": "Davanagere",
        "ದಕ್ಷಿಣ": "Dakshina",
        "ಉತ್ತರ": "Uttara",
        "ಕೃಷ್ಣ": "Krishna"
      };

      function normalizeKnRaw(input) {
        return String(input || "")
          .normalize("NFC")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .replace(/\u0CC6\u0CD5/g, "\u0CC7")
          .replace(/\u0CBF\u0CD5/g, "\u0CC0")
          .replace(/\u0CCA\u0CD5/g, "\u0CCB")
          .replace(/\u0CC6\u0CD6/g, "\u0CC8")
          .replace(/\u0CCA\u0CD6/g, "\u0CCC");
      }

      function transliterateKnWord(word) {
        let out = "";
        for (let i = 0; i < word.length; i++) {
          const ch = word[i];
          if (KN_CONS[ch]) {
            const next = word[i + 1];
            if (next === "\u0CCD") { out += KN_CONS[ch]; i++; }
            else if (KN_MATRAS[next]) { out += KN_CONS[ch] + KN_MATRAS[next]; i++; }
            else { out += KN_CONS[ch] + "a"; }
          } else if (KN_VOWELS[ch]) {
            out += KN_VOWELS[ch];
          } else if (ch === "\u0C82") {
            const next = word[i + 1] || "";
            out += "ಪಫಬಭಮ".includes(next) ? "m" : "n";
          } else if (ch === "\u0C83") {
            out += "h";
          } else {
            out += ch;
          }
        }
        return out;
      }

      function kannadaToEnglish(input) {
        if (!input) return "";
        let norm = normalizeKnRaw(input).trim();
        if (!norm) return "";
        if (!/[\u0C80-\u0CFF]/.test(norm)) return norm;

        norm = norm
          .replace(/ಸ\.\s*ಕಾ\.\s*ಇಂ\.?/g, " AEE ")
          .replace(/ಸ\.\s*ಇಂ\.?/g, " AE ")
          .replace(/ಕಾ\.\s*ಇಂ\.?/g, " EE ");

        const rawTokens = norm.split(/[\s.,/()\-]+/).filter(Boolean);
        const parts = [];
        rawTokens.forEach((tok) => {
          if (KN_HONORIFICS[tok]) parts.push({ type: "word", text: KN_HONORIFICS[tok] });
          else if (KN_PLACE_SPELLING[tok]) parts.push({ type: "word", text: KN_PLACE_SPELLING[tok] });
          else if (KN_INITIALS[tok]) parts.push({ type: "init", text: KN_INITIALS[tok] });
          else if (/^[a-zA-Z]$/.test(tok)) parts.push({ type: "init", text: tok.toUpperCase() });
          else if (/[\u0C80-\u0CFF]/.test(tok)) {
            const en = transliterateKnWord(tok);
            parts.push({ type: "word", text: en.charAt(0).toUpperCase() + en.slice(1) });
          } else {
            parts.push({ type: "word", text: tok });
          }
        });

        const out = [];
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].type === "init") {
            let grp = parts[i].text + ".";
            while (i + 1 < parts.length && parts[i + 1].type === "init") {
              i++;
              grp += parts[i].text + ".";
            }
            out.push(grp);
          } else {
            out.push(parts[i].text);
          }
        }
        return out.join(" ").trim();
      }

      function formatBilingualName(raw) {
        const s = String(raw || "").trim();
        if (!s) return "-";
        if (/[\u0C80-\u0CFF]/.test(s)) {
          return `${esc(s)} <span style="color:#475569;font-weight:600;">(${esc(kannadaToEnglish(s))})</span>`;
        }
        return esc(s);
      }

      function phoneticFold(str) {
        let s = kannadaToEnglish(str).toLowerCase();
        const placeAliases = [
          [/\bbangalore\b/g, "bengaluru"], [/\bmysore\b/g, "mysuru"],
          [/\btumkur\b/g, "tumakuru"], [/\bmangalore\b/g, "mangaluru"],
          [/\bshimoga\b/g, "shivamogga"], [/\bchikmagalur\b/g, "chikkamagaluru"],
          [/\bchickballapur\b/g, "chikkaballapura"], [/\bchikkaballapur\b/g, "chikkaballapura"],
          [/\bramanagar\b/g, "ramanagara"], [/\bchamarajanagar\b/g, "chamarajanagara"],
          [/\bcoorg\b/g, "kodagu"]
        ];
        placeAliases.forEach(([re, rep]) => { s = s.replace(re, rep); });

        return s
          .replace(/[^a-z0-9]+/g, " ")
          .replace(/krush/g, "krish").replace(/mru/g, "mri").replace(/sru/g, "sri").replace(/hru/g, "hri")
          .replace(/ee|ii/g, "i").replace(/oo|uu/g, "u").replace(/aa/g, "a")
          .replace(/ph/g, "f").replace(/sh/g, "s").replace(/chh/g, "ch")
          .replace(/bh/g, "b").replace(/dh/g, "d").replace(/th/g, "t")
          .replace(/kh/g, "k").replace(/gh/g, "g").replace(/jh/g, "j")
          .replace(/w/g, "v").replace(/z/g, "j")
          .replace(/c(?=[ei])/g, "s").replace(/c(?!h)/g, "k").replace(/q/g, "k")
          .replace(/jn|gy/g, "gn")
          .replace(/([a-z])\1+/g, "$1")
          .replace(/\b([a-z]{3,})a\b/g, "$1")
          .replace(/\s+/g, " ")
          .trim();
      }

      function extractInitialLetters(str) {
        return kannadaToEnglish(str)
          .split(/[\s.,/()\-]+/)
          .filter((t) => /^[a-zA-Z]$/.test(t))
          .map((t) => t.toLowerCase());
      }

      function editDistance(a, b) {
        if (Math.abs(a.length - b.length) > 2) return 3;
        const m = a.length, n = b.length;
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
          for (let j = 1; j <= n; j++) {
            dp[i][j] = a[i - 1] === b[j - 1]
              ? dp[i - 1][j - 1]
              : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
          }
        }
        return dp[m][n];
      }

      function getBescomRowsSafe() {
        const master = (typeof STATE !== "undefined" && Array.isArray(STATE.masterRows)) ? STATE.masterRows : [];
        return master.filter((r) => {
          const sh = String(r.sheet_name || "").toLowerCase().replace(/\s+/g, " ").trim();
          const isBorewell =
            (sh.includes("scp") && sh.includes("borewell")) ||
            (sh.includes("tsp") && sh.includes("borewell"));
          if (!isBorewell) return false;
          if (r.is_overdue) return false;
          const st = String(r.status_raw || "").toUpperCase().trim();
          if (st !== "CF" && st !== "CP") return false;
          const reg = String(r.bescom_reg ?? "").replace(/\s+/g, " ").trim().toUpperCase();
          return !reg || ["-", "--", "---", "NIL", "NA", "N/A", "NONE", "NULL", "NAN", "0", "ಇಲ್ಲ", "ಖಾಲಿ"].includes(reg);
        });
      }

      // 2. INDEX ALL LIVE DASHBOARD + MMR COMPLETE ABSTRACT DIMENSIONS
      let _aiIndexCache = { ref: null, len: 0, data: null };

      function getAiDataset() {
        const rawRows = (typeof STATE !== "undefined" && Array.isArray(STATE.masterRows)) ? STATE.masterRows : [];
        if (_aiIndexCache.ref === rawRows && _aiIndexCache.len === rawRows.length && _aiIndexCache.data) {
          return _aiIndexCache.data;
        }

        const todayDt = typeof getTodayIST === "function" ? getTodayIST().dateObj : new Date();

        const enrichRow = (r) => {
          let odDays = -1;
          if (r.is_overdue && typeof parseIndianDate === "function") {
            const tDt = parseIndianDate(r.target_date);
            if (tDt) odDays = Math.max(0, Math.floor((todayDt - tDt) / 86400000));
          }
          const costNum = parseFloat(r.est_cost);
          return {
            ...r,
            _odDays: odDays,
            _costNum: isNaN(costNum) ? 0 : costNum,
            _hasCost: !isNaN(costNum),
            _odPeriod: r.od_period || (typeof deriveOverduePeriodFromRow === "function" ? deriveOverduePeriodFromRow(r, todayDt) : ""),
            _woFy: r.wo_fy || (typeof extractFinancialYear === "function" ? extractFinancialYear(r.start_date) : ""),
            _statusUp: String(r.status_raw || "").toUpperCase().trim()
          };
        };

        const collapsed = (typeof collapsePackageRows === "function" ? collapsePackageRows(rawRows) : rawRows).map(enrichRow);
        const rawEnriched = collapsed;

        const officersMap = new Map();
        const divsMap = new Map();
        const subdivsMap = new Map();
        const distsMap = new Map();
        const taluksMap = new Map();
        const constsMap = new Map();
        const hoasMap = new Map();

        const skipNames = new Set([
          "", "-",
          typeof UNASSIGNED_LABEL !== "undefined" ? UNASSIGNED_LABEL : "Unassigned (Empty)",
          typeof UNSPECIFIED_LABEL !== "undefined" ? UNSPECIFIED_LABEL : "Not Specified (Empty)"
        ]);

        const roleMeta = {
          ae: { role: "AE", isAee: false, pred: (r, name) => r.so_name === name },
          aee: { role: "AEE", isAee: true, pred: (r, name) => r.aee_name === name },
          ta: { role: "TA", isAee: false, pred: (r, name) => r.ta_name === name },
          as: { role: "AS", isAee: false, pred: (r, name) => r.as_name === name },
          ee: { role: "EE", isAee: false, pred: (r, name) => r.ee_name === name }
        };

        function registerOfficer(name, roleKey, row) {
          if (!name || skipNames.has(name)) return;
          const meta = roleMeta[roleKey];
          const id = `${roleKey}||${name}`;
          if (!officersMap.has(id)) {
            const folded = phoneticFold(name);
            officersMap.set(id, {
              raw: name,
              enName: kannadaToEnglish(name),
              role: meta.role,
              roleKey,
              isAee: meta.isAee,
              rowPred: meta.pred,
              folded,
              initials: extractInitialLetters(name),
              tokens: folded.split(" ").filter((t) => t.length >= 2 && !["sri", "srimati", "smt", "mr", "ms", "dr", "kum", "ae", "aee", "ai", "ee", "ta", "as", "sa", "ka", "im"].includes(t)),
              rows: [],
              odRows: [],
              etsRows: [],
              divs: new Set()
            });
          }
          const o = officersMap.get(id);
          o.rows.push(row);
          if (row.is_overdue) o.odRows.push(row);
          if (row.is_status_ets) o.etsRows.push(row);
          if (row.division_name) o.divs.add(row.division_name);
        }

        function registerBucket(map, val, row, minTokLen = 3) {
          if (!val || skipNames.has(val)) return;
          if (!map.has(val)) {
            const f = phoneticFold(val);
            map.set(val, {
              raw: val,
              enName: kannadaToEnglish(val),
              folded: f,
              initials: [],
              tokens: f.split(" ").filter((t) => t.length >= minTokLen),
              rows: []
            });
          }
          map.get(val).rows.push(row);
        }

        collapsed.forEach((r) => {
          registerOfficer(r.so_name, "ae", r);
          registerOfficer(r.aee_name, "aee", r);
          registerOfficer(r.ta_name, "ta", r);
          registerOfficer(r.as_name, "as", r);
          registerOfficer(r.ee_name, "ee", r);
        });

        rawEnriched.forEach((r) => {
          registerBucket(divsMap, r.division_name, r, 3);
          registerBucket(subdivsMap, r.subdivision_name, r, 3);
          registerBucket(distsMap, r.district_name, r, 3);
          registerBucket(taluksMap, r.taluk_name, r, 3);
          registerBucket(constsMap, r.constituency_name, r, 3);
          registerBucket(hoasMap, r.hoa, r, 2);
        });

        const data = {
          rawRows: rawEnriched,
          rows: collapsed,
          bescomRows: getBescomRowsSafe(),
          officers: Array.from(officersMap.values()),
          divisions: Array.from(divsMap.values()),
          subdivisions: Array.from(subdivsMap.values()),
          districts: Array.from(distsMap.values()),
          taluks: Array.from(taluksMap.values()),
          constituencies: Array.from(constsMap.values()),
          hoas: Array.from(hoasMap.values())
        };
        _aiIndexCache = { ref: rawRows, len: rawRows.length, data };
        return data;
      }

      const STOPWORDS = new Set([
        "what", "which", "who", "whose", "where", "when", "how", "is", "are", "was", "were",
        "do", "does", "did", "has", "have", "had", "can", "could", "tell", "show", "give", "get",
        "find", "list", "me", "my", "our", "the", "a", "an", "in", "on", "at", "of", "for", "to",
        "from", "by", "with", "under", "about", "and", "or", "all", "total", "count", "number",
        "many", "much", "highest", "longest", "oldest", "most", "max", "maximum", "top", "worst",
        "least", "lowest", "best", "minimum", "min", "overdue", "od", "period", "duration", "work",
        "works", "ets", "bescom", "pending", "reg", "registration", "rr", "no", "borewell", "chronic",
        "year", "years", "yr", "yrs", "month", "months", "day", "days", "cost", "amount", "estimate",
        "estimated", "expenditure", "bill", "bills", "expensive", "big", "biggest", "largest",
        "moola", "mula", "andaju", "andaaju", "andaj", "motta", "mottha", "lakh", "lakhs", "crore", "crores", "cr",
        "between", "above", "below", "over", "greater", "less", "more", "than", "upto", "range",
        "after", "before", "since", "onwards", "until", "only", "exclude", "excluding", "excluded",
        "except", "without", "other", "others", "not", "apart", "leave", "out", "filter", "filters",
        "sarkara", "sarkaradha", "sarkarada", "aadesha", "adesha", "dinanka", "karyadesha", "karyadhesha",
        "ae", "aee", "ta", "as", "ee", "officer", "officers", "engineer", "executive", "technical",
        "assistant", "account", "superintendent", "division", "divisions", "subdivision", "sub",
        "district", "districts", "taluk", "taluks", "taluka", "constituency", "constituencies",
        "mathakshetra", "hoa", "lekkashirshike", "scheme", "sheet", "sheets", "mmr", "complete",
        "dabs", "cabs", "wise", "strictly", "strict", "exactly", "exact", "specifically", "specific", "purely", "mathakshethra", "matakshetra", "abstract", "summary", "overview", "overall", "entire", "whole", "full", "general", "brief", "quick", "dashboard", "valaya", "north", "east", "west", "report", "details", "detail", "status", "pct",
        "percentage", "percent", "south", "zone", "please", "pls", "pdf", "excel", "popup", "pop",
        "open", "download", "his", "her", "him", "their", "this", "that", "these", "those", "its",
        "it", "fresh", "spillover", "continuing", "new", "govt", "government", "order", "fy",
        "financial", "progress", "completed", "table", "data", "like", "such", "things", "date"
      ]);

      function extractQueryTokens(rawQuery) {
        return String(rawQuery || "")
          .split(/[\s,.;:!?()/\-]+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 2 && !STOPWORDS.has(w.toLowerCase()) && !/^\d+$/.test(w))
          .flatMap((w) => phoneticFold(w).split(" "))
          .filter((t) => t.length >= 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));
      }

      const GENERIC_PLACE_WORDS = new Set([
        "daksina", "dakshina", "utara", "uttara", "purva", "pasima", "paschima",
        "nagara", "nagar", "gramantara", "rural", "urban", "city", "town",
        "taluk", "taluka", "jile", "jille", "vibaga", "vibhaga", "upa", "ksetra", "kshetra"
      ]);

      function matchItems(queryTokens, items, roleHint = "", rawQueryForInitials = "", strictExact = false) {
        if (!queryTokens.length) return [];
        const qInitials = rawQueryForInitials ? extractInitialLetters(rawQueryForInitials) : [];
        const scored = [];

        items.forEach((item) => {
          if (roleHint && item.role && item.role !== roleHint) return;
          let bestScore = 0;
          let matchedTokens = 0;
          let matchedDistinctive = false;

          queryTokens.forEach((qt) => {
            if (item.folded === qt) {
              bestScore = Math.max(bestScore, 100);
              matchedTokens++;
              if (!GENERIC_PLACE_WORDS.has(qt)) matchedDistinctive = true;
              return;
            }
            let tokBest = 0;
            item.tokens.forEach((it) => {
              if (it === qt) tokBest = Math.max(tokBest, 92);
              else if (!strictExact && qt.length >= 4 && (it.startsWith(qt) || qt.startsWith(it))) tokBest = Math.max(tokBest, 76);
              else if (!strictExact && qt.length >= 5 && it.length >= 5 && editDistance(qt, it) <= 1) tokBest = Math.max(tokBest, 68);
            });
            if (tokBest > 0) {
              matchedTokens++;
              bestScore = Math.max(bestScore, tokBest);
              if (!GENERIC_PLACE_WORDS.has(qt)) matchedDistinctive = true;
            }
          });

          // Never let a generic direction word like "dakshina" or "uttara" alone match a place
          if (matchedTokens > 0 && (item.role || matchedDistinctive)) {
            let initBonus = 0;
            if (qInitials.length && Array.isArray(item.initials) && item.initials.length) {
              qInitials.forEach((ini) => {
                if (item.initials.includes(ini)) initBonus += 18;
              });
            }
            // Prefer cleaner single-place matches over concatenated multi-taluk cells
            const multiCellPenalty = !item.role && String(item.raw || "").includes(",") ? -22 : 0;
            scored.push({ item, score: bestScore + (matchedTokens - 1) * 14 + initBonus + multiCellPenalty });
          }
        });

        scored.sort((a, b) => b.score - a.score || (b.item.odRows?.length || b.item.rows?.length || 0) - (a.item.odRows?.length || a.item.rows?.length || 0));
        if (!scored.length) return [];
        const topScore = scored[0].score;
        const threshold = strictExact ? 90 : (topScore >= 90 ? 80 : 65);
        return scored.filter((s) => s.score >= threshold).map((s) => s.item);
      }

      function subtractTokens(qTokens, matchedLists) {
        const used = new Set();
        matchedLists.forEach((list) => {
          (list || []).forEach((item) => {
            if (item.folded) used.add(item.folded);
            (item.tokens || []).forEach((t) => used.add(t));
          });
        });
        return qTokens.filter((t) => !used.has(t));
      }

      // 3. SMART MMR FILTER PARSER (EXCLUSIONS, COST RANGE, FY COMPARISONS, STATUS, LOCATIONS)
      function parseCostRange(rawQuery) {
        const q = String(rawQuery || "");
        const hasCostWord = /\b(moola|mula|andaju|andaj|motta|mottha|cost|est|estimate|estimated|amount|budget|lakh|lakhs|crore|crores|cr|rs)\b|₹|ಮೂಲ|ಅಂದಾಜು|ಮೊತ್ತ|ಲಕ್ಷ|ಕೋಟಿ/i.test(q);

        const cleaned = q
          .replace(/\b20\d{2}\s*[-/]\s*(?:20)?\d{2}\b/g, " ")
          .replace(/\b(?:after|before|from|since|upto|in|fy|financial\s+year)\s+20\d{2}\b/gi, " ")
          .replace(/\b\d+(?:\.\d+)?\s*(?:-|–|to|and)\s*\d+(?:\.\d+)?\s*(?:years?|yrs?|months?|mos?|days?)\b/gi, " ")
          .replace(/\b\d+\s*\+?\s*(?:years?|yrs?|months?|mos?|days?)\b/gi, " ");

        const toLakhs = (numStr, unitStr) => {
          const n = parseFloat(numStr);
          if (isNaN(n)) return NaN;
          return /crore|cr|ಕೋಟಿ/i.test(unitStr || "") ? n * 100 : n;
        };

        const mapAwBucket = (minVal, maxVal) => {
          if (minVal === 0 && maxVal === 100) return "Less than 100";
          if (minVal === 0 && maxVal === 200) return "0-200";
          if (minVal === 100 && maxVal === 500) return "100-500";
          if (minVal === 200 && maxVal === 500) return "200-500";
          if (minVal === 500 && maxVal === 1000) return "500-1000";
          if (minVal === 1000 && maxVal === 2500) return "1000-2500";
          if (minVal === 2500 && maxVal === 5000) return "2500-5000";
          if (minVal === 5000 && maxVal === 10000) return "5000-10000";
          if (minVal === 10000 && !isFinite(maxVal)) return "More than 10000";
          return "";
        };

        const rangeMatch = cleaned.match(/(?:between\s+|from\s+)?(>=|=>|>)?\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lakh|crores?|crore|cr|ಲಕ್ಷ|ಕೋಟಿ)?\s*(?:to|and|-|–|ರಿಂದ)\s*(<=|=<|<)?\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lakh|crores?|crore|cr|ಲಕ್ಷ|ಕೋಟಿ)?/i);
        if (rangeMatch && (hasCostWord || rangeMatch[3] || rangeMatch[6])) {
          const op1 = rangeMatch[1] || "";
          const op2 = rangeMatch[4] || "";
          const unit2 = rangeMatch[6] || rangeMatch[3] || "";
          const unit1 = rangeMatch[3] || unit2;
          const v1 = toLakhs(rangeMatch[2], unit1);
          const v2 = toLakhs(rangeMatch[5], unit2);
          if (!isNaN(v1) && !isNaN(v2) && v2 >= v1) {
            const strictMin = op1 === ">";
            const strictMax = op2 === "<";
            const lbl = (op1 || op2) ? `${op1}${v1} to ${op2}${v2} Lakhs` : `${v1}–${v2} Lakhs`;
            return { min: v1, max: v2, strictMin, strictMax, label: lbl, awBucket: mapAwBucket(v1, v2) };
          }
        }

        const aboveMatch = cleaned.match(/(?:above|over|more\s+than|greater\s+than|exceeding|at\s+least|>=|>)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lakh|crores?|crore|cr|ಲಕ್ಷ|ಕೋಟಿ)?/i);
        if (aboveMatch && (hasCostWord || aboveMatch[2])) {
          const v = toLakhs(aboveMatch[1], aboveMatch[2]);
          if (!isNaN(v)) {
            return { min: v, max: Infinity, strictMin: !/>=|at\s+least/i.test(aboveMatch[0]), strictMax: false, label: `> ${v} Lakhs`, awBucket: mapAwBucket(v, Infinity) };
          }
        }

        const belowMatch = cleaned.match(/(?:below|under|less\s+than|up\s*to|upto|<=|<)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lakh|crores?|crore|cr|ಲಕ್ಷ|ಕೋಟಿ)?/i);
        if (belowMatch && (hasCostWord || belowMatch[2])) {
          const v = toLakhs(belowMatch[1], belowMatch[2]);
          if (!isNaN(v)) {
            return { min: 0, max: v, strictMin: false, strictMax: !/<=|up\s*to|upto/i.test(belowMatch[0]), label: `< ${v} Lakhs`, awBucket: mapAwBucket(0, v) };
          }
        }
        return null;
      }

      // Extracts a 4-digit FY start year from "2025-2026", "15-06-2025", or "2025"
      function getRowFyStartYear(fyStr, dateStr, fallbackStr) {
        const tryFy = (val) => {
          const s = String(val || "").trim();
          const m = s.match(/(20\d{2})\s*[-/]\s*(?:20)?(\d{2})/);
          if (m) return parseInt(m[1], 10);
          return NaN;
        };
        let y = tryFy(fyStr);
        if (!isNaN(y)) return y;
        if (dateStr && typeof extractFinancialYear === "function") {
          y = tryFy(extractFinancialYear(dateStr));
          if (!isNaN(y)) return y;
        }
        y = tryFy(fallbackStr);
        if (!isNaN(y)) return y;
        const singleYr = String(fallbackStr || dateStr || "").match(/\b(20\d{2})\b/);
        return singleYr ? parseInt(singleYr[1], 10) : NaN;
      }

      function parseFyConditionFromClause(clause) {
        const c = String(clause || "");
        // 1. Between two years/FYs: "between 2022 and 2025" or "from 2022-23 to 2025-26"
        const bet = c.match(/(?:between|from)\s+(?:fy|financial\s+year)?\s*(20\d{2})(?:\s*[-/]\s*(?:20)?\d{2})?\s+(?:to|and|-|–)\s+(?:fy|financial\s+year)?\s*(20\d{2})(?:\s*[-/]\s*(?:20)?\d{2})?/i);
        if (bet) {
          const y1 = parseInt(bet[1], 10), y2 = parseInt(bet[2], 10);
          if (y2 >= y1) return { minStart: y1, maxStart: y2, label: `${y1}-${y1 + 1} to ${y2}-${y2 + 1}` };
        }

        // 2. Comparator + FY pair: "after 2024-25", "before 2022-23", "from 2025-26"
        const compPair = c.match(/(after|post|greater\s+than|>|from|since|>=|before|prior\s+to|<|upto|up\s*to|<=)\s+(?:fy|financial\s+year|f\.?y\.?)?\s*(20\d{2})\s*[-/]\s*(?:20)?(\d{2})/i);
        if (compPair) {
          const op = compPair[1].toLowerCase();
          const y1 = parseInt(compPair[2], 10);
          if (/after|post|greater|>/.test(op) && !/>=/.test(op)) return { minStart: y1 + 1, maxStart: 9999, label: `>= ${y1 + 1}-${y1 + 2} (After ${y1}-${y1 + 1})` };
          if (/from|since|>=/.test(op)) return { minStart: y1, maxStart: 9999, label: `>= ${y1}-${y1 + 1}` };
          if (/before|prior|</.test(op) && !/<=/.test(op)) return { minStart: 0, maxStart: y1 - 1, label: `<= ${y1 - 1}-${y1} (Before ${y1}-${y1 + 1})` };
          return { minStart: 0, maxStart: y1, label: `<= ${y1}-${y1 + 1}` };
        }

        // 3. Comparator + single year: "After financial year 2025", "after FY 2025", "before 2022", "2025 onwards"
        const compSingle = c.match(/(after|post|greater\s+than|>|from|since|>=|before|prior\s+to|<|upto|up\s*to|<=)\s+(?:the\s+)?(fy|financial\s+year|f\.?y\.?|year)?\s*(20\d{2})\b/i);
        if (compSingle) {
          const op = compSingle[1].toLowerCase();
          const isFyWord = /fy|financial|f\.?y/i.test(compSingle[2] || "");
          const yr = parseInt(compSingle[3], 10);
          if (/after|post|greater|>/.test(op) && !/>=/.test(op)) {
            // In Indian FY terms, FY 2025 = 2024-25 (ends Mar 2025), so "after FY 2025" = 2025-26 onwards
            const minS = isFyWord ? yr : yr + 1;
            return { minStart: minS, maxStart: 9999, label: `>= ${minS}-${minS + 1} (After ${isFyWord ? "FY " : ""}${yr})` };
          }
          if (/from|since|>=/.test(op)) return { minStart: yr, maxStart: 9999, label: `>= ${yr}-${yr + 1}` };
          if (/before|prior|</.test(op) && !/<=/.test(op)) return { minStart: 0, maxStart: yr - 1, label: `<= ${yr - 1}-${yr} (Before ${yr})` };
          return { minStart: 0, maxStart: yr, label: `<= ${yr}-${yr + 1}` };
        }

        const onwards = c.match(/\b(20\d{2})(?:\s*[-/]\s*(?:20)?\d{2})?\s+onwards\b/i);
        if (onwards) {
          const yr = parseInt(onwards[1], 10);
          return { minStart: yr, maxStart: 9999, label: `>= ${yr}-${yr + 1}` };
        }

        // 4. Exact FY pair: "2025-26" or "2025-2026"
        const exactPair = c.match(/\b(20\d{2})\s*[-/]\s*(?:20)?(\d{2})\b/);
        if (exactPair) {
          const y1 = parseInt(exactPair[1], 10);
          return { minStart: y1, maxStart: y1, label: `${y1}-${y1 + 1}` };
        }

        // 5. Exact single year when accompanied by FY / year / GO / WO keyword
        const exactSingle = c.match(/\b(?:fy|financial\s+year|year)\s*(20\d{2})\b/i);
        if (exactSingle) {
          const yr = parseInt(exactSingle[1], 10);
          return { minStart: yr, maxStart: yr, label: `${yr}-${yr + 1}` };
        }

        return null;
      }
        const AI_DABS_COL_RULES = [
        [0, /\b(?:krama\s*sank(?:e|he|hye|ye|ya|hya)|kra\.?\s*sam|sl\.?\s*no\.?|s\.?\s*no\.?|sno|serial(?:\s*(?:no|num|number))?)\b|ಕ್ರ\.?\s*ಸಂ|ಕ್ರಮ\s*ಸಂಖ್ಯೆ/i],
        [1, /\b(?:valaya|vibhaga|zone|division)\b|ವಲಯ|ವಿಭಾಗ/i],
        [30, /\b(?:math?a\s*ksheth?ra|constituency)\b|ಮತಕ್ಷೇತ್ರ/i],
        [2, /\b(?:lekk?a\s*sh(?:ee|i)rshike|h\.?o\.?a\.?|head\s+of\s+account)\b|ಲೆಕ್ಕ\s*ಶೀರ್ಷಿಕೆ/i],
        [3, /\b(?:spill\s*over\s*(?:count|works?|no|nos|number)|munduvareda\s*(?:kamagari\w*\s*)?(?:sank\w*|count|no))\b|ಮುಂದುವರೆದ\s*ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i],
        [4, /\b(?:spill\s*over\s*(?:est\w*|cost|amt|amount)|munduvareda\s*(?:kamagari\w*\s*)?(?:andaj\w*|amt|amount|mott\w*))\b|ಮುಂದುವರೆದ\s*ಕಾಮಗಾರಿಗಳ\s*ಅಂದಾಜು/i],
        [5, /\b(?:(?:fresh|new\s*works?)\s*(?:count|works?|no|nos|number)|hosa\s*(?:kamagari\w*\s*)?(?:sank\w*|count|no))\b|ಹೊಸ\s*ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i],
        [6, /\b(?:(?:fresh|new\s*works?)\s*(?:est\w*|cost|amt|amount)|hosa\s*(?:kamagari\w*\s*)?(?:andaj\w*|amt|amount|mott\w*))\b|ಹೊಸ\s*ಕಾಮಗಾರಿಗಳ\s*ಅಂದಾಜು/i],
        [7, /\b(?:total\s*(?:works?|count|no|nos|number)|ottu\s*(?:kamagari\w*\s*)?(?:sank\w*|count|works?))\b|ಒಟ್ಟು\s*ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i],
        [8, /\b(?:total\s*(?:est\w*|cost|amt|amount)|ottu\s*andaj\w*|moola\s*anda+j\w*)\b|ಒಟ್ಟು\s*ಅಂದಾಜು/i],
        [9, /\b(?:contract\s*(?:amt|amount)?|tender\s*amount|gutt?ige\s*mott?h?a?)\b|ಗುತ್ತಿಗೆ\s*ಮೊತ್ತ/i],
        [10, /\b(?:revised\s*(?:est\w*|amt|amount)?|parishkruth?a)\b|ಪರಿಷ್ಕೃತ/i],
        [11, /\b(?:(?:2026-?27\s*)?grants?|allocated\s*grant|anuda?na)\b|ಅನುದಾನ/i],
        [12, /\b(?:mar(?:ch)?\s*2026(?:\s*exp\w*)?|exp\w*\s*(?:upto|up\s*to)\s*mar(?:ch)?)\b|ಮಾರ್ಚ್\s*2026/i],
        [13, /\b(?:2026-?27\s*(?:exp\w*|vech\w*)|current\s*year\s*exp\w*)\b|2026-27ನೇ\s*ಸಾಲಿನ\s*ವೆಚ್ಚ/i],
        [14, /\b(?:total\s*exp\w*|ottare\s*vech\w*|ottu\s*vech\w*)\b|ಒಟ್ಟಾರೆ\s*ವೆಚ್ಚ/i],
        [15, /\b(?:pending\s*bills?|ba?ki\s*bill\w*)\b|ಬಾಕಿ\s*ಬಿಲ್/i],
        [16, /\b(?:bal(?:ance)?\s*(?:to\s*complete|amt|amount)|bekaguva\s*ba?ki)\b|ಪೂರ್ಣಗೊಳಿಸಲು|ಬೇಕಾಗುವ\s*ಬಾಕಿ/i],
        ...AW_STATUS_COLS.map((st, idx) => [17 + idx, new RegExp(`\\b${st}\\b`, "i")])
      ];

      const AI_CABS_COL_RULES = [
        [0, /\b(?:krama\s*sank(?:e|he|hye|ye|ya|hya)|kra\.?\s*sam|sl\.?\s*no\.?|s\.?\s*no\.?|sno|serial(?:\s*(?:no|num|number))?)\b|ಕ್ರ\.?\s*ಸಂ|ಕ್ರಮ\s*ಸಂಖ್ಯೆ/i],
        [1, /\b(?:valaya|vibhaga|division)\b|ವಿಭಾಗ/i],
        [2, /\b(?:district|jille)\b|ಜಿಲ್ಲೆ/i],
        [3, /\b(?:taluk|taluka|talluku)\b|ತಾಲ್ಲೂಕು|ತಾಲೂಕು/i],
        [4, /\b(?:math?a\s*ksheth?ra|constituency)\b|ಮತಕ್ಷೇತ್ರ/i],
        [5, /\b(?:lekk?a\s*sh(?:ee|i)rshike|h\.?o\.?a\.?|head\s+of\s+account)\b|ಲೆಕ್ಕ\s*ಶೀರ್ಷಿಕೆ/i],
        [6, /\b(?:work\s*name|name\s+of\s+work|kamagari\s*hesaru)\b|ಕಾಮಗಾರಿ\s*ಹೆಸರು/i],
        [7, /\b(?:s\s*\/\s*f|s-?f|work\s*type|spillover\s*\/\s*fresh)\b/i],
        [8, /\b(?:moola\s*anda+ju(?:\s*mott?h?a?)?|original\s*est\w*|est(?:imated)?\s*cost)\b|ಮೂಲ\s*ಅಂದಾಜು/i],
        [9, /\b(?:achukattu|ayacut|hectares?)\b|ಅಚ್ಚುಕಟ್ಟು/i],
        [10, /\b(?:g\.?o\.?\s*(?:no|num|number)|govt\.?\s*order\s*(?:no|num|number))\b|ಆದೇಶ\s*ಸಂಖ್ಯೆ/i],
        [11, /\b(?:g\.?o\.?\s*date|govt\.?\s*order\s*date)\b|ಆದೇಶ\s*ದಿನಾಂಕ/i],
        [12, /\b(?:t\.?s\.?\s*(?:no|num|number)|technical\s*sanction\s*(?:no|num|number))\b|ತಾಂತ್ರಿಕ\s*ಮಂಜೂರಾತಿ\s*ಸಂಖ್ಯೆ/i],
        [13, /\b(?:t\.?s\.?\s*date|technical\s*sanction\s*date)\b|ತಾಂತ್ರಿಕ\s*ಮಂಜೂರಾತಿ\s*ದಿನಾಂಕ/i],
        [14, /\b(?:contract\s*(?:amt|amount)|tender\s*amount|gutt?ige\s*mott?h?a?)\b|ಗುತ್ತಿಗೆ\s*ಮೊತ್ತ/i],
        [15, /\b(?:contractor(?:\s*name)?|agency(?:\s*name)?|gutt?igedara)\b|ಗುತ್ತಿಗೆದಾರ/i],
        [16, /\b(?:revised\s*(?:est\w*|amt|amount)?|parishkruth?a)\b|ಪರಿಷ್ಕೃತ/i],
        [17, /\b(?:(?:project\s*)?duration|months|kalavadhi)\b|ಕಾಲಾವಧಿ/i],
        [18, /\b(?:w\.?o\.?\s*date|work\s*order\s*date|karyadesha)\b|ಕಾರ್ಯದೇಶ|ಕಾರ್ಯಾದೇಶ/i],
        [19, /\b(?:start\s*date|commencement|prarambha)\b|ಪ್ರಾರಂಭಿಸಿದ/i],
        [20, /\b(?:target\s*date|completion\s*date|muktaya)\b|ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ/i],
        [21, /\b(?:actual\s*(?:completion\s*)?date|completed\s*date)\b|ಮುಕ್ತಾಯವಾದ\s*ದಿನಾಂಕ/i],
        [22, /\b(?:mar(?:ch)?\s*2026(?:\s*exp\w*)?)\b|ಮಾರ್ಚ್\s*2026/i],
        [23, /\b(?:total\s*exp\w*|ottare\s*vech\w*)\b|ಒಟ್ಟಾರೆ\s*ವೆಚ್ಚ/i],
        [24, /\b(?:pending\s*bills?|ba?ki\s*bill\w*)\b|ಬಾಕಿ\s*ಬಿಲ್/i],
        [25, /\b(?:progress\s*status|status)\b/i],
        [26, /\b(?:approved\s*year|sanction\s*year|anumodane\w*\s*varsha)\b|ಅನುಮೋದನೆಯಾದ\s*ವರ್ಷ/i],
        [27, /\b(?:a\.?e\.?(?:\s*name)?|assistant\s*engineer|shakhadhikari)\b|ಶಾಖಾಧಿಕಾರಿ/i],
        [28, /\b(?:a\.?e\.?e\.?(?:\s*name)?|assistant\s*executive\s*engineer)\b|ಸಹಾಯಕ\s*ಕಾರ್ಯಪಾಲಕ/i]
      ];

      function extractHideColumnsFromQuery(qRaw, wantsDabs, dabsGroupBy) {
        const parts = String(qRaw || "")
          .split(/[,;\n]+|\s+\b(?:but|and)\s+(?=(?:please\s+|pls\s+)?(?:hide|remove|drop|omit|delete|exclude|without|don'?t\s+(?:show|include))\b)/i);

        const hideVerbStrong = /\b(?:hide|remove|drop|omit|delete|don'?t\s+(?:show|include))\b|ತೋರಿಸಬೇಡ|ತೆಗೆದುಹಾಕು/i;
        const hideVerbWeak = /\b(?:exclude|without)\b/i;
        const hasColWord = /\b(?:cols?|columns?|fields?)\b|ಕಾಲಂ/i;
        const looksLikeRowFilter = /[:=<>]|\b(?:filters?|only|between|lakhs?|crores?|exclude|except|other\s+than|from|above|below|for)\b/i;

        const keptParts = [];
        const hideDabsCols = [];
        const hideCabsCols = [];
        let inHideList = false;
        let isNumList = false;

        const addUnique = (arr, val) => { if (!arr.includes(val)) arr.push(val); };

        const collectFrom = (text, allowBareNums) => {
          let matchedAny = false;
          if (/\b(?:all\s+)?status\s+columns?\b/i.test(text)) {
            for (let idx = 17; idx < 30; idx++) addUnique(hideDabsCols, idx);
            addUnique(hideCabsCols, 24);
            matchedAny = true;
          }
          AI_DABS_COL_RULES.forEach(([idx, rx]) => {
            if (rx.test(text)) { addUnique(hideDabsCols, idx); matchedAny = true; }
          });
          AI_CABS_COL_RULES.forEach(([idx, rx]) => {
            if (rx.test(text)) { addUnique(hideCabsCols, idx); matchedAny = true; }
          });
          if (hasColWord.test(text) || allowBareNums) {
            const dabsOrder = getAwAllColIndices(dabsGroupBy === "constituency");
            const numSources = [];
            const reColNums = /(?:columns?|cols?)\s*[:#]?\s*([\d\s,&and]+)/gi;
            let m;
            while ((m = reColNums.exec(text)) !== null) numSources.push(m[1]);
            if (allowBareNums && /^[\d\s&and]+(?:columns?|cols?)?\.?$/i.test(text.trim())) numSources.push(text);
            numSources.forEach((ns) => {
              (ns.match(/\d+/g) || []).forEach((nStr) => {
                const n = parseInt(nStr, 10);
                if (n >= 1 && n <= dabsOrder.length) { addUnique(hideDabsCols, dabsOrder[n - 1]); matchedAny = true; }
                if (n >= 1 && n <= 28) { addUnique(hideCabsCols, n - 1); matchedAny = true; }
              });
            });
          }
          return matchedAny;
        };

        parts.forEach((rawPart) => {
          const pt = rawPart.trim();
          if (!pt) return;
          const isStrong = hideVerbStrong.test(pt);
          const isWeak = hideVerbWeak.test(pt);
          const colWord = hasColWord.test(pt);

          let startHide = false;
          if (colWord && (isStrong || isWeak)) {
            startHide = true;
          } else if (isStrong && !/\b(?:except|other\s+than|others|divisions?\s+except)\b/i.test(pt)) {
            const rulesToCheck = wantsDabs ? AI_DABS_COL_RULES : AI_CABS_COL_RULES;
            if (rulesToCheck.some(([, rx]) => rx.test(pt)) || /\b(?:all\s+)?status\s+columns?\b/i.test(pt)) {
              startHide = true;
            }
          }

          if (startHide) {
            collectFrom(pt, colWord);
            inHideList = true;
            isNumList = colWord && /\d/.test(pt);
          } else if (inHideList && !looksLikeRowFilter.test(pt)) {
            if (collectFrom(pt, isNumList)) {
              if (colWord) inHideList = false;
            } else {
              inHideList = false;
              keptParts.push(pt);
            }
          } else {
            inHideList = false;
            keptParts.push(pt);
          }
        });

        const hiddenColNames = wantsDabs
          ? hideDabsCols.map((cIdx) => getAwHeaderLabel(cIdx)).filter(Boolean)
          : hideCabsCols.map((cIdx) => AI_KN_COLUMNS[cIdx]).filter(Boolean);

        return {
          cleanedQuery: keptParts.join(", "),
          hideDabsCols,
          hideCabsCols,
          hiddenColNames
        };
      }
      function parseMmrQueryFilters(rawQuery, ds) {
        const qRaw = String(rawQuery || "").trim();
        const qLower = qRaw.toLowerCase();

        // Split into clauses on commas/semicolons/newlines so "Division - Exclude Mangalore" stays scoped cleanly
        const wantsDabs = /\bdabs\b/i.test(qRaw);
     let dabsGroupBy = ""; // "" (ask user) | "division" | "constituency"
     if (wantsDabs) {
       if (/\b(math?a\s*ksheth?ra|constituenc\w*)\s*[-]?\s*wise\b|\bby\s+(math?a\s*ksheth?ra|constituenc\w*)\b|ಮತಕ್ಷೇತ್ರವಾರು/i.test(qRaw)) {
         dabsGroupBy = "constituency";
       } else if (/\bdivision\s*[-]?\s*wise\b|\bby\s+division\b|ವಿಭಾಗವಾರು/i.test(qRaw)) {
         dabsGroupBy = "division";
       }
     }
     const hideInfo = extractHideColumnsFromQuery(qRaw, wantsDabs, dabsGroupBy);
   const qClean = hideInfo.cleanedQuery || qRaw;
   const customExtract = parseAiCustomExtractPlan(qRaw, wantsDabs, /\bcabs\b/i.test(qRaw));
    const qForClauses = qClean
        .replace(/"[^"]*"/g, " ")
        .replace(/([a-zA-Z0-9])['’]s\b/g, "$1")
        .replace(/['’]/g, " ")
        .replace(/\(\s*with\b[^)]*\)/gi, " ")
        .replace(/\b(?:ka+magari\w*|mukth?aya\w*|poorna\w*|golis\w*|bekag\w*|baa?ki|mott?h?a|sorting|sorted)\b/gi, " ")
        .replace(/\b(a\.?e\.?e?\.?|division|sub[-\s]?division|district|taluk|math?a\s*ksheth?ra|constituenc\w*|h\.?o\.?a\.?|contractor|status|e\.?e\.?|t\.?a\.?|a\.?s\.?)\s*[-]?\s*wise\b/gi, " ")
        .replace(/\bby\s+(division|math?a\s*ksheth?ra|constituenc\w*)\b/gi, " ")
        .replace(/ಮತಕ್ಷೇತ್ರವಾರು|ವಿಭಾಗವಾರು/g, " ");
      const qSplitReady = qForClauses.replace(/\.\s+(?=(?:filter|only|exclude|excluding|except|without|where|for|in|from|ae|aee|ee|ta|as|hoa|h\.?o\.?a|scp|tsp|nabard|division|sub[-\s]?division|district|taluk|constituency|math?a\s*ksheth?ra|moola|status|govt|work\s*order|s\/f|overdue|chronic|spillover|fresh)\b)/gi, ", ");
      const clauses = qSplitReady.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
     const DOUBLE_NEG_INCLUDE_RE = /\b(exclude|excluding|excluded|remove|leave\s+out|omit)\b.*\b(except|other\s+than|apart\s+from|but)\b/i;
     const EXCLUDE_OTHERS_RE = /\(?\s*\b(?:exclude|excluding|excluded|remove|leave\s+out|omit|not)\s+(?:all\s+)?(?:the\s+)?(?:other|others|rest)\b[^,;\n)]*\)?/gi;
        const EXCL_RE = /\b(exclude|excluding|excluded|except|without|other\s+than|not\s+in|not|apart\s+from|leave\s+out)\b|ಬಿಟ್ಟು|ಹೊರತುಪಡಿಸಿ/i;

        // 1. Cost range (Moola Andaju)
        const costRange = parseCostRange(qClean);

        // 2. Financial Year / Date conditions (GO Date, WO Date, or general FY)
        let goFyFilter = null, woFyFilter = null, anyFyFilter = null;
        clauses.forEach((cl) => {
          const cond = parseFyConditionFromClause(cl);
          if (!cond) return;
          if (/\b(work\s*order|wo|karyadesha|karyadhesha)\b|ಕಾರ್ಯಾದೇಶ|ಕಾರ್ಯದೇಶ/i.test(cl)) woFyFilter = cond;
          else if (/\b(govt|government|go|sarkara|sarkaradha|sarkarada|aadesha|adesha|sanction|approved)\b|ಸರ್ಕಾರದ\s*ಆದೇಶ|ಅನುಮೋದನೆ/i.test(cl)) goFyFilter = cond;
          else if (!anyFyFilter) anyFyFilter = cond;
        });

        // 3. Work Type (S = Spillover, F = Fresh)
        let sf = "";
        if (/\b(fresh|new\s+works?)\b|ಹೊಸ/i.test(qLower)) sf = "F";
        else if (/\b(spillover|spill\s*over|continuing)\b|ಮುಂದುವರೆದ/i.test(qLower)) sf = "S";

        // 4. Progress Status codes (supports inclusion & exclusion)
        const statuses = [];
        const excludedStatuses = [];
        const statusCodes = ["CP", "CF", "TBS", "TP", "ETS", "OTH", "CBW", "CEF", "PBW", "CBWPM", "RRR", "BWF"];
        clauses.forEach((cl) => {
          const isExcl = EXCL_RE.test(cl);
          const targetArr = isExcl ? excludedStatuses : statuses;
          statusCodes.forEach((code) => {
            if (new RegExp(`\\b${code}\\b`, "i").test(cl) && !targetArr.includes(code)) targetArr.push(code);
          });
          if (/\bstatus\s*[:=\-]?\s*p\b|\bin\s+progress\b|\bongoing\b/i.test(cl) && !targetArr.includes("P")) targetArr.push("P");
        });

        const overdueOnly = /\b(overdue|od|chronic)\b|ಬಾಕಿ\s*ಅವಧಿ/i.test(qLower) && !/\b(?:exclude|excluding|without|not|non)[\s-]*overdue\b/i.test(qLower)&& !(customExtract && customExtract.hasExplicitTotalWorks);

        // 5. Overdue Period
        let odPeriod = "";
        let minOdDays = 0;
        if (/\bmore\s+than\s+10\s*y|>\s*10\s*y|10\+\s*y/i.test(qLower)) odPeriod = "More than 10 years";
        else if (/\b5\s*[-–to]+\s*10\s*y/i.test(qLower)) odPeriod = "5-10 Years";
        else if (/\b2\s*[-–to]+\s*5\s*y/i.test(qLower)) odPeriod = "2-5 Years";
        else if (/\b(?:<|less\s+than|under)\s*2\s*y/i.test(qLower)) odPeriod = "<2 Years";
        else if (/\b4\+\s*y|more\s+than\s+4\s*y|above\s+4\s*y/i.test(qLower)) minOdDays = 1460;
        else if (/\b3\+\s*y|more\s+than\s+3\s*y|above\s+3\s*y/i.test(qLower)) minOdDays = 1095;
        else if (/\b2\+\s*y|chronic/i.test(qLower)) minOdDays = 730;

        // 6. Clause-by-Clause H.O.A., Location, and Officer Matching (Respects Exclude / Except!)
        const matchedHoas = [], excludedHoas = [];
        const divisions = [], excludedDivisions = [];
        const subdivisions = [], excludedSubdivisions = [];
        const districts = [], excludedDistricts = [];
        const taluks = [], excludedTaluks = [];
        const constituencies = [], excludedConstituencies = [];
        const officers = [];

        let roleHint = "";
        if (/\baee\b|assistant executive/i.test(qLower)) roleHint = "AEE";
        else if (/\bee\b|executive engineer/i.test(qLower)) roleHint = "EE";
        else if (/\bae\b|assistant engineer/i.test(qLower)) roleHint = "AE";
        else if (/\bta\b|technical assistant/i.test(qLower)) roleHint = "TA";
        else if (/\b(as|account superintendent|accounts superintendent)\b/i.test(qLower)) roleHint = "AS";

        const pushUnique = (arr, items) => {
          items.forEach((it) => {
            if (!arr.some((x) => x.raw === it.raw && x.role === it.role)) arr.push(it);
          });
        };

        clauses.forEach((cl) => {
          const clLow = cl.toLowerCase();
          const hasDblNeg = DOUBLE_NEG_INCLUDE_RE.test(cl);
       const clNoSelfExcl = hasDblNeg ? cl : cl.replace(EXCLUDE_OTHERS_RE, " ");
       const isExcl = !hasDblNeg && EXCL_RE.test(clNoSelfExcl);
          let clTokens = extractQueryTokens(cl);
          if (!clTokens.length && !/[\u0C80-\u0CFF]/.test(cl)) return;

          // Match H.O.A.s in this clause
          const normHoaTxt = (s) => String(s || "").toLowerCase().replace(/[()\-_]+/g, " ").replace(/\s+/g, " ").trim();
          const clNormHoa = normHoaTxt(cl);
          const clHoas = ds.hoas.filter((h) => {
            const hNorm = normHoaTxt(h.raw);
            if (cl.includes(h.raw)) return true;
            if (hNorm.length >= 2 && new RegExp(`\\b${hNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(clNormHoa)) return true;
            return false;
          });

          // Group & alias expansion (e.g. "SCP" -> SCP BOREWELL + SCP CHECKDAM + SCP LIS)
          const addHoaByPred = (pred) => {
            ds.hoas.forEach((h) => {
              if (pred(h, normHoaTxt(h.raw)) && !clHoas.some((x) => x.raw === h.raw)) clHoas.push(h);
            });
          };
          const hasSpecificScp = clHoas.some((h) => normHoaTxt(h.raw).startsWith("scp "));
          const hasSpecificTsp = clHoas.some((h) => normHoaTxt(h.raw).startsWith("tsp "));
          const hasSpecificNabard = clHoas.some((h) => /^(nmot|n lis|n fmp|napb|nnt|nabard)\b/.test(normHoaTxt(h.raw)));

          if (!hasSpecificScp && /\bscp\b|ವಿಶೇಷ\s*ಘಟಕ/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn.startsWith("scp "));
          }
          if (!hasSpecificTsp && /\btsp\b|ಗಿರಿಜನ/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn.startsWith("tsp "));
          }
          if (!hasSpecificNabard && /\bnabard\b|ನಬಾರ್ಡ/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => /^(nmot|n lis|n fmp|napb|nnt|nabard)\b/.test(hn));
          }
          if (!hasSpecificScp && !hasSpecificTsp && /\bborewells?\b/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn.includes("borewell"));
          }
          if (!hasSpecificScp && !hasSpecificTsp && /\bcheck\s*dams?\b/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn.includes("checkdam"));
          }
          if (/\b(paschima\s*vahini|kharland)\b|ಪಶ್ಚಿಮ\s*ವಾಹಿನಿ|ಖಾರ್/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn === "pv");
          }
          if (/\bnew\s*tanks?\b|ಹೊಸ\s*ಕೆರೆ/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn === "nt");
          }
          if (/\b(flood\s*control|fpw)\b|ಪ್ರವಾಹ/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn === "fmp");
          }
          if (/\b(a\s*&\s*p|anicut)\b|ಅಣೆಕಟ್ಟು\s*ಮತ್ತು\s*ಬಂದಾರು/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn === "apb");
          }
          if (/\bpmksy\b/i.test(clNormHoa)) {
            addHoaByPred((h, hn) => hn.startsWith("pmksy"));
          }
          if (/\b(odf|other\s*dept\s*funds?)\b/i.test(clNormHoa)) {
            addHoaByPred((h) => h.rows.some((r) => String(r.sheet_name || "").toLowerCase() === "other dept funds"));
          }

          pushUnique(isExcl ? excludedHoas : matchedHoas, clHoas);
          clTokens = subtractTokens(clTokens, [clHoas]);
          clTokens = clTokens.filter((t) => !["scp", "tsp", "nabard", "borevel", "borewel", "chekdam", "checkdam", "odf", "pmksy", "pasima", "vahini", "kharland", "flod", "kontrol"].includes(t));

          const hasDivWord = /\bdivisions?\b|ವಿಭಾಗ/i.test(clLow);
          const hasSubWord = /\bsub[-\s]?divisions?\b|ಉಪ\s*ವಿಭಾಗ/i.test(clLow);
          const hasDistWord = /\bdistricts?\b|ಜಿಲ್ಲೆ/i.test(clLow);
          const hasTalukWord = /\btaluks?|talukas?\b|ತಾಲ್ಲೂಕು|ತಾಲೂಕು/i.test(clLow);
          const hasConstWord = /\bconstituenc|mathakshetra/i.test(clLow) || /ಮತಕ್ಷೇತ್ರ/.test(cl);

          if (hasConstWord) {
            const m = matchItems(clTokens, ds.constituencies);
            pushUnique(isExcl ? excludedConstituencies : constituencies, m);
            clTokens = subtractTokens(clTokens, [m]);
          }
          if (hasTalukWord) {
            const m = matchItems(clTokens, ds.taluks);
            pushUnique(isExcl ? excludedTaluks : taluks, m);
            clTokens = subtractTokens(clTokens, [m]);
          }
          if (hasSubWord) {
            const m = matchItems(clTokens, ds.subdivisions);
            pushUnique(isExcl ? excludedSubdivisions : subdivisions, m);
            clTokens = subtractTokens(clTokens, [m]);
          }
          if (hasDistWord) {
            const m = matchItems(clTokens, ds.districts);
            pushUnique(isExcl ? excludedDistricts : districts, m);
            clTokens = subtractTokens(clTokens, [m]);
          }
          if (hasDivWord || (!hasConstWord && !hasTalukWord && !hasSubWord && !hasDistWord)) {
            const m = matchItems(clTokens, ds.divisions);
            if (m.length) {
              pushUnique(isExcl ? excludedDivisions : divisions, m);
              clTokens = subtractTokens(clTokens, [m]);
            }
          }
          if (!hasDivWord && !hasConstWord && !hasTalukWord && !hasSubWord && !hasDistWord && clTokens.length) {
            const tryTaluk = matchItems(clTokens, ds.taluks, "", "", true).slice(0, 1);
            const tryConst = !tryTaluk.length ? matchItems(clTokens, ds.constituencies, "", "", true).slice(0, 1) : [];
            const trySub = (!tryTaluk.length && !tryConst.length) ? matchItems(clTokens, ds.subdivisions, "", "", true).slice(0, 1) : [];
            if (tryTaluk.length) { pushUnique(isExcl ? excludedTaluks : taluks, tryTaluk); clTokens = subtractTokens(clTokens, [tryTaluk]); }
            if (tryConst.length) { pushUnique(isExcl ? excludedConstituencies : constituencies, tryConst); clTokens = subtractTokens(clTokens, [tryConst]); }
            if (trySub.length) { pushUnique(isExcl ? excludedSubdivisions : subdivisions, trySub); clTokens = subtractTokens(clTokens, [trySub]); }
          }

          if (!isExcl && clTokens.length) {
            const mOff = matchItems(clTokens, ds.officers, roleHint, cl);
            pushUnique(officers, mOff);
          }
        });

        const hasNonOfficerMmrFilter = Boolean(
          costRange || goFyFilter || woFyFilter || anyFyFilter || sf ||
          statuses.length || excludedStatuses.length || odPeriod || minOdDays ||
          matchedHoas.length || excludedHoas.length ||
          divisions.length || excludedDivisions.length ||
          subdivisions.length || excludedSubdivisions.length ||
          districts.length || excludedDistricts.length ||
          taluks.length || excludedTaluks.length ||
          constituencies.length || excludedConstituencies.length
        );
        const hasAnyFilter = hasNonOfficerMmrFilter || officers.length > 0 || overdueOnly;

        const matchesFilter = (r) => {
          if (costRange) {
            if (!r._hasCost) return false;
            if (costRange.strictMin ? r._costNum <= costRange.min : r._costNum < costRange.min) return false;
            if (isFinite(costRange.max)) {
              if (costRange.strictMax ? r._costNum >= costRange.max : r._costNum > costRange.max) return false;
            }
          }
          if (goFyFilter) {
            const sy = getRowFyStartYear(r.go_fy, r.go_date_str, r.approved_year);
            if (isNaN(sy) || sy < goFyFilter.minStart || sy > goFyFilter.maxStart) return false;
          }
          if (woFyFilter) {
            const sy = getRowFyStartYear(r._woFy, r.wo_date_str, r.start_date);
            if (isNaN(sy) || sy < woFyFilter.minStart || sy > woFyFilter.maxStart) return false;
          }
          if (anyFyFilter) {
            const gSy = getRowFyStartYear(r.go_fy, r.go_date_str, r.approved_year);
            const wSy = getRowFyStartYear(r._woFy, r.wo_date_str, r.start_date);
            const gOk = !isNaN(gSy) && gSy >= anyFyFilter.minStart && gSy <= anyFyFilter.maxStart;
            const wOk = !isNaN(wSy) && wSy >= anyFyFilter.minStart && wSy <= anyFyFilter.maxStart;
            if (!gOk && !wOk) return false;
          }
          if (sf && (r.is_new_work ? "F" : "S") !== sf) return false;
          if (statuses.length && !statuses.includes(r._statusUp)) return false;
          if (excludedStatuses.length && excludedStatuses.includes(r._statusUp)) return false;
          if ((overdueOnly || odPeriod || minOdDays) && !r.is_overdue) return false;
          if (odPeriod && r._odPeriod !== odPeriod) return false;
          if (minOdDays && r._odDays <= minOdDays) return false;
          if (matchedHoas.length && !matchedHoas.some((h) => h.raw === r.hoa)) return false;
          if (excludedHoas.length && excludedHoas.some((h) => h.raw === r.hoa)) return false;
          if (divisions.length && !divisions.some((d) => d.raw === r.division_name)) return false;
          if (excludedDivisions.length && excludedDivisions.some((d) => d.raw === r.division_name)) return false;
          if (subdivisions.length && !subdivisions.some((s) => s.raw === r.subdivision_name)) return false;
          if (excludedSubdivisions.length && excludedSubdivisions.some((s) => s.raw === r.subdivision_name)) return false;
          if (districts.length && !districts.some((d) => d.raw === r.district_name)) return false;
          if (excludedDistricts.length && excludedDistricts.some((d) => d.raw === r.district_name)) return false;
          if (taluks.length && !taluks.some((t) => t.raw === r.taluk_name)) return false;
          if (excludedTaluks.length && excludedTaluks.some((t) => t.raw === r.taluk_name)) return false;
          if (constituencies.length && !constituencies.some((c) => c.raw === r.constituency_name)) return false;
          if (excludedConstituencies.length && excludedConstituencies.some((c) => c.raw === r.constituency_name)) return false;
          if (officers.length && !officers[0].rowPred(r, officers[0].raw)) return false;
          return true;
        };

        
        const wantsCabs = !wantsDabs && /\bcabs\b/i.test(qRaw);
     const wantsAllWorks = wantsCabs || (!hasAnyFilter && !wantsDabs &&
       !/\b(bescom|rr\s*no|rr\s*number|summary|overview|how\s+many|count)\b/i.test(qLower) &&
       /\b(all\s+works|complete\s+(?:details|list|data|works|table)|entire\s+(?:list|works|data)|full\s+(?:list|details|works|table)|every\s+work|list\s+of\s+all|show\s+all\s+works|export\s+all|download\s+all)\b/i.test(qLower));
     const matchedRows = (hasAnyFilter || wantsDabs || wantsAllWorks || Boolean(customExtract)) ? ds.rawRows.filter(matchesFilter) : [];
        const default17Rows = (typeof isDefaultAwHoa === "function" && !matchedHoas.length)
          ? matchedRows.filter((r) => isDefaultAwHoa(r.hoa))
          : matchedRows;

        const filterLabels = [];
        if (costRange) filterLabels.push(`Moola Andaju: ${costRange.label}`);
        if (divisions.length) filterLabels.push(`Division: ${divisions.map((x) => x.raw).join(", ")}`);
        if (excludedDivisions.length) filterLabels.push(`Exclude Division: ${excludedDivisions.map((x) => x.raw).join(", ")}`);
        if (subdivisions.length) filterLabels.push(`Sub-division: ${subdivisions.map((x) => x.raw).join(", ")}`);
        if (excludedSubdivisions.length) filterLabels.push(`Exclude Sub-div: ${excludedSubdivisions.map((x) => x.raw).join(", ")}`);
        if (districts.length) filterLabels.push(`District: ${districts.map((x) => x.raw).join(", ")}`);
        if (excludedDistricts.length) filterLabels.push(`Exclude District: ${excludedDistricts.map((x) => x.raw).join(", ")}`);
        if (taluks.length) filterLabels.push(`Taluk: ${taluks.map((x) => x.raw).join(", ")}`);
        if (excludedTaluks.length) filterLabels.push(`Exclude Taluk: ${excludedTaluks.map((x) => x.raw).join(", ")}`);
        if (constituencies.length) filterLabels.push(`Constituency: ${constituencies.map((x) => x.raw).join(", ")}`);
        if (excludedConstituencies.length) filterLabels.push(`Exclude Constituency: ${excludedConstituencies.map((x) => x.raw).join(", ")}`);
        if (matchedHoas.length) filterLabels.push(`H.O.A.: ${matchedHoas.map((h) => h.raw).join(", ")}`);
        if (excludedHoas.length) filterLabels.push(`Exclude H.O.A.: ${excludedHoas.map((h) => h.raw).join(", ")}`);
        if (sf) filterLabels.push(`Type: ${sf === "F" ? "Fresh (F)" : "Spillover (S)"}`);
        if (statuses.length) filterLabels.push(`Status: ${statuses.join(", ")}`);
        if (excludedStatuses.length) filterLabels.push(`Exclude Status: ${excludedStatuses.join(", ")}`);
        if (overdueOnly) filterLabels.push(`Overdue Only`);
        if (odPeriod) filterLabels.push(`Overdue Period: ${odPeriod}`);
        if (minOdDays) filterLabels.push(`Overdue > ${Math.round(minOdDays / 365)} Yrs`);
        if (goFyFilter) filterLabels.push(`Govt Order FY: ${goFyFilter.label}`);
        if (woFyFilter) filterLabels.push(`Work Order FY: ${woFyFilter.label}`);
        if (anyFyFilter) filterLabels.push(`FY: ${anyFyFilter.label}`);
        if (officers.length) filterLabels.push(`${officers[0].role}: ${officers[0].raw}`);

        const { hideDabsCols, hideCabsCols, hiddenColNames } = hideInfo;
     return {
       wantsDabs, dabsGroupBy, wantsCabs, wantsAllWorks, customExtract, hideDabsCols, hideCabsCols, hiddenColNames, costRange, goFyFilter, woFyFilter, anyFyFilter, sf, statuses, excludedStatuses,
          overdueOnly, odPeriod, minOdDays,
          matchedHoas, excludedHoas, divisions, excludedDivisions,
          subdivisions, excludedSubdivisions, districts, excludedDistricts,
          taluks, excludedTaluks, constituencies, excludedConstituencies,
          officers, roleHint, hasNonOfficerMmrFilter, hasAnyFilter,
          matchedRows, default17Rows, filterLabels
        };
      }
      function findOfficersInReply(replyText, officers, preferredRole = "") {
        const text = String(replyText || "");
        if (!text) return [];
        const normText = normalizeKnRaw(text);
        const lowText = text.toLowerCase();

        const GENERIC_OFF_NAMES = new Set([
          "ae", "aee", "ee", "ta", "as", "sri", "smt", "kum", "dr",
          "officer", "engineer", "assistant engineer", "assistant executive engineer",
          "executive engineer", "technical assistant", "account superintendent",
          "unassigned", "not specified", "unspecified", "none", "nil", "na"
        ]);

        const isWordBoundaryMatch = (haystack, needle) => {
          const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const m = haystack.match(new RegExp(`(^|[^a-z0-9\\u0C80-\\u0CFF])${escaped}(?=$|[^a-z0-9\\u0C80-\\u0CFF])`, "i"));
          return m ? (m.index + m[1].length) : -1;
        };

        const hits = [];
        officers.forEach((o) => {
          const rawNorm = normalizeKnRaw(o.raw).trim();
          const enLow = (o.enName || "").toLowerCase().trim();
          if (GENERIC_OFF_NAMES.has(rawNorm.toLowerCase()) || GENERIC_OFF_NAMES.has(enLow)) return;

          const rawIdx = rawNorm.length >= 3 ? isWordBoundaryMatch(normText, rawNorm) : -1;
          const enIdx = enLow.length >= 4 ? isWordBoundaryMatch(lowText, enLow) : -1;

          if (rawIdx !== -1 || enIdx !== -1) {
            const pos = (rawIdx !== -1 && enIdx !== -1) ? Math.min(rawIdx, enIdx) : (rawIdx !== -1 ? rawIdx : enIdx);
            const hasExactRaw = rawIdx !== -1 ? 1 : 0;
            const matchLen = rawIdx !== -1 ? rawNorm.length : enLow.length;

            const nearby = lowText.slice(Math.max(0, pos - 60), pos + 40);
            const roleRe = new RegExp(`\\b${o.role.toLowerCase()}\\b`);
            const localRoleMatch = roleRe.test(nearby) ? 1 : 0;
            const prefMatch = (preferredRole && o.role === preferredRole) ? 1 : 0;

            hits.push({ o, pos, hasExactRaw, matchLen, localRoleMatch, prefMatch });
          }
        });

        // Exact Kannada name match wins first, then earliest position, then highest OD count
        hits.sort((a, b) => {
          if (b.hasExactRaw !== a.hasExactRaw) return b.hasExactRaw - a.hasExactRaw;
          if (Math.abs(a.pos - b.pos) > 25) return a.pos - b.pos;
          if (b.prefMatch !== a.prefMatch) return b.prefMatch - a.prefMatch;
          if (b.localRoleMatch !== a.localRoleMatch) return b.localRoleMatch - a.localRoleMatch;
          if (b.matchLen !== a.matchLen) return b.matchLen - a.matchLen;
          return (b.o.odRows?.length || 0) - (a.o.odRows?.length || 0);
        });

        const seen = new Set();
        return hits.map((h) => h.o).filter((o) => {
          const k = `${o.role}||${o.raw}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      // =========================================================================
      // CUSTOM GROUPED SUMMARY & EXACT DATA EXTRACTION ENGINE (AE/AEE/TALUK/ETC.)
      // =========================================================================
      const AI_EXTRACT_DIMS = {
        ae:           { key: "ae",           label: "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು (A.E.)",                short: "AE",           get: (r) => cleanAiCell(r.so_name),           rx: /\b(?:a\.?e\.?|assistant\s+engineers?|shakhadhikari)\b|ಶಾಖಾಧಿಕಾರಿ/i },
        aee:          { key: "aee",          label: "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ (A.E.E.)",      short: "AEE",          get: (r) => cleanAiCell(r.aee_name),          rx: /\b(?:a\.?e\.?e\.?|assistant\s+executive\s+engineers?)\b|ಸಹಾಯಕ\s*ಕಾರ್ಯಪಾಲಕ/i },
        division:     { key: "division",     label: "ವಿಭಾಗ (Division)",                        short: "Division",     get: (r) => cleanAiCell(r.division_name),     rx: /\b(?:divisions?|vibhaga)\b|ವಿಭಾಗ/i },
        subdivision:  { key: "subdivision",  label: "ಉಪವಿಭಾಗ (Sub-division)",                  short: "Sub-division", get: (r) => cleanAiCell(r.subdivision_name),  rx: /\b(?:sub[-\s]?divisions?|upavibhaga)\b|ಉಪ\s*ವಿಭಾಗ/i },
        district:     { key: "district",     label: "ಜಿಲ್ಲೆ (District)",                       short: "District",     get: (r) => cleanAiCell(r.district_name),     rx: /\b(?:districts?|jille)\b|ಜಿಲ್ಲೆ/i },
        taluk:        { key: "taluk",        label: "ತಾಲ್ಲೂಕು (Taluk)",                        short: "Taluk",        get: (r) => cleanAiCell(r.taluk_name),        rx: /\b(?:taluks?|talukas?|talluku)\b|ತಾಲ್ಲೂಕು|ತಾಲೂಕು/i },
        constituency: { key: "constituency", label: "ಮತಕ್ಷೇತ್ರ (Mathakshethra)",               short: "Mathakshethra",get: (r) => cleanAiCell(r.constituency_name), rx: /\b(?:math?a\s*ksheth?ras?|constituenc(?:y|ies))\b|ಮತಕ್ಷೇತ್ರ/i },
        hoa:          { key: "hoa",          label: "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ (H.O.A.)",                  short: "H.O.A.",       get: (r) => cleanAiCell(r.hoa),               rx: /\b(?:h\.?o\.?a\.?s?|head\s+of\s+accounts?|lekk?a\s*sh(?:ee|i)rshike)\b|ಲೆಕ್ಕ\s*ಶೀರ್ಷಿಕೆ/i },
        ee:           { key: "ee",           label: "Executive Engineer (E.E.)",               short: "EE",           get: (r) => cleanAiCell(r.ee_name),           rx: /\b(?:e\.?e\.?|executive\s+engineers?)\b/i },
        ta:           { key: "ta",           label: "Technical Assistant (T.A.)",              short: "TA",           get: (r) => cleanAiCell(r.ta_name),           rx: /\b(?:t\.?a\.?|technical\s+assistants?)\b/i },
        as:           { key: "as",           label: "Account Superintendent (A.S.)",           short: "AS",           get: (r) => cleanAiCell(r.as_name),           rx: /\b(?:a\.?s\.?|accounts?\s+superintendents?)\b/i },
        div_ae:       { key: "div_ae",       label: "Division A.E. (DIV A.E.)",                short: "Div A.E.",     get: (r) => cleanAiCell(r.div_ae_name),       rx: /\b(?:div(?:ision)?\.?\s*a\.?e\.?)\b/i },
        se:           { key: "se",           label: "Superintending Engineer (S.E.)",          short: "S.E.",         get: (r) => cleanAiCell(r.se_name),           rx: /\b(?:s\.?e\.?|superintending\s+engineers?)\b/i },
        se_ae:        { key: "se_ae",        label: "S.E. Office A.E. (S.E. A.E.)",            short: "S.E. A.E.",    get: (r) => cleanAiCell(r.se_ae_name),        rx: /\b(?:s\.?e\.?\s*(?:office\s*)?a\.?e\.?)\b/i },
        se_ta:        { key: "se_ta",        label: "S.E. Office T.A. (S.E. T.A.)",            short: "S.E. T.A.",    get: (r) => cleanAiCell(r.se_ta_name),        rx: /\b(?:s\.?e\.?\s*(?:office\s*)?t\.?a\.?)\b/i },
        ce_ae:        { key: "ce_ae",        label: "C.E. Office A.E. (C.E. A.E.)",            short: "C.E. A.E.",    get: (r) => cleanAiCell(r.ce_ae_name),        rx: /\b(?:c\.?e\.?\s*(?:office\s*)?a\.?e\.?)\b/i },
        ce_ta:        { key: "ce_ta",        label: "C.E. Office T.A. (C.E. T.A.)",            short: "C.E. T.A.",    get: (r) => cleanAiCell(r.ce_ta_name),        rx: /\b(?:c\.?e\.?\s*(?:office\s*)?t\.?a\.?)\b/i },
        office_pending: { key: "office_pending", label: "Office Concerned (Pending)",          short: "Pending Office", get: (r) => cleanAiCell(r.office_pending),  rx: /\b(?:office\s+concerned|pending\s+office|pending\s+at|pending\s+with)\b/i },
        contractor:   { key: "contractor",   label: "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು (Contractor)",         short: "Contractor",   get: (r) => cleanAiCell(r.contractor_name),   rx: /\b(?:contractors?|agenc(?:y|ies)|gutt?igedara)\b|ಗುತ್ತಿಗೆದಾರ/i },
        status:       { key: "status",       label: "Progress Status",                         short: "Status",       get: (r) => cleanAiCell(r.status_raw),        rx: /\b(?:progress\s+status|status(?:es)?)\b/i },
        go_fy:        { key: "go_fy",        label: "Govt. Order FY (ಅನುಮೋದನೆಯಾದ ವರ್ಷ)",       short: "GO FY",        get: (r) => cleanAiCell(r.go_fy || r.approved_year), rx: /\b(?:g\.?o\.?\s*fy|approved\s*year|sanction\s*year|financial\s*year)\b|ಅನುಮೋದನೆಯಾದ\s*ವರ್ಷ/i }
      };

      const AI_EXTRACT_METRICS = [
        {
          id: "total_works",
          label: "ಒಟ್ಟು ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ (Total Works)",
          isAmt: false,
          get: () => 1,
          rx: /\b(?:counts?\s+of\s+works?|works?\s+counts?|no\.?\s*of\s+works?|number\s+of\s+works?|total\s+(?:no\.?\s*of\s+)?works?|how\s+many\s+works?|all\s+works\s+count)\b|ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i
        },
        {
          id: "overdue_works",
          label: "Overdue Works ('P')",
          isAmt: false,
          get: (r) => (r.is_overdue ? 1 : 0),
          rx: /\b(?:overdue(?:\s+works?)?(?:\s+count)?|od\s+(?:works?|count))\b/i
        },
        {
          id: "ets_works",
          label: "ETS Works",
          isAmt: false,
          get: (r) => (r.is_status_ets ? 1 : 0),
          rx: /\b(?:ets(?:\s+works?)?(?:\s+count)?)\b/i
        },
        {
          id: "spillover_works",
          label: "ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳು (Spillover S)",
          isAmt: false,
          get: (r) => (r.is_new_work ? 0 : 1),
          rx: /\b(?:spill\s*over\s*(?:works?|count)|munduvareda\s*(?:kamagari\w*\s*)?(?:sank\w*|count))\b|ಮುಂದುವರೆದ\s*ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i
        },
        {
          id: "fresh_works",
          label: "ಹೊಸ ಕಾಮಗಾರಿಗಳು (Fresh F)",
          isAmt: false,
          get: (r) => (r.is_new_work ? 1 : 0),
          rx: /\b(?:(?:fresh|new)\s+works?\s+count|hosa\s*(?:kamagari\w*\s*)?(?:sank\w*|count))\b|ಹೊಸ\s*ಕಾಮಗಾರಿಗಳ\s*ಸಂಖ್ಯೆ/i
        },
        {
          id: "est_cost",
          label: "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ — Original Estimate (₹ Lakhs)",
          isAmt: true,
          get: (r) => (r._hasCost ? r._costNum : (parseFloat(r.est_cost) || 0)),
          rx: /\b(?:moola\s*anda+ju(?:\s*mott?h?a?)?|original\s*est\w*|est(?:imated)?\s*(?:cost|amt|amount)|ottu\s*andaj\w*)\b|ಮೂಲ\s*ಅಂದಾಜು|ಒಟ್ಟು\s*ಅಂದಾಜು/i
        },
        {
          id: "contract_amt",
          label: "ಗುತ್ತಿಗೆ ಮೊತ್ತ — Contract Amount (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.contract_amt) || 0,
          rx: /\b(?:contract\s*(?:amt|amount)|tender\s*(?:amt|amount)|gutt?ige\s*mott?h?a?)\b|ಗುತ್ತಿಗೆ\s*ಮೊತ್ತ/i
        },
        {
          id: "revised_est",
          label: "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ — Revised Estimate (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.revised_est) || 0,
          rx: /\b(?:revised\s*(?:est\w*|amt|amount)|parishkruth?a(?:\s*andaj\w*)?)\b|ಪರಿಷ್ಕೃತ\s*ಅಂದಾಜು/i
        },
        {
          id: "exp_mar26",
          label: "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ — Exp. upto Mar 2026 (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.exp_mar26) || 0,
          rx: /\b(?:mar(?:ch)?\s*2026(?:\s*(?:exp\w*|vech\w*))?)\b|ಮಾರ್ಚ್\s*2026/i
        },
        {
          id: "exp_2627",
          label: "2026-27ನೇ ಸಾಲಿನ ವೆಚ್ಚ — Exp. 2026-27 (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.exp_2627) || 0,
          rx: /\b(?:2026\s*-\s*27\s*(?:exp\w*|salina|vech\w*)|current\s*year\s*exp\w*)\b|2026-27ನೇ\s*ಸಾಲಿನ\s*ವೆಚ್ಚ/i
        },
        {
          id: "total_exp",
          label: "ಒಟ್ಟಾರೆ ವೆಚ್ಚ — Total Expenditure (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.total_exp) || 0,
          rx: /\b(?:total\s*exp\w*|ottare\s*vec\w*|ottu\s*vec\w*)\b|ಒಟ್ಟಾರೆ\s*ವೆಚ್ಚ|ಒಟ್ಟು\s*ವೆಚ್ಚ/i
        },
        {
          id: "pending_bill",
          label: "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ — Pending Bill (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.pending_bill) || 0,
          rx: /\b(?:pending\s*bills?(?:\s*(?:amt|amount))?|baa?ki\s*bill\w*)\b|ಬಾಕಿ\s*ಬಿಲ್/i
        },
        {
          id: "bal_to_complete",
          label: "ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ — Balance to Complete (₹ Lakhs)",
          isAmt: true,
          get: (r) => Number(r.bal_to_complete) || 0,
          rx: /\b(?:bal(?:ance)?\s*(?:to\s*complete|amt|amount|required)|(?:ka+magari\w*\s*)?(?:mukth?aya\w*|poorna\w*)\s*(?:golis\w*\s*)?bekag\w*(?:\s*baa?ki)?(?:\s*mott?h?a?)?|bekag\w*\s*baa?ki(?:\s*mott?h?a?)?|baa?ki\s*mott?h?a)\b|ಪೂರ್ಣಗೊಳಿಸಲು\s*ಬೇಕಾಗುವ|ಮುಕ್ತಾಯಗೊಳಿಸಲು\s*ಬೇಕಾಗುವ|ಬೇಕಾಗುವ\s*ಬಾಕಿ\s*ಮೊತ್ತ/i
        }
      ];

      function parseAiCustomExtractPlan(rawQuery, wantsDabs, wantsCabs) {
        const q = String(rawQuery || "").trim();
        if (!q || wantsDabs || wantsCabs) return null;
        if (/\b(bescom|rr\s*no|rr\s*number|rr\s*pending|registration)\b|ಬೆಸ್ಕಾಂ|ಆರ್\.?\s*ಆರ್/i.test(q)) return null;

        const dimPatterns = [
          ["aee",          "(?:a\\.?e\\.?e\\.?|assistant\\s+executive\\s+engineers?)"],
          ["ae",           "(?:a\\.?e\\.?|assistant\\s+engineers?|shakhadhikari|ಶಾಖಾಧಿಕಾರಿ)"],
          ["subdivision",  "(?:sub[-\\s]?divisions?|upavibhaga|ಉಪ\\s*ವಿಭಾಗ)"],
          ["division",     "(?:divisions?|vibhaga|ವಿಭಾಗ)"],
          ["district",     "(?:districts?|jille|ಜಿಲ್ಲೆ)"],
          ["taluk",        "(?:taluks?|talukas?|talluku|ತಾಲ್ಲೂಕು|ತಾಲೂಕು)"],
          ["constituency", "(?:math?a\\s*ksheth?ras?|constituenc(?:y|ies)|ಮತಕ್ಷೇತ್ರ)"],
          ["hoa",          "(?:h\\.?o\\.?a\\.?s?|head\\s+of\\s+accounts?|lekk?a\\s*sh(?:ee|i)rshike|ಲೆಕ್ಕ\\s*ಶೀರ್ಷಿಕೆ)"],
          ["ee",           "(?:e\\.?e\\.?|executive\\s+engineers?)"],
          ["ta",           "(?:t\\.?a\\.?|technical\\s+assistants?)"],
          ["as",           "(?:a\\.?s\\.?|accounts?\\s+superintendents?)"],
          ["contractor",   "(?:contractors?|agenc(?:y|ies)|gutt?igedara|ಗುತ್ತಿಗೆದಾರ)"],
          ["status",       "(?:progress\\s+status|status)"],
          ["go_fy",        "(?:g\\.?o\\.?\\s*fy|approved\\s*year|sanction\\s*year|financial\\s*year)"]
        ];

        // Exclude explicit filter clauses ("Filter by SCP HOA's only") when detecting display columns
        const qColsOnly = q.replace(/\bfilter(?:ed)?\s+(?:by|for|on)\b[^,;\n.]*/gi, " ");

        // 1. Detect Primary Group-By Dimension ("AE wise", "by Taluk", "ವಿಭಾಗವಾರು")
        let groupBy = "";
        let groupPos = 99999;
        for (const [key, pat] of dimPatterns) {
          const wiseRe = new RegExp(`(?:\\b${pat}\\s*[-]?\\s*wise\\b|\\b(?:by|per|each|every)\\s+${pat}\\b|${pat}\\s*ವಾರು)`, "i");
          const m = wiseRe.exec(qColsOnly);
          if (m && m.index < groupPos) {
            groupBy = key;
            groupPos = m.index;
          }
        }
        if (!groupBy) return null;

        const wantsExportOrList = /\b(excel|xlsx|sheet|table|csv|pdf|report|extract|download|give\s+me|all|summary|wise|total|sum)\b/i.test(q);
        if (/^\s*which\b/i.test(q) && !wantsExportOrList) return null;

        // 2. Detect Companion Columns & Secondary "-wise" Sorting
        const companions = [];
        const colPositions = new Map();
        colPositions.set("__grp", groupPos);
        let secondarySortDim = "";

        const addComp = (key, pos) => {
          if (key === groupBy) return;
          if (!companions.includes(key)) companions.push(key);
          const prev = colPositions.get(`comp_${key}`);
          if (prev === undefined || pos < prev) colPositions.set(`comp_${key}`, pos);
        };

        // Secondary "-wise" or "sort by <dim>" (e.g. "by division wise sorting")
        for (const [key, pat] of dimPatterns) {
          if (key === groupBy) continue;
          const secRe = new RegExp(`(?:\\b${pat}\\s*[-]?\\s*wise\\b|\\b(?:sort(?:ed)?|group(?:ed)?|order(?:ed)?)\\s+by\\s+${pat}\\b|${pat}\\s*ವಾರು)`, "i");
          const sm = secRe.exec(qColsOnly);
          if (sm) {
            addComp(key, sm.index);
            if (!secondarySortDim) secondarySortDim = key;
          }
        }

        // Explicit "<dim> name(s)" or "<dim> column(s)" anywhere in prompt (e.g. ", AEE names,")
        for (const [key, pat] of dimPatterns) {
          if (key === groupBy) continue;
          const explicitRe = new RegExp(`\\b${pat}\\s+(?:names?|columns?|cols?)\\b`, "i");
          const em = explicitRe.exec(qColsOnly);
          if (em) addComp(key, em.index);
        }

        // "(with ...)" or "with / along with / add ..." snippets
        const compSnippets = [];
        const parenRe = /\(([^)]+)\)/g;
        let pm;
        while ((pm = parenRe.exec(qColsOnly)) !== null) compSnippets.push({ txt: pm[1], offset: pm.index });
        const withRe = /\b(?:with|along\s+with|including|also\s+show|add|plus)\s+([^,;.\n]+)/gi;
        let wm;
        while ((wm = withRe.exec(qColsOnly)) !== null) compSnippets.push({ txt: wm[1], offset: wm.index });

        compSnippets.forEach(({ txt, offset }) => {
          for (const [key, pat] of dimPatterns) {
            if (key === groupBy) continue;
            const m = new RegExp(`\\b${pat}(?:\\s+(?:names?|columns?|cols?))?\\b`, "i").exec(txt);
            if (m) addComp(key, offset + m.index);
          }
        });

        // 3. Detect Requested Metrics (and remember their position in prompt)
        const metrics = [];
        AI_EXTRACT_METRICS.forEach((m) => {
          const hit = m.rx.exec(qColsOnly);
          if (hit) {
            metrics.push(m.id);
            colPositions.set(`m_${m.id}`, hit.index);
          }
        });
        if (!metrics.length) {
          ["total_works", "overdue_works", "ets_works", "est_cost", "total_exp", "bal_to_complete"].forEach((id, idx) => {
            metrics.push(id);
            colPositions.set(`m_${id}`, 50000 + idx);
          });
        }

        // Build default column order following the prompt's own order (with "keep <dim> first" support)
        const orderedKeys = ["__grp", ...companions.map((k) => `comp_${k}`), ...metrics.map((id) => `m_${id}`)];
        orderedKeys.sort((a, b) => (colPositions.get(a) ?? 99999) - (colPositions.get(b) ?? 99999));

        for (const [key, pat] of dimPatterns) {
          if (new RegExp(`\\b(?:keep\\s+|put\\s+)?${pat}(?:\\s+(?:name|column|col|wise))?\\s+(?:first|at\\s+(?:the\\s+)?(?:start|beginning))\\b`, "i").test(qColsOnly)) {
            const targetKey = key === groupBy ? "__grp" : `comp_${key}`;
            const idx = orderedKeys.indexOf(targetKey);
            if (idx > 0) {
              orderedKeys.splice(idx, 1);
              orderedKeys.unshift(targetKey);
            }
          }
        }

        return {
          groupBy,
          companions,
          secondarySortDim,
          metrics,
          defaultColOrder: ["__sl", ...orderedKeys],
          hasExplicitTotalWorks: metrics.includes("total_works"),
          hasAmountMetric: metrics.some((id) => AI_EXTRACT_METRICS.find((m) => m.id === id)?.isAmt),
          wantsExcel: /\b(excel|xlsx|spreadsheet|sheet)\b/i.test(q),
          wantsPdf: /\bpdf\b/i.test(q)
        };
      }

      function buildAiCustomExtractTable(works, plan, customColOrder = null, hiddenColKeys = null) {
        const dim = AI_EXTRACT_DIMS[plan.groupBy] || AI_EXTRACT_DIMS.ae;
        const compDims = (plan.companions || []).map((k) => AI_EXTRACT_DIMS[k]).filter(Boolean);
        const metricDefs = (plan.metrics || []).map((id) => AI_EXTRACT_METRICS.find((m) => m.id === id)).filter(Boolean);

        const groupMap = new Map();
        const grandMetrics = {};
        metricDefs.forEach((m) => { grandMetrics[m.id] = 0; });

        (works || []).forEach((r) => {
          const rawKey = dim.get(r);
          const gKey = rawKey && rawKey !== "-" ? rawKey : "Unassigned / Not Specified";
          if (!groupMap.has(gKey)) {
            const compSets = {};
            compDims.forEach((cd) => { compSets[cd.key] = new Set(); });
            const mVals = {};
            metricDefs.forEach((m) => { mVals[m.id] = 0; });
            groupMap.set(gKey, { key: gKey, compSets, mVals });
          }
          const entry = groupMap.get(gKey);
          compDims.forEach((cd) => {
            const cv = cd.get(r);
            if (cv && cv !== "-") entry.compSets[cd.key].add(cv);
          });
          metricDefs.forEach((m) => {
            const v = Number(m.get(r)) || 0;
            entry.mVals[m.id] += v;
            grandMetrics[m.id] += v;
          });
        });

        const explicitSortMetric = plan.sortBy && plan.sortBy !== "name"
          ? metricDefs.find((m) => m.id === plan.sortBy)
          : null;
        const sortMetric = explicitSortMetric || metricDefs.find((m) => m.isAmt) || metricDefs[0];
        const sortDirMult = plan.sortDir === "asc" ? 1 : -1;
        const secKey = plan.secondarySortDim && compDims.some((cd) => cd.key === plan.secondarySortDim)
          ? plan.secondarySortDim
          : "";
        let groups = Array.from(groupMap.values()).sort((a, b) => {
          const aUn = a.key.startsWith("Unassigned") ? 1 : 0;
          const bUn = b.key.startsWith("Unassigned") ? 1 : 0;
          if (aUn !== bUn) return aUn - bUn;
          if (secKey) {
            const aSec = Array.from(a.compSets[secKey] || []).sort().join(", ") || "ZZZ";
            const bSec = Array.from(b.compSets[secKey] || []).sort().join(", ") || "ZZZ";
            const cmp = aSec.localeCompare(bSec);
            if (cmp !== 0) return cmp;
          }
          if (plan.sortBy === "name") {
            return sortDirMult * a.key.localeCompare(b.key);
          }
          if (sortMetric) {
            const diff = sortDirMult * ((a.mVals[sortMetric.id] || 0) - (b.mVals[sortMetric.id] || 0));
            if (Math.abs(diff) > 1e-6) return diff;
          }
          return a.key.localeCompare(b.key);
        });
        const planLimit = Number(plan.limit) > 0 ? Math.min(50, Number(plan.limit)) : 0;
        if (planLimit > 0 && groups.length > planLimit) {
          groups = groups.slice(0, planLimit);
          metricDefs.forEach((m) => {
            grandMetrics[m.id] = groups.reduce((acc, g) => acc + (Number(g.mVals[m.id]) || 0), 0);
          });
        }

        const allColumnsMap = new Map([
          ["__sl",  { key: "__sl",  label: "ಕ್ರ.ಸಂ (Sl. No.)", isNum: false, isAmt: false, align: "center" }],
          ["__grp", { key: "__grp", label: dim.label,          isNum: false, isAmt: false, align: "left" }],
          ...compDims.map((cd) => [`comp_${cd.key}`, { key: `comp_${cd.key}`, label: cd.label, isNum: false, isAmt: false, align: "left" }]),
          ...metricDefs.map((m) => [`m_${m.id}`, { key: `m_${m.id}`, label: m.label, isNum: true, isAmt: m.isAmt, align: "center" }])
        ]);

        const baseOrder = Array.isArray(customColOrder) && customColOrder.length
          ? customColOrder
          : (Array.isArray(plan.defaultColOrder) && plan.defaultColOrder.length ? plan.defaultColOrder : Array.from(allColumnsMap.keys()));

        const orderedAll = [];
        baseOrder.forEach((k) => { if (allColumnsMap.has(k) && !orderedAll.includes(k)) orderedAll.push(k); });
        allColumnsMap.forEach((_, k) => { if (!orderedAll.includes(k)) orderedAll.push(k); });

        const hiddenSet = new Set(Array.isArray(hiddenColKeys) ? hiddenColKeys : []);
        const visibleKeys = orderedAll.filter((k) => !hiddenSet.has(k));
        const finalKeys = visibleKeys.length ? visibleKeys : [orderedAll[0]];

        const columns = finalKeys.map((k) => allColumnsMap.get(k));
        const allColumns = orderedAll.map((k) => allColumnsMap.get(k));

        const rows = groups.map((g, idx) => {
          const obj = { __sl: idx + 1, __grp: g.key };
          compDims.forEach((cd) => {
            const vals = Array.from(g.compSets[cd.key]);
            obj[`comp_${cd.key}`] = vals.length ? vals.join(", ") : "-";
          });
          metricDefs.forEach((m) => {
            const raw = g.mVals[m.id] || 0;
            obj[`m_${m.id}`] = m.isAmt ? Number(raw.toFixed(2)) : Math.round(raw);
          });
          return obj;
        });

        const totalRow = { __sl: "", __grp: `ಒಟ್ಟು (GRAND TOTAL — ${groups.length} ${dim.short}s)` };
        compDims.forEach((cd) => { totalRow[`comp_${cd.key}`] = "-"; });
        metricDefs.forEach((m) => {
          const raw = grandMetrics[m.id] || 0;
          totalRow[`m_${m.id}`] = m.isAmt ? Number(raw.toFixed(2)) : Math.round(raw);
        });

        return {
          dim,
          compDims,
          metricDefs,
          columns,
          allColumns,
          rows,
          totalRow,
          groupCount: groups.length,
          grandMetrics
        };
      }

      function exportAiCustomSummaryExcel(summary, title) {
        if (!summary || !summary.rows.length || typeof XLSX === "undefined") {
          alert("No summary rows available to export to Excel.");
          return;
        }
        const cols = summary.columns;
        const aoa = [
          cols.map((c) => c.label),
          cols.map((_, idx) => idx + 1),
          ...summary.rows.map((r) => cols.map((c) => r[c.key] ?? "-")),
          cols.map((c) => summary.totalRow[c.key] ?? "")
        ];

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = cols.map((c) => {
          if (c.key === "__sl") return { wch: 9 };
          if (c.key === "__grp" || c.key.startsWith("comp_")) return { wch: 28 };
          return { wch: 24 };
        });
        ws["!rows"] = [{ hpt: 38 }, { hpt: 20 }];

        const border = {
          top: { style: "thin", color: { rgb: "475569" } },
          bottom: { style: "thin", color: { rgb: "475569" } },
          left: { style: "thin", color: { rgb: "475569" } },
          right: { style: "thin", color: { rgb: "475569" } }
        };

        const range = XLSX.utils.decode_range(ws["!ref"]);
        const lastRowIdx = range.e.r;
        for (let R = range.s.r; R <= range.e.r; R++) {
          const isHdr = R === 0;
          const isColNum = R === 1;
          const isTot = R === lastRowIdx;
          for (let C = range.s.c; C <= range.e.c; C++) {
            const addr = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[addr]) ws[addr] = { t: "s", v: "" };
            const colMeta = cols[C];
            ws[addr].s = {
              font: { name: "Calibri", sz: 10, bold: isHdr || isColNum || isTot, color: { rgb: "000000" } },
              fill: { fgColor: { rgb: isHdr ? "CFE2F3" : (isColNum ? "EAD1DC" : (isTot ? "FCE4D6" : (R % 2 === 0 ? "F8FAFC" : "FFFFFF"))) } },
              border,
              alignment: {
                horizontal: (isHdr || isColNum) ? "center" : (colMeta.align || "center"),
                vertical: "center",
                wrapText: true
              }
            };
            if (!isHdr && !isColNum && colMeta.isAmt && typeof ws[addr].v === "number") {
              ws[addr].z = "0.00";
            }
          }
        }

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, `${summary.dim.short}_Summary`.slice(0, 31));
        const safeName = String(title || "MI_AI_Custom_Summary").replace(/[\\/:*?"<>|]/g, "_").slice(0, 48);
        XLSX.writeFile(wb, `${safeName}_${STATE.todayStr || "Report"}.xlsx`);
      }

      function exportAiCustomSummaryPdf(summary, title, filterSummary, workCount, btnEl) {
        if (!summary || !summary.rows.length) {
          alert("No summary rows available to export to PDF.");
          return;
        }
        const origTxt = btnEl ? btnEl.textContent : "";
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Opening PDF..."; }

        const printWin = window.open("", "_blank");
        setTimeout(() => {
          try {
            const cols = summary.columns;
            const nowStr = new Date().toLocaleString("en-IN", {
              day: "2-digit", month: "2-digit", year: "numeric",
              hour: "2-digit", minute: "2-digit", hour12: true
            });
            const fmtVal = (col, v) => (col.isAmt && typeof v === "number") ? v.toFixed(2) : String(v ?? "-");
            const ths = cols.map((c) => `<th>${esc(c.label)}</th>`).join("");
            const colNums = cols.map((_, i) => `<th style="background:#EAD1DC;padding:3px;">${i + 1}</th>`).join("");
            const bodyRows = summary.rows.map((r) =>
              `<tr>${cols.map((c) => `<td style="text-align:${c.align};">${esc(fmtVal(c, r[c.key]))}</td>`).join("")}</tr>`
            ).join("");
            const totRowHtml = `<tr class="tot">${cols.map((c) => `<td style="text-align:${c.align};">${esc(fmtVal(c, summary.totalRow[c.key]))}</td>`).join("")}</tr>`;

            const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>${esc(title)}</title>
<style>
  @page { size: A4 landscape; margin: 6mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 10px; font-family: "Inter", "Noto Sans Kannada", "Segoe UI", "Nirmala UI", Arial, sans-serif; color: #0F172A; }
  .topbar { display:flex; justify-content:space-between; align-items:center; background:#1E3A8A; color:#fff; padding:9px 14px; border-radius:6px; margin-bottom:8px; }
  .print-controls { display:flex; gap:8px; }
  .print-btn { background:#10B981; color:#fff; border:none; border-radius:6px; padding:7px 14px; font-weight:700; cursor:pointer; }
  .close-btn { background:rgba(255,255,255,0.2); color:#fff; border:1px solid rgba(255,255,255,0.4); border-radius:6px; padding:7px 12px; font-weight:700; cursor:pointer; }
  @media print { body { margin: 0; } .print-controls { display: none !important; } }
  table { width: 100%; border-collapse: collapse; font-size: 8.2pt; }
  thead { display: table-header-group; }
  th { background: #CFE2F3; border: 0.8px solid #475569; padding: 5px 6px; text-align: center; font-weight: 700; }
  td { border: 0.8px solid #94A3B8; padding: 5px 6px; vertical-align: middle; }
  tbody tr:nth-child(even) { background: #F8FAFC; }
  tr.tot td { background: #FCE4D6 !important; font-weight: 800; border-top: 1.5px solid #0F172A; }
</style></head><body>
  <div class="topbar">
    <div>
      <div style="font-size:11pt;font-weight:700;">${esc(title)}</div>
      <div style="font-size:8pt;opacity:0.9;">Filter: ${esc(filterSummary || "All Works")} | Works: ${Number(workCount || 0).toLocaleString("en-IN")} | Groups: ${summary.groupCount} | Generated: ${esc(nowStr)}</div>
    </div>
    <div class="print-controls">
      <button class="print-btn" onclick="window.print()">Save / Print PDF</button>
      <button class="close-btn" onclick="window.close()">Close</button>
    </div>
  </div>
  <table><thead><tr>${ths}</tr><tr>${colNums}</tr></thead><tbody>${bodyRows}${totRowHtml}</tbody></table>
  <script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });<\/script>
</body></html>`;

            if (printWin && !printWin.closed) {
              printWin.document.open();
              printWin.document.write(html);
              printWin.document.close();
            } else {
              miPrintHtmlAsPdf(html, title || "MI_AI_Summary", "mi-ai-pdf-frame");
            }
          } finally {
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
          }
        }, 30);
      }

      function saveCustomSummaryExportPack(meta) {
        const id = `pack_${++aiPackSeq}`;
        aiExportPacks.set(id, { isCustomSummary: true, ...meta });
        if (aiExportPacks.size > 15) aiExportPacks.delete(aiExportPacks.keys().next().value);
        return id;
      }
      // DABS (MMR Division Wise Abstract) Engine — Identical 30-Column Format to Page 4
      function getAiDabsGrantInfo(zoneOrDiv, hoaLabel, activeDivs, isFullZone) {
        if (zoneOrDiv !== "ದಕ್ಷಿಣ ವಲಯ") {
          return typeof getGrantInfo === "function"
            ? getGrantInfo(zoneOrDiv, hoaLabel, [zoneOrDiv])
            : { num: 0, html: "-", excel: "-", combinedKey: null };
        }
        const gMap = (typeof STATE !== "undefined" && STATE.grantMap) ? STATE.grantMap : {};
        const key = typeof mapHoaToGrantKey === "function" ? mapHoaToGrantKey(hoaLabel) : String(hoaLabel || "").toUpperCase();
        const isCombinedScp = key === "SCP";
        const isCombinedTsp = key === "TSP";

        let val = null;
        const zoneKey = Object.keys(gMap).find((k) => k.includes("ದಕ್ಷಿಣ ವಲಯ") || k.includes("ವಲಯ"));
        if (isFullZone && zoneKey && gMap[zoneKey]?.[key] !== undefined) {
          val = gMap[zoneKey][key];
        } else {
          let sum = 0, found = false;
          (activeDivs || []).forEach((d) => {
            const gi = typeof getGrantInfo === "function" ? getGrantInfo(d, hoaLabel, [d]) : null;
            if (gi && gi.html !== "-") {
              sum += gi.num;
              found = true;
            }
          });
          if (found) val = sum;
        }
        if (val === null || isNaN(val)) return { num: 0, html: "-", excel: "-", combinedKey: null };
        const fmtNum = val.toFixed(2);
        if (isCombinedScp) {
          return { num: val, html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined SCP)</span>`, excel: `${fmtNum}\n(Combined SCP)`, combinedKey: "SCP" };
        }
        if (isCombinedTsp) {
          return { num: val, html: `${fmtNum}<br><span style="font-size:0.70rem;color:#334155;">(Combined TSP)</span>`, excel: `${fmtNum}\n(Combined TSP)`, combinedKey: "TSP" };
        }
        return { num: val, html: fmtNum, excel: Number(fmtNum), combinedKey: null };
      }

      function buildAiDabsTableData(works, totalDivCount, groupBy = "division") {
        const isConstMode = groupBy === "constituency";
        const tableRows = [];
        const activeDivs = Array.from(new Set((works || []).map((r) => r.division_name).filter(Boolean))).sort((a, b) => a.localeCompare(b));
        const cleanConst = (v) => (!v || v === UNSPECIFIED_LABEL || v === UNASSIGNED_LABEL) ? "-" : v;
        const activeConsts = Array.from(new Set((works || []).map((r) => cleanConst(r.constituency_name)).filter((x) => x !== "-"))).sort((a, b) => a.localeCompare(b));
        const isFullZone = totalDivCount > 0 && activeDivs.length >= totalDivCount;
        let zoneTotalRow = null;
        const constTotalsMap = new Map();

        if (activeDivs.length > 1 && works.length > 0) {
          const zoneHoaMap = new Map();
          const zoneTotalAgg = createEmptyAgg();
          works.forEach((r) => {
            const h = r.hoa || "-";
            if (!zoneHoaMap.has(h)) zoneHoaMap.set(h, createEmptyAgg());
            addRowToAgg(zoneHoaMap.get(h), r);
            addRowToAgg(zoneTotalAgg, r);
          });

          const sortedHoas = Array.from(zoneHoaMap.keys()).sort(compareHoaOrder);
          let zoneGrantSum = 0;
          const seenCombined = new Set();
          sortedHoas.forEach((h, idx) => {
            const gInfo = getAiDabsGrantInfo("ದಕ್ಷಿಣ ವಲಯ", h, activeDivs, isFullZone);
            if (gInfo.combinedKey) {
              if (!seenCombined.has(gInfo.combinedKey)) {
                seenCombined.add(gInfo.combinedKey);
                zoneGrantSum += gInfo.num;
              }
            } else {
              zoneGrantSum += gInfo.num;
            }
            tableRows.push(buildAggRowObject(idx + 1, "ದಕ್ಷಿಣ ವಲಯ", h, zoneHoaMap.get(h), gInfo, "data", "ಎಲ್ಲಾ"));
          });

          const zGrantFmt = zoneGrantSum.toFixed(2);
          zoneTotalRow = buildAggRowObject(
            "", "ದಕ್ಷಿಣ ವಲಯ", "👉 ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು",
            zoneTotalAgg,
            { num: zoneGrantSum, html: zGrantFmt, excel: Number(zGrantFmt) },
            "zone-total",
            "-"
          );
          tableRows.push(zoneTotalRow);
          tableRows.push({ rowType: "divider", label: isConstMode ? "ವಿಭಾಗ ಮತ್ತು ಮತಕ್ಷೇತ್ರವಾರು" : "ವಿಭಾಗವಾರು" });
        }

        activeDivs.forEach((divName) => {
          const divRows = works.filter((r) => r.division_name === divName);
          const divTotalAgg = createEmptyAgg();
          const divHoaSet = new Set();
          divRows.forEach((r) => {
            divHoaSet.add(r.hoa || "-");
            addRowToAgg(divTotalAgg, r);
          });

          let divGrantSum = 0;
          const seenCombinedDiv = new Set();
          const grantByHoa = new Map();
          Array.from(divHoaSet).sort(compareHoaOrder).forEach((h) => {
            const gInfo = getAiDabsGrantInfo(divName, h, [divName], false);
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
            const divHoaMap = new Map();
            divRows.forEach((r) => {
              const h = r.hoa || "-";
              if (!divHoaMap.has(h)) divHoaMap.set(h, createEmptyAgg());
              addRowToAgg(divHoaMap.get(h), r);
            });
            Array.from(divHoaMap.keys()).sort(compareHoaOrder).forEach((h, idx) => {
              tableRows.push(buildAggRowObject(idx + 1, divName, h, divHoaMap.get(h), grantByHoa.get(h), "data", "-"));
            });
          } else {
            const constList = Array.from(new Set(divRows.map((r) => cleanConst(r.constituency_name))))
              .sort((a, b) => (a === "-" ? 1 : b === "-" ? -1 : a.localeCompare(b)));
            const emptyGrant = { num: 0, html: "-", excel: "-", combinedKey: null };
            let slCounter = 1;

            constList.forEach((constName) => {
              const constRows = divRows.filter((r) => cleanConst(r.constituency_name) === constName);
              const cHoaMap = new Map();
              const cTotAgg = createEmptyAgg();
              constRows.forEach((r) => {
                const h = r.hoa || "-";
                if (!cHoaMap.has(h)) cHoaMap.set(h, createEmptyAgg());
                addRowToAgg(cHoaMap.get(h), r);
                addRowToAgg(cTotAgg, r);
              });
              constTotalsMap.set(`${divName}||${constName}`, { divName, constName, agg: cTotAgg });
              Array.from(cHoaMap.keys()).sort(compareHoaOrder).forEach((h) => {
                tableRows.push(buildAggRowObject(slCounter++, divName, h, cHoaMap.get(h), emptyGrant, "data", constName));
              });
            });
          }

          const dGrantFmt = divGrantSum.toFixed(2);
          const divTotRow = buildAggRowObject(
            "", divName, `${divName} ಒಟ್ಟು`,
            divTotalAgg,
            { num: divGrantSum, html: dGrantFmt, excel: Number(dGrantFmt) },
            "div-total",
            "-"
          );
          if (!zoneTotalRow) zoneTotalRow = divTotRow;
          tableRows.push(divTotRow);
        });

        return { tableRows, activeDivs, activeConsts, zoneTotalRow, constTotals: Array.from(constTotalsMap.values()) };
      }

      function exportAiDabsExcel(tableRows, title, groupBy = "division", hiddenCols = [], colOrder = []) {
        if (!tableRows || !tableRows.length || typeof XLSX === "undefined") {
          alert("No DABS rows available to export to Excel.");
          return;
        }
        const isConstMode = groupBy === "constituency";
        const allCols = getAwAllColIndices(isConstMode);
        const { vis: visCols } = getOrderedVisibleKeys(allCols, colOrder, hiddenCols);
        const colCount = visCols.length;
        const unitRow = new Array(colCount).fill("");
        unitRow[0] = "(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)";

        const aoa = [unitRow, visCols.map((cIdx) => getAwHeaderLabel(cIdx)), visCols.map((_, i) => i + 1)];
        const rowMeta = ["unit", "header", "colnum"];
        const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } }];

        const grantMergePos = visCols.indexOf(11);
     const grantSpans = grantMergePos !== -1 ? computeGrantMergeMap(tableRows) : [];

     tableRows.forEach((row, rowIdx) => {
       if (row.rowType === "divider") {
         const divArr = new Array(colCount).fill("");
         divArr[0] = row.label;
         const rIdx = aoa.length;
         aoa.push(divArr);
         rowMeta.push("divider");
         merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: colCount - 1 } });
         return;
       }
       const rIdx = aoa.length;
       const gSpan = grantMergePos !== -1 ? (grantSpans[rowIdx] ?? 1) : 1;
       aoa.push(visCols.map((cIdx) => (cIdx === 11 && gSpan === 0 ? "" : getAwCellExcel(row, cIdx))));
       rowMeta.push(row.rowType);
       if (grantMergePos !== -1 && gSpan > 1) {
         merges.push({ s: { r: rIdx, c: grantMergePos }, e: { r: rIdx + gSpan - 1, c: grantMergePos } });
       }
     });

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!merges"] = merges;
        ws["!cols"] = visCols.map((cIdx) => ({ wch: getAwColWidth(cIdx) }));
        const grantPos = visCols.indexOf(11);
        ws["!rows"] = rowMeta.map((type, idx) => {
          if (type === "unit") return { hpt: 22 };
          if (type === "header") return { hpt: 46 };
          if (type === "colnum") return { hpt: 21 };
          if (type === "zone-total" || type === "div-total") return { hpt: 26 };
          if (type === "divider") return { hpt: 24 };
          return { hpt: (grantPos !== -1 && String(aoa[idx][grantPos] || "").includes("\n")) ? 32 : 22 };
        });

        const thinBorder = {
          top: { style: "thin", color: { rgb: "475569" } },
          bottom: { style: "thin", color: { rgb: "475569" } },
          left: { style: "thin", color: { rgb: "475569" } },
          right: { style: "thin", color: { rgb: "475569" } }
        };

        const range = XLSX.utils.decode_range(ws["!ref"]);
        for (let R = range.s.r; R <= range.e.r; R++) {
          const mType = rowMeta[R];
          for (let C = range.s.c; C <= range.e.c; C++) {
            const addr = XLSX.utils.encode_cell({ r: R, c: C });
            if (!ws[addr]) ws[addr] = { t: "s", v: "" };
            let fillRgb = "FFFFFF", fontRgb = "000000", isBold = false, hAlign = "center";
            if (mType === "unit") { fillRgb = "F8FAFC"; fontRgb = "DC2626"; isBold = true; hAlign = "right"; }
            else if (mType === "header") { fillRgb = "CFE2F3"; isBold = true; }
            else if (mType === "colnum") { fillRgb = "EAD1DC"; isBold = true; }
            else if (mType === "zone-total") { fillRgb = "FCE4D6"; isBold = true; }
            else if (mType === "div-total") { fillRgb = "FFF2CC"; isBold = true; }
            else if (mType === "divider") { fillRgb = "E2E8F0"; isBold = true; hAlign = "left"; }

            ws[addr].s = {
              font: { name: "Calibri", sz: 10, bold: isBold, color: { rgb: fontRgb } },
              fill: { fgColor: { rgb: fillRgb } },
              border: thinBorder,
              alignment: { horizontal: hAlign, vertical: "center", wrapText: true }
            };
            if (!["unit", "header", "colnum", "divider"].includes(mType) && isAwNum2Col(visCols[C]) && typeof ws[addr].v === "number") {
              ws[addr].z = "0.00";
            }
          }
        }

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, isConstMode ? "DABS_Mathakshethra" : "DABS_Division");
        const safeName = String(title || "DABS_Abstract").replace(/[\\/:*?"<>|]/g, "_").slice(0, 45);
        XLSX.writeFile(wb, `${safeName}_${STATE.todayStr || "Report"}.xlsx`);
      }

      function exportAiDabsPdf(tableRows, title, filterSummary, workCount, divCount, btnEl, groupBy = "division", hiddenCols = [], colOrder = []) {
        if (!tableRows || !tableRows.length) {
          alert("No DABS rows available to export to PDF.");
          return;
        }
        const origTxt = btnEl ? btnEl.textContent : "";
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Opening PDF..."; }

        const printWin = window.open("", "_blank");
        setTimeout(() => {
          try {
            const isConstMode = groupBy === "constituency";
            const allCols = getAwAllColIndices(isConstMode);
            const { vis: visCols } = getOrderedVisibleKeys(allCols, colOrder, hiddenCols);
            const colCount = visCols.length;
            const safeTitle = String(title || "DABS — MMR Abstract").replace(/[\\/:*?"<>|]/g, "_").trim();
            const nowStr = new Date().toLocaleString("en-IN", {
              day: "2-digit", month: "2-digit", year: "numeric",
              hour: "2-digit", minute: "2-digit", hour12: true
            });

            const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${colCount}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
            const headerRowHtml = `<tr>${visCols.map((cIdx) => `<th>${esc(getAwHeaderLabel(cIdx))}</th>`).join("")}</tr>`;
            const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, i) => `<th>${i + 1}</th>`).join("")}</tr>`;
            const grantSpans = computeGrantMergeMap(tableRows);
         const tbodyHtml = tableRows.map((row, rowIdx) => {
           if (row.rowType === "divider") {
             return `<tr class="aw-section-divider"><td colspan="${colCount}">${esc(row.label)}</td></tr>`;
           }
           const trCls = row.rowType === "zone-total" ? "aw-zone-total-row" : (row.rowType === "div-total" ? "aw-div-total-row" : "");
           return `<tr class="${trCls}">${visCols.map((cIdx) => renderAwMergedCellHtml(row, cIdx, grantSpans[rowIdx])).join("")}</tr>`;
         }).join("");

            const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>${esc(safeTitle)}</title>
<style>
  @page { size: A4 landscape; margin: 5mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 8px; font-family: "Inter", "Noto Sans Kannada", "Segoe UI", "Nirmala UI", Arial, sans-serif; color: #0F172A; background: #FFFFFF; }
  .topbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #1E3A8A; color: #FFFFFF; padding: 8px 12px; border-radius: 5px; margin-bottom: 6px; }
  .print-controls { display: flex; gap: 8px; }
  .print-btn { background: #10B981; color: #FFFFFF; border: none; border-radius: 6px; padding: 6px 13px; font-weight: 700; cursor: pointer; font-size: 12px; }
  .close-btn { background: rgba(255,255,255,0.2); color: #FFFFFF; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; padding: 6px 11px; font-weight: 700; cursor: pointer; font-size: 12px; }
  @media print { body { margin: 0; } .print-controls { display: none !important; } }
  table { width: 100%; border-collapse: collapse; font-size: 5.3pt; color: #000000; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  thead th { background: #CFE2F3; border: 0.7px solid #475569; padding: 2.3px 1.8px; text-align: center; vertical-align: middle; line-height: 1.2; white-space: normal; font-weight: 700; }
  thead tr.aw-unit-row th { background: #F8FAFC; color: #DC2626; text-align: right; font-size: 7pt; padding: 3px 6px; }
  thead tr.aw-colnum-row th { background: #EAD1DC; color: #000000; padding: 2px; }
  td { border: 0.7px solid #64748B; padding: 2.3px 1.8px; text-align: center; vertical-align: middle; line-height: 1.22; white-space: nowrap; }
  td.aw-wrap-td { white-space: normal; }
  tr.aw-zone-total-row td { background: #FCE4D6; font-weight: 700; }
  tr.aw-div-total-row td { background: #FFF2CC; font-weight: 700; }
  tr.aw-section-divider td { background: #E2E8F0; text-align: left; padding-left: 8px; font-weight: 700; }
</style></head><body>
  <div class="topbar">
    <div>
      <div style="font-size:10.5pt;font-weight:700;">${esc(title || "DABS — MMR Abstract")}</div>
      <div style="font-size:7.5pt;opacity:0.92;">Grouping: ${isConstMode ? "Mathakshethra Wise" : "Division Wise"} | Filter: ${esc(filterSummary || "All Works")} | Works: ${Number(workCount || 0).toLocaleString("en-IN")} | Divisions: ${divCount || 0} | Generated: ${esc(nowStr)}</div>
    </div>
    <div class="print-controls">
      <button class="print-btn" onclick="window.print()">Save / Print PDF</button>
      <button class="close-btn" onclick="window.close()">Close</button>
    </div>
  </div>
  <table><thead>${unitRowHtml}${headerRowHtml}${colNumRowHtml}</thead><tbody>${tbodyHtml}</tbody></table>
  <script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });<\/script>
</body></html>`;

            if (printWin && !printWin.closed) {
              printWin.document.open();
              printWin.document.write(html);
              printWin.document.close();
            } else {
              miPrintHtmlAsPdf(html, safeTitle || "DABS_MMR_Abstract", "mi-ai-pdf-frame");
            }
          } finally {
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
          }
        }, 30);
      }
        let AI_MODAL_STATE = {
        mode: "works", // "works" | "dabs" | "custom"
        dabsGroupBy: "division", // "division" | "constituency"
        title: "Filtered Works",
        filterSummary: "",
        allRows: [],
        def17Rows: [],
        activeTab: "def17",
        filterDiv: "",
        filterHoa: "",
        filterStatus: "",
        hiddenDabsCols: [],
        hiddenCabsCols: [],
        hiddenCustomCols: [],
        dabsColOrder: [],
        cabsColOrder: [],
        customColOrder: [],
        customPlan: null,
        subView: "summary",
        drillGroup: "",
        showAllRendered: false
      };

      function getOrderedVisibleKeys(allKeys, orderList, hiddenList) {
        const ordered = [];
        (orderList || []).forEach((k) => { if (allKeys.includes(k) && !ordered.includes(k)) ordered.push(k); });
        allKeys.forEach((k) => { if (!ordered.includes(k)) ordered.push(k); });
        const hiddenSet = new Set(hiddenList || []);
        const vis = ordered.filter((k) => !hiddenSet.has(k));
        return { ordered, vis: vis.length ? vis : [ordered[0]] };
      }

      function moveArmColumn(colKeyStr, dirOrTargetKey) {
        const parseKey = (v) => (AI_MODAL_STATE.mode === "custom" ? String(v) : parseInt(v, 10));
        const key = parseKey(colKeyStr);
        let orderArr, allKeys;
        if (AI_MODAL_STATE.mode === "custom" && AI_MODAL_STATE.customPlan) {
          const tmp = buildAiCustomExtractTable(getAiModalBaseRows(), AI_MODAL_STATE.customPlan, AI_MODAL_STATE.customColOrder, []);
          allKeys = tmp.allColumns.map((c) => c.key);
          orderArr = getOrderedVisibleKeys(allKeys, AI_MODAL_STATE.customColOrder, []).ordered;
        } else if (AI_MODAL_STATE.mode === "dabs") {
          allKeys = getAwAllColIndices(AI_MODAL_STATE.dabsGroupBy === "constituency");
          orderArr = getOrderedVisibleKeys(allKeys, AI_MODAL_STATE.dabsColOrder, []).ordered;
        } else {
          allKeys = AI_KN_COLUMNS.map((_, i) => i);
          orderArr = getOrderedVisibleKeys(allKeys, AI_MODAL_STATE.cabsColOrder, []).ordered;
        }

        const fromIdx = orderArr.indexOf(key);
        if (fromIdx === -1) return;

        if (dirOrTargetKey === "left" || dirOrTargetKey === "right") {
          const hiddenList = AI_MODAL_STATE.mode === "custom" ? AI_MODAL_STATE.hiddenCustomCols
            : (AI_MODAL_STATE.mode === "dabs" ? AI_MODAL_STATE.hiddenDabsCols : AI_MODAL_STATE.hiddenCabsCols);
          const hiddenSet = new Set(hiddenList || []);
          const step = dirOrTargetKey === "left" ? -1 : 1;
          let targetIdx = fromIdx + step;
          while (targetIdx >= 0 && targetIdx < orderArr.length && hiddenSet.has(orderArr[targetIdx])) {
            targetIdx += step;
          }
          if (targetIdx < 0 || targetIdx >= orderArr.length) return;
          const swapped = orderArr[targetIdx];
          orderArr[targetIdx] = orderArr[fromIdx];
          orderArr[fromIdx] = swapped;
        } else {
          const targetKey = parseKey(dirOrTargetKey);
          const toIdx = orderArr.indexOf(targetKey);
          if (toIdx === -1 || toIdx === fromIdx) return;
          orderArr.splice(fromIdx, 1);
          orderArr.splice(toIdx, 0, key);
        }

        if (AI_MODAL_STATE.mode === "custom") AI_MODAL_STATE.customColOrder = orderArr;
        else if (AI_MODAL_STATE.mode === "dabs") AI_MODAL_STATE.dabsColOrder = orderArr;
        else AI_MODAL_STATE.cabsColOrder = orderArr;

        renderAiResultsModalBody();
      }

      function populateArmFilterDropdowns() {
        const base = AI_MODAL_STATE.activeTab === "def17" ? AI_MODAL_STATE.def17Rows : AI_MODAL_STATE.allRows;
        const divSel = document.getElementById("arm-filter-div");
        const hoaSel = document.getElementById("arm-filter-hoa");
        const stSel = document.getElementById("arm-filter-status");
        if (!divSel || !hoaSel || !stSel) return;

        const divs = Array.from(new Set(base.map((r) => cleanAiCell(r.division_name)).filter((v) => v !== "-"))).sort((a, b) => a.localeCompare(b));
        const hoas = Array.from(new Set(base.map((r) => cleanAiCell(r.hoa)).filter((v) => v !== "-"))).sort((a, b) => a.localeCompare(b));
        const sts = Array.from(new Set(base.map((r) => String(r.status_raw || "").toUpperCase().trim()).filter((v) => v && v !== "-"))).sort();

        const hasScp = hoas.some((h) => /^scp\b/i.test(h));
        const hasTsp = hoas.some((h) => /^tsp\b/i.test(h));
        const hasNabard = hoas.some((h) => /^(nmot|n lis|n fmp|napb|nnt|nabard)\b/i.test(h));

        divSel.innerHTML = `<option value="">All Divisions (${divs.length})</option>` + divs.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
        hoaSel.innerHTML = `<option value="">All H.O.A.s (${hoas.length})</option>`
          + (hasScp ? `<option value="__GROUP_SCP__">★ All SCP H.O.A.s</option>` : "")
          + (hasTsp ? `<option value="__GROUP_TSP__">★ All TSP H.O.A.s</option>` : "")
          + (hasNabard ? `<option value="__GROUP_NABARD__">★ All NABARD H.O.A.s</option>` : "")
          + hoas.map((h) => `<option value="${esc(h)}">${esc(h)}</option>`).join("");
        stSel.innerHTML = `<option value="">All Statuses</option>` + sts.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");

        divSel.value = AI_MODAL_STATE.filterDiv || "";
        hoaSel.value = AI_MODAL_STATE.filterHoa || "";
        stSel.value = AI_MODAL_STATE.filterStatus || "";
      }

      function ensureAiResultsModalDom() {
        let modal = document.getElementById("ai-results-modal");
        if (modal) return modal;

        modal = document.createElement("div");
        modal.id = "ai-results-modal";
        modal.className = "odm-overlay";
        modal.setAttribute("aria-hidden", "true");
        modal.innerHTML = `
          <div class="odm-dialog" role="dialog" aria-modal="true" aria-labelledby="arm-title">
            <div class="odm-header">
              <h2 id="arm-title" class="odm-title">MI AI — Filtered Works</h2>
              <button type="button" id="arm-close-btn" class="odm-close-btn">✕ Close</button>
            </div>
            <div id="arm-summary-bar" class="odm-summary-bar"></div>
            <div class="odm-toolbar">
              <div class="odm-tabs" id="arm-tabs"></div>
              <input type="search" id="arm-search" class="odm-chart-search" style="max-width:250px;" placeholder="🔍 Filter work, AE, division, H.O.A...." />
              <div class="odm-actions">
                <button type="button" id="arm-dl-xlsx-btn" class="btn-primary">Download Excel (.xlsx)</button>
                <button type="button" id="arm-dl-pdf-btn" class="btn-primary">Download PDF (.pdf)</button>
              </div>
            </div>
            <div class="arm-filter-bar" id="arm-filter-bar">
              <label class="arm-filter-group">Division: <select id="arm-filter-div" class="arm-filter-select"></select></label>
              <label class="arm-filter-group">H.O.A.: <select id="arm-filter-hoa" class="arm-filter-select"></select></label>
              <label class="arm-filter-group">Status: <select id="arm-filter-status" class="arm-filter-select"></select></label>
              <button type="button" id="arm-filter-reset-btn" class="arm-filter-reset">↺ Reset Filters</button>
              <button type="button" id="arm-colorder-reset-btn" class="arm-filter-reset">⇄ Reset Column Order</button>
              <span style="margin-left:auto;font-size:0.71rem;color:#475569;font-weight:700;">Tip: Drag column headers or click ◀ ▶ to reorder</span>
            </div>
            <div id="arm-body" class="odm-body"></div>
          </div>
        `;
        document.body.appendChild(modal);

        document.getElementById("arm-close-btn")?.addEventListener("click", closeAiResultsModal);
        modal.addEventListener("click", (e) => {
          if (e.target.id === "ai-results-modal") closeAiResultsModal();
        });
        document.getElementById("arm-search")?.addEventListener("input", () => {
          AI_MODAL_STATE.showAllRendered = false;
          renderAiResultsModalBody();
        });
        document.getElementById("arm-filter-div")?.addEventListener("change", (e) => {
          AI_MODAL_STATE.filterDiv = e.target.value;
          AI_MODAL_STATE.showAllRendered = false;
          renderAiResultsModalBody();
        });
        document.getElementById("arm-filter-hoa")?.addEventListener("change", (e) => {
          AI_MODAL_STATE.filterHoa = e.target.value;
          AI_MODAL_STATE.showAllRendered = false;
          renderAiResultsModalBody();
        });
        document.getElementById("arm-filter-status")?.addEventListener("change", (e) => {
          AI_MODAL_STATE.filterStatus = e.target.value;
          AI_MODAL_STATE.showAllRendered = false;
          renderAiResultsModalBody();
        });
        document.getElementById("arm-filter-reset-btn")?.addEventListener("click", () => {
          AI_MODAL_STATE.filterDiv = "";
          AI_MODAL_STATE.filterHoa = "";
          AI_MODAL_STATE.filterStatus = "";
          AI_MODAL_STATE.drillGroup = "";
          const searchEl = document.getElementById("arm-search");
          if (searchEl) searchEl.value = "";
          populateArmFilterDropdowns();
          renderAiResultsModalBody();
        });
        document.getElementById("arm-colorder-reset-btn")?.addEventListener("click", () => {
          if (AI_MODAL_STATE.mode === "custom") {
            AI_MODAL_STATE.customColOrder = Array.isArray(AI_MODAL_STATE.customPlan?.defaultColOrder) ? [...AI_MODAL_STATE.customPlan.defaultColOrder] : [];
            AI_MODAL_STATE.hiddenCustomCols = [];
          } else if (AI_MODAL_STATE.mode === "dabs") {
            AI_MODAL_STATE.dabsColOrder = [];
            AI_MODAL_STATE.hiddenDabsCols = [];
          } else {
            AI_MODAL_STATE.cabsColOrder = [];
            AI_MODAL_STATE.hiddenCabsCols = [];
          }
          renderAiResultsModalBody();
        });

        document.getElementById("arm-dl-xlsx-btn")?.addEventListener("click", () => {
          const rows = getAiModalFilteredRows();
          if (AI_MODAL_STATE.mode === "dabs") {
            const ds = getAiDataset();
            const dabs = buildAiDabsTableData(rows, ds.divisions.length, AI_MODAL_STATE.dabsGroupBy);
            exportAiDabsExcel(dabs.tableRows, AI_MODAL_STATE.title, AI_MODAL_STATE.dabsGroupBy, AI_MODAL_STATE.hiddenDabsCols, AI_MODAL_STATE.dabsColOrder);
          } else if (AI_MODAL_STATE.mode === "custom" && AI_MODAL_STATE.customPlan && AI_MODAL_STATE.subView !== "works") {
            const summary = buildAiCustomExtractTable(getAiModalBaseRows(), AI_MODAL_STATE.customPlan, AI_MODAL_STATE.customColOrder, AI_MODAL_STATE.hiddenCustomCols);
            exportAiCustomSummaryExcel(summary, AI_MODAL_STATE.title);
          } else {
            downloadAiExcel({ title: AI_MODAL_STATE.title, rows: toExportRows(rows, false, AI_MODAL_STATE.hiddenCabsCols, AI_MODAL_STATE.cabsColOrder) });
          }
        });
        document.getElementById("arm-dl-pdf-btn")?.addEventListener("click", (e) => {
          const rows = getAiModalFilteredRows();
          if (AI_MODAL_STATE.mode === "dabs") {
            const ds = getAiDataset();
            const dabs = buildAiDabsTableData(rows, ds.divisions.length, AI_MODAL_STATE.dabsGroupBy);
            exportAiDabsPdf(dabs.tableRows, AI_MODAL_STATE.title, AI_MODAL_STATE.filterSummary, rows.length, dabs.activeDivs.length, e.currentTarget, AI_MODAL_STATE.dabsGroupBy, AI_MODAL_STATE.hiddenDabsCols, AI_MODAL_STATE.dabsColOrder);
          } else if (AI_MODAL_STATE.mode === "custom" && AI_MODAL_STATE.customPlan && AI_MODAL_STATE.subView !== "works") {
            const baseW = getAiModalBaseRows();
            const summary = buildAiCustomExtractTable(baseW, AI_MODAL_STATE.customPlan, AI_MODAL_STATE.customColOrder, AI_MODAL_STATE.hiddenCustomCols);
            exportAiCustomSummaryPdf(summary, AI_MODAL_STATE.title, AI_MODAL_STATE.filterSummary, baseW.length, e.currentTarget);
          } else {
            downloadAiPdf({ title: AI_MODAL_STATE.title, rows: toExportRows(rows, false, AI_MODAL_STATE.hiddenCabsCols, AI_MODAL_STATE.cabsColOrder) }, e.currentTarget);
          }
        });

        // Interactive ◀ ▶ Move, Drag-and-Drop Reorder, and ✕ Hide / Restore Column buttons inside AI Popup
        const armBody = document.getElementById("arm-body");
        let draggedColKey = "";

        armBody?.addEventListener("dragstart", (e) => {
          const th = e.target.closest("th[data-arm-col]");
          if (!th) return;
          draggedColKey = th.getAttribute("data-arm-col") || "";
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", draggedColKey);
          }
        });
        armBody?.addEventListener("dragover", (e) => {
          const th = e.target.closest("th[data-arm-col]");
          if (!th) return;
          e.preventDefault();
          armBody.querySelectorAll("th.arm-drag-over").forEach((el) => { if (el !== th) el.classList.remove("arm-drag-over"); });
          th.classList.add("arm-drag-over");
        });
        armBody?.addEventListener("dragleave", (e) => {
          const th = e.target.closest("th[data-arm-col]");
          if (th) th.classList.remove("arm-drag-over");
        });
        armBody?.addEventListener("drop", (e) => {
          const th = e.target.closest("th[data-arm-col]");
          armBody.querySelectorAll("th.arm-drag-over").forEach((el) => el.classList.remove("arm-drag-over"));
          if (!th) return;
          e.preventDefault();
          const targetKey = th.getAttribute("data-arm-col") || "";
          const srcKey = draggedColKey || e.dataTransfer?.getData("text/plain") || "";
          draggedColKey = "";
          if (srcKey && targetKey && srcKey !== targetKey) moveArmColumn(srcKey, targetKey);
        });

        armBody?.addEventListener("click", (e) => {
          const drillBtn = e.target.closest("[data-arm-drill-group]");
          if (drillBtn && AI_MODAL_STATE.mode === "custom") {
            AI_MODAL_STATE.drillGroup = drillBtn.getAttribute("data-arm-drill-group") || "";
            AI_MODAL_STATE.subView = "works";
            AI_MODAL_STATE.showAllRendered = false;
            renderAiResultsModalBody();
            return;
          }
          const moveBtn = e.target.closest("[data-arm-move-col]");
          if (moveBtn) {
            moveArmColumn(moveBtn.getAttribute("data-arm-move-col"), moveBtn.getAttribute("data-arm-move-dir"));
            return;
          }
          const hideBtn = e.target.closest("[data-arm-hide-col]");
          if (hideBtn) {
            const rawKey = hideBtn.getAttribute("data-arm-hide-col");
            if (AI_MODAL_STATE.mode === "custom" && AI_MODAL_STATE.customPlan) {
              const tmp = buildAiCustomExtractTable(getAiModalBaseRows(), AI_MODAL_STATE.customPlan, AI_MODAL_STATE.customColOrder, AI_MODAL_STATE.hiddenCustomCols);
              if (tmp.columns.length <= 1) { alert("At least 1 column must remain visible."); return; }
              if (!AI_MODAL_STATE.hiddenCustomCols.includes(rawKey)) {
                AI_MODAL_STATE.hiddenCustomCols.push(rawKey);
                renderAiResultsModalBody();
              }
            } else if (AI_MODAL_STATE.mode === "dabs") {
              const cIdx = parseInt(rawKey, 10);
              const allCols = getAwAllColIndices(AI_MODAL_STATE.dabsGroupBy === "constituency");
              const vis = allCols.filter((c) => !AI_MODAL_STATE.hiddenDabsCols.includes(c));
              if (vis.length <= 1) { alert("At least 1 column must remain visible."); return; }
              if (!AI_MODAL_STATE.hiddenDabsCols.includes(cIdx)) {
                AI_MODAL_STATE.hiddenDabsCols.push(cIdx);
                renderAiResultsModalBody();
              }
            } else {
              const cIdx = parseInt(rawKey, 10);
              const vis = AI_KN_COLUMNS.map((_, i) => i).filter((c) => !AI_MODAL_STATE.hiddenCabsCols.includes(c));
              if (vis.length <= 1) { alert("At least 1 column must remain visible."); return; }
              if (!AI_MODAL_STATE.hiddenCabsCols.includes(cIdx)) {
                AI_MODAL_STATE.hiddenCabsCols.push(cIdx);
                renderAiResultsModalBody();
              }
            }
            return;
          }
          const showBtn = e.target.closest("[data-arm-show-col]");
          if (showBtn) {
            const rawKey = showBtn.getAttribute("data-arm-show-col");
            if (AI_MODAL_STATE.mode === "custom") {
              AI_MODAL_STATE.hiddenCustomCols = AI_MODAL_STATE.hiddenCustomCols.filter((x) => x !== rawKey);
            } else if (AI_MODAL_STATE.mode === "dabs") {
              AI_MODAL_STATE.hiddenDabsCols = AI_MODAL_STATE.hiddenDabsCols.filter((x) => x !== parseInt(rawKey, 10));
            } else {
              AI_MODAL_STATE.hiddenCabsCols = AI_MODAL_STATE.hiddenCabsCols.filter((x) => x !== parseInt(rawKey, 10));
            }
            renderAiResultsModalBody();
            return;
          }
          if (e.target.closest("[data-arm-show-all]")) {
            if (AI_MODAL_STATE.mode === "custom") AI_MODAL_STATE.hiddenCustomCols = [];
            else if (AI_MODAL_STATE.mode === "dabs") AI_MODAL_STATE.hiddenDabsCols = [];
            else AI_MODAL_STATE.hiddenCabsCols = [];
            renderAiResultsModalBody();
          }
        });
        return modal;
      }

      function getAiModalBaseRows() {
        const { allRows, def17Rows, activeTab, filterDiv, filterHoa, filterStatus } = AI_MODAL_STATE;
        let rows = allRows;
        if (activeTab === "def17") rows = def17Rows;
        else if (activeTab === "overdue") rows = allRows.filter((r) => r.is_overdue);
        else if (activeTab === "ets") rows = allRows.filter((r) => r.is_status_ets);

        if (filterDiv) rows = rows.filter((r) => cleanAiCell(r.division_name) === filterDiv);
        if (filterHoa) {
          if (filterHoa === "__GROUP_SCP__") rows = rows.filter((r) => /^scp\b/i.test(cleanAiCell(r.hoa)));
          else if (filterHoa === "__GROUP_TSP__") rows = rows.filter((r) => /^tsp\b/i.test(cleanAiCell(r.hoa)));
          else if (filterHoa === "__GROUP_NABARD__") rows = rows.filter((r) => /^(nmot|n lis|n fmp|napb|nnt|nabard)\b/i.test(cleanAiCell(r.hoa)));
          else rows = rows.filter((r) => cleanAiCell(r.hoa) === filterHoa);
        }
        if (filterStatus) rows = rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === filterStatus);
        if (AI_MODAL_STATE.mode === "custom" && AI_MODAL_STATE.subView === "works" && AI_MODAL_STATE.drillGroup && AI_MODAL_STATE.customPlan) {
          const dObj = AI_EXTRACT_DIMS[AI_MODAL_STATE.customPlan.groupBy];
          if (dObj) {
            rows = rows.filter((r) => {
              const rawK = dObj.get(r);
              const gK = rawK && rawK !== "-" ? rawK : "Unassigned / Not Specified";
              return gK === AI_MODAL_STATE.drillGroup;
            });
          }
        }
        return rows;
      }

      const AI_KN_COLUMNS = [
        "ಕ್ರ.ಸಂ",
        "ವಿಭಾಗ",
        "ಜಿಲ್ಲೆ",
        "ತಾಲ್ಲೂಕು",
        "ಮತಕ್ಷೇತ್ರ",
        "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ",
        "ಕಾಮಗಾರಿ ಹೆಸರು",
        "S /F",
        "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಅಚ್ಚುಕಟ್ಟು(ಸೃಷ್ಟಿಸಿದ/ ಸ್ಥಿರೀಕರಿಸಿದ) (ಹೆಕ್ಟೇರ್ ಗಳಲ್ಲಿ)",
        "ಅನುಮೋದಿತ ಸರ್ಕಾರದ ಆದೇಶ ಸಂಖ್ಯೆ",
        "ಸರ್ಕಾರದ ಆದೇಶ ದಿನಾಂಕ",
        "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ಸಂಖ್ಯೆ",
        "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ದಿನಾಂಕ",
        "ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸೇರಿದಂತೆ) (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು",
        "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಯೋಜನೆಗೆ ನಿಗಧಿಪಡಿಸಿದ ಕಾಲಾವಧಿ (ತಿಂಗಳು)",
        "ಕಾರ್ಯದೇಶ ನೀಡಿದ ದಿನಾಂಕ",
        "ಕಾಮಗಾರಿ ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ",
        "ಕಾಮಗಾರಿ ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ",
        "ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ",
        "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಒಟ್ಟಾರೆ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)",
        "Progress status (cp/cf/p)",
        "ಅನುಮೋದನೆಯಾದ ವರ್ಷ",
        "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು",
        "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು",
        "DIV A.E.",
        "S.E.",
        "S.E. A.E.",
        "S.E. T.A.",
        "C.E. A.E.",
        "C.E. T.A.",
        "Office Concerned (Pending)"
      ];

      function cleanAiCell(v) {
        const s = String(v ?? "").trim();
        if (!s || s === UNSPECIFIED_LABEL || s === UNASSIGNED_LABEL) return "-";
        return s;
      }

      function fmtAiAmt(val, fallbackEmpty = "-") {
        const n = parseFloat(val);
        if (isNaN(n)) return fallbackEmpty;
        return Number(n.toFixed(2));
      }

      function getAiModalFilteredRows() {
        const base = getAiModalBaseRows();
        const q = (document.getElementById("arm-search")?.value || "").trim().toLowerCase();
        if (!q || AI_MODAL_STATE.mode === "custom") return base;
        if (AI_MODAL_STATE.mode === "dabs") {
          return base.filter((r) =>
            String(r.division_name || "").toLowerCase().includes(q) ||
            kannadaToEnglish(r.division_name || "").toLowerCase().includes(q) ||
            String(r.constituency_name || "").toLowerCase().includes(q) ||
            kannadaToEnglish(r.constituency_name || "").toLowerCase().includes(q) ||
            String(r.hoa || "").toLowerCase().includes(q)
          );
        }
        return base.filter((r) =>
          String(r.work_name || "").toLowerCase().includes(q) ||
          String(r.division_name || "").toLowerCase().includes(q) ||
          String(r.district_name || "").toLowerCase().includes(q) ||
          String(r.taluk_name || "").toLowerCase().includes(q) ||
          String(r.constituency_name || "").toLowerCase().includes(q) ||
          String(r.hoa || "").toLowerCase().includes(q) ||
          String(r.contractor_name || "").toLowerCase().includes(q) ||
          String(r.go_no || "").toLowerCase().includes(q) ||
          String(r.so_name || "").toLowerCase().includes(q) ||
          String(r.aee_name || "").toLowerCase().includes(q) ||
          String(r.status_raw || "").toLowerCase().includes(q)
        );
      }

      function buildArmHiddenBarHtml(hiddenIndices, getLabelFn) {
        if (!hiddenIndices || !hiddenIndices.length) return "";
        const chipsHtml = hiddenIndices
          .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-arm-show-col="${esc(cIdx)}" title="Click to restore column">+ ${esc(getLabelFn(cIdx))}</button>`)
          .join("");
        return `
          <div class="aw-hidden-bar">
            <span>Hidden Columns (${hiddenIndices.length}):</span>
            ${chipsHtml}
            <button type="button" class="aw-show-all-btn" data-arm-show-all="1">Show All Columns</button>
          </div>
        `;
      }

      function buildArmDraggableThHtml(colKey, label, thClass = "") {
        return `
          <th class="${thClass}" draggable="true" data-arm-col="${esc(colKey)}">
            <div class="arm-col-tools">
              <span class="arm-col-move-wrap">
                <button type="button" class="arm-col-btn" data-arm-move-col="${esc(colKey)}" data-arm-move-dir="left" title="Move column left">◀</button>
                <button type="button" class="arm-col-btn" data-arm-move-col="${esc(colKey)}" data-arm-move-dir="right" title="Move column right">▶</button>
              </span>
              <button type="button" class="arm-col-btn hide-btn" data-arm-hide-col="${esc(colKey)}" title="Hide this column">✕</button>
            </div>
            <span>${esc(label)}</span>
          </th>
        `;
      }

      function renderAiResultsModalBody() {
        const { mode, dabsGroupBy, allRows, def17Rows, activeTab, filterSummary } = AI_MODAL_STATE;
        const isConstDabs = mode === "dabs" && dabsGroupBy === "constituency";
        const hasDiff17 = def17Rows.length !== allRows.length && def17Rows.length > 0;
        const odCnt = allRows.filter((r) => r.is_overdue).length;
        const etsCnt = allRows.filter((r) => r.is_status_ets).length;

        const rows = getAiModalFilteredRows();
        const totEst = rows.reduce((s, r) => s + (r._costNum || 0), 0);
        const totExp = rows.reduce((s, r) => s + (Number(r.total_exp) || 0), 0);
        const totPend = rows.reduce((s, r) => s + (Number(r.pending_bill) || 0), 0);
        const divCnt = new Set(rows.map((r) => r.division_name).filter(Boolean)).size;

        const sumEl = document.getElementById("arm-summary-bar");
        if (sumEl) {
          const fmtTag = mode === "custom"
            ? (AI_MODAL_STATE.subView === "works"
              ? `Each Work Details${AI_MODAL_STATE.drillGroup ? ` (${AI_MODAL_STATE.drillGroup})` : ""}`
              : `${AI_MODAL_STATE.customPlan?.groupBy?.toUpperCase() || "Custom"}-Wise Summary`)
            : (mode === "dabs" ? (isConstDabs ? "DABS (Mathakshethra Wise)" : "DABS (Division Wise)") : "CABS / Works List");
          sumEl.innerHTML = `
            <div class="odm-chip-row">
              <span class="odm-chip"><span class="odm-chip-label">Format:</span> ${esc(fmtTag)}</span>
              <span class="odm-chip"><span class="odm-chip-label">Applied Filter:</span> ${esc(filterSummary || "All Works")}</span>
              <span class="odm-chip"><span class="odm-chip-label">Matching Works:</span> ${rows.length.toLocaleString("en-IN")}</span>
              <span class="odm-chip"><span class="odm-chip-label">Divisions:</span> ${divCnt}</span>
            </div>
            <div class="odm-chip-row">
              <span class="odm-chip"><span class="odm-chip-label">Total Moola Andaju:</span> ₹${totEst.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Lakhs</span>
              <span class="odm-chip"><span class="odm-chip-label">Total Expenditure:</span> ₹${totExp.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Lakhs</span>
              <span class="odm-chip"><span class="odm-chip-label">Pending Bills:</span> ₹${totPend.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Lakhs</span>
              <span class="odm-chip"><span class="odm-chip-label">Overdue ('P'):</span> ${rows.filter((r) => r.is_overdue).length}</span>
            </div>
          `;
        }

        const tabsEl = document.getElementById("arm-tabs");
        if (tabsEl) {
          const tabs = [];
          if (hasDiff17) {
            tabs.push({ id: "def17", label: `17 MMR H.O.A.s (${def17Rows.length})` });
            tabs.push({ id: "all", label: `All 21 Sheets (${allRows.length})` });
          } else {
            tabs.push({ id: "all", label: `All Matching (${allRows.length})` });
          }
          tabs.push({ id: "overdue", label: `Overdue (${odCnt})`, isOd: true });
          if (mode !== "dabs") tabs.push({ id: "ets", label: `ETS (${etsCnt})` });

          let subViewHtml = "";
          if (mode === "custom" && AI_MODAL_STATE.customPlan) {
            const isWorksSub = AI_MODAL_STATE.subView === "works";
            const dimShort = AI_EXTRACT_DIMS[AI_MODAL_STATE.customPlan.groupBy]?.short || "Summary";
            subViewHtml = `
              <button type="button" class="${!isWorksSub ? "odm-tab-btn active" : "odm-tab-btn"}" data-arm-subview="summary">${esc(dimShort)}-Wise Table</button>
              <button type="button" class="${isWorksSub ? "odm-tab-btn active" : "odm-tab-btn"}" data-arm-subview="works">Each Work Details (${rows.length})</button>
              ${isWorksSub && AI_MODAL_STATE.drillGroup ? `<button type="button" class="odm-tab-btn" data-arm-clear-drill="1">← All Groups</button>` : ""}
            `;
          }

          tabsEl.innerHTML = subViewHtml + tabs.map((t) => {
            const cls = activeTab === t.id ? (t.isOd ? "odm-tab-btn active-od" : "odm-tab-btn active") : "odm-tab-btn";
            return `<button type="button" class="${cls}" data-arm-tab="${t.id}">${t.label}</button>`;
          }).join("");

          tabsEl.querySelectorAll("[data-arm-subview]").forEach((btn) => {
            btn.addEventListener("click", () => {
              AI_MODAL_STATE.subView = btn.getAttribute("data-arm-subview") || "summary";
              if (AI_MODAL_STATE.subView === "summary") AI_MODAL_STATE.drillGroup = "";
              AI_MODAL_STATE.showAllRendered = false;
              renderAiResultsModalBody();
            });
          });
          tabsEl.querySelector("[data-arm-clear-drill]")?.addEventListener("click", () => {
            AI_MODAL_STATE.drillGroup = "";
            AI_MODAL_STATE.showAllRendered = false;
            renderAiResultsModalBody();
          });
          tabsEl.querySelectorAll("[data-arm-tab]").forEach((btn) => {
            btn.addEventListener("click", () => {
              AI_MODAL_STATE.activeTab = btn.getAttribute("data-arm-tab");
              AI_MODAL_STATE.showAllRendered = false;
              populateArmFilterDropdowns();
              renderAiResultsModalBody();
            });
          });
        }

        const bodyEl = document.getElementById("arm-body");
        if (!bodyEl) return;
        if (!rows.length) {
          bodyEl.innerHTML = `<div style="padding:24px;text-align:center;font-weight:700;color:#475569;">No works found for this filter.</div>`;
          return;
        }

        if (mode === "custom" && AI_MODAL_STATE.customPlan && AI_MODAL_STATE.subView !== "works") {
          const baseWorks = getAiModalBaseRows();
          const summary = buildAiCustomExtractTable(baseWorks, AI_MODAL_STATE.customPlan, AI_MODAL_STATE.customColOrder, AI_MODAL_STATE.hiddenCustomCols);
          const q = (document.getElementById("arm-search")?.value || "").trim().toLowerCase();
          const filteredGrpRows = q
            ? summary.rows.filter((r) =>
                Object.values(r).some((v) =>
                  String(v || "").toLowerCase().includes(q) ||
                  kannadaToEnglish(String(v || "")).toLowerCase().includes(q)
                )
              )
            : summary.rows;

          const cols = summary.columns;
          const allLabelMap = new Map(summary.allColumns.map((c) => [c.key, c.label]));
          const hiddenBarHtml = buildArmHiddenBarHtml(AI_MODAL_STATE.hiddenCustomCols, (k) => allLabelMap.get(k) || k);
          const fmtVal = (c, v) => (c.isAmt && typeof v === "number")
            ? v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : String(v ?? "-");

          const ths = cols.map((c) => buildArmDraggableThHtml(c.key, c.label)).join("");
          const colNums = cols.map((_, idx) => `<th>${idx + 1}</th>`).join("");
          const tbodyHtml = filteredGrpRows.map((r, i) => `
            <tr>${cols.map((c) => {
              const val = c.key === "__sl" ? (i + 1) : fmtVal(c, r[c.key]);
              if (c.key === "__grp") {
                return `<td style="text-align:${c.align};"><button type="button" data-arm-drill-group="${esc(r.__grp)}" title="Click to inspect each work in ${esc(val)}" style="background:#EFF6FF;border:1px solid #93C5FD;color:#1E3A8A;font-family:inherit;font-size:0.78rem;font-weight:800;padding:4px 9px;border-radius:7px;cursor:pointer;text-align:left;">${esc(val)} <span style="font-size:0.70rem;color:#2563EB;">→</span></button></td>`;
              }
              return `<td style="text-align:${c.align};${c.isAmt ? "font-weight:800;color:#1E3A8A;white-space:nowrap;" : ""}">${esc(val)}</td>`;
            }).join("")}</tr>
          `).join("");

          const totRowHtml = `
            <tr style="background:#FCE4D6 !important;font-weight:800;border-top:2px solid #0F172A;">
              ${cols.map((c) => {
                let v = summary.totalRow[c.key];
                if (q && c.isNum) {
                  const sum = filteredGrpRows.reduce((acc, r) => acc + (Number(r[c.key]) || 0), 0);
                  v = c.isAmt ? Number(sum.toFixed(2)) : Math.round(sum);
                }
                if (q && c.key === "__grp") v = `FILTERED TOTAL (${filteredGrpRows.length} ${summary.dim.short}s)`;
                return `<td style="text-align:${c.align};font-weight:800;">${esc(fmtVal(c, v))}</td>`;
              }).join("")}
            </tr>
          `;

          bodyEl.innerHTML = `
            ${hiddenBarHtml}
            <table class="odm-table" style="margin-top:8px;">
              <thead>
                <tr>${ths}</tr>
                <tr class="aw-colnum-row">${colNums}</tr>
              </thead>
              <tbody>${tbodyHtml}${totRowHtml}</tbody>
            </table>
          `;
          bodyEl.scrollTop = 0;
          return;
        }

        if (mode === "dabs") {
          const ds = getAiDataset();
          const { tableRows } = buildAiDabsTableData(rows, ds.divisions.length, dabsGroupBy);
          const allCols = getAwAllColIndices(isConstDabs);
          const { vis: visCols } = getOrderedVisibleKeys(allCols, AI_MODAL_STATE.dabsColOrder, AI_MODAL_STATE.hiddenDabsCols);
          const activeSet = new Set(allCols);
          const visibleHidden = (AI_MODAL_STATE.hiddenDabsCols || []).filter((c) => activeSet.has(c));
          const colCount = visCols.length;

          const hiddenBarHtml = buildArmHiddenBarHtml(visibleHidden, getAwHeaderLabel);
          const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${colCount}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
          const headerRowHtml = `<tr>${visCols.map((cIdx) => buildArmDraggableThHtml(cIdx, getAwHeaderLabel(cIdx), getAwThClass(cIdx))).join("")}</tr>`;
          const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, i) => `<th>${i + 1}</th>`).join("")}</tr>`;
          const grantSpans = computeGrantMergeMap(tableRows);
          const tbodyHtml = tableRows.map((row, rowIdx) => {
         if (row.rowType === "divider") {
           return `<tr class="aw-section-divider"><td colspan="${colCount}">${esc(row.label)}</td></tr>`;
         }
         const trCls = row.rowType === "zone-total" ? "aw-zone-total-row" : (row.rowType === "div-total" ? "aw-div-total-row" : "");
         return `<tr class="${trCls}">${visCols.map((cIdx) => renderAwMergedCellHtml(row, cIdx, grantSpans[rowIdx])).join("")}</tr>`;
       }).join("");

          bodyEl.innerHTML = `
            ${hiddenBarHtml}
            <table class="aw-abstract-table" style="margin-top:8px;">
              <thead>
                ${unitRowHtml}
                ${headerRowHtml}
                ${colNumRowHtml}
              </thead>
              <tbody>${tbodyHtml}</tbody>
            </table>
          `;
          bodyEl.scrollTop = 0;
          return;
        }

        // CABS / Works List Mode with interactive Drag & ◀ ▶ Column Re-order + ✕ Hide
        const allCabsCols = AI_KN_COLUMNS.map((_, i) => i);
        const { vis: visCabsCols } = getOrderedVisibleKeys(allCabsCols, AI_MODAL_STATE.cabsColOrder, AI_MODAL_STATE.hiddenCabsCols);
        const hiddenCabs = [...(AI_MODAL_STATE.hiddenCabsCols || [])].sort((a, b) => a - b);
        const hiddenBarHtml = buildArmHiddenBarHtml(hiddenCabs, (idx) => AI_KN_COLUMNS[idx]);

        const limit = AI_MODAL_STATE.showAllRendered ? rows.length : Math.min(rows.length, 300);
        const slice = rows.slice(0, limit);
        const fmtNum = (n) => (typeof n === "number" ? n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "-");

        const getCabsCellHtml = (r, i, cIdx) => {
          const odCls = r.is_overdue ? "odm-red-text" : "";
          switch (cIdx) {
            case 0: return `<td>${i + 1}</td>`;
            case 1: return `<td>${esc(cleanAiCell(r.division_name))}</td>`;
            case 2: return `<td>${esc(cleanAiCell(r.district_name))}</td>`;
            case 3: return `<td>${esc(cleanAiCell(r.taluk_name))}</td>`;
            case 4: return `<td>${esc(cleanAiCell(r.constituency_name))}</td>`;
            case 5: return `<td>${esc(cleanAiCell(r.hoa))}</td>`;
            case 6: return `<td class="odm-work-col">${esc(cleanAiCell(r.work_name))}</td>`;
            case 7: return `<td>${r.is_new_work ? "F" : "S"}</td>`;
            case 8: return `<td style="white-space:nowrap;font-weight:800;color:#1E3A8A;">${r._hasCost ? fmtNum(r._costNum) : "-"}</td>`;
            case 9: return `<td>${esc(cleanAiCell(r.achukattu))}</td>`;
            case 10: return `<td>${esc(cleanAiCell(r.go_no))}</td>`;
            case 11: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.go_date_str || r.go_fy))}</td>`;
            case 12: return `<td>${esc(cleanAiCell(r.ts_no))}</td>`;
            case 13: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.ts_date))}</td>`;
            case 14: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.contract_amt))}</td>`;
            case 15: return `<td>${esc(cleanAiCell(r.contractor_name))}</td>`;
            case 16: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.revised_est))}</td>`;
            case 17: return `<td>${esc(cleanAiCell(r.project_duration))}</td>`;
            case 18: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.wo_date_str || r._woFy))}</td>`;
            case 19: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.start_date))}</td>`;
            case 20: return `<td class="${odCls}" style="white-space:nowrap;">${esc(cleanAiCell(r.target_date))}</td>`;
            case 21: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.actual_date))}</td>`;
            case 22: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.exp_mar26))}</td>`;
            case 23: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.total_exp))}</td>`;
            case 24: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.pending_bill))}</td>`;
            case 25: return `<td style="white-space:nowrap;">${fmtNum(fmtAiAmt(r.bal_to_complete))}</td>`;
            case 26: return `<td><b>${esc(cleanAiCell(r.status_raw))}</b></td>`;
            case 27: return `<td style="white-space:nowrap;">${esc(cleanAiCell(r.approved_year || r.go_fy))}</td>`;
            case 28: return `<td>${esc(cleanAiCell(r.so_name))}</td>`;
            case 29: return `<td>${esc(cleanAiCell(r.aee_name))}</td>`;
            default: return `<td>-</td>`;
          }
        };

        const headerHtml = visCabsCols.map((cIdx) => buildArmDraggableThHtml(cIdx, AI_KN_COLUMNS[cIdx])).join("");
        const tbodyHtml = slice.map((r, i) => `<tr>${visCabsCols.map((cIdx) => getCabsCellHtml(r, i, cIdx)).join("")}</tr>`).join("");
        const showMoreHtml = rows.length > limit
          ? `<div style="text-align:center;padding:12px;"><button type="button" id="arm-show-all-btn" class="btn-primary" style="width:auto;padding:8px 18px;">Show All ${rows.length.toLocaleString("en-IN")} Rows (Currently showing ${limit})</button></div>`
          : "";

        const minW = Math.max(700, visCabsCols.length * 90);
        bodyEl.innerHTML = `
          ${hiddenBarHtml}
          <table class="odm-table" style="min-width:${minW}px;">
            <thead>
              <tr>${headerHtml}</tr>
              <tr class="aw-colnum-row">${visCabsCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
          ${showMoreHtml}
        `;
        bodyEl.scrollTop = 0;

        document.getElementById("arm-show-all-btn")?.addEventListener("click", () => {
          AI_MODAL_STATE.showAllRendered = true;
          renderAiResultsModalBody();
        });
      }

      function openAiResultsModal(pack) {
        if (!pack || !pack.allRows || !pack.allRows.length) return;
        const modal = ensureAiResultsModalDom();
        const hasDiff17 = pack.def17Rows && pack.def17Rows.length !== pack.allRows.length && pack.def17Rows.length > 0;
        AI_MODAL_STATE = {
          mode: pack.mode || "works",
          dabsGroupBy: pack.dabsGroupBy || "division",
          title: pack.title || "Filtered Works",
          filterSummary: pack.filterSummary || "",
          allRows: pack.allRows,
          def17Rows: pack.def17Rows || pack.allRows,
          activeTab: hasDiff17 ? "def17" : "all",
          filterDiv: "",
          filterHoa: "",
          filterStatus: "",
          hiddenDabsCols: Array.isArray(pack.hiddenDabsCols) ? [...pack.hiddenDabsCols] : [],
          hiddenCabsCols: Array.isArray(pack.hiddenCabsCols) ? [...pack.hiddenCabsCols] : [],
          hiddenCustomCols: [],
          dabsColOrder: Array.isArray(pack.dabsColOrder) ? [...pack.dabsColOrder] : [],
          cabsColOrder: Array.isArray(pack.cabsColOrder) ? [...pack.cabsColOrder] : [],
          customColOrder: Array.isArray(pack.customPlan?.defaultColOrder) ? [...pack.customPlan.defaultColOrder] : [],
          customPlan: pack.customPlan || null,
          subView: pack.subView || "summary",
          drillGroup: "",
          showAllRendered: false
        };
        const titleEl = document.getElementById("arm-title");
        if (titleEl) titleEl.textContent = AI_MODAL_STATE.title;
        const searchEl = document.getElementById("arm-search");
        if (searchEl) {
          searchEl.value = "";
          searchEl.placeholder = AI_MODAL_STATE.mode === "dabs"
            ? "🔍 Filter Division, Mathakshethra or H.O.A...."
            : "🔍 Filter work, AE, AEE, division, H.O.A....";
        }
        populateArmFilterDropdowns();
        renderAiResultsModalBody();
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";
      }
      function closeAiResultsModal() {
        const modal = document.getElementById("ai-results-modal");
        if (!modal) return;
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
        if (!document.querySelector(".odm-overlay.open")) {
          document.body.style.overflow = "";
        }
      }

      function openInMmrAbstract(mmrFilters) {
        if (typeof STATE === "undefined" || !STATE.awFilters) return;
        const ds = getAiDataset();
        Object.keys(STATE.awFilters).forEach((k) => { STATE.awFilters[k] = []; });
        STATE.awHoaDefaultApplied = false;

        if (mmrFilters.divisions?.length) {
          STATE.awFilters.div = mmrFilters.divisions.map((x) => x.raw);
        } else if (mmrFilters.excludedDivisions?.length) {
          const ex = new Set(mmrFilters.excludedDivisions.map((x) => x.raw));
          STATE.awFilters.div = ds.divisions.map((d) => d.raw).filter((d) => !ex.has(d));
        }
        if (mmrFilters.subdivisions?.length) STATE.awFilters.subdiv = mmrFilters.subdivisions.map((x) => x.raw);
        if (mmrFilters.districts?.length) STATE.awFilters.district = mmrFilters.districts.map((x) => x.raw);
        if (mmrFilters.taluks?.length) STATE.awFilters.taluk = mmrFilters.taluks.map((x) => x.raw);
        if (mmrFilters.constituencies?.length) STATE.awFilters.constituency = mmrFilters.constituencies.map((x) => x.raw);
        if (mmrFilters.matchedHoas?.length) {
          STATE.awFilters.hoa = mmrFilters.matchedHoas.map((x) => x.raw);
          STATE.awHoaDefaultApplied = true;
        }
        STATE.awCostRange = { min: "", max: "" };
        if (mmrFilters.costRange) {
          const cr = mmrFilters.costRange;
          if (cr.min > 0 || cr.strictMin) STATE.awCostRange.min = `${cr.strictMin ? ">" : ">="}${cr.min}`;
          if (isFinite(cr.max)) STATE.awCostRange.max = `${cr.strictMax ? "<" : "<="}${cr.max}`;
        }
        if (typeof syncAwCostInputsUi === "function") syncAwCostInputsUi();
        if (mmrFilters.goFyFilter && typeof AW_STATIC_FYS !== "undefined") {
          STATE.awFilters.go = AW_STATIC_FYS.filter((fy) => {
            const sy = parseInt(fy.slice(0, 4), 10);
            return sy >= mmrFilters.goFyFilter.minStart && sy <= mmrFilters.goFyFilter.maxStart;
          });
        }
        if (mmrFilters.woFyFilter && typeof AW_STATIC_FYS !== "undefined") {
          STATE.awFilters.wo = AW_STATIC_FYS.filter((fy) => {
            const sy = parseInt(fy.slice(0, 4), 10);
            return sy >= mmrFilters.woFyFilter.minStart && sy <= mmrFilters.woFyFilter.maxStart;
          });
        }
        if (mmrFilters.sf) STATE.awFilters.sf = [mmrFilters.sf];
        if (mmrFilters.statuses?.length) STATE.awFilters.status = [...mmrFilters.statuses];
        if (mmrFilters.odPeriod) STATE.awFilters.period = [mmrFilters.odPeriod];
        if (mmrFilters.officers?.length) {
          const o = mmrFilters.officers[0];
          if (o.role === "AE") STATE.awFilters.ae = [o.raw];
          else if (o.role === "AEE") STATE.awFilters.aee = [o.raw];
          else if (o.role === "EE") STATE.awFilters.ee = [o.raw];
          else if (o.role === "TA") STATE.awFilters.ta = [o.raw];
          else if (o.role === "AS") STATE.awFilters.as = [o.raw];
        }

        STATE.awAbstractBy = mmrFilters.wantsCabs ? "cabs" : (mmrFilters.dabsGroupBy === "constituency" ? "constituency" : "division");
        STATE.awHiddenCols = Array.isArray(mmrFilters.hideDabsCols) ? [...mmrFilters.hideDabsCols] : [];
        STATE.awCabsHiddenCols = Array.isArray(mmrFilters.hideCabsCols) ? [...mmrFilters.hideCabsCols] : [];
        STATE.allWorksOverdueOnly = Boolean(mmrFilters.overdueOnly);
        STATE.activePage = "allworks";
        if (typeof renderActivePage === "function") renderActivePage();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }

      // 5. NON-BLOCKING EXPORT HELPERS (DEDICATED PRINT TAB + PER-MESSAGE PACKS)
      function saveExportPack(title, rowsOrFn, isBescom = false) {
        const id = `pack_${++aiPackSeq}`;
        aiExportPacks.set(id, {
          title,
          rows: typeof rowsOrFn === "function" ? null : rowsOrFn,
          buildRows: typeof rowsOrFn === "function" ? rowsOrFn : null,
          isBescom
        });
        if (aiExportPacks.size > 15) aiExportPacks.delete(aiExportPacks.keys().next().value);
        return id;
      }

      function saveResultModalPack(pack) {
        const id = `modal_${++aiPackSeq}`;
        aiResultModalPacks.set(id, pack);
        if (aiResultModalPacks.size > 15) aiResultModalPacks.delete(aiResultModalPacks.keys().next().value);
        return id;
      }

      function toExportRows(workList, isBescom = false, hiddenCabsCols = [], colOrder = []) {
        if (isBescom) {
          return (workList || []).map((r, i) => ({
            "Sl. No.": i + 1,
            "Work Name": cleanAiCell(r.work_name),
            "Status": String(r.status_raw || "-").toUpperCase().trim(),
            "AE": cleanAiCell(r.so_name),
            "AEE": cleanAiCell(r.aee_name),
            "Scheme Sheet": cleanAiCell(r.sheet_name),
            "Division": cleanAiCell(r.division_name)
          }));
        }
        const hiddenSet = new Set(hiddenCabsCols || []);
        const hiddenKeys = new Set(
          AI_KN_COLUMNS.filter((_, idx) => hiddenSet.has(idx))
        );
        // Always keep at least 1 column
        if (hiddenKeys.size >= AI_KN_COLUMNS.length) hiddenKeys.delete(AI_KN_COLUMNS[0]);

        return (workList || []).map((r, i) => {
          const fullRow = {
            "ಕ್ರ.ಸಂ": i + 1,
            "ವಿಭಾಗ": cleanAiCell(r.division_name),
            "ಜಿಲ್ಲೆ": cleanAiCell(r.district_name),
            "ತಾಲ್ಲೂಕು": cleanAiCell(r.taluk_name),
            "ಮತಕ್ಷೇತ್ರ": cleanAiCell(r.constituency_name),
            "ಲೆಕ್ಕಶೀರ್ಷಿಕೆ": cleanAiCell(r.hoa),
            "ಕಾಮಗಾರಿ ಹೆಸರು": cleanAiCell(r.work_name),
            "S /F": r.is_new_work ? "F" : "S",
            "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": r._hasCost ? fmtAiAmt(r._costNum) : "-",
            "ಅಚ್ಚುಕಟ್ಟು(ಸೃಷ್ಟಿಸಿದ/ ಸ್ಥಿರೀಕರಿಸಿದ) (ಹೆಕ್ಟೇರ್ ಗಳಲ್ಲಿ)": cleanAiCell(r.achukattu),
            "ಅನುಮೋದಿತ ಸರ್ಕಾರದ ಆದೇಶ ಸಂಖ್ಯೆ": cleanAiCell(r.go_no),
            "ಸರ್ಕಾರದ ಆದೇಶ ದಿನಾಂಕ": cleanAiCell(r.go_date_str || r.go_fy),
            "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ಸಂಖ್ಯೆ": cleanAiCell(r.ts_no),
            "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ದಿನಾಂಕ": cleanAiCell(r.ts_date),
            "ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸೇರಿದಂತೆ) (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.contract_amt),
            "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು": cleanAiCell(r.contractor_name),
            "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.revised_est),
            "ಯೋಜನೆಗೆ ನಿಗಧಿಪಡಿಸಿದ ಕಾಲಾವಧಿ (ತಿಂಗಳು)": cleanAiCell(r.project_duration),
            "ಕಾರ್ಯದೇಶ ನೀಡಿದ ದಿನಾಂಕ": cleanAiCell(r.wo_date_str || r._woFy),
            "ಕಾಮಗಾರಿ ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ": cleanAiCell(r.start_date),
            "ಕಾಮಗಾರಿ ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ": cleanAiCell(r.target_date),
            "ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ": cleanAiCell(r.actual_date),
            "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.exp_mar26),
            "ಒಟ್ಟಾರೆ ವೆಚ್ಚ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.total_exp),
            "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.pending_bill),
            "ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)": fmtAiAmt(r.bal_to_complete),
            "Progress status (cp/cf/p)": cleanAiCell(r.status_raw),
            "ಅನುಮೋದನೆಯಾದ ವರ್ಷ": cleanAiCell(r.approved_year || r.go_fy),
            "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು": cleanAiCell(r.so_name),
            "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ ಹೆಸರು": cleanAiCell(r.aee_name),
            "DIV A.E.": cleanAiCell(r.div_ae_name),
            "S.E.": cleanAiCell(r.se_name),
            "S.E. A.E.": cleanAiCell(r.se_ae_name),
            "S.E. T.A.": cleanAiCell(r.se_ta_name),
            "C.E. A.E.": cleanAiCell(r.ce_ae_name),
            "C.E. T.A.": cleanAiCell(r.ce_ta_name),
            "Office Concerned (Pending)": cleanAiCell(r.office_pending)
          };
          const { vis: visCols } = getOrderedVisibleKeys(AI_KN_COLUMNS.map((_, idx) => idx), colOrder, hiddenCabsCols);
       const out = {};
       visCols.forEach((cIdx) => {
         const k = AI_KN_COLUMNS[cIdx];
         if (k && fullRow[k] !== undefined) out[k] = fullRow[k];
       });
       return out;
        });
      }
        function saveDabsExportPack(meta) {
     const id = `pack_${++aiPackSeq}`;
     aiExportPacks.set(id, { isDabs: true, ...meta });
     if (aiExportPacks.size > 15) aiExportPacks.delete(aiExportPacks.keys().next().value);
     return id;
   }

   function downloadAiExcel(pack) {
     if (pack?.isCustomSummary) {
    exportAiCustomSummaryExcel(pack.summary, pack.title);
    return;
  }
     if (pack?.isDabs) {
       exportAiDabsExcel(pack.dabsRows, pack.title, pack.dabsGroupBy, pack.hiddenCols || [], pack.colOrder || []);
       return;
     }
     const rows = pack?.rows || (typeof pack?.buildRows === "function" ? (pack.rows = pack.buildRows()) : []);
        if (!rows.length || typeof XLSX === "undefined") {
          alert("No rows available to export to Excel.");
          return;
        }
        const cols = Object.keys(rows[0]);
        const showColNums = !pack?.isBescom;
     const aoa = showColNums
       ? [cols, cols.map((_, idx) => idx + 1), ...rows.map((r) => cols.map((c) => r[c] ?? "-"))]
       : [cols, ...rows.map((r) => cols.map((c) => r[c] ?? "-"))];
        const ws = XLSX.utils.aoa_to_sheet(aoa);

        // Set neat column widths (extra wide for Work Name & Contractor)
        ws["!cols"] = cols.map((c) => {
          if (c === "ಕ್ರ.ಸಂ" || c === "Sl. No.") return { wch: 7 };
          if (c === "ಕಾಮಗಾರಿ ಹೆಸರು" || c === "Work Name") return { wch: 46 };
          if (c === "S /F") return { wch: 7 };
          if (c === "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು") return { wch: 24 };
          if (c.includes("ಅಚ್ಚುಕಟ್ಟು")) return { wch: 22 };
          if (c.includes("ದಿನಾಂಕ")) return { wch: 14 };
          return { wch: 16 };
        });

        const border = {
          top: { style: "thin", color: { rgb: "64748B" } },
          bottom: { style: "thin", color: { rgb: "64748B" } },
          left: { style: "thin", color: { rgb: "64748B" } },
          right: { style: "thin", color: { rgb: "64748B" } }
        };
        const workColIdx = cols.indexOf("ಕಾಮಗಾರಿ ಹೆಸರು") !== -1 ? cols.indexOf("ಕಾಮಗಾರಿ ಹೆಸರು") : cols.indexOf("Work Name");
        const range = XLSX.utils.decode_range(ws["!ref"]);
        for (let R = range.s.r; R <= range.e.r; R++) {
         const isHdr = R === 0;
       const isColNum = showColNums && R === 1;
       for (let C = range.s.c; C <= range.e.c; C++) {
         const addr = XLSX.utils.encode_cell({ r: R, c: C });
         if (!ws[addr]) ws[addr] = { t: "s", v: "" };
         ws[addr].s = {
           font: { name: "Calibri", sz: 10, bold: isHdr || isColNum, color: { rgb: "000000" } },
           fill: { fgColor: { rgb: isHdr ? "CFE2F3" : (isColNum ? "EAD1DC" : (R % 2 === 0 ? "F8FAFC" : "FFFFFF")) } },
           border,
           alignment: { horizontal: (!isHdr && !isColNum && C === workColIdx) ? "left" : "center", vertical: "center", wrapText: true }
         };
       }
        }

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "AI_Works_List");
        const safeName = String(pack.title || "MI_AI_Report").replace(/[\\/:*?"<>|]/g, "_").slice(0, 45);
        XLSX.writeFile(wb, `${safeName}_${STATE.todayStr || "Report"}.xlsx`);
      }

      function exportAiScpTspTargetPdf(pack, btnEl) {
        const items = pack?.items || [];
        const weekRanges = pack?.weekRanges || [];
        const bDate = pack?.baselineDate || STATE.todayStr || "-";
        const scopeText = pack?.scopeText || "All Divisions (South Zone)";
        if (!items.length) {
          alert("No SCP & TSP target rows available to export.");
          return;
        }
        const origTxt = btnEl ? btnEl.textContent : "";
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Opening PDF..."; }

        const r2 = (n) => Number((Number(n) || 0).toFixed(2));
        const f2 = (n) => Number(n || 0).toFixed(2);
        const normVal = (v) => {
          const s = String(v ?? "").trim();
          if (!s || s === "-" || s === "—" || s === "–" || /^unassigned\b/i.test(s) || /^not\s+specified\b/i.test(s)) {
            return "-";
          }
          return s;
        };
        const normName = (s) => (typeof scpTspNormName === "function")
          ? scpTspNormName(normVal(s))
          : normVal(s).toLowerCase();
        const nowStr = new Date().toLocaleString("en-IN", {
          day: "2-digit", month: "2-digit", year: "numeric",
          hour: "2-digit", minute: "2-digit", hour12: true
        });

        const makeEmptySum = (div, extra) => ({
          div: normVal(div),
          subs: [],
          subLabel: "-",
          ...extra,
          aeSet: new Set(),
          aeCount: 0,
          aeeCount: 0,
          baseScp: 0,
          baseTsp: 0,
          scpWeeks: new Array(10).fill(0),
          tspWeeks: new Array(10).fill(0)
        });
        const addItemToSum = (s, it) => {
          if (typeof isScpTspEmptyName === "function" ? !isScpTspEmptyName(it.ae) : (normVal(it.ae) !== "-")) {
       s.aeSet.add(normName(it.ae));
       s.aeCount = s.aeSet.size;
     }
          const subClean = normVal(it.sub);
          if (subClean && subClean !== "-" && !s.subs.includes(subClean)) {
            s.subs.push(subClean);
          }
          s.subLabel = s.subs.length ? s.subs.join(", ") : "-";
          s.baseScp = r2(s.baseScp + (Number(it.baseScp) || 0));
          s.baseTsp = r2(s.baseTsp + (Number(it.baseTsp) || 0));
          for (let i = 0; i < 10; i++) {
            s.scpWeeks[i] = r2(s.scpWeeks[i] + (Number(it.scpWeeks?.[i]) || 0));
            s.tspWeeks[i] = r2(s.tspWeeks[i] + (Number(it.tspWeeks?.[i]) || 0));
          }
        };

        // Group items into EE -> AEE -> AE hierarchy (same order as SCP TSP Weekly page)
        const eeBlocks = [];
        let curEe = null;
        let curAee = null;
        const closeAee = () => {
          if (!curAee) return;
          if (curEe) {
            curEe.aeeBlocks.push(curAee);
            curEe.sub.aeeCount = curEe.aeeBlocks.length;
          }
          curAee = null;
        };
        const closeEe = () => {
          closeAee();
          if (!curEe) return;
          eeBlocks.push(curEe);
          curEe = null;
        };

        items.forEach((it) => {
          const divName = normVal(it.div);
          const subName = normVal(it.sub);
          const aeName = normVal(it.ae);
          const eeName = normVal(it.ee);
          const aeeName = normVal(it.aee);
          const cleanIt = { ...it, div: divName, sub: subName, ae: aeName, aee: aeeName, ee: eeName };
          const eeKey = `${divName}||${normName(eeName)}`;
          const aeeKey = `${eeKey}||${normName(aeeName)}`;

          if (!curEe || curEe.eeKey !== eeKey) {
            closeEe();
            curEe = { eeKey, aeeBlocks: [], sub: makeEmptySum(divName, { ee: eeName }) };
          }
          if (!curAee || curAee.aeeKey !== aeeKey) {
            closeAee();
            curAee = { aeeKey, rows: [], sub: makeEmptySum(divName, { aee: aeeName, ee: eeName }) };
          }
          curAee.rows.push(cleanIt);
          addItemToSum(curAee.sub, cleanIt);
          addItemToSum(curEe.sub, cleanIt);
        });
        closeEe();

        // rowspan="2" merges all 10 weekly date headers cleanly across both header rows
        const weekThs = weekRanges
          .map((rng) => `<th rowspan="2">${esc(rng).replace(" to ", "<br>to<br>")}<br><span class="th-unit">(₹ in Lakhs)</span></th>`)
          .join("");
        const gt = makeEmptySum("ALL", {});
        items.forEach((it) => addItemToSum(gt, it));

        const bodyBlocks = eeBlocks.map((eeBlk) => {
          const aeeSectionsHtml = eeBlk.aeeBlocks.map((blk) => {
            const aePairsHtml = blk.rows.map((r) => {
              const scpTds = r.scpWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
              const tspTds = r.tspWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
              return `
                <tbody class="ae-pair">
                  <tr>
                    <td rowspan="2" class="sl-td">${r.sl}</td>
                    <td rowspan="2" class="txt-td">${esc(r.div)}</td>
                    <td rowspan="2" class="txt-td">${esc(r.sub)}</td>
                    <td rowspan="2" class="ae-td">${esc(r.ae)}</td>
                    <td rowspan="2" class="desig-td">A.E.</td>
                    <td class="scheme-td">SCP</td>
                    <td class="base-td">${f2(r.baseScp)}</td>
                    ${scpTds}
                  </tr>
                  <tr>
                    <td class="scheme-td">TSP</td>
                    <td class="base-td">${f2(r.baseTsp)}</td>
                    ${tspTds}
                  </tr>
                </tbody>
              `;
            }).join("");

            const s = blk.sub;
            const aeeScpTds = s.scpWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
            const aeeTspTds = s.tspWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
            const aeeSubHtml = `
              <tbody class="aee-pair">
                <tr>
                  <td rowspan="2"></td>
                  <td rowspan="2" class="sub-div-td">${esc(s.div)}</td>
                  <td rowspan="2" class="sub-div-td">${esc(s.subLabel)}</td>
                  <td rowspan="2" class="sub-name-td">${esc(s.aee)}<br><span class="sub-cnt">(${s.aeCount} ${s.aeCount === 1 ? "AE" : "AEs"})</span></td>
                  <td rowspan="2" class="desig-td">A.E.E.</td>
                  <td class="scheme-td">SCP</td>
                  <td>${f2(s.baseScp)}</td>
                  ${aeeScpTds}
                </tr>
                <tr>
                  <td class="scheme-td">TSP</td>
                  <td>${f2(s.baseTsp)}</td>
                  ${aeeTspTds}
                </tr>
              </tbody>
            `;
            return aePairsHtml + aeeSubHtml;
          }).join("");

          const eSub = eeBlk.sub;
          const eeScpTds = eSub.scpWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
          const eeTspTds = eSub.tspWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
          const eeSubHtml = `
            <tbody class="ee-pair">
              <tr>
                <td rowspan="2"></td>
                <td rowspan="2" class="sub-div-td">${esc(eSub.div)}</td>
                <td rowspan="2" class="sub-div-td">${esc(eSub.subLabel)}</td>
                <td rowspan="2" class="sub-name-td">${esc(eSub.ee)}<br><span class="sub-cnt">(${eSub.aeeCount} ${eSub.aeeCount === 1 ? "AEE" : "AEEs"}, ${eSub.aeCount} ${eSub.aeCount === 1 ? "AE" : "AEs"})</span></td>
                <td rowspan="2" class="desig-td">E.E.</td>
                <td class="scheme-td">SCP</td>
                <td>${f2(eSub.baseScp)}</td>
                ${eeScpTds}
              </tr>
              <tr>
                <td class="scheme-td">TSP</td>
                <td>${f2(eSub.baseTsp)}</td>
                ${eeTspTds}
              </tr>
            </tbody>
          `;
          return aeeSectionsHtml + eeSubHtml;
        }).join("");

        const gtScpTds = gt.scpWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
        const gtTspTds = gt.tspWeeks.map((v) => `<td>${f2(v)}</td>`).join("");
        const gtCombTds = gt.scpWeeks.map((v, i) => `<td>${f2(r2(v + gt.tspWeeks[i]))}</td>`).join("");

        const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>SCP_TSP_Weekly_Target</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400&display=swap">
<style>
  @page { size: A4 landscape; margin: 6mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; font-family: "Inter", "Noto Sans Kannada", "Segoe UI", "Nirmala UI", Arial, sans-serif; color: #000000; background: #FFFFFF; }
  .sys-meta-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 2px 2px 4px 2px;
    border-bottom: 0.75px solid #94A3B8;
    margin-bottom: 6px;
    font-family: "Consolas", "SFMono-Regular", "Segoe UI", monospace;
    font-size: 7pt;
    font-weight: 400;
    color: #475569;
    letter-spacing: 0.15px;
  }
  .sys-meta-url { color: #1E3A8A; }
  .sys-meta-sep { color: #94A3B8; margin: 0 5px; }
  .doc-header-block {
    text-align: center;
    margin-bottom: 6px;
  }
  .doc-main-title {
    font-size: 12.5pt;
    font-weight: 700;
    color: #000000;
    letter-spacing: 0.3px;
    text-transform: uppercase;
  }
  .doc-meta-line {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 7.4pt;
    font-weight: 400;
    color: #1E293B;
    margin-top: 3px;
    padding: 0 2px;
  }
  table { width: 100%; border-collapse: collapse; font-size: 6.4pt; font-variant-numeric: tabular-nums; }
  thead { display: table-header-group; }
  tfoot { display: table-footer-group; }
  tr, tbody.ae-pair, tbody.aee-pair, tbody.ee-pair, tbody.tot-pair { break-inside: avoid; page-break-inside: avoid; }
  th, td {
    border: 0.85px solid #000000;
    padding: 3.3px 2.8px;
    text-align: center;
    vertical-align: middle;
    line-height: 1.25;
  }
  tfoot tr.page-close-row td {
    border: none !important;
    border-top: 0.85px solid #000000 !important;
    padding: 0 !important;
    height: 1px !important;
    line-height: 1px !important;
    font-size: 1px !important;
    background: transparent !important;
  }
  /* Column headings: Bold & Centered (Govt Format) */
  thead th {
    background: #D9E2F3;
    color: #000000;
    font-weight: 700;
    font-size: 6.3pt;
  }
  .th-unit { display: block; font-size: 5.4pt; font-weight: 700; margin-top: 2px; white-space: nowrap; }
  /* Regular AE Data Rows: Strictly Non-Bold & Centered */
  tbody.ae-pair td {
    font-weight: 400;
    text-align: center;
    color: #000000;
    background: #FFFFFF;
  }
  td.sl-td { width: 25px; }
  td.txt-td { white-space: normal; max-width: 72px; }
  td.ae-td { white-space: normal; min-width: 96px; max-width: 120px; }
  td.desig-td { white-space: nowrap; width: 42px; }
  tbody.ae-pair td.scheme-td { background: #F2F9F5; width: 32px; }
  tbody.ae-pair td.base-td { background: #F8FAFC; }
  /* AEE & EE Subtotal Rows: Bold & Centered */
  td.sub-div-td { font-size: 6.1pt; white-space: normal; }
  td.sub-name-td { white-space: normal; padding: 3.5px 4px; }
  .sub-cnt { font-size: 5.8pt; }
  tbody.aee-pair tr td {
    background: #FFF9E6;
    font-weight: 700;
    text-align: center;
    color: #000000;
  }
  tbody.aee-pair tr td.scheme-td { background: #F2F9F5; width: 32px; }
  tbody.ee-pair tr td {
    background: #E8F0FE;
    font-weight: 700;
    text-align: center;
    color: #000000;
  }
  tbody.ee-pair tr td.scheme-td { background: #F2F9F5; width: 32px; }
  /* Grand Total & Combined Total Rows: Non-Bold & Centered */
  tbody.tot-pair tr td {
    background: #EDEDED;
    font-weight: 400;
    text-align: center;
    color: #000000;
  }
  tbody.tot-pair tr td.scheme-td { background: #F2F9F5; width: 32px; }
  tbody.tot-pair tr.comb-tot td {
    background: #D9E2F3;
    border-bottom: 1.25px solid #000000;
  }
</style></head><body>
  <div class="sys-meta-bar">
    <div><span class="sys-meta-url">https://ae-aee-overdue.vercel.app</span><span class="sys-meta-sep">|</span><span>MI AI Bot</span></div>
    <div>Generated: ${esc(nowStr)}</div>
  </div>
  <div class="doc-header-block">
    <div class="doc-main-title">SCP TSP Weekly Target</div>
    <div class="doc-meta-line">
      <span>Scope: ${esc(scopeText)} &nbsp;|&nbsp; Status: All Excl. CF &nbsp;|&nbsp; Baseline: ${esc(bDate)} &nbsp;|&nbsp; Officers: ${typeof countUniqueScpTspOfficers === "function" ? countUniqueScpTspOfficers(items) : items.length}</span>
      <span>(Amount in ₹ Lakhs)</span>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th rowspan="2">Sl. No.</th>
        <th rowspan="2">Division</th>
        <th rowspan="2">Sub-Division</th>
        <th colspan="2">Officer / Engineer</th>
        <th rowspan="2">Scheme</th>
        <th rowspan="2">Value of balance works<br>as on ${esc(bDate)}<br><span class="th-unit">(₹ in Lakhs)</span></th>
        ${weekThs}
      </tr>
      <tr>
        <th>Name</th>
        <th>Designation</th>
      </tr>
    </thead>
    ${bodyBlocks}
    <tbody class="tot-pair">
      <tr>
        <td colspan="5" rowspan="2">GRAND TOTAL (${items.length} AEs)</td>
        <td class="scheme-td">SCP</td>
        <td>${f2(gt.baseScp)}</td>
        ${gtScpTds}
      </tr>
      <tr>
        <td class="scheme-td">TSP</td>
        <td>${f2(gt.baseTsp)}</td>
        ${gtTspTds}
      </tr>
      <tr class="comb-tot">
        <td colspan="6">COMBINED TOTAL (SCP + TSP)</td>
        <td>${f2(r2(gt.baseScp + gt.baseTsp))}</td>
        ${gtCombTds}
      </tr>
    </tbody>
    <tfoot><tr class="page-close-row"><td colspan="17"></td></tr></tfoot>
  </table>
</body></html>`;

        miPrintHtmlAsPdf(html, "SCP_TSP_Weekly_Target", "mi-ai-scptsp-pdf-frame", () => {
  if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
});
      }
      function downloadAiPdf(pack, btnEl) {
        if (pack?.isScpTspTargetPdf) {
         exportAiScpTspTargetPdf(pack, btnEl);
         return;
       }  
        if (pack?.isCustomSummary) {
    exportAiCustomSummaryPdf(pack.summary, pack.title, pack.filterSummary, pack.workCount, btnEl);
    return;
  }
     if (pack?.isDabs) {
       exportAiDabsPdf(pack.dabsRows, pack.title, pack.filterSummary, pack.workCount, pack.divCount, btnEl, pack.dabsGroupBy, pack.hiddenCols || [], pack.colOrder || []);
       return;
     }
     const rows = pack?.rows || (typeof pack?.buildRows === "function" ? (pack.rows = pack.buildRows()) : []);
        if (!rows.length) {
          alert("No rows available to export to PDF.");
          return;
        }
        const origTxt = btnEl ? btnEl.textContent : "";
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = "Opening PDF..."; }

        const printWin = window.open("", "_blank");
        setTimeout(() => {
          try {
            const cols = Object.keys(rows[0]);
            const isWide28 = cols.length >= 20;
            const safeTitle = String(pack.title || "MI AI Report").replace(/[\\/:*?"<>|]/g, "_").trim();
            const nowStr = new Date().toLocaleString("en-IN", {
              day: "2-digit", month: "2-digit", year: "numeric",
              hour: "2-digit", minute: "2-digit", hour12: true
            });

            const ths = cols.map((c) => `<th>${esc(c)}</th>`).join("");
            const colNumRow = !pack?.isBescom
           ? `<tr>${cols.map((_, idx) => `<th style="background:#EAD1DC;color:#000000;padding:2.5px 2px;">${idx + 1}</th>`).join("")}</tr>`
           : "";
            const rowChunks = new Array(rows.length);
            for (let i = 0; i < rows.length; i++) {
              const r = rows[i];
              let tds = "";
              for (let cIdx = 0; cIdx < cols.length; cIdx++) {
                const c = cols[cIdx];
                const val = String(r[c] ?? "-");
                const isWork = c === "ಕಾಮಗಾರಿ ಹೆಸರು" || c === "Work Name";
                const cls = isWork ? ' class="wk"' : "";
                tds += `<td${cls}>${esc(val)}</td>`;
              }
              rowChunks[i] = `<tr>${tds}</tr>`;
            }

            const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>${esc(safeTitle)}</title>
<style>
  @page { size: ${isWide28 ? "A3 landscape" : "A4 landscape"}; margin: 5mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 10px; font-family: "Inter", "Noto Sans Kannada", "Segoe UI", "Nirmala UI", Arial, sans-serif; color: #0F172A; background: #FFFFFF; }
  .topbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #1E3A8A; color: #FFFFFF; padding: 9px 14px; border-radius: 6px; margin-bottom: 8px; }
  .print-controls { display: flex; gap: 8px; }
  .print-btn { background: #10B981; color: #FFFFFF; border: none; border-radius: 6px; padding: 7px 14px; font-weight: 700; cursor: pointer; font-size: 13px; }
  .close-btn { background: rgba(255,255,255,0.2); color: #FFFFFF; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; padding: 7px 12px; font-weight: 700; cursor: pointer; font-size: 13px; }
  @media print { body { margin: 0; } .print-controls { display: none !important; } }
  table { width: 100%; border-collapse: collapse; font-size: ${isWide28 ? "5.6pt" : "7.2pt"}; }
  thead { display: table-header-group; }
  th { background: #CFE2F3; border: 0.8px solid #475569; padding: ${isWide28 ? "3px 2px" : "4px 3px"}; text-align: center; font-weight: 700; line-height: 1.2; }
  td { border: 0.8px solid #94A3B8; padding: ${isWide28 ? "2.5px 2px" : "3.5px 4px"}; text-align: center; vertical-align: middle; line-height: 1.25; }
  td.wk { text-align: left; min-width: ${isWide28 ? "130px" : "180px"}; max-width: ${isWide28 ? "210px" : "260px"}; white-space: normal; }
  tbody tr:nth-child(even) { background: #F8FAFC; }
</style></head><body>
  <div class="topbar">
    <div><div style="font-size:11pt;font-weight:700;">${esc(pack.title)} (${rows.length.toLocaleString("en-IN")} Works)</div><div style="font-size:8pt;opacity:0.9;">Generated: ${esc(nowStr)}</div></div>
    <div class="print-controls">
      <button class="print-btn" onclick="window.print()">Save / Print PDF</button>
      <button class="close-btn" onclick="window.close()">Close</button>
    </div>
  </div>
  <table><thead><tr>${ths}</tr>${colNumRow}</thead><tbody>${rowChunks.join("")}</tbody></table>
  <script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });<\/script>
</body></html>`;

            if (printWin && !printWin.closed) {
              printWin.document.open();
              printWin.document.write(html);
              printWin.document.close();
            } else {
              miPrintHtmlAsPdf(html, safeTitle || "MI_AI_Report", "mi-ai-pdf-frame");
            }
          } finally {
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
          }
        }, 30);
      }

      function buildActionButtonsHtml(opts = {}) {
        const btns = [];
        if (opts.resultModalId && opts.modalCount > 0) {
          const mLbl = opts.modalLabel || `View All ${opts.modalCount} Works (Table Popup) →`;
          btns.push(`<button type="button" class="mi-ai-action-btn" data-open-ai-modal="${esc(opts.resultModalId)}">${esc(mLbl)}</button>`);
        }
        if (opts.worksModalId && opts.worksModalCount > 0) {
          const wLbl = opts.worksModalLabel || `View All Works (${opts.worksModalCount}) →`;
          btns.push(`<button type="button" class="mi-ai-action-btn" data-open-ai-modal="${esc(opts.worksModalId)}">${esc(wLbl)}</button>`);
        }
        if (opts.mmrAbstractId) {
          btns.push(`<button type="button" class="mi-ai-action-btn" data-open-mmr-abstract="${esc(opts.mmrAbstractId)}">Open in MMR Abstract →</button>`);
        }
        if (opts.bescomAe) {
          btns.push(`<button type="button" class="mi-ai-action-btn" data-open-bescom="${esc(opts.bescomAe)}">Open ${esc(opts.bescomAe)} BESCOM Popup →</button>`);
        }
        if (opts.officerName) {
          btns.push(`<button type="button" class="mi-ai-action-btn" data-open-officer="${esc(opts.officerName)}" data-is-aee="${opts.isAee ? "1" : "0"}">Open Full Works Popup →</button>`);
        }
        if (opts.packId && opts.packCount > 0) {
          if (opts.allowPdf || opts.packCount <= 600) {
            const pLbl = opts.pdfLabel || `Download PDF (${opts.packCount})`;
            btns.push(`<button type="button" class="mi-ai-action-btn pdf-btn" data-ai-export="pdf" data-pack-id="${esc(opts.packId)}">${esc(pLbl)}</button>`);
          }
          const xLbl = opts.xlsxLabel || `Download Excel (${opts.packCount})`;
          btns.push(`<button type="button" class="mi-ai-action-btn xlsx-btn" data-ai-export="xlsx" data-pack-id="${esc(opts.packId)}">${esc(xLbl)}</button>`);
        }
        return btns.length ? `<div class="mi-ai-action-row">${btns.join("")}</div>` : "";
      }

      // 6. BUILD LIVE CONTEXT FOR GEMINI (INCLUDES EXACT PRE-FILTERED MMR QUERY RESULT)
      function buildLiveContextForGemini(rawQuery, mmr) {
        const ds = getAiDataset();
        if (!ds.rows.length) return "Data not loaded yet.";

        const qRaw = String(rawQuery || "").trim();
        const qLower = qRaw.toLowerCase();

        const tot = ds.rows.length;
        const odRows = ds.rows.filter((r) => r.is_overdue);
        const etsCnt = ds.rows.filter((r) => r.is_status_ets).length;
        const y2 = odRows.filter((r) => r._odDays > 730).length;
        const y3 = odRows.filter((r) => r._odDays > 1095).length;
        const y4 = odRows.filter((r) => r._odDays > 1460).length;

        const sections = [
          `TODAY: ${STATE.todayStr || "-"}`,
          `DASHBOARD PAGES (6): (1) Main Dashboard (Overdue 'P', Ageing <6M to 4+Y, Chronic >2Y, BESCOM RR No. pending, AE/AEE ranks); (2) OD Wise Ranks (Overdue-wise officer rankings); (3) Progress Compare (12-08-2026 vs Live delta); (4) 2026-27 Progress Report (Division/Mathakshethra/SCP-TSP Abstract & CABS Excel/PDF); (5) SCP TSP Prog. & Tgt. (10-week targets & officer ranks JPG/PDF); (6) ETS Report (12 roles incl. DIV A.E., S.E., S.E./C.E. A.E. & T.A., Office Concerned (Pending), Unassigned (Empty) card, 4 multi-select filters, Other Dept. Funds group, Thsd./Lakh/Crore switcher, A4 PDF, exact Google Sheet row links).`,
          `SOUTH ZONE TOTALS: Unique Works (after package grouping)=${tot}, Raw Rows across All Sheets=${ds.rawRows.length}, Overdue Works (Status 'P')=${odRows.length}, Estimation To be Sanctioned (ETS)=${etsCnt}, Chronic Overdue (2+ Yrs)=${y2}, (3+ Yrs)=${y3}, (4+ Yrs)=${y4}, BESCOM RR Pending (SCP/TSP Borewell)=${ds.bescomRows.length}`
        ];

        if (mmr && mmr.customExtract) {
       const rows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
       const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
       if (!rows.length) {
         sections.push(
           `\nLIVE CUSTOM GROUPED EXTRACTION (0 MATCHING WORKS):`,
           `APPLIED FILTERS: ${filterDesc}`,
           `RESULT: 0 works match these filters.`
         );
         return sections.join("\n");
       }
       const summary = buildAiCustomExtractTable(rows, mmr.customExtract);
       const topLines = summary.rows.slice(0, 20).map((r) => {
         const comps = summary.compDims.map((cd) => `${cd.short}: ${r[`comp_${cd.key}`]}`).join(" | ");
         const mets = summary.metricDefs.map((m) => `${m.id}=${m.isAmt ? `₹${Number(r[`m_${m.id}`]).toFixed(2)}L` : r[`m_${m.id}`]}`).join(", ");
         return `${r.__sl}. ${r.__grp}${comps ? ` [${comps}]` : ""} -> ${mets}`;
       });
       const totLine = summary.metricDefs
         .map((m) => `${m.label}: ${m.isAmt ? `₹${Number(summary.grandMetrics[m.id]).toFixed(2)} Lakhs` : summary.grandMetrics[m.id]}`)
         .join(" | ");

       sections.push(
         `\nLIVE CUSTOM GROUPED EXTRACTION (${summary.dim.short.toUpperCase()}-WISE EXACT SUMMARY):`,
         `APPLIED FILTERS: ${filterDesc}`,
         `MATCHING WORKS: 17 MMR H.O.A.s=${mmr.default17Rows.length} | All 21 Sheets=${mmr.matchedRows.length} | Total Unique ${summary.dim.short}s=${summary.groupCount}`,
         `EXACT GRAND TOTALS (computed on ${rows.length} works): ${totLine}`,
         `COLUMNS INCLUDED IN EXCEL/PDF/POPUP: ${summary.columns.map((c) => c.label).join(" | ")}`,
         `TOP ${topLines.length} OF ${summary.groupCount} ROWS:\n${topLines.join("\n")}`,
         `INSTRUCTION: Confirm the exact number of ${summary.dim.short}s, total works, and exact Grand Totals above, highlight the top 3–5 entries concisely, and direct the user to the Download Excel (.xlsx), Download PDF, and View Summary Popup buttons below. Do NOT dump all rows in text.`
       );
       return sections.join("\n");
     }
        if (mmr && mmr.wantsDabs) {
          const rows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
          const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
          const grpMode = mmr.dabsGroupBy || "";

          if (!rows.length) {
            sections.push(
              `\nLIVE DABS RESULT (0 MATCHING WORKS):`,
              `APPLIED FILTERS: ${filterDesc}`,
              `MATCHING WORKS: 0 works match these exact filters. State clearly that 0 works match and list the applied filters. Do NOT ask the user to select Division Wise or Mathakshethra Wise.`
            );
          } else if (!grpMode) {
            const divSet = new Set(rows.map((r) => r.division_name).filter(Boolean));
            const constSet = new Set(rows.map((r) => r.constituency_name).filter((v) => v && v !== UNSPECIFIED_LABEL && v !== UNASSIGNED_LABEL));
            sections.push(
              `\nLIVE DABS — MODE SELECTION NEEDED:`,
              `APPLIED FILTERS: ${filterDesc}`,
              `MATCHING WORKS READY: 17 MMR H.O.A.s=${mmr.default17Rows.length} | All 21 Sheets=${mmr.matchedRows.length} | Divisions=${divSet.size} | Mathakshethras=${constSet.size}`,
              `INSTRUCTION: The user requested DABS without choosing Division Wise or Mathakshethra Wise. Briefly confirm the applied filters and matching work count, and ask them to select either 'Division Wise DABS' or 'Mathakshethra Wise DABS' using the two option buttons below. Do NOT dump the full abstract table yet.`
            );
          } else {
            const isConst = grpMode === "constituency";
            const dabs = buildAiDabsTableData(rows, ds.divisions.length, grpMode);
            const z = dabs.zoneTotalRow;
            const statusSummary = z
              ? AW_STATUS_COLS.filter((c) => z.status[c] > 0).map((c) => `${c}=${z.status[c]}`).join(", ")
              : "None";

            const hoaLines = dabs.tableRows
              .filter((r) => r.rowType === "data" && (dabs.activeDivs.length > 1 ? r.divLabel === "ದಕ್ಷಿಣ ವಲಯ" : true))
              .slice(0, 25)
              .map((r) => `- ${r.hoaLabel}: Spillover=${r.cont_cnt} (₹${r.cont_est}L), Fresh=${r.new_cnt} (₹${r.new_est}L), Total=${r.tot_cnt} (₹${r.tot_est}L), Contract=₹${r.contract_amt}L, Revised=₹${r.revised_est}L, Grant26-27=${r.grantExcel}, ExpMar26=₹${r.exp_mar26}L, Exp26-27=₹${r.exp_2627}L, TotExp=₹${r.total_exp}L, PendBill=₹${r.pending_bill}L, Bal=₹${r.bal_to_complete}L | CP=${r.status.CP}, CF=${r.status.CF}, P=${r.status.P}, ETS=${r.status.ETS}`);

            const breakdownLines = isConst
              ? dabs.constTotals
                  .sort((a, b) => b.agg.tot_cnt - a.agg.tot_cnt)
                  .slice(0, 35)
                  .map((c) => `- ${c.constName} (${kannadaToEnglish(c.constName)}) [Div: ${c.divName}]: Works=${c.agg.tot_cnt} (S=${c.agg.cont_cnt}, F=${c.agg.new_cnt}), TotEst=₹${c.agg.tot_est.toFixed(2)}L, TotExp=₹${c.agg.total_exp.toFixed(2)}L, PendBill=₹${c.agg.pending_bill.toFixed(2)}L, Bal=₹${c.agg.bal_to_complete.toFixed(2)}L | CP=${c.agg.status.CP}, CF=${c.agg.status.CF}, P=${c.agg.status.P}, ETS=${c.agg.status.ETS}`)
              : dabs.tableRows
                  .filter((r) => r.rowType === "div-total")
                  .map((r) => `- ${r.divLabel} (${kannadaToEnglish(r.divLabel)}): Works=${r.tot_cnt} (S=${r.cont_cnt}, F=${r.new_cnt}), TotEst=₹${r.tot_est}L, Contract=₹${r.contract_amt}L, Revised=₹${r.revised_est}L, Grant26-27=₹${r.grantExcel}L, TotExp=₹${r.total_exp}L, PendBill=₹${r.pending_bill}L, Bal=₹${r.bal_to_complete}L | CP=${r.status.CP}, CF=${r.status.CF}, P=${r.status.P}, ETS=${r.status.ETS}`);

            sections.push(
              `\nLIVE DABS (${isConst ? "MATHAKSHETHRA WISE ABSTRACT — 31 COLUMNS WITH ಮತಕ್ಷೇತ್ರ" : "DIVISION WISE ABSTRACT — 30 COLUMNS"}):`,
              `APPLIED FILTERS: ${filterDesc}`,
              mmr.hiddenColNames?.length ? `HIDDEN COLUMNS IN POPUP & DOWNLOADS: ${mmr.hiddenColNames.join(", ")}` : `HIDDEN COLUMNS: None`,
              `MATCHING WORKS: 17 MMR H.O.A.s=${mmr.default17Rows.length} | All 21 Sheets=${mmr.matchedRows.length} | Divisions=${dabs.activeDivs.length} | Mathakshethras=${dabs.activeConsts.length}`,
              z ? `GRAND TOTAL (₹ Lakhs): Spillover=${z.cont_cnt} (₹${z.cont_est}L) | Fresh=${z.new_cnt} (₹${z.new_est}L) | Total Works=${z.tot_cnt} (₹${z.tot_est}L) | Contract Amt=₹${z.contract_amt}L | Revised Est=₹${z.revised_est}L | 2026-27 Grant=₹${z.grantExcel}L | Exp upto Mar 2026=₹${z.exp_mar26}L | Exp 2026-27=₹${z.exp_2627}L | Total Exp=₹${z.total_exp}L | Pending Bills=₹${z.pending_bill}L | Balance to Complete=₹${z.bal_to_complete}L | Statuses: ${statusSummary}` : `GRAND TOTAL: 0 works match these filters.`,
              `H.O.A.-WISE DABS SUMMARY:\n${hoaLines.join("\n") || "None"}`,
              `${isConst ? "MATHAKSHETHRA-WISE" : "DIVISION-WISE"} DABS TOTALS:\n${breakdownLines.join("\n") || "None"}`
            );
          }
          return sections.join("\n");
        } else if (mmr && (mmr.hasNonOfficerMmrFilter || mmr.wantsAllWorks)) {
          const rows = mmr.default17Rows.length > 0 && !mmr.matchedHoas.length ? mmr.default17Rows : mmr.matchedRows;
          const divAgg = new Map();
          const hoaAgg = new Map();
          const stAgg = new Map();
          let totEst = 0, totExp = 0, totPend = 0, odCnt = 0, etsCount = 0;

          rows.forEach((r) => {
            totEst += r._costNum || 0;
            totExp += Number(r.total_exp || 0);
            totPend += Number(r.pending_bill || 0);
            if (r.is_overdue) odCnt++;
            if (r.is_status_ets) etsCount++;
            divAgg.set(r.division_name, (divAgg.get(r.division_name) || 0) + 1);
            hoaAgg.set(r.hoa, (hoaAgg.get(r.hoa) || 0) + 1);
            stAgg.set(r._statusUp || "-", (stAgg.get(r._statusUp || "-") || 0) + 1);
          });

          const divBreak = Array.from(divAgg.entries()).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${kannadaToEnglish(k)}): ${v}`).join(", ");
          const hoaBreak = Array.from(hoaAgg.entries()).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(", ");
          const stBreak = Array.from(stAgg.entries()).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(", ");

          const fyAgg = new Map();
          rows.forEach((r) => {
            const fy = r.go_fy || (typeof extractFinancialYear === "function" ? extractFinancialYear(r.go_date_str) : "") || r.approved_year || "Unspecified";
            fyAgg.set(fy, (fyAgg.get(fy) || 0) + 1);
          });
          const fyBreak = Array.from(fyAgg.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([k, v]) => `${k}: ${v}`).join(", ");

          const sampleLines = [...rows]
            .sort((a, b) => (b._costNum - a._costNum) || (b._odDays - a._odDays))
            .slice(0, mmr.wantsCabs ? 6 : 12)
            .map((r, i) => `${i + 1}. ${String(r.work_name || "-").slice(0, 120)} | Est: ${r._costNum}L | Exp: ${Number(r.total_exp || 0).toFixed(2)}L | HOA: ${r.hoa} | Div: ${r.division_name} | Status: ${r.status_raw} | Target: ${r.target_date}`);

          sections.push(
            mmr.wantsCabs
              ? `\nLIVE CABS (COMPLETE 28-COLUMN WORKS DETAILS):`
              : `\nLIVE FILTERED QUERY RESULT (MMR COMPLETE ABSTRACT ENGINE):`,
            `APPLIED FILTERS: ${mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)"}`,
            mmr.hiddenColNames?.length ? `HIDDEN COLUMNS IN POPUP & DOWNLOADS: ${mmr.hiddenColNames.join(", ")}` : `HIDDEN COLUMNS: None`,
            `EXACT MATCHING WORKS (Default 17 MMR H.O.A.s): ${mmr.default17Rows.length} | ALL 21 SHEETS: ${mmr.matchedRows.length}`,
            `FINANCIAL TOTALS (for ${rows.length} works): Total Moola Andaju = ₹${totEst.toFixed(2)} Lakhs | Total Expenditure = ₹${totExp.toFixed(2)} Lakhs | Pending Bills = ₹${totPend.toFixed(2)} Lakhs | Overdue('P') = ${odCnt} | ETS = ${etsCount}`,
            `DIVISION-WISE COUNT: ${divBreak || "None"}`,
            `H.O.A.-WISE COUNT: ${hoaBreak || "None"}`,
            `GOVT ORDER FY-WISE COUNT: ${fyBreak || "None"}`,
            `STATUS-WISE COUNT: ${stBreak || "None"}`,
            `SAMPLE MATCHING WORKS (Top ${sampleLines.length} of ${rows.length} — user has a Table Popup & Excel/PDF buttons below):\n${sampleLines.join("\n") || "None"}`
          );
          if (mmr.wantsCabs) {
            sections.push(`INSTRUCTION: Reply concisely with the applied filters, matching work count, key financial totals, and top division/H.O.A. breakdown, then direct the user to the CABS Table Popup and Excel/PDF buttons below. Do NOT list all works in text.`);
          }
          const needsOfficerOrBescom = /\b(bescom|rr|who|ae|aee|ee|ta|as|officer|engineer|highest|most|top|least|lowest|rank)\b|ಬೆಸ್ಕಾಂ|ಶಾಖಾಧಿಕಾರಿ|ಇಂಜಿನಿಯರ್/i.test(qLower);
          if (mmr.wantsCabs || (mmr.hasNonOfficerMmrFilter && !needsOfficerOrBescom)) {
            return sections.join("\n");
          }
        }

        // BESCOM Summary (Division-wise + All AEs tagged with Division)
        const bescomCf = ds.bescomRows.filter((r) => String(r.status_raw).toUpperCase().trim() === "CF").length;
        const bescomCp = ds.bescomRows.filter((r) => String(r.status_raw).toUpperCase().trim() === "CP").length;
        const bescomByDiv = new Map();
        const bescomByAe = new Map();
        ds.bescomRows.forEach((r) => {
          const div = r.division_name || "Unknown";
          const ae = r.so_name || "Unassigned";
          const st = String(r.status_raw || "").toUpperCase().trim();
          if (!bescomByDiv.has(div)) bescomByDiv.set(div, { cf: 0, cp: 0, tot: 0, aes: new Set() });
          const dg = bescomByDiv.get(div);
          if (st === "CF") dg.cf++; if (st === "CP") dg.cp++; dg.tot++; dg.aes.add(ae);

          const aeKey = `${div}||${ae}`;
          if (!bescomByAe.has(aeKey)) bescomByAe.set(aeKey, { ae, div, cf: 0, cp: 0, tot: 0 });
          const ag = bescomByAe.get(aeKey);
          if (st === "CF") ag.cf++; if (st === "CP") ag.cp++; ag.tot++;
        });

        const bescomDivLines = Array.from(bescomByDiv.entries())
          .sort((a, b) => b[1].tot - a[1].tot)
          .map(([div, g]) => `- ${div} (${kannadaToEnglish(div)}): ${g.aes.size} AEs, Total=${g.tot} (CF=${g.cf}, CP=${g.cp})`);
        const bescomAeLines = Array.from(bescomByAe.values())
          .sort((a, b) => b.tot - a.tot)
          .map((g) => `- AE ${g.ae} (${kannadaToEnglish(g.ae)}) [Div: ${g.div} (${kannadaToEnglish(g.div)})]: Total=${g.tot} (CF=${g.cf}, CP=${g.cp})`);

        if (/\bbescom\b|\brr\b|ಬೆಸ್ಕಾಂ/.test(qLower) || !mmr?.hasNonOfficerMmrFilter) {
          sections.push(
            `\nBESCOM RR NO. PENDING (ONLY SCP Borewell & TSP Borewell, Non-Overdue CF & CP): Total=${ds.bescomRows.length} (CF=${bescomCf}, CP=${bescomCp})`,
            `BY DIVISION:\n${bescomDivLines.join("\n") || "None"}`,
            `BY AE (ALL ${bescomAeLines.length} AEs WITH DIVISION):\n${bescomAeLines.join("\n") || "None"}`
          );
        }

        // H.O.A. & Division summaries (ALL HOAs in spreadsheet with Est. Cost)
        const hoaSummaryLines = ds.hoas
          .map((h) => {
            const hOd = h.rows.filter((r) => r.is_overdue).length;
            const hEts = h.rows.filter((r) => r.is_status_ets).length;
            const hCost = h.rows.reduce((s, r) => s + (r._hasCost ? r._costNum : (parseFloat(r.est_cost) || 0)), 0).toFixed(1);
            const tag = isOtherDeptHoa(h.raw) ? " [Other Dept. Funds]" : (isDefaultAwHoa(h.raw) ? "" : " [Non-default17]");
            return `${h.raw}${tag} => Tot=${h.rows.length}, OD=${hOd}, ETS=${hEts}, EstLakhs=${hCost}`;
          })
          .sort();
        const divLines = ds.divisions.map((d) => {
          const od = d.rows.filter((r) => r.is_overdue).length;
          const ets = d.rows.filter((r) => r.is_status_ets).length;
          const cost = d.rows.reduce((s, r) => s + r._costNum, 0).toFixed(1);
          return `${d.raw} (${kannadaToEnglish(d.raw)}): Total=${d.rows.length}, OD=${od}, ETS=${ets}, EstLakhs=${cost}`;
        });

        const matchedOffs = mmr?.officers || [];
        const fmtOff = (o) => {
          const worst = [...o.odRows].sort((a, b) => b._odDays - a._odDays)[0];
          const worstTxt = worst ? ` | LongestOD=${worst.overdue_by} (${worst.target_date})` : "";
          return `${o.role} ${o.raw} (${o.enName}) [${Array.from(o.divs).join("/")}] => Tot=${o.rows.length}, OD=${o.odRows.length}, ETS=${o.etsRows.length}${worstTxt}`;
        };

        const aeList = [
          ...matchedOffs.filter((o) => o.role === "AE"),
          ...ds.officers.filter((o) => o.role === "AE" && !matchedOffs.includes(o)).sort((a, b) => b.odRows.length - a.odRows.length)
        ].slice(0, mmr?.hasNonOfficerMmrFilter ? 25 : 65);

        const aeeList = [
          ...matchedOffs.filter((o) => o.role === "AEE"),
          ...ds.officers.filter((o) => o.role === "AEE" && !matchedOffs.includes(o)).sort((a, b) => b.odRows.length - a.odRows.length)
        ].slice(0, mmr?.hasNonOfficerMmrFilter ? 20 : 45);

        const otherCadreList = [
          ...matchedOffs.filter((o) => o.role === "TA" || o.role === "AS" || o.role === "EE"),
          ...ds.officers.filter((o) => (o.role === "TA" || o.role === "AS" || o.role === "EE") && !matchedOffs.includes(o)).sort((a, b) => b.odRows.length - a.odRows.length)
        ].slice(0, 25);

        sections.push(
          `\nLEKKASHIRSHIKE (H.O.A.) SUMMARY:\n${hoaSummaryLines.join("\n")}`,
          `\nDIVISIONS:\n${divLines.join("\n")}`,
          `\nASSISTANT ENGINEERS (AE) — RANKED BY OVERDUE WORKS:\n${aeList.map(fmtOff).join("\n")}`,
          `\nASSISTANT EXECUTIVE ENGINEERS (AEE) — RANKED BY OVERDUE WORKS:\n${aeeList.map(fmtOff).join("\n")}`,
          `\nOTHER CADRES (TA, AS, EE — ONLY use if the user specifically asks about TA, AS, or EE):\n${otherCadreList.map(fmtOff).join("\n")}`
        );

        // If no MMR filter ran, attach officer works + top 10 oldest overdue works
        if (!mmr?.hasNonOfficerMmrFilter) {
          const detailed = [];
          matchedOffs.slice(0, 3).forEach((o) => {
            detailed.push(...[...o.odRows].sort((a, b) => b._odDays - a._odDays).slice(0, 10));
            if (!o.odRows.length) detailed.push(...o.rows.slice(0, 5));
          });
          detailed.push(...[...odRows].sort((a, b) => b._odDays - a._odDays).slice(0, 10));
          const seen = new Set();
          const lines = [];
          for (const r of detailed) {
            const k = `${r.division_name}|${r.so_name}|${r.work_name}`;
            if (seen.has(k)) continue;
            seen.add(k);
            lines.push(`- Work: ${r.work_name || "-"} | MoolaAndaju: ${r.est_cost || "-"}L | HOA: ${r.hoa || "-"} | Div: ${r.division_name} | AE: ${r.so_name} (${kannadaToEnglish(r.so_name)}) | AEE: ${r.aee_name} | Status: ${r.status_raw} | Target: ${r.target_date} | OverdueBy: ${r.overdue_by}`);
            if (lines.length >= 35) break;
          }
          sections.push(`\nRELEVANT & LONGEST OVERDUE WORKS:\n${lines.join("\n")}`);
        }

        return sections.join("\n");
      }

      // 7. LOCAL FALLBACK SUMMARY IF GEMINI API IS OFFLINE
      function buildLocalFallbackReply(rawQuery, mmr) {
        const ds = getAiDataset();
        if (!ds.rows.length) return `Data is still syncing from the cloud snapshot. Please ask again in a few seconds.`;

        if (mmr && mmr.customExtract) {
       const useRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
       const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
       if (!useRows.length) {
         return `<div><b>0 Matching Works</b></div><div style="font-size:0.74rem;color:#475569;margin-top:3px;">Applied Filters: ${esc(filterDesc)}</div>`;
       }
       const summary = buildAiCustomExtractTable(useRows, mmr.customExtract);
       const title = `${summary.dim.short}_Wise_Summary — ${filterDesc}`;
       const modalId = saveResultModalPack({
         mode: "custom",
         customPlan: mmr.customExtract,
         title,
         filterSummary: filterDesc,
         allRows: mmr.matchedRows,
         def17Rows: mmr.default17Rows,
         mmrFilters: mmr
       });
       const packId = saveCustomSummaryExportPack({
         summary,
         title,
         filterSummary: filterDesc,
         workCount: useRows.length
       });
       const statBoxes = summary.metricDefs.slice(0, 2).map((m) => {
         const val = summary.grandMetrics[m.id] || 0;
         const disp = m.isAmt ? `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })} L` : val.toLocaleString("en-IN");
         return `<div class="mi-ai-stat-box">${esc(m.id.replace(/_/g, " ").toUpperCase())}<b>${disp}</b></div>`;
       }).join("");

       return `
         <div><b>${esc(summary.dim.short)}-Wise Exact Summary Ready</b></div>
         <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${esc(filterDesc)}</div>
         <div class="mi-ai-stat-grid">
           <div class="mi-ai-stat-box">Unique ${esc(summary.dim.short)}s<b>${summary.groupCount.toLocaleString("en-IN")}</b></div>
           <div class="mi-ai-stat-box">Matching Works<b>${useRows.length.toLocaleString("en-IN")}</b></div>
           ${statBoxes}
         </div>
         ${buildActionButtonsHtml({
           resultModalId: modalId,
           modalCount: summary.groupCount,
           modalLabel: `View ${summary.dim.short}-Wise Table (${summary.groupCount}) →`,
           mmrAbstractId: modalId,
           packId,
           packCount: summary.groupCount,
           allowPdf: true,
           pdfLabel: `Download PDF (${summary.groupCount} ${summary.dim.short}s)`,
           xlsxLabel: `Download Excel (.xlsx)`
         })}
       `;
     }
        if (mmr && mmr.wantsDabs) {
          const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
          if (!mmr.matchedRows.length) {
            return `<div><b>DABS Result: 0 Matching Works</b></div><div style="font-size:0.74rem;color:#475569;margin-top:3px;">Applied Filters: ${esc(filterDesc)}</div>`;
          }
          const cleanBaseQ = String(rawQuery || "")
            .replace(/\b(division|math?a\s*ksheth?ra|constituenc\w*)\s*[-]?\s*wise\b/gi, "")
            .replace(/[,;\s]+$/g, "")
            .trim() || "DABS";

          if (!mmr.dabsGroupBy) {
            const useRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
            return `
              <div><b>DABS Abstract Ready (${useRows.length.toLocaleString("en-IN")} Works)</b></div>
              <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${esc(filterDesc)}</div>
              <div style="margin-top:6px;">Choose your DABS format:</div>
              <div class="mi-ai-action-row">
                <button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, Division wise">Division Wise DABS →</button>
                <button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, Mathakshethra wise">Mathakshethra Wise DABS →</button>
              </div>
            `;
          }

          const isConst = mmr.dabsGroupBy === "constituency";
          const modeLabel = isConst ? "Mathakshethra Wise" : "Division Wise";
          const useRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
          const title = `DABS (${modeLabel}) — ${filterDesc}`;
          const dabs = buildAiDabsTableData(useRows, ds.divisions.length, mmr.dabsGroupBy);
          const z = dabs.zoneTotalRow;

          const modalId = saveResultModalPack({
            mode: "dabs",
            dabsGroupBy: mmr.dabsGroupBy,
            hiddenDabsCols: mmr.hideDabsCols || [],
            title,
            filterSummary: filterDesc,
            allRows: mmr.matchedRows,
            def17Rows: mmr.default17Rows,
            mmrFilters: mmr
          });
          const packId = saveDabsExportPack({
            dabsGroupBy: mmr.dabsGroupBy,
            hiddenCols: mmr.hideDabsCols || [],
            title,
            filterSummary: filterDesc,
            workCount: useRows.length,
            divCount: dabs.activeDivs.length,
            dabsRows: dabs.tableRows
          });
          const otherModeLabel = isConst ? "Division Wise" : "Mathakshethra Wise";
          const mainBtns = buildActionButtonsHtml({
            resultModalId: modalId,
            modalCount: useRows.length,
            modalLabel: `View ${modeLabel} DABS Popup (${useRows.length}) →`,
            mmrAbstractId: modalId,
            packId,
            packCount: useRows.length,
            allowPdf: true,
            pdfLabel: `Download DABS PDF`,
            xlsxLabel: `Download DABS Excel`
          });
          const switchBtn = `<button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, ${otherModeLabel}">Switch to ${otherModeLabel} →</button>`;

          return `
            <div><b>DABS Summary (${modeLabel})</b></div>
            <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${esc(filterDesc)}</div>
            <div class="mi-ai-stat-grid">
              <div class="mi-ai-stat-box">Matching Works<b>${useRows.length.toLocaleString("en-IN")}</b></div>
              <div class="mi-ai-stat-box">${isConst ? "Mathakshethras" : "Divisions"}<b>${isConst ? dabs.activeConsts.length : dabs.activeDivs.length}</b></div>
              <div class="mi-ai-stat-box">Total Estimate<b>₹${Number(z?.tot_est || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })} L</b></div>
              <div class="mi-ai-stat-box">Total Exp.<b>₹${Number(z?.total_exp || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })} L</b></div>
            </div>
            ${mainBtns.replace("</div>", `${switchBtn}</div>`)}
          `;
        }

        if (mmr && (mmr.hasNonOfficerMmrFilter || mmr.wantsAllWorks)) {
          const useRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
          const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
          if (!useRows.length) {
            return `<div><b>0 Matching Works</b></div><div style="font-size:0.74rem;color:#475569;margin-top:3px;">Applied Filters: ${esc(filterDesc)}</div>`;
          }
          const totEst = useRows.reduce((s, r) => s + (r._costNum || 0), 0);
          const odCnt = useRows.filter((r) => r.is_overdue).length;
          const title = mmr.wantsCabs ? `CABS — ${filterDesc}` : `Filtered Works — ${filterDesc}`;
          const modalId = saveResultModalPack({
            mode: "works",
            title,
            filterSummary: filterDesc,
            allRows: mmr.matchedRows,
            def17Rows: mmr.default17Rows,
            mmrFilters: mmr
          });
          const packId = saveExportPack(title, () => toExportRows(useRows, false, mmr.hideCabsCols), false);
          return `
            <div><b>${mmr.wantsCabs ? "CABS Summary" : "Filtered Works Summary"}</b></div>
            <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${esc(filterDesc)}</div>
            <div class="mi-ai-stat-grid">
              <div class="mi-ai-stat-box">17 MMR H.O.A.s<b>${mmr.default17Rows.length.toLocaleString("en-IN")}</b></div>
              <div class="mi-ai-stat-box">All 21 Sheets<b>${mmr.matchedRows.length.toLocaleString("en-IN")}</b></div>
              <div class="mi-ai-stat-box">Total Moola Andaju<b>₹${totEst.toLocaleString("en-IN", { maximumFractionDigits: 1 })} L</b></div>
              <div class="mi-ai-stat-box red">Overdue ('P')<b>${odCnt}</b></div>
            </div>
            ${buildActionButtonsHtml({
              resultModalId: modalId,
              modalCount: useRows.length,
              modalLabel: mmr.wantsCabs ? `View CABS Table Popup (${useRows.length} Works) →` : "",
              mmrAbstractId: modalId,
              packId,
              packCount: useRows.length,
              pdfLabel: mmr.wantsCabs ? `Download CABS PDF (${useRows.length})` : "",
              xlsxLabel: mmr.wantsCabs ? `Download CABS Excel (${useRows.length})` : ""
            })}
          `;
        }

        const tot = ds.rows.length;
        const od = ds.rows.filter((r) => r.is_overdue).length;
        const ets = ds.rows.filter((r) => r.is_status_ets).length;
        return `
          <div><b>South Zone Live Summary</b></div>
          <div class="mi-ai-stat-grid">
            <div class="mi-ai-stat-box">Total Works<b>${tot.toLocaleString("en-IN")}</b></div>
            <div class="mi-ai-stat-box red">Overdue ('P')<b>${od.toLocaleString("en-IN")}</b></div>
            <div class="mi-ai-stat-box green">ETS Works<b>${ets.toLocaleString("en-IN")}</b></div>
            <div class="mi-ai-stat-box">BESCOM Pending<b>${ds.bescomRows.length.toLocaleString("en-IN")}</b></div>
          </div>
        `;
      }
      // 8. SMART ACTION BUTTONS (MATCHES MMR FILTERS, BESCOM, OR OFFICER — NEVER RANDOM!)
      function attachGeminiActionButtons(rawQuery, replyText, mmr) {
        const ds = getAiDataset();
        const qLower = String(rawQuery || "").trim().toLowerCase();

        if (/^(hi|hello|hey|namaste|namaskara|thanks|thank you|ok|okay|bye|good morning|good afternoon|good evening|ನಮಸ್ಕಾರ)[!.,?\s]*$/i.test(qLower)) {
          return "";
        }

        const wantsBescom = !mmr.wantsDabs && !mmr.wantsCabs && /\b(bescom|rr\s*no|rr\s*number|rr\s*pending|registration)\b|ಬೆಸ್ಕಾಂ|ಆರ್\.?\s*ಆರ್/i.test(qLower);
        // Case 1: BESCOM Queries
        if (wantsBescom) {
          const divMatch = mmr.divisions?.[0];
          const bescomPool = divMatch
            ? ds.bescomRows.filter((r) => r.division_name === divMatch.raw)
            : ds.bescomRows;

          const validBescomAEs = new Set(bescomPool.map((r) => r.so_name).filter(Boolean));
          const replyOffs = !mmr.officers.length && replyText ? findOfficersInReply(replyText, ds.officers, "AE") : [];
          const namedAe = (mmr.officers.length ? mmr.officers : replyOffs)
            .find((o) => o.role === "AE" && validBescomAEs.has(o.raw));

          const isMultiDivList = Boolean(divMatch) && !mmr.officers.length &&
            replyOffs.filter((o) => o.role === "AE" && validBescomAEs.has(o.raw)).length !== 1;

          if (namedAe && !isMultiDivList) {
            lastContextOfficer = namedAe;
            const subset = bescomPool.filter((r) => r.so_name === namedAe.raw);
            const packId = saveExportPack(`BESCOM_Pending_${namedAe.enName || namedAe.raw}`, toExportRows(subset, true), true);
            return buildActionButtonsHtml({ bescomAe: namedAe.raw, packId, packCount: subset.length });
          }

          const exportTitle = divMatch ? `BESCOM_Pending_${divMatch.enName || divMatch.raw}` : "BESCOM_Pending_All";
          const exportRows = toExportRows(bescomPool, true);
          const packId = exportRows.length ? saveExportPack(exportTitle, exportRows, true) : "";
          const btns = [];
          if (divMatch) {
            Array.from(validBescomAEs).slice(0, 5).forEach((ae) => {
              btns.push(`<button type="button" class="mi-ai-action-btn" data-open-bescom="${esc(ae)}">Open ${esc(ae)} BESCOM Popup →</button>`);
            });
          }
          if (packId && exportRows.length > 0) {
            if (exportRows.length <= 600) btns.push(`<button type="button" class="mi-ai-action-btn pdf-btn" data-ai-export="pdf" data-pack-id="${esc(packId)}">Download PDF (${exportRows.length})</button>`);
            btns.push(`<button type="button" class="mi-ai-action-btn xlsx-btn" data-ai-export="xlsx" data-pack-id="${esc(packId)}">Download Excel (${exportRows.length})</button>`);
          }
          return btns.length ? `<div class="mi-ai-action-row">${btns.join("")}</div>` : "";
        }

        // Case 1A: Custom Grouped Summary & Exact Data Extraction (AE-wise, AEE-wise, Taluk-wise, etc.)
     if (mmr.customExtract) {
       const primaryRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
       if (!primaryRows.length) return "";
       const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
       const summary = buildAiCustomExtractTable(primaryRows, mmr.customExtract);
       const title = `${summary.dim.short}_Wise_Summary — ${filterDesc}`;
       const modalId = saveResultModalPack({
         mode: "custom",
         customPlan: mmr.customExtract,
         title,
         filterSummary: filterDesc,
         allRows: mmr.matchedRows,
         def17Rows: mmr.default17Rows,
         mmrFilters: mmr
       });
       const packId = saveCustomSummaryExportPack({
         summary,
         title,
         filterSummary: filterDesc,
         workCount: primaryRows.length
       });
       return buildActionButtonsHtml({
         resultModalId: modalId,
         modalCount: summary.groupCount,
         modalLabel: `View ${summary.dim.short}-Wise Table (${summary.groupCount}) →`,
         mmrAbstractId: modalId,
         packId,
         packCount: summary.groupCount,
         allowPdf: true,
         pdfLabel: `Download Summary PDF`,
         xlsxLabel: `Download Excel (.xlsx)`
       });
     }
        // Case 1B: DABS (Ask Division Wise vs Mathakshethra Wise first, then deliver selected format)
        if (mmr.wantsDabs) {
          if (!mmr.matchedRows.length) return "";
          const cleanBaseQ = String(rawQuery || "")
            .replace(/\b(division|mathakshethra|mathakshetra|matakshetra|constituency)\s*[-]?\s*wise\b/gi, "")
            .replace(/[,;\s]+$/g, "")
            .trim() || "DABS";

          // If user hasn't picked Division Wise or Mathakshethra Wise yet, show the two choice buttons
          if (!mmr.dabsGroupBy) {
            return `
              <div class="mi-ai-action-row">
                <button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, Division wise">Division Wise DABS →</button>
                <button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, Mathakshethra wise">Mathakshethra Wise DABS →</button>
              </div>
            `;
          }

          const isConst = mmr.dabsGroupBy === "constituency";
          const modeLabel = isConst ? "Mathakshethra Wise" : "Division Wise";
          const primaryRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
          const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
          const title = `DABS (${modeLabel}) — ${filterDesc}`;
          const dabs = buildAiDabsTableData(primaryRows, ds.divisions.length, mmr.dabsGroupBy);

          const modalId = saveResultModalPack({
            mode: "dabs",
            dabsGroupBy: mmr.dabsGroupBy,
            hiddenDabsCols: mmr.hideDabsCols || [],
            title,
            filterSummary: filterDesc,
            allRows: mmr.matchedRows,
            def17Rows: mmr.default17Rows,
            mmrFilters: mmr
          });
          const packId = saveDabsExportPack({
            dabsGroupBy: mmr.dabsGroupBy,
            hiddenCols: mmr.hideDabsCols || [],
            title,
            filterSummary: filterDesc,
            workCount: primaryRows.length,
            divCount: dabs.activeDivs.length,
            dabsRows: dabs.tableRows
          });

          const otherModeLabel = isConst ? "Division Wise" : "Mathakshethra Wise";
          const mainBtns = buildActionButtonsHtml({
            resultModalId: modalId,
            modalCount: primaryRows.length,
            modalLabel: `View ${modeLabel} DABS Popup (${primaryRows.length}) →`,
            mmrAbstractId: modalId,
            packId,
            packCount: primaryRows.length,
            allowPdf: true,
            pdfLabel: `Download DABS PDF`,
            xlsxLabel: `Download DABS Excel`
          });
          const switchBtn = `<button type="button" class="mi-ai-action-btn" data-ask-query="${esc(cleanBaseQ)}, ${otherModeLabel}">Switch to ${otherModeLabel} →</button>`;
          return mainBtns.replace("</div>", `${switchBtn}</div>`);
        }
        // Case 2: MMR Filtered List Queries OR "CABS" / "All Works" Complete List Requests
        if ((mmr.hasNonOfficerMmrFilter || mmr.wantsCabs) && mmr.matchedRows.length === 0) return "";
        if ((mmr.hasNonOfficerMmrFilter || mmr.wantsAllWorks) && mmr.matchedRows.length > 0) {
          const primaryRows = (mmr.default17Rows.length > 0 && !mmr.matchedHoas.length) ? mmr.default17Rows : mmr.matchedRows;
          const filterDesc = mmr.filterLabels.length ? mmr.filterLabels.join(" | ") : "All Works (South Zone)";
          const title = mmr.wantsCabs
            ? `CABS — ${filterDesc}`
            : (mmr.filterLabels.length ? `Filtered Works — ${filterDesc}` : "All Works — South Zone");
          const modalId = saveResultModalPack({
            hiddenCabsCols: mmr.hideCabsCols || [],
            title,
            filterSummary: filterDesc,
            allRows: mmr.matchedRows,
            def17Rows: mmr.default17Rows,
            mmrFilters: mmr
          });
          const packId = saveExportPack(title, () => toExportRows(primaryRows, false, mmr.hideCabsCols), false);
          const actionOpts = {
            resultModalId: modalId,
            modalCount: primaryRows.length,
            modalLabel: mmr.wantsCabs ? `View CABS Table Popup (${primaryRows.length} Works) →` : "",
            mmrAbstractId: modalId,
            packId,
            packCount: primaryRows.length,
            pdfLabel: mmr.wantsCabs ? `Download CABS PDF (${primaryRows.length})` : "",
            xlsxLabel: mmr.wantsCabs ? `Download CABS Excel (${primaryRows.length})` : ""
          };
          lastResultActionOpts = actionOpts;
          return buildActionButtonsHtml(actionOpts);
        }
        // Case 3: Officer-Specific Query (AE/AEE priority + AE/AEE choice buttons when unspecified)
        const isGenericOdRank = !mmr.officers.length && !mmr.roleHint &&
          /\b(who|highest|most|top|least|lowest|rank)\b/.test(qLower) &&
          /\b(overdue|od)\b/.test(qLower) &&
          !/\b(division|divisions|period|longest|oldest|which\s+work)\b/.test(qLower);

        if (isGenericOdRank) {
          const topAe = ds.officers.filter((o) => o.role === "AE").sort((a, b) => b.odRows.length - a.odRows.length)[0];
          const topAee = ds.officers.filter((o) => o.role === "AEE").sort((a, b) => b.odRows.length - a.odRows.length)[0];
          const isLeast = /\b(least|lowest|min|minimum|fewest)\b/.test(qLower);
          const qWord = isLeast ? "least" : "highest";
          const btns = [
            `<button type="button" class="mi-ai-action-btn" data-ask-query="Which AE has the ${qWord} overdue works?">Check AE Wise →</button>`,
            `<button type="button" class="mi-ai-action-btn" data-ask-query="Which AEE has the ${qWord} overdue works?">Check AEE Wise →</button>`
          ];
          if (!isLeast && topAe) {
            btns.push(`<button type="button" class="mi-ai-action-btn" data-open-officer="${esc(topAe.raw)}" data-is-aee="0">Open Top AE Popup (${topAe.odRows.length} OD) →</button>`);
          }
          if (!isLeast && topAee) {
            btns.push(`<button type="button" class="mi-ai-action-btn" data-open-officer="${esc(topAee.raw)}" data-is-aee="1">Open Top AEE Popup (${topAee.odRows.length} OD) →</button>`);
          }
          return `<div class="mi-ai-action-row">${btns.join("")}</div>`;
        }
        const askingAboutOfficer = /\b(who|which|ae|aee|ta|as|ee|officer|engineer|him|her|his)\b/.test(qLower);
        let pickedOff = mmr.officers[0] || null;

        // Directly pick the true #1 ranked AE/AEE from live data for ranking queries
        if (!pickedOff && mmr.roleHint && /\b(highest|most|top|max|maximum|worst|least|lowest|min|minimum|fewest)\b/.test(qLower) &&
            /\b(overdue|od|ets)\b/.test(qLower) && !/\b(period|longest|oldest|which\s+work)\b/.test(qLower)) {
          const isLeast = /\b(least|lowest|min|minimum|fewest)\b/.test(qLower);
          const byEts = /\bets\b/.test(qLower) && !/\b(overdue|od)\b/.test(qLower);
          const pool = ds.officers
            .filter((o) => o.role === mmr.roleHint && (isLeast ? (byEts ? o.etsRows.length > 0 : o.odRows.length > 0) : true))
            .sort((a, b) => {
              const av = byEts ? a.etsRows.length : a.odRows.length;
              const bv = byEts ? b.etsRows.length : b.odRows.length;
              return isLeast ? (av - bv || b.rows.length - a.rows.length) : (bv - av || b.rows.length - a.rows.length);
            });
          if (pool.length) pickedOff = pool[0];
        }

        if (!pickedOff && askingAboutOfficer && replyText) {
          const replyPool = mmr.roleHint
            ? ds.officers.filter((o) => o.role === mmr.roleHint)
            : ds.officers.filter((o) => o.role === "AE" || o.role === "AEE");
          pickedOff = findOfficersInReply(replyText, replyPool, mmr.roleHint)[0] || null;
        }
        if (!pickedOff && lastContextOfficer && /\b(him|her|his|their|pdf|excel|popup)\b/.test(qLower)) {
          pickedOff = lastContextOfficer;
        }
        if (pickedOff) {
          lastContextOfficer = pickedOff;
          const src = pickedOff.odRows.length ? [...pickedOff.odRows].sort((a, b) => b._odDays - a._odDays) : pickedOff.rows;
          const packId = saveExportPack(`${pickedOff.role}_${pickedOff.enName || pickedOff.raw}`, toExportRows(src, false), false);
          return buildActionButtonsHtml({
            officerName: (pickedOff.role === "AE" || pickedOff.role === "AEE") ? pickedOff.raw : "",
            isAee: pickedOff.role === "AEE",
            packId,
            packCount: src.length
          });
        }
        // Case 4: General Longest Overdue / Chronic Works query
        if (/\b(longest|oldest|chronic|overdue\s+works)\b/.test(qLower)) {
          const topOd = ds.rows.filter((r) => r.is_overdue).sort((a, b) => b._odDays - a._odDays).slice(0, 25);
          const modalId = saveResultModalPack({
            title: "Top 25 Longest Overdue Works — South Zone",
            filterSummary: "South Zone • Longest Overdue",
            allRows: topOd,
            def17Rows: topOd,
            mmrFilters: null
          });
          const packId = saveExportPack("South_Zone_Top_Overdue_Works", toExportRows(topOd, false), false);
          return buildActionButtonsHtml({ resultModalId: modalId, modalCount: topOd.length, packId, packCount: topOd.length });
        }
          // Case 5: Direct "table popup" / "open table" / "view all works" follow-up requests
        if (/\b(table\s*popup|open\s*popup|show\s*table|open\s*table|view\s*all\s*works)\b/.test(qLower)) {
          if (lastResultActionOpts) return buildActionButtonsHtml(lastResultActionOpts);
          const allDef17 = typeof isDefaultAwHoa === "function" ? ds.rawRows.filter((r) => isDefaultAwHoa(r.hoa)) : ds.rawRows;
          const primaryRows = allDef17.length ? allDef17 : ds.rawRows;
          const modalId = saveResultModalPack({
            title: "All Works — South Zone",
            filterSummary: "All Works (South Zone)",
            allRows: ds.rawRows,
            def17Rows: allDef17,
            mmrFilters: mmr
          });
          const packId = saveExportPack("All_Works_South_Zone", toExportRows(primaryRows, false), false);
          lastResultActionOpts = {
            resultModalId: modalId,
            modalCount: primaryRows.length,
            mmrAbstractId: modalId,
            packId,
            packCount: primaryRows.length
          };
          return buildActionButtonsHtml(lastResultActionOpts);
        }
        return "";
      }

      // 9. FLOATING LAUNCHER + CHAT PANEL UI
      const BOT_SVG = `<svg class="mi-ai-bot-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>`;
      const SEND_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`;

      const launcher = document.createElement("button");
      launcher.id = "mi-ai-launcher";
      launcher.type = "button";
      const LIVING_BOT_SVG = `
        <span class="mi-bot-stage bot-sleep" id="mi-living-bot" aria-hidden="true">
          <span class="mi-bot-zzz"><i>z</i><i>z</i><i>Z</i></span>
          <span class="mi-bot-fx" id="mi-bot-fx">✦</span>
          <svg class="mi-living-bot-svg" viewBox="0 0 36 34" fill="none">
            <g class="bot-antenna">
              <path d="M18 10V5.2" stroke="#93C5FD" stroke-width="2.1" stroke-linecap="round"/>
              <circle class="bot-antenna-tip" cx="18" cy="3.8" r="2.5" fill="#38BDF8"/>
            </g>
            <rect x="2.2" y="16" width="3" height="7" rx="1.5" fill="#60A5FA"/>
            <rect x="30.8" y="16" width="3" height="7" rx="1.5" fill="#60A5FA"/>
            <rect x="4.5" y="10" width="27" height="20" rx="7" fill="#1E3A8A" stroke="#93C5FD" stroke-width="2"/>
            <rect x="7.5" y="13" width="21" height="14" rx="4.5" fill="#061024"/>
            <ellipse class="bot-blush" cx="10.4" cy="22.8" rx="1.7" ry="0.9" fill="#38BDF8"/>
            <ellipse class="bot-blush" cx="25.6" cy="22.8" rx="1.7" ry="0.9" fill="#38BDF8"/>

            <!-- 1. Normal / Watching / Cursor-Tracking Face -->
            <g class="bot-face-normal">
              <g class="bot-eyes-track">
                <rect class="bot-eye" x="11.2" y="16.5" width="4.2" height="5" rx="2.1" fill="#38BDF8"/>
                <rect class="bot-eye" x="20.6" y="16.5" width="4.2" height="5" rx="2.1" fill="#38BDF8"/>
                <circle cx="12.5" cy="17.8" r="0.85" fill="#E0F2FE"/>
                <circle cx="21.9" cy="17.8" r="0.85" fill="#E0F2FE"/>
              </g>
              <path d="M15.4 23.6Q18 25.4 20.6 23.6" stroke="#7DD3FC" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 2. Sleeping Face -->
            <g class="bot-face-sleep">
              <path d="M10.8 19.6Q13.3 21.6 15.8 19.6" stroke="#60A5FA" stroke-width="1.9" stroke-linecap="round"/>
              <path d="M20.2 19.6Q22.7 21.6 25.2 19.6" stroke="#60A5FA" stroke-width="1.9" stroke-linecap="round"/>
              <path d="M16.5 23.8H19.5" stroke="#475569" stroke-width="1.4" stroke-linecap="round"/>
            </g>

            <!-- 3. Happy Greeting Face (^ ^) -->
            <g class="bot-face-happy">
              <path d="M10.8 20.2Q13.3 16.5 15.8 20.2" stroke="#34D399" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M20.2 20.2Q22.7 16.5 25.2 20.2" stroke="#34D399" stroke-width="2.2" stroke-linecap="round"/>
              <path d="M15 23.2Q18 25.8 21 23.2" stroke="#6EE7B7" stroke-width="1.6" stroke-linecap="round"/>
            </g>

            <!-- 4. Surprised "Ohh!" Face -->
            <g class="bot-face-ohh">
              <circle cx="13.2" cy="18.6" r="2.4" fill="#38BDF8"/>
              <circle cx="22.8" cy="18.6" r="2.4" fill="#38BDF8"/>
              <circle cx="12.5" cy="17.7" r="0.8" fill="#FFFFFF"/>
              <circle cx="22.1" cy="17.7" r="0.8" fill="#FFFFFF"/>
              <circle cx="18" cy="23.7" r="1.8" stroke="#FDE047" stroke-width="1.6" fill="#061024"/>
            </g>

            <!-- 5. Thinking Face -->
            <g class="bot-face-think">
              <rect x="11" y="18.5" width="4.6" height="2.2" rx="1.1" fill="#FBBF24"/>
              <circle cx="23.1" cy="17.2" r="2.3" fill="#38BDF8"/>
              <circle cx="23.8" cy="16.4" r="0.8" fill="#FFFFFF"/>
              <path d="M15.4 23.8Q16.7 22.9 18 23.8T20.6 23.8" stroke="#FBBF24" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 6. Playful Wink Face -->
            <g class="bot-face-wink">
              <rect x="11.2" y="16.5" width="4.2" height="5" rx="2.1" fill="#38BDF8"/>
              <circle cx="12.5" cy="17.8" r="0.85" fill="#E0F2FE"/>
              <path d="M20.2 19.3Q22.7 16.9 25.2 19.3" stroke="#38BDF8" stroke-width="2.1" stroke-linecap="round"/>
              <path d="M15.2 23.4Q18 25.5 21 23.2" stroke="#7DD3FC" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 7. Star-Struck Celebration Face (★ ★) -->
            <g class="bot-face-star">
              <path d="M13.2 15.8L14 17.7L16 17.9L14.5 19.2L14.9 21.1L13.2 20.1L11.5 21.1L11.9 19.2L10.4 17.9L12.4 17.7Z" fill="#FDE047"/>
              <path d="M22.8 15.8L23.6 17.7L25.6 17.9L24.1 19.2L24.5 21.1L22.8 20.1L21.1 21.1L21.5 19.2L20 17.9L22 17.7Z" fill="#FDE047"/>
              <path d="M14.8 22.9Q18 26.2 21.2 22.9" stroke="#FDE047" stroke-width="1.7" stroke-linecap="round"/>
            </g>

            <!-- 8. Cool Executive Shades Face -->
            <g class="bot-face-cool">
              <g class="bot-shades-group">
                <rect x="9.6" y="16.4" width="7.2" height="4.4" rx="1.6" fill="#0EA5E9" stroke="#E0F2FE" stroke-width="1.1"/>
                <rect x="19.2" y="16.4" width="7.2" height="4.4" rx="1.6" fill="#0EA5E9" stroke="#E0F2FE" stroke-width="1.1"/>
                <path d="M16.8 18.2H19.2" stroke="#E0F2FE" stroke-width="1.3"/>
                <path d="M11 19.6L13.2 17.2" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" opacity="0.85"/>
                <path d="M20.6 19.6L22.8 17.2" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" opacity="0.85"/>
              </g>
              <path d="M15.6 23.7Q18.8 24.8 21.4 23.1" stroke="#38BDF8" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 9. Live Data Scanner Face -->
            <g class="bot-face-scan">
              <rect x="9.8" y="18.2" width="16.4" height="2.4" rx="1.2" fill="#0C4A6E"/>
              <rect class="bot-scan-beam" x="15.2" y="17.6" width="5.6" height="3.6" rx="1.8" fill="#22D3EE"/>
              <circle cx="14" cy="23.7" r="0.9" fill="#38BDF8"/>
              <circle cx="18" cy="23.7" r="0.9" fill="#22D3EE"/>
              <circle cx="22" cy="23.7" r="0.9" fill="#38BDF8"/>
            </g>

            <!-- 10. Focused Overdue Alert Face -->
            <g class="bot-face-alert">
              <path d="M10.8 16.5L15.6 18.2" stroke="#FB923C" stroke-width="1.8" stroke-linecap="round"/>
              <path d="M25.2 16.5L20.4 18.2" stroke="#FB923C" stroke-width="1.8" stroke-linecap="round"/>
              <circle cx="13.2" cy="19.6" r="1.7" fill="#F87171"/>
              <circle cx="22.8" cy="19.6" r="1.7" fill="#F87171"/>
              <path d="M15.2 24.1Q18 22.8 20.8 24.1" stroke="#FBBF24" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 11. Dizzy Spiral Face (@ @) -->
            <g class="bot-face-dizzy">
              <g class="bot-dizzy-eye">
                <circle cx="13.2" cy="18.7" r="2.4" stroke="#C084FC" stroke-width="1.4" stroke-dasharray="10 3" fill="none"/>
                <circle cx="13.2" cy="18.7" r="0.9" fill="#E9D5FF"/>
              </g>
              <g class="bot-dizzy-eye">
                <circle cx="22.8" cy="18.7" r="2.4" stroke="#C084FC" stroke-width="1.4" stroke-dasharray="10 3" fill="none"/>
                <circle cx="22.8" cy="18.7" r="0.9" fill="#E9D5FF"/>
              </g>
              <path d="M15.2 23.8Q16.6 22.7 18 23.8T20.8 23.8" stroke="#C084FC" stroke-width="1.5" stroke-linecap="round"/>
            </g>

            <!-- 12. Sleepy Yawn Face -->
            <g class="bot-face-yawn">
              <path d="M10.8 18.8Q13.3 17.6 15.8 18.8" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round"/>
              <path d="M20.2 18.8Q22.7 17.6 25.2 18.8" stroke="#93C5FD" stroke-width="1.8" stroke-linecap="round"/>
              <ellipse cx="18" cy="23.4" rx="2.1" ry="2.5" stroke="#93C5FD" stroke-width="1.5" fill="#061024"/>
            </g>
          </svg>
        </span>
      `;
      launcher.innerHTML = `${LIVING_BOT_SVG}<span>Ask MI AI</span>`;

      const panel = document.createElement("div");
      panel.id = "mi-ai-panel";
      panel.setAttribute("aria-hidden", "true");
      panel.innerHTML = `
        <div class="mi-ai-header">
          <div class="mi-ai-header-left">
            <div class="mi-ai-header-badge">${BOT_SVG}</div>
            <div>
              <div class="mi-ai-header-title">MI Dashboard Assistant</div>
              <div class="mi-ai-header-sub">Grounded in Live MMR Data • EN &amp; ಕನ್ನಡ</div>
            </div>
          </div>
          <button type="button" class="mi-ai-close" id="mi-ai-close" title="Close">✕</button>
        </div>

        <div class="mi-ai-body" id="mi-ai-body">
          <div class="mi-ai-msg-row bot">
            <div class="mi-ai-avatar">${BOT_SVG.replace('class="mi-ai-bot-svg"', 'width="16" height="16"')}</div>
            <div class="mi-ai-bubble">
              Hello <b>Chief Engineer,</b> I am your <b>MI AI Chatbot.</b> Ask any questions <b>(En/Kan)</b>.
            </div>
          </div>
        </div>

        <div class="mi-ai-suggestions" id="mi-ai-suggestions">
          <div class="mi-ai-sug-title">Suggested Questions:</div>
          <div class="mi-ai-sug-list">
            <button type="button" class="mi-ai-sug-chip">List works with Moola Andaju between 500 to 1000 lakhs</button>
            <button type="button" class="mi-ai-sug-chip">Who is the AE with highest BESCOM RR pending?</button>
            <button type="button" class="mi-ai-sug-chip">Who has the highest overdue works?</button>
            <button type="button" class="mi-ai-sug-chip">Top 5 divisions by overdue works</button>
            <button type="button" class="mi-ai-sug-chip">Give me overall South Zone summary</button>
            <button type="button" class="mi-ai-sug-chip">SCP TSP target export</button>
          </div>
        </div>

        <div class="mi-ai-footer-wrap">
          <div id="mi-ai-file-chip-bar" class="mi-ai-file-chip-bar"></div>
          <input type="file" id="mi-ai-file-input" accept=".xls,.xlsx,.doc,.docx" style="display:none;" />
          <form class="mi-ai-input-row" id="mi-ai-form">
            <div class="mi-ai-input-box">
              <input type="text" id="mi-ai-input" placeholder="Ask about Moola Andaju, AE, TA, division, BESCOM..." autocomplete="off" />
              <button type="button" id="mi-ai-plus-btn" title="Upload File or Tools" aria-label="More options"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>
              <div id="mi-ai-plus-menu" class="mi-ai-plus-menu" role="menu">
                <button type="button" class="mi-ai-plus-item" id="mi-ai-opt-analysis" role="menuitem">
                  <span class="mi-ai-plus-icon" style="background:#DBEAFE;color:#1D4ED8;">📊</span>
                  <span>
                    <div class="mi-ai-plus-item-title">Data Analysis</div>
                    <div class="mi-ai-plus-item-sub">Upload .xls, .xlsx, .doc, .docx</div>
                  </span>
                </button>
                <button type="button" class="mi-ai-plus-item" id="mi-ai-opt-nudi" role="menuitem">
                  <span class="mi-ai-plus-icon" style="background:#DCFCE7;color:#15803D;">🔤</span>
                  <span>
                    <div class="mi-ai-plus-item-title">Nudi Converter</div>
                    <div class="mi-ai-plus-item-sub">Unicode Converter (Opens site ↗)</div>
                  </span>
                </button>
              </div>
            </div>
            <button type="submit" id="mi-ai-send" title="Send">${SEND_SVG}</button>
          </form>
          <div class="mi-ai-footnote">
            <span>Minor Irrigation • South Zone</span>
            <span>MI DASHBOARD AI</span>
          </div>
        </div>
      `;

      document.body.appendChild(launcher);
      document.body.appendChild(panel);

      const bodyEl = document.getElementById("mi-ai-body");
      const inputEl = document.getElementById("mi-ai-input");
      const sugEl = document.getElementById("mi-ai-suggestions");

      function togglePanel(forceOpen) {
        const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : !panel.classList.contains("open");
        if (!shouldOpen && panel.contains(document.activeElement) && typeof document.activeElement.blur === "function") {
          document.activeElement.blur();
        }
        panel.classList.toggle("open", shouldOpen);
        panel.setAttribute("aria-hidden", shouldOpen ? "false" : "true");
        if (shouldOpen) setTimeout(() => inputEl?.focus(), 160);
      }

      function appendMessage(role, html) {
        const row = document.createElement("div");
        row.className = `mi-ai-msg-row ${role}`;
        if (role === "bot") {
          row.innerHTML = `
            <div class="mi-ai-avatar">${BOT_SVG.replace('class="mi-ai-bot-svg"', 'width="16" height="16"')}</div>
            <div class="mi-ai-bubble">${html}</div>
          `;
        } else {
          row.innerHTML = `<div class="mi-ai-bubble">${esc(html)}</div>`;
        }
        bodyEl.appendChild(row);
        bodyEl.scrollTop = bodyEl.scrollHeight;
      }

      // Session-only uploaded file store (auto-clears on page reload)
      let uploadedDocState = null;
      const plusBtnEl = document.getElementById("mi-ai-plus-btn");
      const plusMenuEl = document.getElementById("mi-ai-plus-menu");
      const fileInputEl = document.getElementById("mi-ai-file-input");
      const fileChipBarEl = document.getElementById("mi-ai-file-chip-bar");

      function closePlusMenu() {
        plusBtnEl?.classList.remove("open");
        plusMenuEl?.classList.remove("open");
      }

      function renderUploadedFileChip() {
        if (!fileChipBarEl) return;
        if (!uploadedDocState) {
          fileChipBarEl.style.display = "none";
          fileChipBarEl.innerHTML = "";
          if (inputEl) inputEl.placeholder = "Ask about Moola Andaju, AE, TA, division, BESCOM...";
          return;
        }
        const icon = uploadedDocState.kind === "excel" ? "📊" : "📄";
        fileChipBarEl.style.display = "flex";
        fileChipBarEl.innerHTML = `
          <span class="mi-ai-file-chip-info" title="${esc(uploadedDocState.fileName)}">
            <span>${icon}</span>
            <span><b>${esc(uploadedDocState.fileName)}</b> • ${esc(uploadedDocState.shortMeta)}</span>
          </span>
          <button type="button" class="mi-ai-file-clear-btn" id="mi-ai-clear-file-btn" title="Remove file and return to MMR mode">✕ Remove</button>
        `;
        if (inputEl) inputEl.placeholder = `Ask anything about ${uploadedDocState.fileName}...`;
        document.getElementById("mi-ai-clear-file-btn")?.addEventListener("click", () => {
          uploadedDocState = null;
          renderUploadedFileChip();
          appendMessage("bot", `Removed uploaded file. Back to live <b>MMR South Zone</b> data mode.`);
        });
      }

      function parseNumericCell(val) {
        const s = String(val ?? "").replace(/[₹,\s]/g, "").trim();
        if (!s || !/^-?\d+(?:\.\d+)?$/.test(s)) return NaN;
        const n = parseFloat(s);
        return isFinite(n) ? n : NaN;
      }

      function parseUploadedExcel(arrayBuf, fileName) {
        if (typeof XLSX === "undefined") throw new Error("Excel parser is still loading. Please try again.");
        const wb = XLSX.read(arrayBuf, { type: "array", cellDates: true });
        const sheets = [];
        let grandRows = 0;

        wb.SheetNames.forEach((sName) => {
          const ws = wb.Sheets[sName];
          const rawAoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
          const nonEmpty = rawAoa
            .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? "").replace(/\s+/g, " ").trim()) : []))
            .filter((r) => r.some((c) => c !== ""));

          if (!nonEmpty.length) return;

          // Detect best header row within first 10 non-empty rows
          let headerIdx = 0;
          let bestScore = -1;
          for (let i = 0; i < Math.min(10, nonEmpty.length); i++) {
            const row = nonEmpty[i];
            const filled = row.filter((c) => c !== "");
            const textCells = filled.filter((c) => isNaN(parseNumericCell(c)));
            const score = filled.length * 2 + textCells.length;
            if (filled.length >= 2 && score > bestScore) {
              bestScore = score;
              headerIdx = i;
            }
          }

          const preHeaderNotes = nonEmpty
            .slice(0, headerIdx)
            .map((r) => r.filter(Boolean).join(" | "))
            .filter(Boolean);

          const rawHdrs = nonEmpty[headerIdx];
          const maxCols = Math.max(rawHdrs.length, ...nonEmpty.slice(headerIdx + 1, headerIdx + 40).map((r) => r.length));
          const headers = [];
          for (let c = 0; c < maxCols; c++) {
            headers.push(rawHdrs[c] || `Col_${c + 1}`);
          }

          const dataRows = nonEmpty.slice(headerIdx + 1).map((r) => {
            const padded = [];
            for (let c = 0; c < maxCols; c++) padded.push(r[c] ?? "");
            return padded;
          });
          grandRows += dataRows.length;

          // Pre-compute exact numeric & categorical stats per column
          const colStats = headers.map((hdr, cIdx) => {
            let nonBlank = 0;
            let numCount = 0, sum = 0, min = Infinity, max = -Infinity;
            const freq = new Map();

            dataRows.forEach((r) => {
              const v = r[cIdx];
              if (!v) return;
              nonBlank++;
              const num = parseNumericCell(v);
              if (!isNaN(num)) {
                numCount++;
                sum += num;
                if (num < min) min = num;
                if (num > max) max = num;
              }
              freq.set(v, (freq.get(v) || 0) + 1);
            });

            const isNumeric = nonBlank > 0 && (numCount / nonBlank) >= 0.6;
            if (isNumeric) {
              return {
                header: hdr,
                colIdx: cIdx,
                type: "numeric",
                count: numCount,
                sum: Number(sum.toFixed(2)),
                avg: Number((sum / numCount).toFixed(2)),
                min: Number(min.toFixed(2)),
                max: Number(max.toFixed(2))
              };
            }
            const topVals = Array.from(freq.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 12)
              .map(([k, cnt]) => `${k} (${cnt})`);
            return {
              header: hdr,
              colIdx: cIdx,
              type: "text",
              nonBlank,
              uniqueCount: freq.size,
              topVals
            };
          });

          sheets.push({
            name: sName,
            preHeaderNotes,
            headers,
            totalRows: dataRows.length,
            dataRows,
            colStats
          });
        });

        let miProgressData = null;
        if (window.miUploadProgressEngine && typeof window.miUploadProgressEngine.parseWorkbook === "function") {
          try {
            miProgressData = window.miUploadProgressEngine.parseWorkbook(wb, fileName);
          } catch (e) {
            console.warn("Uploaded MI Progress Report check skipped:", e);
          }
        }
        return {
          kind: "excel",
          fileName,
          sheets,
          totalRows: grandRows,
          miProgressData,
          shortMeta: miProgressData
            ? `${miProgressData.sheetsParsed.length} HOA sheets, ${miProgressData.collapsedRows.length.toLocaleString("en-IN")} works`
            : `${sheets.length} sheet${sheets.length === 1 ? "" : "s"}, ${grandRows.toLocaleString("en-IN")} rows`
        };
      }

      function extractLegacyDocText(arrayBuf) {
        const bytes = new Uint8Array(arrayBuf);
        const headAscii = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 300)).trim();

        // Case A: RTF saved with .doc extension
        if (headAscii.startsWith("{\\rtf")) {
          const full = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
          return full
            .replace(/\\par[d]?/g, "\n")
            .replace(/\\tab/g, " | ")
            .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/\\[a-z]+-?\d* ?/gi, "")
            .replace(/[{}]/g, "")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
        }

        // Case B: HTML/XML saved with .doc extension
        if (/^(?:<!doctype|<html|<meta|<\?xml)/i.test(headAscii)) {
          const full = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
          const doc = new DOMParser().parseFromString(full, "text/html");
          doc.querySelectorAll("script,style").forEach((el) => el.remove());
          return (doc.body?.innerText || doc.body?.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
        }

        // Case C: Binary OLE2 .doc — extract readable UTF-16LE (supports Kannada + English) & ASCII text runs
        const chunks = [];
        const isGoodCode = (c) =>
          (c >= 32 && c <= 126) || c === 9 || c === 10 || c === 13 || (c >= 0x0C80 && c <= 0x0CFF);
        let cur = "";
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          const code = bytes[i] | (bytes[i + 1] << 8);
          if (isGoodCode(code)) {
            cur += String.fromCharCode(code);
          } else {
            if (cur.trim().length >= 8) chunks.push(cur.trim());
            cur = "";
          }
        }
        if (cur.trim().length >= 8) chunks.push(cur.trim());

        const noiseRe = /^(?:Root Entry|WordDocument|1Table|0Table|SummaryInformation|DocumentSummaryInformation|CompObj|Microsoft|Times New Roman|Calibri|Cambria|Normal|Heading|Default Paragraph|Hyperlink|bjbj|MSO)/i;
        let cleaned = chunks
          .filter((t) => !noiseRe.test(t) && /[a-zA-Z\u0C80-\u0CFF]{3,}/.test(t))
          .join("\n");

        if (cleaned.length < 40) {
          // Fallback to 1-byte ASCII scan
          let asc = "";
          const ascChunks = [];
          for (let i = 0; i < bytes.length; i++) {
            const b = bytes[i];
            if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) asc += String.fromCharCode(b);
            else {
              if (asc.trim().length >= 12) ascChunks.push(asc.trim());
              asc = "";
            }
          }
          cleaned = ascChunks.filter((t) => !noiseRe.test(t) && /[a-zA-Z]{4,}/.test(t)).join("\n");
        }
        return cleaned.replace(/\n{3,}/g, "\n\n").trim();
      }

      async function parseUploadedWord(arrayBuf, fileName, ext) {
        let fullText = "";
        let tableCount = 0;
        let isLegacyDoc = ext === "doc";

        if (ext === "docx") {
          if (typeof mammoth === "undefined") throw new Error("Word (.docx) reader failed to load. Please refresh and try again.");
          const htmlRes = await mammoth.convertToHtml({ arrayBuffer: arrayBuf });
          const doc = new DOMParser().parseFromString(htmlRes.value || "", "text/html");
          const lines = [];
          doc.body.childNodes.forEach((node) => {
            if (node.nodeName === "TABLE") {
              tableCount++;
              lines.push(`\n[TABLE ${tableCount}]`);
              node.querySelectorAll("tr").forEach((tr) => {
                const cells = Array.from(tr.querySelectorAll("th,td")).map((td) => td.textContent.replace(/\s+/g, " ").trim());
                if (cells.some(Boolean)) lines.push(cells.join(" | "));
              });
              lines.push(`[/TABLE ${tableCount}]\n`);
            } else {
              const txt = (node.textContent || "").replace(/\s+/g, " ").trim();
              if (txt) lines.push(txt);
            }
          });
          fullText = lines.join("\n").trim();
          if (!fullText) {
            const rawRes = await mammoth.extractRawText({ arrayBuffer: arrayBuf });
            fullText = String(rawRes.value || "").trim();
          }
        } else {
          fullText = extractLegacyDocText(arrayBuf);
        }

        const paragraphs = fullText.split(/\n+/).map((s) => s.trim()).filter(Boolean);
        const wordCount = fullText ? fullText.split(/\s+/).length : 0;

        return {
          kind: "word",
          isLegacyDoc,
          fileName,
          fullText,
          paragraphs,
          wordCount,
          tableCount,
          shortMeta: `${wordCount.toLocaleString("en-IN")} words${tableCount ? `, ${tableCount} table${tableCount === 1 ? "" : "s"}` : ""}`
        };
      }

      function buildUploadedFileContext(rawQuery, docState) {
        const qTokens = String(rawQuery || "")
          .toLowerCase()
          .split(/[\s,.;:!?()/\-]+/)
          .filter((t) => t.length >= 2 && !["the","and","for","with","from","what","which","show","give","tell","how","many","much","are","was","were","this","that","about","all","can","you","please","pls","total","sum","count","list","find","file","data","sheet","excel","word","doc"].includes(t));

        const sections = [
          `UPLOADED FILE FOR DATA ANALYSIS (SESSION-ONLY — PRIORITIZE THIS DATA):`,
          `FILE NAME: ${docState.fileName} | TYPE: ${docState.kind.toUpperCase()} | SUMMARY: ${docState.shortMeta}`
        ];

        if (docState.kind === "excel") {
          const MAX_CHAR_BUDGET = 42000;
          let usedChars = 0;
          if (docState.miProgressData && window.miUploadProgressEngine?.buildSummaryContext) {
            const miSum = window.miUploadProgressEngine.buildSummaryContext(docState.miProgressData);
            if (miSum) {
              sections.push(miSum);
              usedChars += miSum.length;
            }
          }

          docState.sheets.forEach((sh) => {
            const statLines = sh.colStats.map((st) => {
              if (st.type === "numeric") {
                return `  - ${st.header} [Numeric]: Count=${st.count}, Sum=${st.sum}, Avg=${st.avg}, Min=${st.min}, Max=${st.max}`;
              }
              return `  - ${st.header} [Text]: NonEmpty=${st.nonBlank}, Unique=${st.uniqueCount}${st.topVals.length ? ` | Top: ${st.topVals.join(", ")}` : ""}`;
            });

            sections.push(
              `\nSHEET: "${sh.name}" (${sh.totalRows} data rows, ${sh.headers.length} columns)`,
              sh.preHeaderNotes.length ? `SHEET TITLE/NOTES: ${sh.preHeaderNotes.join(" // ")}` : "",
              `COLUMNS: ${sh.headers.join(" | ")}`,
              `EXACT JS-COMPUTED COLUMN STATS:\n${statLines.join("\n")}`
            );

            // If user query has specific keywords, compute exact matched-row totals + include matching rows
            if (qTokens.length && sh.dataRows.length) {
              const matched = [];
              sh.dataRows.forEach((r, idx) => {
                const rowStr = r.join(" ").toLowerCase();
                let score = 0;
                qTokens.forEach((t) => { if (rowStr.includes(t)) score++; });
                if (score > 0) matched.push({ idx, r, score });
              });

              if (matched.length > 0 && matched.length < sh.dataRows.length) {
                matched.sort((a, b) => b.score - a.score || a.idx - b.idx);
                const topScore = matched[0].score;
                const strictMatches = topScore > 1 ? matched.filter((m) => m.score === topScore) : matched;
                const evalSet = strictMatches.length ? strictMatches : matched;

                const subTotals = sh.colStats
                  .filter((st) => st.type === "numeric")
                  .map((st) => {
                    let s = 0, c = 0;
                    evalSet.forEach((m) => {
                      const n = parseNumericCell(m.r[st.colIdx]);
                      if (!isNaN(n)) { s += n; c++; }
                    });
                    return c ? `${st.header}: Sum=${Number(s.toFixed(2))} (Avg=${Number((s / c).toFixed(2))})` : null;
                  })
                  .filter(Boolean);

                const matchLines = evalSet.slice(0, 80).map((m) => `R${m.idx + 1}: ${m.r.join(" | ")}`);
                const matchBlock = `\nQUERY-MATCHED ROWS IN "${sh.name}" (${evalSet.length} matching rows):\n${subTotals.length ? `MATCHED SUBSET NUMERIC TOTALS: ${subTotals.join(" | ")}\n` : ""}${matchLines.join("\n")}`;
                sections.push(matchBlock);
                usedChars += matchBlock.length;
              }
            }
          });

          // Include raw rows from sheets up to remaining character budget
          docState.sheets.forEach((sh) => {
            if (usedChars >= MAX_CHAR_BUDGET || !sh.dataRows.length) return;
            const lines = [];
            for (let i = 0; i < sh.dataRows.length; i++) {
              const line = `R${i + 1}: ${sh.dataRows[i].join(" | ")}`;
              if (usedChars + line.length + 2 > MAX_CHAR_BUDGET) break;
              lines.push(line);
              usedChars += line.length + 1;
            }
            if (lines.length) {
              sections.push(`\nRAW DATA FROM "${sh.name}" (Showing ${lines.length} of ${sh.totalRows} rows | Columns: ${sh.headers.join(" | ")}):\n${lines.join("\n")}`);
            }
          });
        } else {
          // Word (.docx / .doc)
          const MAX_DOC_CHARS = 42000;
          if (docState.isLegacyDoc) {
            sections.push(`NOTE: This was a legacy binary .doc file; text was extracted best-effort in browser.`);
          }
          if (docState.fullText.length <= MAX_DOC_CHARS) {
            sections.push(`\nFULL DOCUMENT CONTENT:\n${docState.fullText || "(No readable text extracted)"}`);
          } else {
            const intro = docState.fullText.slice(0, 12000);
            const scoredParas = docState.paragraphs
              .map((p, idx) => {
                const low = p.toLowerCase();
                let sc = 0;
                qTokens.forEach((t) => { if (low.includes(t)) sc++; });
                return { idx, p, sc };
              })
              .filter((x) => x.sc > 0)
              .sort((a, b) => b.sc - a.sc || a.idx - b.idx);

            let extra = "";
            for (const item of scoredParas) {
              if (extra.length + item.p.length > 26000) break;
              extra += `[P${item.idx + 1}] ${item.p}\n`;
            }
            sections.push(
              `\nDOCUMENT OPENING:\n${intro}`,
              extra ? `\nMOST RELEVANT MATCHING SECTIONS:\n${extra}` : `\nDOCUMENT CONTINUATION:\n${docState.fullText.slice(12000, 38000)}`
            );
          }
        }

        return sections.filter(Boolean).join("\n");
      }

      async function handleUploadedFileSelect(file) {
        if (!file) return;
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        if (!["xls", "xlsx", "doc", "docx"].includes(ext)) {
          appendMessage("bot", `Please upload a valid <b>.xls</b>, <b>.xlsx</b>, <b>.doc</b>, or <b>.docx</b> file.`);
          return;
        }
        if (sugEl) sugEl.style.display = "none";
        appendMessage("user", `Uploaded file for Data Analysis: ${file.name}`);

        const loadingRow = document.createElement("div");
        loadingRow.className = "mi-ai-msg-row bot";
        loadingRow.innerHTML = `
          <div class="mi-ai-avatar">${BOT_SVG.replace('class="mi-ai-bot-svg"', 'width="16" height="16"')}</div>
          <div class="mi-ai-bubble" style="color:#64748B;">Reading <b>${esc(file.name)}</b>...</div>
        `;
        bodyEl.appendChild(loadingRow);
        bodyEl.scrollTop = bodyEl.scrollHeight;

        try {
          const buf = await file.arrayBuffer();
          if (ext === "xls" || ext === "xlsx") {
            const ensureUploadPrEngineLoaded = () => {
              if (window.miUploadProgressEngine) return Promise.resolve(window.miUploadProgressEngine);
              if (window.__miUploadPrLoadPromise) return window.__miUploadPrLoadPromise;
              window.__miUploadPrLoadPromise = new Promise((resolve) => {
                const s = document.createElement("script");
                s.src = "assets/app-ai-upload-pr.js?v=20261221p";
                s.async = true;
                s.onload = () => resolve(window.miUploadProgressEngine || null);
                s.onerror = () => { window.__miUploadPrLoadPromise = null; resolve(null); };
                document.head.appendChild(s);
              });
              return window.__miUploadPrLoadPromise;
            };
            await Promise.all([ensureXlsxLoaded(), ensureUploadPrEngineLoaded()]);
          }
          const parsed = (ext === "xls" || ext === "xlsx")
            ? parseUploadedExcel(buf, file.name)
            : await parseUploadedWord(buf, file.name, ext);

          uploadedDocState = parsed;
          renderUploadedFileChip();
          loadingRow.remove();

          if (parsed.kind === "excel") {
            if (parsed.miProgressData) {
              const mp = parsed.miProgressData;
              const fyLabel = mp.detectedFy && mp.detectedFy !== "Progress" ? `${mp.detectedFy} Progress Report` : "2026-27 Progress Report";
              const grantNote = mp.hasGrantSheet && mp.grantSources?.length
                ? ` I also picked up the allocated grants from <b>${esc(mp.grantSources.join(", "))}</b>.`
                : "";
              const grantInfoLine = mp.hasGrantSheet && mp.grantSources?.length
                ? `<br><b>Grants Loaded From:</b> ${esc(mp.grantSources.join(", "))}`
                : "";
              appendMessage("bot", `
                <div>This file looks similar to the <b>${esc(fyLabel)}</b> format — I detected <b>${mp.sheetsParsed.length}</b> scheme sheets covering <b>${mp.collapsedRows.length.toLocaleString("en-IN")}</b> works across <b>${mp.divisions.length}</b> divisions.${grantNote}</div>
                <div class="mi-ai-card info">
                  <b>File:</b> ${esc(parsed.fileName)}<br>
                  <b>HOA Sheets Parsed:</b> ${mp.sheetsParsed.length} &nbsp;|&nbsp; <b>Total Works:</b> ${mp.collapsedRows.length.toLocaleString("en-IN")}<br>
                  <b>Divisions:</b> ${mp.divisions.length} &nbsp;|&nbsp; <b>H.O.A.s:</b> ${mp.hoas.length}${grantInfoLine}
                </div>
                <div style="font-size:0.76rem;color:#475569;margin-top:6px;">What would you like to do with this dataset?</div>
                <div class="mi-ai-action-row">
                  <button type="button" class="mi-ai-action-btn" data-ask-query="Create an abstract similar to 2026-27 progress report from the uploaded dataset">Create Progress Report Abstract</button>
                  <button type="button" class="mi-ai-action-btn xlsx-btn" data-focus-upload-qa="1">Ask Questions from Uploaded File</button>
                </div>
              `);
            } else {
              const sheetBullets = parsed.sheets.slice(0, 6).map((sh) => {
                const numCols = sh.colStats.filter((c) => c.type === "numeric").length;
                return `• <b>${esc(sh.name)}</b>: ${sh.totalRows.toLocaleString("en-IN")} rows, ${sh.headers.length} columns (${numCols} numeric)`;
              }).join("<br>");
              appendMessage("bot", `
                <div><b>Ready to analyze:</b> ${esc(parsed.fileName)}</div>
                <div style="font-size:0.78rem;color:#334155;margin-top:5px;">${sheetBullets || "Empty workbook"}</div>
                <div style="font-size:0.76rem;color:#475569;margin-top:6px;">Ask any question — totals, averages, comparisons, filtering, trends, or summaries. (Clears automatically when page reloads.)</div>
              `);
            }
          } else {
            const legacyWarn = parsed.isLegacyDoc && parsed.wordCount < 25
              ? `<div style="font-size:0.74rem;color:#B45309;margin-top:5px;">Note: Legacy binary <b>.doc</b> files can have limited browser text extraction. For 100% accuracy, save as <b>.docx</b> and re-upload.</div>`
              : "";
            appendMessage("bot", `
              <div><b>Ready to analyze:</b> ${esc(parsed.fileName)}</div>
              <div style="font-size:0.78rem;color:#334155;margin-top:4px;">Extracted <b>${parsed.wordCount.toLocaleString("en-IN")} words</b>${parsed.tableCount ? ` and <b>${parsed.tableCount} table(s)</b>` : ""}.</div>
              ${legacyWarn}
              <div style="font-size:0.76rem;color:#475569;margin-top:6px;">Ask me to summarize, extract key points, check numbers, or answer any question from this document.</div>
            `);
          }
          inputEl?.focus();
        } catch (err) {
          loadingRow.remove();
          appendMessage("bot", `Could not read <b>${esc(file.name)}</b>: ${esc(err?.message || "Unsupported or corrupted file")}.`);
        }
      }

      plusBtnEl?.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = plusMenuEl?.classList.toggle("open");
        plusBtnEl.classList.toggle("open", Boolean(isOpen));
      });

      document.getElementById("mi-ai-opt-analysis")?.addEventListener("click", () => {
        closePlusMenu();
        if (fileInputEl) {
          fileInputEl.value = "";
          fileInputEl.click();
        }
      });

      document.getElementById("mi-ai-opt-nudi")?.addEventListener("click", () => {
        closePlusMenu();
        window.open("https://nudi-to-unicode-converter.onrender.com", "_blank", "noopener,noreferrer");
      });

      fileInputEl?.addEventListener("change", (e) => {
        const f = e.target.files?.[0];
        if (f) handleUploadedFileSelect(f);
      });

      document.addEventListener("click", (e) => {
        if (!e.target.closest(".mi-ai-input-box")) closePlusMenu();
      });
      function fixStrayDevanagariInKannada(text) {
        return String(text || "").split("\n").map((line) => {
          if (!/[\u0C80-\u0CFF]/.test(line) || !/[\u0900-\u097F]/.test(line)) return line;
          return line.replace(/[\u0900-\u097F]/g, (ch) => {
            const cp = ch.charCodeAt(0);
            const isMappable =
              (cp >= 0x0902 && cp <= 0x0903) ||
              (cp >= 0x0905 && cp <= 0x090C) ||
              (cp >= 0x090E && cp <= 0x0910) ||
              (cp >= 0x0912 && cp <= 0x0928) ||
              (cp >= 0x092A && cp <= 0x0933) ||
              (cp >= 0x0935 && cp <= 0x0939) ||
              (cp >= 0x093E && cp <= 0x0944) ||
              (cp >= 0x0946 && cp <= 0x0948) ||
              (cp >= 0x094A && cp <= 0x094D) ||
              (cp >= 0x0966 && cp <= 0x096F);
            return isMappable ? String.fromCharCode(cp + 0x0380) : ch;
          });
        }).join("\n");
      }
      // =========================================================================
      // UNIVERSAL AI QUERY PLANNER (GEMINI FLASH-LITE -> JSON PLAN -> EXACT JS MATH)
      // =========================================================================
      function buildAiPlannerCatalog(ds) {
        const uniq = (arr, limit = 40) =>
          Array.from(new Set((arr || []).filter((v) => v && v !== "-" && v !== UNSPECIFIED_LABEL && v !== UNASSIGNED_LABEL)))
            .sort((a, b) => String(a).localeCompare(String(b)))
            .slice(0, limit);
        return {
          divisions: (ds.divisions || []).map((d) => `${d.raw} (${d.enName || d.raw})`),
          hoas: (ds.hoas || []).map((h) => h.raw),
          districts: (ds.districts || []).map((d) => `${d.raw} (${d.enName || d.raw})`),
          taluks: (ds.taluks || []).map((d) => `${d.raw} (${d.enName || d.raw})`),
          constituencies: (ds.constituencies || []).map((d) => `${d.raw} (${d.enName || d.raw})`),
          statuses: uniq((ds.rows || []).map((r) => r._statusUp), 25),
          fys: uniq((ds.rows || []).map((r) => r.go_fy), 20),
          officePending: uniq((ds.rows || []).map((r) => r.office_pending), 20)
        };
      }

      const _miPlanCache = new Map();
      let _miLastPlan = null; // lets follow-ups like "same for Kolar" keep the earlier filters

      function compactAiPlan(plan) {
        if (!plan) return null;
        const keys = ["scope", "filters", "groupBy", "metrics", "sortBy", "sortDir", "limit", "outputType", "dabsGroupBy", "keepColumns", "hideColumns"];
        return Object.fromEntries(keys.map((k) => [k, plan[k]]));
      }
      let _miPlanWarmAt = 0;

      function warmAiPlannerBackend() {
        const now = Date.now();
        if (now - _miPlanWarmAt < 90000) return;
        _miPlanWarmAt = now;
        fetch("/api/plan", { method: "OPTIONS" }).catch(() => {});
      }
      document.addEventListener("click", (e) => {
        if (e.target.closest("#mi-ai-launcher")) warmAiPlannerBackend();
      }, { passive: true });

      async function fetchAiQueryPlan(question, recentHistory, ds) {
        const prevTurn = (recentHistory || []).slice(-1).map((m) => m.text).join("");
        const previousPlan = compactAiPlan(_miLastPlan);
        const cacheKey = `${String(question || "").trim().toLowerCase()}|${prevTurn}|${JSON.stringify(previousPlan)}`;
        const cached = _miPlanCache.get(cacheKey);
        if (cached && (Date.now() - cached.ts) < 120000) {
          return cached.res;
        }

        const compactHistory = (recentHistory || []).slice(-6).map((m) => ({
          role: m.role,
          text: String(m.text || "").slice(0, 320)
        }));
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 40000);
        try {
          const resp = await fetch("/api/plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question,
              history: compactHistory,
              previousPlan,
              catalog: buildAiPlannerCatalog(ds)
            }),
            signal: ctrl.signal
          });
          const data = await resp.json().catch(() => null);
          if (resp.ok && data && data.ok && data.plan) {
            const out = { plan: data.plan, model: data.model || "flash", error: "" };
            _miPlanCache.set(cacheKey, { ts: Date.now(), res: out });
            if (_miPlanCache.size > 25) _miPlanCache.delete(_miPlanCache.keys().next().value);
            return out;
          }
          return { plan: null, error: data?.error || `HTTP ${resp.status}` };
        } catch (err) {
          return { plan: null, error: err?.name === "AbortError" ? "Planner timeout" : (err?.message || "Network error") };
        } finally {
          clearTimeout(timer);
        }
      }

      function executeAiQueryPlan(plan, ds, rawQuery = "") {
        if (!plan || !plan.usePlanner) return null;

        const NUM_FIELDS = new Set([
          "est_cost", "contract_amt", "revised_est", "exp_mar26", "exp_2627",
          "total_exp", "pending_bill", "bal_to_complete", "od_days",
          "is_overdue", "is_status_ets", "is_rrr"
        ]);

        const getFieldVal = (r, field) => {
          switch (field) {
            case "est_cost": return r._hasCost ? r._costNum : (parseFloat(r.est_cost) || 0);
            case "contract_amt": return Number(r.contract_amt) || 0;
            case "revised_est": return Number(r.revised_est) || 0;
            case "exp_mar26": return Number(r.exp_mar26) || 0;
            case "exp_2627": return Number(r.exp_2627) || 0;
            case "total_exp": return Number(r.total_exp) || 0;
            case "pending_bill": return Number(r.pending_bill) || 0;
            case "bal_to_complete": return Number(r.bal_to_complete) || 0;
            case "od_days": return Number(r._odDays) >= 0 ? Number(r._odDays) : 0;
            case "is_overdue": return r.is_overdue ? 1 : 0;
            case "is_status_ets": return r.is_status_ets ? 1 : 0;
            case "is_rrr": return r.is_rrr ? 1 : 0;
            case "work_type": return r.is_new_work ? "F" : "S";
            case "status_raw": return r._statusUp || String(r.status_raw || "").toUpperCase().trim();
            case "wo_fy": return r._woFy || r.wo_fy || "";
            case "go_fy": return r.go_fy || r.approved_year || "";
            default: return String(r[field] ?? "");
          }
        };

        const normCmp = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
     const FUZZY_NAME_FIELDS = new Set([
       "so_name", "aee_name", "ee_name", "ta_name", "as_name",
       "div_ae_name", "se_name", "se_ae_name", "se_ta_name", "ce_ae_name", "ce_ta_name", "office_pending",
       "contractor_name", "division_name", "subdivision_name", "district_name", "taluk_name", "constituency_name"
     ]);
     const fuzzyNameMatches = (cFold, tFold) => {
       if (!cFold || !tFold) return false;
       const cNoSp = cFold.replace(/\s+/g, "");
       const tNoSp = tFold.replace(/\s+/g, "");
       if (tNoSp.length >= 4 && cNoSp.includes(tNoSp)) return true;

       const cToks = cFold.split(" ").filter((t) => t.length >= 2);
       const tToks = tFold.split(" ").filter((t) => t.length >= 2);
       if (!cToks.length || !tToks.length) return false;

       if (tNoSp.length >= 5) {
         const maxDist = tNoSp.length >= 8 ? 2 : 1;
         for (let i = 0; i < cToks.length; i++) {
           if (cToks[i].length >= 5 && editDistance(cToks[i], tNoSp) <= maxDist) return true;
           if (i + 1 < cToks.length) {
             const joined = cToks[i] + cToks[i + 1];
             if (joined.length >= 5 && editDistance(joined, tNoSp) <= maxDist) return true;
           }
         }
       }

       const meaningfulT = tToks.filter((t) => t.length >= 3);
       if (meaningfulT.length) {
         return meaningfulT.every((qt) =>
           cToks.some((ct) =>
             ct === qt ||
             (qt.length >= 4 && (ct.startsWith(qt) || qt.startsWith(ct))) ||
             (qt.length >= 5 && ct.length >= 5 && editDistance(ct, qt) <= 1)
           )
         );
       }
       return false;
     };
     const textMatches = (cellRaw, targetRaw, mode, field = "") => {
       const tClean = String(targetRaw || "").replace(/\s*\([^)]*\)\s*$/, "").trim() || String(targetRaw || "");
       const cNorm = normCmp(cellRaw);
       const tNorm = normCmp(tClean);
       if (!tNorm) return true;
       const cEn = normCmp(kannadaToEnglish(cellRaw));
       const tEn = normCmp(kannadaToEnglish(tClean));
       const cFold = phoneticFold(cellRaw);
       const tFold = phoneticFold(tClean);
       if (mode === "contains") {
         if (cNorm.includes(tNorm) || (cEn && tEn && cEn.includes(tEn)) || (cFold && tFold && cFold.includes(tFold))) return true;
         return FUZZY_NAME_FIELDS.has(field) && fuzzyNameMatches(cFold, tFold);
       }
       if (cNorm === tNorm || (cEn && tEn && cEn === tEn) || (cFold && tFold && cFold === tFold)) return true;
       return FUZZY_NAME_FIELDS.has(field) && fuzzyNameMatches(cFold, tFold);
     };

        // Safety Guard: Prevent "Total Works" from silently equaling "Overdue Works"
        let effectiveScope = plan.scope || "default17";
        let filters = Array.isArray(plan.filters) ? [...plan.filters] : [];
        const planMetricsArr = Array.isArray(plan.metrics) ? plan.metrics : [];
        const hasOdFilter = filters.some((f) => f?.field === "is_overdue" && f?.op === "eq" && (f?.values || []).map(String).includes("1"));
        const hasEtsFilter = filters.some((f) => f?.field === "is_status_ets" && f?.op === "eq" && (f?.values || []).map(String).includes("1"));
        const hasChronicDays = filters.some((f) => f?.field === "od_days");
        const qText = String(rawQuery || "");
        const explicitlyWantsTotalAndStatus =
          /\b(total\s*(?:no\.?\s*of\s*)?works|all\s*works|vs\.?|versus|percentage|pct|%|ratio|share|out\s+of)\b|ಒಟ್ಟು\s*ಕಾಮಗಾರಿ/i.test(qText);
        const explicitlyWantsOnlyOd = /\b(only\s+overdue|overdue\s+only|overdue\s+works\s+only)\b/i.test(qText);

        if (
          plan.groupBy && plan.groupBy !== "none" &&
          !hasChronicDays && !explicitlyWantsOnlyOd &&
          explicitlyWantsTotalAndStatus &&
          (effectiveScope === "overdue" || hasOdFilter) &&
          planMetricsArr.includes("total_works") && planMetricsArr.includes("overdue_works")
        ) {
          effectiveScope = "all";
          filters = filters.filter((f) => !(f?.field === "is_overdue" && f?.op === "eq" && (f?.values || []).map(String).includes("1")));
        }
        if (
          plan.groupBy && plan.groupBy !== "none" &&
          explicitlyWantsTotalAndStatus &&
          (effectiveScope === "ets" || hasEtsFilter) &&
          planMetricsArr.includes("total_works") && planMetricsArr.includes("ets_works")
        ) {
          effectiveScope = "all";
          filters = filters.filter((f) => !(f?.field === "is_status_ets" && f?.op === "eq" && (f?.values || []).map(String).includes("1")));
        }

        const explicitlyWantsDefault17 = /\b(default\s*17|only\s*17|17\s*h\.?o\.?a)\b/i.test(qText);
        const NEW_OFFICE_FIELDS = new Set(["div_ae_name", "se_name", "se_ae_name", "se_ta_name", "ce_ae_name", "ce_ta_name", "office_pending"]);
        const filtersNonDefaultOrOffice = filters.some((f) =>
          f?.field === "hoa" || NEW_OFFICE_FIELDS.has(f?.field)
        );
        const mentionsNonDefaultHoa = /\b(sdmf|atal\s*bhujal|kharland|flood\s*control|other\s*dept|bairappa|bhayappa|magadi|hosakote|bmcic|greater\s*bengaluru)\b|ಅಟಲ್|ಖಾರ್ಲ್ಯಾಂಡ್|ಪ್ರಾಧಿಕಾರ|ಭೈಯಪ್ಪ|ಬೈಯಪ್ಪ/i.test(qText);
        if (effectiveScope === "default17" && !explicitlyWantsDefault17 && (filtersNonDefaultOrOffice || mentionsNonDefaultHoa)) {
          effectiveScope = "all";
        }

        const isOverdueOnlyPool = effectiveScope === "overdue" || filters.some((f) => f?.field === "is_overdue" && f?.op === "eq" && (f?.values || []).map(String).includes("1"));
        const isEtsOnlyPool = effectiveScope === "ets" || filters.some((f) => f?.field === "is_status_ets" && f?.op === "eq" && (f?.values || []).map(String).includes("1"));

        // 1. Pick base pool from scope
        let pool = ds.rows || [];
        if (effectiveScope === "bescom") pool = ds.bescomRows || [];
        else if (effectiveScope === "overdue") pool = pool.filter((r) => r.is_overdue);
        else if (effectiveScope === "ets") pool = pool.filter((r) => r.is_status_ets);
        else if (effectiveScope === "default17") pool = pool.filter((r) => isDefaultAwHoa(r.hoa));

        // 2. Apply all AI-planned filters
        const filterSummaryParts = [];
        if (effectiveScope && effectiveScope !== "all") filterSummaryParts.push(`Scope: ${effectiveScope}`);

        const isEmptyCellVal = (raw) => {
          const s = String(raw ?? "").trim();
          if (!s) return true;
          const up = s.toUpperCase();
          return up === "-" || up === "--" || up === "---" || up === "NA" || up === "N/A" || up === "NIL" ||
            (typeof UNSPECIFIED_LABEL === "string" && up === UNSPECIFIED_LABEL.toUpperCase()) ||
            (typeof UNASSIGNED_LABEL === "string" && up === UNASSIGNED_LABEL.toUpperCase());
        };

        const filtered = pool.filter((r) => {
          for (const flt of filters) {
            const field = flt?.field;
            const op = flt?.op;
            if (!field || !op) continue;

            if (op === "is_empty") {
              if (!isEmptyCellVal(getFieldVal(r, field))) return false;
              continue;
            }
            if (op === "is_not_empty") {
              if (isEmptyCellVal(getFieldVal(r, field))) return false;
              continue;
            }

            const vals = Array.isArray(flt?.values) ? flt.values.filter((v) => v !== null && v !== undefined && String(v).trim() !== "") : [];
            if (!vals.length) continue;

            if (NUM_FIELDS.has(field)) {
              const numVal = Number(getFieldVal(r, field)) || 0;
              const targetNum = parseFloat(String(vals[0]).replace(/,/g, ""));
              if (isNaN(targetNum)) continue;
              if (op === "eq" && numVal !== targetNum) return false;
              if (op === "neq" && numVal === targetNum) return false;
              if (op === "gt" && !(numVal > targetNum)) return false;
              if (op === "gte" && !(numVal >= targetNum)) return false;
              if (op === "lt" && !(numVal < targetNum)) return false;
              if (op === "lte" && !(numVal <= targetNum)) return false;
              if (op === "in" && !vals.some((v) => parseFloat(v) === numVal)) return false;
              if (op === "not_in" && vals.some((v) => parseFloat(v) === numVal)) return false;
            } else {
              const cellStr = String(getFieldVal(r, field) || "");
              const isOtherDeptMatch = (v) =>
                field === "hoa" &&
                /other\s*dept/i.test(String(v || "")) &&
                isOtherDeptHoa(r.hoa, r.sheet_name);
              const matchEq = (v) => isOtherDeptMatch(v) || textMatches(cellStr, v, "eq", field);
              const matchContains = (v) => isOtherDeptMatch(v) || textMatches(cellStr, v, "contains", field);
              if (op === "eq" && !vals.some(matchEq)) return false;
              if (op === "neq" && vals.some(matchEq)) return false;
              if (op === "in" && !vals.some((v) => matchEq(v) || matchContains(v))) return false;
              if (op === "not_in" && vals.some((v) => matchEq(v) || matchContains(v))) return false;
              if (op === "contains" && !vals.some(matchContains)) return false;
              if (op === "not_contains" && vals.some(matchContains)) return false;
            }
          }
          return true;
        });

        filters.forEach((flt) => {
          if (!flt?.field) return;
          if (flt.op === "is_empty" || flt.op === "is_not_empty") {
            filterSummaryParts.push(`${flt.field} ${flt.op}`);
          } else if (Array.isArray(flt.values) && flt.values.length) {
            filterSummaryParts.push(`${flt.field} ${flt.op} ${flt.values.join(", ")}`);
          }
        });
        if (Array.isArray(plan.warnings) && plan.warnings.length) {
          filterSummaryParts.push(`NOT APPLIED: ${plan.warnings.join("; ")}`);
        }
        const filterDesc = filterSummaryParts.length ? filterSummaryParts.join(" | ") : "All Works (South Zone)";
        const def17Filtered = filtered.filter((r) => isDefaultAwHoa(r.hoa));
        const reportTitle = String(plan.title || "MI AI Query Result").trim();

        const sumCol = (fn) => filtered.reduce((acc, r) => acc + (Number(fn(r)) || 0), 0);
        const totals = {
          works: filtered.length,
          overdue: filtered.filter((r) => r.is_overdue).length,
          ets: filtered.filter((r) => r.is_status_ets).length,
          est_cost: Number(sumCol((r) => (r._hasCost ? r._costNum : parseFloat(r.est_cost) || 0)).toFixed(2)),
          contract_amt: Number(sumCol((r) => r.contract_amt).toFixed(2)),
          revised_est: Number(sumCol((r) => r.revised_est).toFixed(2)),
          exp_mar26: Number(sumCol((r) => r.exp_mar26).toFixed(2)),
          exp_2627: Number(sumCol((r) => r.exp_2627).toFixed(2)),
          total_exp: Number(sumCol((r) => r.total_exp).toFixed(2)),
          pending_bill: Number(sumCol((r) => r.pending_bill).toFixed(2)),
          bal_to_complete: Number(sumCol((r) => r.bal_to_complete).toFixed(2))
        };

        const limitNum = Number(plan.limit) > 0 ? Math.min(50, Number(plan.limit)) : 0;
        const exactRank = (() => {
          const s = String(rawQuery || "").toLowerCase();
          if (/\b(?:1st|first|2nd|second)\s*(?:and|&|,|to|-)\s*(?:2nd|second|3rd|third|4th|fourth)\b/.test(s)) return 0;
          const ordWords = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
          const qual = "(?:highest|high|largest|biggest|most|max(?:imum)?|top|lowest|low|least|smallest|min(?:imum)?|worst|best|oldest|longest|heaviest|costliest|expensive|rank(?:ed)?|place|position)";
          const mNum = s.match(new RegExp(`\\b([2-9]|[1-4]\\d)(?:nd|rd|th)\\s+(?:most\\s+)?${qual}\\b`));
          if (mNum) return parseInt(mNum[1], 10);
          const mWord = s.match(new RegExp(`\\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\\s+(?:most\\s+)?${qual}\\b`));
          if (mWord) return ordWords[mWord[1]] || 0;
          const mRank = s.match(/\brank(?:ed)?\s*#?\s*([2-9]|[1-4]\d)(?:nd|rd|th)?\b/);
          if (mRank) return parseInt(mRank[1], 10);
          const mKn = s.match(/([2-9])\s*ನೇ\s*(?:ಅತಿ\s*(?:ಹೆಚ್ಚು|ಕಡಿಮೆ)|ಸ್ಥಾನ)/);
          if (mKn) return parseInt(mKn[1], 10);
          if (/ಎರಡನೇ\s*(?:ಅತಿ\s*(?:ಹೆಚ್ಚು|ಕಡಿಮೆ)|ಸ್ಥಾನ)/.test(s)) return 2;
          if (/ಮೂರನೇ\s*(?:ಅತಿ\s*(?:ಹೆಚ್ಚು|ಕಡಿಮೆ)|ಸ್ಥಾನ)/.test(s)) return 3;
          return 0;
        })();
        const sortDirMult = plan.sortDir === "asc" ? 1 : -1;
        const keepColsRaw = Array.isArray(plan.keepColumns) ? plan.keepColumns : [];
        const hideColsRaw = Array.isArray(plan.hideColumns) ? plan.hideColumns : [];

        // 3A. Grouped Summary / Comparison / Ranking Mode
        if (plan.groupBy && plan.groupBy !== "none" && AI_EXTRACT_DIMS[plan.groupBy] && plan.outputType !== "dabs" && plan.outputType !== "cabs") {
          let validMetrics = (Array.isArray(plan.metrics) ? plan.metrics : [])
            .filter((id) => AI_EXTRACT_METRICS.some((m) => m.id === id));
          if (!validMetrics.length) validMetrics.push(isOverdueOnlyPool ? "overdue_works" : "total_works", "est_cost", "total_exp", "bal_to_complete");
          if (plan.sortBy && AI_EXTRACT_METRICS.some((m) => m.id === plan.sortBy) && !validMetrics.includes(plan.sortBy)) {
            validMetrics.push(plan.sortBy);
          }
          // Avoid duplicate identical columns when pool is strictly Overdue-Only or ETS-Only
          if (isOverdueOnlyPool && validMetrics.includes("overdue_works") && validMetrics.includes("total_works")) {
            validMetrics = validMetrics.filter((id) => id !== "total_works");
          }
          if (isEtsOnlyPool && validMetrics.includes("ets_works") && validMetrics.includes("total_works")) {
            validMetrics = validMetrics.filter((id) => id !== "total_works");
          }
          const validComps = (Array.isArray(plan.companions) ? plan.companions : [])
            .filter((k) => k !== plan.groupBy && AI_EXTRACT_DIMS[k])
            .slice(0, 3);

          const customPlan = {
            groupBy: plan.groupBy,
            companions: validComps,
            secondarySortDim: "",
            metrics: validMetrics,
            sortBy: plan.sortBy || validMetrics[0],
            sortDir: plan.sortDir || "desc",
            limit: exactRank > 0 ? 0 : limitNum,
            defaultColOrder: ["__sl", "__grp", ...validComps.map((k) => `comp_${k}`), ...validMetrics.map((m) => `m_${m}`)],
            hasExplicitTotalWorks: validMetrics.includes("total_works"),
            hasAmountMetric: validMetrics.some((id) => AI_EXTRACT_METRICS.find((m) => m.id === id)?.isAmt),
            wantsExcel: true,
            wantsPdf: true
          };

          const summary = buildAiCustomExtractTable(filtered, customPlan);
          const sortKey = plan.sortBy === "name"
            ? "__grp"
            : (validMetrics.includes(plan.sortBy) ? `m_${plan.sortBy}` : `m_${validMetrics[0]}`);

          summary.rows.sort((a, b) => {
            if (sortKey === "__grp") return sortDirMult * String(a.__grp || "").localeCompare(String(b.__grp || ""));
            return sortDirMult * ((Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0));
          });
          if (exactRank > 0 && summary.rows.length >= exactRank) {
            const pickedRow = summary.rows[exactRank - 1];
            summary.rows = [pickedRow];
            summary.metricDefs.forEach((m) => {
              const v = Number(pickedRow[`m_${m.id}`]) || 0;
              summary.grandMetrics[m.id] = v;
              if (summary.totalRow) summary.totalRow[`m_${m.id}`] = v;
            });
            if (summary.totalRow) summary.totalRow.__grp = `TOTAL (Rank #${exactRank})`;
          } else if (limitNum > 0) {
            summary.rows = summary.rows.slice(0, limitNum);
          }
          summary.rows.forEach((r, idx) => { r.__sl = exactRank > 0 ? exactRank : (idx + 1); });
          summary.groupCount = summary.rows.length;

          const topLines = summary.rows.slice(0, 25).map((r) => {
            const comps = summary.compDims.map((cd) => `${cd.short}: ${r[`comp_${cd.key}`]}`).join(" | ");
            const mets = summary.metricDefs
              .map((m) => `${m.id}=${m.isAmt ? `₹${Number(r[`m_${m.id}`]).toFixed(2)}L` : r[`m_${m.id}`]}`)
              .join(", ");
            return `${r.__sl}. ${r.__grp}${comps ? ` [${comps}]` : ""} -> ${mets}`;
          });
          const totLine = summary.metricDefs
            .map((m) => `${m.label}: ${m.isAmt ? `₹${Number(summary.grandMetrics[m.id]).toFixed(2)} Lakhs` : summary.grandMetrics[m.id]}`)
            .join(" | ");

          const dimObj = AI_EXTRACT_DIMS[plan.groupBy];
          const allowedGrpSet = new Set(summary.rows.map((sr) => sr.__grp));
          const scopedGroupWorks = ((limitNum > 0 || exactRank > 0) && dimObj && allowedGrpSet.size)
            ? filtered.filter((w) => {
                const k = dimObj.get(w);
                return allowedGrpSet.has(k && k !== "-" ? k : "Unassigned / Not Specified");
              })
            : filtered;
          const scopedDef17Works = scopedGroupWorks.filter((r) => isDefaultAwHoa(r.hoa));

          let actionBtns = "";
          if (filtered.length > 0) {
            const modalId = saveResultModalPack({
              mode: "custom",
              customPlan,
              title: reportTitle,
              filterSummary: filterDesc,
              allRows: scopedGroupWorks,
              def17Rows: scopedDef17Works.length ? scopedDef17Works : scopedGroupWorks
            });
            const worksModalId = saveResultModalPack({
              mode: "works",
              title: `${reportTitle} — All Works`,
              filterSummary: filterDesc,
              allRows: scopedGroupWorks,
              def17Rows: scopedDef17Works.length ? scopedDef17Works : scopedGroupWorks
            });
            const packId = saveCustomSummaryExportPack({
              summary,
              title: reportTitle,
              filterSummary: filterDesc,
              workCount: scopedGroupWorks.length
            });
            actionBtns = buildActionButtonsHtml({
              resultModalId: modalId,
              modalCount: summary.groupCount,
              modalLabel: `View ${summary.dim.short}-Wise Table (${summary.groupCount}) →`,
              worksModalId,
              worksModalCount: scopedGroupWorks.length,
              worksModalLabel: `View All Works (${scopedGroupWorks.length}) →`,
              packId,
              packCount: summary.groupCount,
              allowPdf: true,
              pdfLabel: "Download Summary PDF",
              xlsxLabel: "Download Excel (.xlsx)"
            });
          }

          const context = [
            `TODAY: ${STATE.todayStr || "-"}`,
            `AI QUERY PLAN EXECUTED (100% EXACT LOCAL JS MATH):`,
            `REPORT TITLE: ${reportTitle}`,
            `APPLIED FILTERS: ${filterDesc}`,
            `MATCHING WORKS: ${filtered.length} | GROUPS SHOWN: ${summary.groupCount}`,
            `EXACT GRAND TOTALS (ALL FINANCIAL AMOUNTS IN ₹ LAKHS; ${exactRank > 0 ? "for the ranked row only" : `covering all ${filtered.length} matching works, including groups not listed below`}): ${totLine}`,
            `ROWS (sorted by ${plan.sortBy || validMetrics[0]} ${plan.sortDir || "desc"}${exactRank > 0 ? ` — EXACT RANK #${exactRank} ONLY` : ""}):\n${topLines.length ? topLines.join("\n") : "No matching rows."}`,
            `INSTRUCTION: Answer the user's question directly in the same language they used (English or Kannada) using ONLY the exact numbers above. Keep it crisp and scannable, highlight top findings, and mention the Table Popup / Excel / PDF buttons below.`
          ].join("\n");

          const localFallbackHtml = filtered.length
            ? `<b>${esc(reportTitle)}</b><br><span style="font-size:0.75rem;color:#475569;">${esc(filterDesc)}</span><div class="mi-ai-card info"><b>Matching Works:</b> ${filtered.length} | <b>Groups:</b> ${summary.groupCount}<br>${esc(totLine)}</div><div style="margin-top:6px;font-size:0.76rem;line-height:1.45;">${topLines.slice(0, 8).map(esc).join("<br>")}</div>${actionBtns}`
            : `No works matched <b>${esc(filterDesc)}</b>.`;

          return { context, actionBtns, localFallbackHtml };
        }

        // 3B. DABS Mode (with full keepColumns / hideColumns support)
        if (plan.outputType === "dabs" && filtered.length > 0) {
          const grpMode = plan.dabsGroupBy === "constituency" ? "constituency" : "division";
          const modeLabel = grpMode === "constituency" ? "Mathakshethra Wise" : "Division Wise";
          const allDabsCols = getAwAllColIndices(grpMode === "constituency");
          const validKeep = keepColsRaw.filter((c) => allDabsCols.includes(c));
          const hiddenDabsCols = validKeep.length
            ? allDabsCols.filter((c) => !validKeep.includes(c))
            : hideColsRaw.filter((c) => allDabsCols.includes(c));
          const dabsColOrder = validKeep.length ? validKeep : [];
          const keptNames = (validKeep.length ? validKeep : allDabsCols.filter((c) => !hiddenDabsCols.includes(c)))
            .map((c) => getAwHeaderLabel(c)).filter(Boolean);

          const dabs = buildAiDabsTableData(filtered, ds.divisions.length, grpMode);
          const modalId = saveResultModalPack({
            mode: "dabs",
            dabsGroupBy: grpMode,
            hiddenDabsCols,
            dabsColOrder,
            title: `${reportTitle} (${modeLabel})`,
            filterSummary: filterDesc,
            allRows: filtered,
            def17Rows: def17Filtered.length ? def17Filtered : filtered
          });
          const packId = saveDabsExportPack({
            dabsGroupBy: grpMode,
            hiddenCols: hiddenDabsCols,
            colOrder: dabsColOrder,
            title: `${reportTitle} (${modeLabel})`,
            filterSummary: filterDesc,
            workCount: filtered.length,
            divCount: dabs.activeDivs.length,
            dabsRows: dabs.tableRows
          });
          const actionBtns = buildActionButtonsHtml({
            resultModalId: modalId,
            modalCount: filtered.length,
            modalLabel: `View ${modeLabel} DABS Popup (${filtered.length}) →`,
            packId,
            packCount: filtered.length,
            allowPdf: true,
            pdfLabel: "Download DABS PDF",
            xlsxLabel: "Download DABS Excel"
          });
          const hasCustomDabsCols = validKeep.length > 0 || hiddenDabsCols.length > 0;
          const context = [
            `TODAY: ${STATE.todayStr || "-"}`,
            `LIVE DABS ABSTRACT (${modeLabel.toUpperCase()}):`,
            `APPLIED FILTERS: ${filterDesc}`,
            ...(hasCustomDabsCols ? [`VISIBLE COLUMNS (${keptNames.length}): ${keptNames.join(" | ")}`] : []),
            `MATCHING WORKS: ${totals.works} | Overdue: ${totals.overdue} | ETS: ${totals.ets}`,
            `FINANCIALS (₹ Lakhs): Original Est=₹${totals.est_cost}L | Contract=₹${totals.contract_amt}L | Total Exp=₹${totals.total_exp}L | Pending Bill=₹${totals.pending_bill}L | Balance=₹${totals.bal_to_complete}L`,
            `INSTRUCTION: Confirm the applied filters and totals clearly${hasCustomDabsCols ? ", and confirm the selected columns listed above" : ""}. Direct the user to the DABS Popup, Excel, and PDF buttons below.`
          ].join("\n");
          const dabsColLineHtml = hasCustomDabsCols
            ? ` | <b>Selected Columns:</b> ${keptNames.length}`
            : "";
          const localFallbackHtml = `<b>${esc(reportTitle)} (${modeLabel})</b><div class="mi-ai-card info"><b>Works:</b> ${totals.works}${dabsColLineHtml} | <b>Est:</b> ₹${totals.est_cost} L | <b>Total Exp:</b> ₹${totals.total_exp} L | <b>Balance:</b> ₹${totals.bal_to_complete} L</div>${actionBtns}`;
          return { context, actionBtns, localFallbackHtml };
        }

        // 3C. CABS / Works List / Exact Summary Mode (with full keepColumns / hideColumns support!)
        const allCabsCols = AI_KN_COLUMNS.map((_, idx) => idx);
        const validKeepCabs = keepColsRaw.filter((c) => c >= 0 && c < AI_KN_COLUMNS.length);
        const hiddenCabsCols = validKeepCabs.length
          ? allCabsCols.filter((c) => !validKeepCabs.includes(c))
          : hideColsRaw.filter((c) => c >= 0 && c < AI_KN_COLUMNS.length);
        const cabsColOrder = validKeepCabs.length ? validKeepCabs : [];
        const keptColNames = (validKeepCabs.length ? validKeepCabs : allCabsCols.filter((c) => !hiddenCabsCols.includes(c)))
          .map((c) => AI_KN_COLUMNS[c]).filter(Boolean);

        const sortWorkVal = (r) => {
          if (plan.sortBy === "od_days") return Number(r._odDays) || 0;
          if (plan.sortBy === "est_cost") return r._hasCost ? r._costNum : (parseFloat(r.est_cost) || 0);
          if (["contract_amt", "revised_est", "exp_mar26", "exp_2627", "total_exp", "pending_bill", "bal_to_complete"].includes(plan.sortBy)) {
            return Number(r[plan.sortBy]) || 0;
          }
          return r._hasCost ? r._costNum : (parseFloat(r.est_cost) || 0);
        };
        const sortedWorks = [...filtered].sort((a, b) => sortDirMult * (sortWorkVal(a) - sortWorkVal(b)));
        const shownWorks = (exactRank > 0 && sortedWorks.length >= exactRank)
          ? [sortedWorks[exactRank - 1]]
          : (limitNum > 0 ? sortedWorks.slice(0, limitNum) : sortedWorks);

        let actionBtns = "";
        if (shownWorks.length > 0) {
          const isBescomOut = plan.scope === "bescom";
          const modalId = saveResultModalPack({
            mode: "works",
            title: reportTitle,
            filterSummary: filterDesc,
            hiddenCabsCols,
            cabsColOrder,
            allRows: shownWorks,
            def17Rows: shownWorks
          });
          const packId = saveExportPack(
            reportTitle.replace(/[^a-zA-Z0-9_\- ]+/g, "_").slice(0, 48) || "MI_AI_Report",
            () => toExportRows(shownWorks, isBescomOut, hiddenCabsCols, cabsColOrder),
            isBescomOut
          );
          const colTag = validKeepCabs.length ? ` · ${validKeepCabs.length} Cols` : "";
          actionBtns = buildActionButtonsHtml({
            resultModalId: modalId,
            modalCount: shownWorks.length,
            modalLabel: `View ${shownWorks.length} Works (${plan.outputType === "cabs" ? "CABS" : "Table"}${colTag}) →`,
            packId,
            packCount: shownWorks.length,
            allowPdf: shownWorks.length <= 600,
            pdfLabel: `Download PDF (${shownWorks.length})`,
            xlsxLabel: `Download Excel (${shownWorks.length})`
          });
        }

        const sampleLines = shownWorks.slice(0, 15).map((r, i) =>
          `${i + 1}. ${cleanAiCell(r.work_name)} | Div: ${cleanAiCell(r.division_name)} | Taluk: ${cleanAiCell(r.taluk_name)} | HOA: ${cleanAiCell(r.hoa)} | Status: ${cleanAiCell(r.status_raw)} | Est: ₹${(r._hasCost ? r._costNum : 0).toFixed(2)}L | Exp: ₹${(Number(r.total_exp) || 0).toFixed(2)}L | Pend.Bill: ₹${(Number(r.pending_bill) || 0).toFixed(2)}L | Bal: ₹${(Number(r.bal_to_complete) || 0).toFixed(2)}L${r.is_overdue ? ` | Overdue: ${r.overdue_by}` : ""}`
        );

        const hasCustomCabsCols = validKeepCabs.length > 0 || hiddenCabsCols.length > 0;
        const exportStatusLine = shownWorks.length === 0
          ? "DOWNLOADS: None (0 matching works)."
          : (shownWorks.length <= 600
              ? `DOWNLOADS READY: Table Popup, Download PDF (${shownWorks.length} works), and Download Excel (${shownWorks.length} works).`
              : `DOWNLOADS READY: Table Popup and Download Excel (${shownWorks.length} works). PDF is capped at 600 rows for raw lists — ask to filter by Division/HOA or ask for a grouped summary PDF.`);
        const context = [
          `TODAY: ${STATE.todayStr || "-"}`,
          `AI QUERY PLAN EXECUTED (100% EXACT LOCAL JS MATH):`,
          `REPORT TITLE: ${reportTitle}`,
          `APPLIED FILTERS: ${filterDesc}`,
          ...(hasCustomCabsCols ? [`COLUMNS INCLUDED IN POPUP/EXCEL/PDF (${keptColNames.length}): ${keptColNames.join(" | ")}`] : []),
          exportStatusLine,
          `TOTAL MATCHING WORKS: ${totals.works} (Overdue=${totals.overdue}, ETS=${totals.ets})`,
          `EXACT FINANCIAL TOTALS (₹ Lakhs): Original Est=₹${totals.est_cost}L | Contract=₹${totals.contract_amt}L | Revised Est=₹${totals.revised_est}L | Mar-26 Exp=₹${totals.exp_mar26}L | 2026-27 Exp=₹${totals.exp_2627}L | Total Exp=₹${totals.total_exp}L | Pending Bill=₹${totals.pending_bill}L | Balance=₹${totals.bal_to_complete}L`,
          `SAMPLE WORKS (showing ${sampleLines.length} of ${shownWorks.length}):\n${sampleLines.length ? sampleLines.join("\n") : "No matching works."}`,
          `INSTRUCTION: Answer the user's question directly in the same language they used (English or Kannada) using ONLY these exact numbers.${hasCustomCabsCols ? " Confirm the selected columns listed above." : ""} Accurately point them to the download buttons listed in DOWNLOADS READY above.`
        ].join("\n");

        const colLineHtml = hasCustomCabsCols
          ? `<br><b>Selected Columns (${keptColNames.length}):</b> ${esc(keptColNames.join(", "))}`
          : "";
        const localFallbackHtml = shownWorks.length
          ? `<b>${esc(reportTitle)}</b><br><span style="font-size:0.75rem;color:#475569;">${esc(filterDesc)}</span><div class="mi-ai-card info"><b>Matching Works:</b> ${totals.works} (Overdue: ${totals.overdue}, ETS: ${totals.ets})${colLineHtml}<br><b>Est. Cost:</b> ₹${totals.est_cost} L | <b>Total Exp:</b> ₹${totals.total_exp} L | <b>Pending Bill:</b> ₹${totals.pending_bill} L | <b>Balance:</b> ₹${totals.bal_to_complete} L</div>${actionBtns}`
          : `No works matched <b>${esc(filterDesc)}</b>.`;

        return { context, actionBtns, localFallbackHtml };
      }

      async function handleAsk(question) {
        const q = String(question || "").trim();
        if (!q) return;
        closePlusMenu();
        if (sugEl) sugEl.style.display = "none";
        appendMessage("user", q);

        const mentionsUploadedFile = /\b(upload(?:ed)?|attached|this\s+(?:file|sheet|dataset|workbook|spreadsheet|excel|data)|from\s+(?:the\s+)?(?:file|dataset|excel|sheet|workbook))\b|ಅಪ್.?ಲೋಡ್/i.test(q);
        const isExplicitMmr = !mentionsUploadedFile && /\b(mmr|dabs|cabs|bescom|south\s*zone)\b/i.test(q);
        const useUploadedDoc = Boolean(uploadedDocState) && (mentionsUploadedFile || !isExplicitMmr);
        const isSimpleGreeting = /^(hi|hello|hey|namaste|namaskara|thanks|thank you|ok|okay|bye|good morning|good afternoon|good evening|ನಮಸ್ಕಾರ)[!.,?\s]*$/i.test(q);

        // Uploaded 21/23-HOA Dataset -> Interactive Progress Report Abstract Popup (PDF-Only Export)
        if (
          useUploadedDoc &&
          uploadedDocState?.miProgressData &&
          window.miUploadProgressEngine &&
          window.miUploadProgressEngine.isProgressReportAbstractPrompt(q)
        ) {
          const mp = uploadedDocState.miProgressData;
          const opts = window.miUploadProgressEngine.parsePromptOptions(q, mp);
          const grpLbl = opts.groupBy === "scptsp"
            ? "SCP - TSP Abstract"
            : (opts.groupBy === "cabs" ? "Complete Details (CABS)" : (opts.groupBy === "constituency" ? "Mathakshethra Wise" : "Division Wise"));
          const modeLbl = opts.overdueOnly ? "Overdue Works Only" : "All Works";

          window.__miLastUploadPrOpts = opts;
          const replyHtml = `
            This file matches the <b>Progress Report</b> structure, so I've prepared the interactive <b>${esc(grpLbl)}</b> abstract from <b>${esc(mp.fileName)}</b>.<br>
            <div class="mi-ai-card info">
              <b>Sheets Parsed:</b> ${mp.sheetsParsed.length} &nbsp;|&nbsp; <b>Total Works:</b> ${mp.collapsedRows.length.toLocaleString("en-IN")}<br>
              <b>View:</b> ${esc(grpLbl)} (${esc(modeLbl)}) &nbsp;|&nbsp; <b>Divisions:</b> ${mp.divisions.length} &nbsp;|&nbsp; <b>Export:</b> PDF Only
            </div>
            <div class="mi-ai-action-row">
              <button type="button" class="mi-ai-action-btn" data-open-upload-pr="1">Open Progress Report Popup</button>
              <button type="button" class="mi-ai-action-btn xlsx-btn" data-focus-upload-qa="1">Ask Questions from Uploaded File</button>
            </div>
          `;
          chatHistory.push({ role: "user", text: q }, { role: "assistant", text: `Opened Progress Report Abstract popup for ${mp.fileName} (${mp.collapsedRows.length} works).` });
          appendMessage("bot", replyHtml);
          setTimeout(() => {
            togglePanel(false);
            window.miUploadProgressEngine.openModal(mp, opts);
          }, 180);
          return;
        }
        // Direct Keyword Handler: "SCP TSP Target export" (PDF-only 10-week target sheet)
        if (/\bscp[\s\-&]*tsp\s+target\s+export\b/i.test(q)) {
          const typingRow = document.createElement("div");
          typingRow.className = "mi-ai-msg-row bot";
          typingRow.innerHTML = `
            <div class="mi-ai-avatar">${BOT_SVG.replace('class="mi-ai-bot-svg"', 'width="16" height="16"')}</div>
            <div class="mi-ai-bubble" style="color:#64748B;">Preparing SCP TSP Weekly Target PDF...</div>
          `;
          bodyEl.appendChild(typingRow);
          bodyEl.scrollTop = bodyEl.scrollHeight;

          try {
            if (typeof loadScpTspCloudState === "function") await loadScpTspCloudState();
            if (typeof ensureScpTspBaselineInitialized === "function") await ensureScpTspBaselineInitialized(false);

            const dsNow = getAiDataset();
            const qCleanForDiv = q.replace(/\bscp[\s\-&]*tsp\s+target\s+export\b/gi, "").trim();
            const matchedDivs = qCleanForDiv
              ? (dsNow.divisions || []).filter((d) => {
                  const ql = qCleanForDiv.toLowerCase();
                  return ql.includes(String(d.raw || "").toLowerCase()) ||
                    (d.enName && ql.includes(String(d.enName).toLowerCase())) ||
                    (d.folded && phoneticFold(qCleanForDiv).includes(d.folded));
                })
              : [];

            const rawGroups = typeof aggregateCurrentScpTspGroups === "function"
              ? aggregateCurrentScpTspGroups(STATE.masterRows || [], true)
              : [];
            const activeGroups = matchedDivs.length
              ? rawGroups.filter((g) => matchedDivs.some((d) => d.raw === g.div))
              : rawGroups;

            const r2 = (n) => Number((Number(n) || 0).toFixed(2));
            const w1Start = SCP_TSP_STATE?.weekDates?.["1"] || SCP_TSP_STATE?.weekCommencing || (typeof getScpTspTodayIso === "function" ? getScpTspTodayIso() : "");
            const weekRanges = [];
            for (let w = 0; w < 10; w++) {
              const sIso = typeof shiftIsoDays === "function" ? shiftIsoDays(w1Start, w * 7) : w1Start;
              const rng = typeof formatScpTspWeekRange === "function" ? formatScpTspWeekRange(sIso) : `Week ${w + 1}`;
              weekRanges.push(rng);
            }

            const build10Weeks = (baseVal) => {
              const base = r2(baseVal);
              const wk1 = r2((base / 10) / 2);
              const rem = Math.max(0, r2(base - wk1));
              const calcCum = (w) => {
                if (w <= 0) return 0;
                if (w === 1) return wk1;
                if (w >= 10) return base;
                return r2(Math.min(base, wk1 + (rem * (w - 1)) / 9));
              };
              const arr = [];
              for (let w = 1; w <= 10; w++) {
                arr.push(w === 1 ? wk1 : r2(calcCum(w) - calcCum(w - 1)));
              }
              return arr;
            };

            const items = activeGroups.map((g) => {
              const baseObj = SCP_TSP_STATE?.baseline?.[g.safeKey] || { scp: g.curScpBal, tsp: g.curTspBal };
              const baseScp = r2(baseObj.scp);
              const baseTsp = r2(baseObj.tsp);
              return {
                sl: 0,
                div: g.div,
                sub: g.sub,
                ae: g.ae,
                aee: g.aee || "-",
                ee: g.ee || "-",
                designation: "A.E.",
                baseScp,
                baseTsp,
                scpWeeks: build10Weeks(baseScp),
                tspWeeks: build10Weeks(baseTsp)
              };
            }).filter((it) => Math.abs(it.baseScp) >= 0.005 || Math.abs(it.baseTsp) >= 0.005)
              .map((it, idx) => ({ ...it, sl: idx + 1 }));

            typingRow.remove();
            if (!items.length) {
              appendMessage("bot", "No SCP/TSP target records found for the requested scope.");
              return;
            }

            const totScp = r2(items.reduce((s, r) => s + r.baseScp, 0));
            const totTsp = r2(items.reduce((s, r) => s + r.baseTsp, 0));
            const bDate = SCP_TSP_STATE?.baselineDate || STATE.todayStr || "-";
            const scopeText = matchedDivs.length
              ? matchedDivs.map((d) => d.raw).join(", ")
              : "All Divisions (South Zone)";

            const packId = `pack_${++aiPackSeq}`;
            aiExportPacks.set(packId, {
              isScpTspTargetPdf: true,
              items,
              weekRanges,
              baselineDate: bDate,
              scopeText
            });
            if (aiExportPacks.size > 15) aiExportPacks.delete(aiExportPacks.keys().next().value);

            const uniqueOfficerCnt = typeof countUniqueScpTspOfficers === "function"
         ? countUniqueScpTspOfficers(items)
         : items.length;
       const pdfOnlyBtn = `
         <div class="mi-ai-action-row">
           <button type="button" class="mi-ai-action-btn pdf-btn" data-ai-export="pdf" data-pack-id="${esc(packId)}">Download PDF (${uniqueOfficerCnt} Officers)</button>
         </div>
       `;
       const replyHtml = `
         <b>SCP TSP Weekly Target</b> is ready for export.<br>
         <div class="mi-ai-card info">
           <b>Scope:</b> ${esc(scopeText)} &nbsp;|&nbsp; <b>Baseline:</b> ${esc(bDate)}<br>
           <b>Officers:</b> ${uniqueOfficerCnt} &nbsp;|&nbsp; <b>SCP:</b> ₹${totScp.toLocaleString("en-IN", { minimumFractionDigits: 2 })} L &nbsp;|&nbsp; <b>TSP:</b> ₹${totTsp.toLocaleString("en-IN", { minimumFractionDigits: 2 })} L
         </div>
         ${pdfOnlyBtn}
       `;
       chatHistory.push({ role: "user", text: q }, { role: "assistant", text: `SCP TSP Weekly Target PDF ready for ${uniqueOfficerCnt} officers (${scopeText}).` });
            appendMessage("bot", replyHtml);
          } catch (err) {
            typingRow.remove();
            appendMessage("bot", `Could not build SCP TSP Weekly Target PDF: ${esc(err?.message || err)}`);
          }
          return;
        }
        const typingRow = document.createElement("div");
        typingRow.className = "mi-ai-msg-row bot";
        typingRow.innerHTML = `
          <div class="mi-ai-avatar">${BOT_SVG.replace('class="mi-ai-bot-svg"', 'width="16" height="16"')}</div>
          <div class="mi-ai-bubble mi-ai-progress">
            <div class="mi-ai-prog-head">
              <span class="mi-ai-prog-dot" aria-hidden="true"></span>
              <span class="mi-ai-prog-label"></span>
            </div>
            <div class="mi-ai-prog-track" aria-hidden="true"><div class="mi-ai-prog-bar"></div></div>
            <div class="mi-ai-prog-steps"></div>
          </div>
        `;
        bodyEl.appendChild(typingRow);
        bodyEl.scrollTop = bodyEl.scrollHeight;

        const progLabelEl = typingRow.querySelector(".mi-ai-prog-label");
        const progStepsEl = typingRow.querySelector(".mi-ai-prog-steps");
        const doneSteps = [];
        let curStageText = "";
        const subStageTimers = [];

        const renderProgress = () => {
          if (progLabelEl) progLabelEl.textContent = curStageText;
          if (progStepsEl) {
            progStepsEl.innerHTML = doneSteps
              .slice(-3)
              .map((s) => `<div class="mi-ai-prog-done">✓ ${esc(s)}</div>`)
              .join("");
          }
          bodyEl.scrollTop = bodyEl.scrollHeight;
        };

        const setStage = (nextLabel, completedLabel = "") => {
          if (completedLabel) doneSteps.push(completedLabel);
          else if (curStageText && curStageText !== nextLabel) doneSteps.push(curStageText.replace(/…$/, ""));
          curStageText = nextLabel;
          renderProgress();
        };

        const stopProgress = () => {
          while (subStageTimers.length) clearTimeout(subStageTimers.pop());
          typingRow.remove();
        };

        if (useUploadedDoc) {
          setStage(`Reading ${uploadedDocState.fileName}…`);
          subStageTimers.push(setTimeout(() => {
            if (curStageText.startsWith("Reading ")) setStage("Extracting tables & checking totals…");
          }, 900));
        } else {
          setStage("Understanding your question & context…");
        }

        const ds = getAiDataset();
        const recentHistory = chatHistory.slice(-8).map((m) => ({
          role: m.role,
          text: String(m.text || "").slice(0, 600)
        }));

        // Instant reply ONLY for plain greetings ("hi", "hello", "thanks")
        if (!useUploadedDoc && isSimpleGreeting) {
          stopProgress();
          const greetHtml = `Hello! Ask any question about divisions, AE/AEE, overdue works, Moola Andaju, BESCOM, DABS, or CABS.`;
          chatHistory.push({ role: "user", text: q }, { role: "assistant", text: greetHtml });
          appendMessage("bot", greetHtml);
          return;
        }

        // Step 1: Gemini Smart Extraction Planner (skipped for uploaded files or BESCOM)
        let plannedResult = null;
        let plannerNote = "";
        let mmr = null;
        const wantsLegacyBescom = /\b(bescom|rr\s*no|rr\s*number|rr\s*pending)\b|ಬೆಸ್ಕಾಂ|ಆರ್\.?\s*ಆರ್/i.test(q);

        if (!useUploadedDoc && !wantsLegacyBescom) {
          subStageTimers.push(setTimeout(() => {
            if (!plannedResult && !mmr && typingRow.isConnected) {
              setStage("Building smart query plan (AI reasoning)…");
            }
          }, 700));

          const planResp = await fetchAiQueryPlan(q, recentHistory, ds);
          while (subStageTimers.length) clearTimeout(subStageTimers.pop());

          if (planResp.plan && planResp.plan.usePlanner) {
            const shortPlan = String(planResp.plan.title || planResp.plan.understood || "Query plan ready").slice(0, 56);
            setStage("Filtering live works & calculating exact totals…", `Plan ready (${planResp.model}): ${shortPlan}`);
            plannedResult = executeAiQueryPlan(planResp.plan, ds, q);
            if (plannedResult) {
              plannedResult.plan = planResp.plan;
              plannerNote = `<div style="margin-top:6px;font-size:0.66rem;color:#64748B;font-weight:700;">⚡ Smart Extraction (${esc(planResp.model)})</div>`;
            }
          } else if (planResp.error) {
            console.warn("AI Query Planner fallback:", planResp.error);
            setStage("Switching to local live-data filter…", "Smart planner unavailable — using local engine");
            plannerNote = `<div style="margin-top:6px;font-size:0.66rem;color:#B45309;font-weight:700;">⚠️ Fallback mode (${esc(planResp.error)})</div>`;
          }
        }

        _miLastPlan = plannedResult ? plannedResult.plan : null;

        // Build local context whenever Planner wasn't used or couldn't run
        if (!useUploadedDoc && !plannedResult) {
          setStage("Scanning live dashboard records & HOAs…");
          mmr = parseMmrQueryFilters(q, ds);
        }

        // Step 2: Gemini Chat generates a short, clean answer (local fallback ONLY if Gemini fails)
        try {
          const context = useUploadedDoc
            ? buildUploadedFileContext(q, uploadedDocState)
            : (plannedResult ? plannedResult.context : buildLiveContextForGemini(q, mmr));

          setStage(
            useUploadedDoc ? "Analyzing uploaded file with AI…" : "Writing concise summary & verifying figures…",
            useUploadedDoc ? `Prepared context for ${uploadedDocState.fileName}` : (plannedResult ? "Exact totals & Excel/PDF buttons ready" : "Live dashboard figures ready")
          );
          subStageTimers.push(setTimeout(() => {
            if (typingRow.isConnected) setStage("Double-checking numbers & formatting reply…");
          }, 4200));

          const aiAbort = new AbortController();
          const aiTimer = setTimeout(() => aiAbort.abort(), useUploadedDoc ? 42000 : 37000);
          let resp;
          try {
            resp = await fetch("/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ question: q, history: recentHistory, context }),
              signal: aiAbort.signal
            });
          } finally {
            clearTimeout(aiTimer);
          }

          const data = await resp.json();
          if (!resp.ok || !data.reply) throw new Error(data?.error || "API unavailable");
          data.reply = fixStrayDevanagariInKannada(data.reply);

          stopProgress();
          chatHistory.push({ role: "user", text: q }, { role: "assistant", text: data.reply });
          const actionBtns = useUploadedDoc
            ? ""
            : (plannedResult ? plannedResult.actionBtns : attachGeminiActionButtons(q, data.reply, mmr));
          appendMessage("bot", formatAiMarkdown(data.reply) + actionBtns + plannerNote);
        } catch (err) {
          console.warn("Gemini API fallback to local engine:", err);
          stopProgress();
          chatHistory.push({ role: "user", text: q }, { role: "assistant", text: "Showed results from local data." });
          if (useUploadedDoc) {
            appendMessage("bot", `Gemini API is temporarily unavailable to analyze <b>${esc(uploadedDocState.fileName)}</b>. Please try again in a few seconds.`);
          } else if (plannedResult) {
            appendMessage("bot", plannedResult.localFallbackHtml + plannerNote);
          } else {
            appendMessage("bot", buildLocalFallbackReply(q, mmr) + plannerNote);
          }
        }
      }
      // Living Robot Brain: 12 Expressions + Head Tilt + Typing + Fast-Scroll Dizzy + Sleepy Yawn
      (function initLivingBot() {
        const botEl = launcher.querySelector("#mi-living-bot");
        if (!botEl) return;

        const svgEl = botEl.querySelector(".mi-living-bot-svg");
        const trackEl = botEl.querySelector(".bot-eyes-track");
        const fxEl = botEl.querySelector("#mi-bot-fx");
        const MOODS = [
          "bot-sleep", "bot-normal", "bot-happy", "bot-ohh", "bot-think", "bot-wink",
          "bot-star", "bot-cool", "bot-scan", "bot-alert", "bot-dizzy", "bot-yawn"
        ];
        let currentMood = "bot-sleep";
        let isHovered = false;
        let sleepTimer = null;
        let revertTimer = null;
        let yawnTimer = null;
        let lastMoveTime = 0;
        let lastMouseX = 0;
        let shakeFlipCount = 0;
        let lastShakeDir = 0;
        let lastShakeTime = 0;
        let petCount = 0;
        let lastPetTime = 0;

        function setMood(mood, durationMs = 0, nextMood = "bot-normal") {
          clearTimeout(revertTimer);
          clearTimeout(yawnTimer);
          MOODS.forEach((m) => botEl.classList.remove(m));
          botEl.classList.add(mood);
          currentMood = mood;

          if (fxEl) {
            if (mood === "bot-star") fxEl.textContent = "✦";
            else if (mood === "bot-alert") fxEl.textContent = "!";
            else if (mood === "bot-dizzy") fxEl.textContent = "◌";
          }

          if (mood !== "bot-normal") {
            if (trackEl) trackEl.style.transform = "translate3d(0, 0, 0)";
            if (svgEl) svgEl.style.transform = "";
          }

          if (durationMs > 0) {
            revertTimer = setTimeout(() => {
              if (currentMood === mood) {
                setMood(nextMood);
              }
            }, durationMs);
          }
        }

        function scheduleSleep(delayMs = 8000) {
          clearTimeout(sleepTimer);
          clearTimeout(yawnTimer);
          sleepTimer = setTimeout(() => {
            if (!isHovered && !panel.classList.contains("open") && currentMood !== "bot-scan") {
              // Cute sleepy yawn right before drifting off to sleep
              setMood("bot-yawn");
              yawnTimer = setTimeout(() => {
                if (!isHovered && !panel.classList.contains("open") && currentMood === "bot-yawn") {
                  setMood("bot-sleep");
                }
              }, 1650);
            }
          }, delayMs);
        }

        function wakeAndReact(mood = "bot-happy", holdMs = 1400, sleepAfterMs = 8000) {
          botEl.classList.remove("bot-hop");
          void botEl.offsetWidth;
          botEl.classList.add("bot-hop");
          setMood(mood, holdMs, "bot-normal");
          scheduleSleep(sleepAfterMs);
        }

        // Starts peacefully sleeping
        setMood("bot-sleep");

        // 1. Hover & "Petting" over the Ask MI AI pill
        launcher.addEventListener("mouseenter", () => {
          isHovered = true;
          clearTimeout(sleepTimer);
          clearTimeout(yawnTimer);
          const now = Date.now();
          if (now - lastPetTime < 2200) petCount++;
          else petCount = 1;
          lastPetTime = now;

          if (petCount >= 3) {
            petCount = 0;
            wakeAndReact("bot-star", 1600, 9500);
          } else {
            wakeAndReact(currentMood === "bot-sleep" || currentMood === "bot-yawn" ? "bot-happy" : "bot-wink", 1100, 9000);
          }
        });
        launcher.addEventListener("mouseleave", () => {
          isHovered = false;
          if (currentMood !== "bot-scan") setMood("bot-normal");
          scheduleSleep(6000);
        });

        // 2. Smooth Eye Tracking + Subtle Head Tilt + Mouse-Shake Dizzy Easter Egg
        let cachedBotCenter = null;
        const refreshBotCenter = () => {
          const rect = botEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            cachedBotCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          }
        };
        window.addEventListener("resize", () => { cachedBotCenter = null; }, { passive: true });

        document.addEventListener("mousemove", (e) => {
          if (document.hidden) return;
          const now = Date.now();
          if (now - lastMoveTime < 45) return;
          lastMoveTime = now;

          if (!cachedBotCenter) refreshBotCenter();
          if (!cachedBotCenter) return;
          const dx = e.clientX - cachedBotCenter.x;
          const dy = e.clientY - cachedBotCenter.y;
          const dist = Math.hypot(dx, dy);

          // Detect rapid left-right mouse wiggle near the bot -> cute dizzy spin!
          if (dist < 220 && currentMood !== "bot-scan" && currentMood !== "bot-dizzy") {
            const stepX = e.clientX - lastMouseX;
            if (Math.abs(stepX) > 28) {
              const dir = stepX > 0 ? 1 : -1;
              if (dir !== lastShakeDir && now - lastShakeTime < 260) {
                shakeFlipCount++;
              } else if (now - lastShakeTime >= 420) {
                shakeFlipCount = 1;
              }
              lastShakeDir = dir;
              lastShakeTime = now;
              if (shakeFlipCount >= 4) {
                shakeFlipCount = 0;
                wakeAndReact("bot-dizzy", 1700, 8000);
                return;
              }
            }
          }
          lastMouseX = e.clientX;

          if (dist < 155 && (currentMood === "bot-sleep" || currentMood === "bot-yawn")) {
            setMood("bot-normal");
            scheduleSleep(6500);
          }

          if (currentMood === "bot-normal" && trackEl) {
            const angle = Math.atan2(dy, dx);
            const mag = Math.min(2.2, dist / 90);
            trackEl.style.transform = `translate3d(${(Math.cos(angle) * mag).toFixed(2)}px, ${(Math.sin(angle) * mag * 0.7).toFixed(2)}px, 0)`;
            if (svgEl && dist < 320) {
              const tilt = Math.max(-7, Math.min(7, dx / 42));
              svgEl.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
            } else if (svgEl) {
              svgEl.style.transform = "";
            }
          }
        }, { passive: true });

        // 3. Context-Aware Reactions to Dashboard Clicks & Exports
        document.addEventListener("click", (e) => {
          if (e.target.closest("#mi-ai-launcher")) {
            wakeAndReact("bot-happy", 1200, 10000);
            return;
          }
          if (e.target.closest("[data-age-bucket], .p1-age-card, #aw-mode-od-btn")) {
            wakeAndReact("bot-alert", 1800, 8000);
            return;
          }
          const btn = e.target.closest("button, .custom-select-trigger, .custom-option, .tab-btn, .chronic-yr-btn");
          if (!btn) return;
          const id = btn.id || "";
          const txt = (btn.textContent || "").toLowerCase();

          if (/dl-xlsx|dl-pdf|dl-csv/.test(id) || /download|excel|pdf|jpg/.test(txt) || btn.hasAttribute("data-ai-export")) {
            wakeAndReact("bot-star", 2000, 8500);
          } else if (["page-switch-btn", "allworks-switch-btn", "abstract-switch-btn", "scptsp-switch-btn", "ets-switch-btn"].includes(id) || /analytics|complete abstract|scp tsp weekly|ets report/.test(txt)) {
            wakeAndReact("bot-cool", 2100, 8500);
          } else if (/chronic|overdue/.test(txt)) {
            wakeAndReact("bot-alert", 1800, 8000);
          } else if (/sync/.test(txt)) {
            wakeAndReact("bot-scan", 2200, 8500);
          } else if (btn.classList.contains("custom-select-trigger") || btn.classList.contains("custom-option")) {
            wakeAndReact("bot-think", 1700, 7500);
          } else {
            wakeAndReact("bot-ohh", 1100, 7000);
          }
        }, true);

        // 4. Typing inside MI AI input -> Bot eagerly looks up & reacts to your typing
        let typingIdleTimer = null;
        if (inputEl) {
          inputEl.addEventListener("input", () => {
            clearTimeout(sleepTimer);
            clearTimeout(typingIdleTimer);
            if (currentMood !== "bot-scan") {
              setMood("bot-normal");
              if (trackEl) trackEl.style.transform = "translate3d(0, -1.9px, 0)";
              if (svgEl) svgEl.style.transform = "rotate(-4deg) translateY(-1px)";
            }
            typingIdleTimer = setTimeout(() => {
              if (panel.classList.contains("open") && currentMood === "bot-normal") {
                setMood("bot-wink", 750, "bot-normal");
              }
            }, 950);
          });
        }

        // 5. Scroll Reaction: Normal scroll -> peeks up | Super-fast scroll -> gets dizzy!
        let scrollWakeCooldown = 0;
        let lastScrollY = window.scrollY || 0;
        let lastScrollTs = 0;
        let botScrollRaf = false;
        window.addEventListener("scroll", () => {
          if (botScrollRaf) return;
          botScrollRaf = true;
          requestAnimationFrame(() => {
            botScrollRaf = false;
            const now = Date.now();
            const curY = window.scrollY || 0;
            const dt = Math.max(16, now - lastScrollTs);
            const speed = Math.abs(curY - lastScrollY) / dt;
            lastScrollY = curY;
            lastScrollTs = now;

            if (speed > 4.2 && now - scrollWakeCooldown > 3500 && currentMood !== "bot-scan") {
              scrollWakeCooldown = now;
              wakeAndReact("bot-dizzy", 1600, 7000);
              return;
            }
            if (now - scrollWakeCooldown < 4200) return;
            scrollWakeCooldown = now;
            if (currentMood === "bot-sleep" || currentMood === "bot-yawn") {
              setMood("bot-normal");
              if (trackEl) trackEl.style.transform = "translate3d(0, -1.5px, 0)";
              scheduleSleep(5500);
            }
          });
        }, { passive: true });

        // 6. Syncs with MI AI Chat Replies (Laser Scan while extracting -> Star/Happy on reply)
        const bodyObs = new MutationObserver(() => {
          if (!panel.classList.contains("open")) return;
          const txt = (bodyEl?.lastElementChild?.textContent || "").toLowerCase();
          if (txt.includes("planning & extracting") || txt.includes("filtering live") || txt.includes("analyzing")) {
            clearTimeout(sleepTimer);
            clearTimeout(yawnTimer);
            setMood("bot-scan");
          } else if (txt.includes("smart extraction") || txt.includes("download excel")) {
            wakeAndReact("bot-star", 2000, 12000);
          } else {
            wakeAndReact("bot-happy", 1700, 12000);
          }
        });
        if (bodyEl) bodyObs.observe(bodyEl, { childList: true });

        // 7. Autonomous Idle Personality while awake
        setInterval(() => {
          if (document.hidden || currentMood === "bot-sleep" || currentMood === "bot-scan" || currentMood === "bot-yawn" || isHovered) return;
          const roll = Math.random();
          if (roll < 0.20) setMood("bot-think", 1900, "bot-normal");
          else if (roll < 0.38) setMood("bot-wink", 900, "bot-normal");
          else if (roll < 0.52) setMood("bot-cool", 2100, "bot-normal");
          else if (roll < 0.64) setMood("bot-ohh", 1250, "bot-normal");
          else if (roll < 0.72) setMood("bot-star", 1300, "bot-normal");
        }, 4400);
      })();
      
      launcher.addEventListener("click", () => togglePanel());
      document.getElementById("mi-ai-close")?.addEventListener("click", () => togglePanel(false));

      document.getElementById("mi-ai-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = inputEl.value;
        inputEl.value = "";
        handleAsk(q);
      });

      sugEl?.addEventListener("click", (e) => {
        const chip = e.target.closest(".mi-ai-sug-chip");
        if (chip) handleAsk(chip.textContent);
      });

      bodyEl?.addEventListener("click", (e) => {
        const uploadPrBtn = e.target.closest("[data-open-upload-pr]");
        if (uploadPrBtn && uploadedDocState?.miProgressData && window.miUploadProgressEngine) {
          togglePanel(false);
          window.miUploadProgressEngine.openModal(uploadedDocState.miProgressData, window.__miLastUploadPrOpts || {});
          return;
        }
        const uploadQaBtn = e.target.closest("[data-focus-upload-qa]");
        if (uploadQaBtn && uploadedDocState) {
          appendMessage("bot", `
            <div>Sure — I'm locked onto <b>${esc(uploadedDocState.fileName)}</b>. Type any question below (totals, division comparison, expenditure, balance, or H.O.A. breakdown), or pick a quick starter:</div>
            <div class="mi-ai-action-row">
              <button type="button" class="mi-ai-action-btn" data-ask-query="Give division-wise work count and total expenditure from the uploaded file">Division-wise Summary</button>
              <button type="button" class="mi-ai-action-btn" data-ask-query="Which division has the highest balance to complete in the uploaded dataset?">Highest Balance Division</button>
              <button type="button" class="mi-ai-action-btn" data-ask-query="Summarize SCP and TSP works from the uploaded file">SCP &amp; TSP Summary</button>
            </div>
          `);
          if (inputEl) {
            inputEl.placeholder = `Ask a question from ${uploadedDocState.fileName}...`;
            inputEl.focus();
          }
          return;
        }
        const aiModalBtn = e.target.closest("[data-open-ai-modal]");
        if (aiModalBtn) {
          const pack = aiResultModalPacks.get(aiModalBtn.getAttribute("data-open-ai-modal"));
          if (pack) { togglePanel(false); openAiResultsModal(pack); }
          return;
        }
        const mmrBtn = e.target.closest("[data-open-mmr-abstract]");
        if (mmrBtn) {
          const pack = aiResultModalPacks.get(mmrBtn.getAttribute("data-open-mmr-abstract"));
          if (pack?.mmrFilters) { togglePanel(false); openInMmrAbstract(pack.mmrFilters); }
          return;
        }
        const offBtn = e.target.closest("[data-open-officer]");
        if (offBtn && typeof openOfficerDetailsModal === "function") {
          togglePanel(false);
          openOfficerDetailsModal(offBtn.getAttribute("data-open-officer"), offBtn.getAttribute("data-is-aee") === "1");
          return;
        }
        const bescomBtn = e.target.closest("[data-open-bescom]");
        if (bescomBtn && typeof openBescomAeModal === "function") {
          togglePanel(false);
          openBescomAeModal(bescomBtn.getAttribute("data-open-bescom"));
          return;
        }
        const expBtn = e.target.closest("[data-ai-export]");
        if (expBtn) {
          const pack = aiExportPacks.get(expBtn.getAttribute("data-pack-id"));
          if (!pack) { alert("Export data expired—please ask the question again."); return; }
          if (expBtn.getAttribute("data-ai-export") === "pdf") downloadAiPdf(pack, expBtn);
          else downloadAiExcel(pack);
          return;
        }
        const askBtn = e.target.closest("[data-ask-query]");
        if (askBtn) handleAsk(askBtn.getAttribute("data-ask-query"));
      });

      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (document.getElementById("ai-results-modal")?.classList.contains("open")) {
            closeAiResultsModal();
          } else if (panel.classList.contains("open")) {
            togglePanel(false);
          }
        }
      });
    })();
