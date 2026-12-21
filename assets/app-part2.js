
    (function initMmrAbstractPresetControls() {
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;
      if (window.__miMmrPresetInit) return;
      window.__miMmrPresetInit = true;

      const PRESET_CLOUD_PATH = "mi_mmr_abstract_preset_v1";
      const PRESET_LOCAL_KEY = "mi_mmr_abstract_preset_v1_local";
      const AW_FILTER_KEYS = [
        "div", "subdiv", "ee", "ta", "as",
        "period", "go", "wo", "cost", "hoa",
        "sf", "district", "taluk", "constituency",
        "status", "ae", "aee"
      ];

      let cloudPresetLoaded = false;
      let cloudPresetPromise = null;
      let activePresetMeta = null;

      if (!document.getElementById("mi-mmr-preset-styles")) {
        const st = document.createElement("style");
        st.id = "mi-mmr-preset-styles";
        st.textContent = `
          #aw-preset-controls {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            margin: 0 auto;
          }
          .aw-preset-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0.30rem 0.85rem;
            border-radius: 999px;
            font-family: inherit;
            font-size: 0.76rem;
            font-weight: 800;
            letter-spacing: 0.01em;
            cursor: pointer;
            transition: transform 0.14s ease, box-shadow 0.16s ease, background 0.16s ease, border-color 0.16s ease;
            white-space: nowrap;
            line-height: 1.25;
          }
          .aw-preset-btn:active {
            transform: scale(0.97);
          }
          .aw-preset-btn:disabled {
            opacity: 0.65;
            cursor: wait;
          }
          #aw-preset-save-btn {
            background: linear-gradient(180deg, #1D4ED8 0%, #1E40AF 100%);
            color: #FFFFFF;
            border: 1.5px solid #1E3A8A;
            box-shadow: 0 2px 6px rgba(30, 64, 175, 0.25);
          }
          #aw-preset-save-btn:hover:not(:disabled) {
            background: linear-gradient(180deg, #2563EB 0%, #1D4ED8 100%);
            box-shadow: 0 3px 10px rgba(37, 99, 235, 0.34);
          }
          #aw-preset-save-btn.has-preset {
            background: linear-gradient(180deg, #047857 0%, #065F46 100%);
            border-color: #064E3B;
            box-shadow: 0 2px 6px rgba(4, 120, 87, 0.28);
          }
          #aw-preset-save-btn.has-preset:hover:not(:disabled) {
            background: linear-gradient(180deg, #059669 0%, #047857 100%);
          }
          #aw-preset-reset-btn {
            background: #FFFFFF;
            color: #B91C1C;
            border: 1.5px solid #FCA5A5;
            box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
          }
          #aw-preset-reset-btn:hover:not(:disabled) {
            background: #FEF2F2;
            border-color: #DC2626;
            color: #991B1B;
          }
          .aw-preset-dot {
            display: inline-block;
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #86EFAC;
            box-shadow: 0 0 0 2px rgba(134, 239, 172, 0.35);
          }
          html.is-mobile-phone #aw-preset-controls {
            margin: 0;
          }
        `;
        document.head.appendChild(st);
      }

      function getFbUrlSafe() {
        if (typeof getFirebaseBaseUrl === "function") return getFirebaseBaseUrl();
        if (typeof CONFIG !== "undefined" && CONFIG.FIREBASE_DB_URL) {
          return String(CONFIG.FIREBASE_DB_URL).trim().replace(/\/+$/, "");
        }
        return "";
      }

      function normalizePresetPayload(raw) {
        if (!raw || typeof raw !== "object" || raw.active !== true) return null;
        const filters = {};
        AW_FILTER_KEYS.forEach((k) => {
          const arr = raw.awFilters && Array.isArray(raw.awFilters[k]) ? raw.awFilters[k] : [];
          filters[k] = arr.map((v) => String(v)).filter(Boolean);
        });
        const costRaw = raw.awCostRange && typeof raw.awCostRange === "object" ? raw.awCostRange : {};
        const validModes = ["division", "constituency", "cabs", "scptsp"];
        const grp = validModes.includes(raw.awAbstractBy) ? raw.awAbstractBy : "division";
        return {
          active: true,
          awFilters: filters,
          awCostRange: {
            min: String(costRaw.min ?? "").trim(),
            max: String(costRaw.max ?? "").trim()
          },
          awAbstractBy: grp,
          allWorksOverdueOnly: Boolean(raw.allWorksOverdueOnly),
          awHiddenCols: Array.isArray(raw.awHiddenCols)
            ? raw.awHiddenCols.map((n) => Number(n)).filter((n) => Number.isFinite(n))
            : [],
          awCabsHiddenCols: Array.isArray(raw.awCabsHiddenCols)
            ? raw.awCabsHiddenCols.map((n) => Number(n)).filter((n) => Number.isFinite(n))
            : [],
          filtersHidden: Boolean(raw.filtersHidden),
          savedAt: String(raw.savedAt || "")
        };
      }

      function captureCurrentPreset() {
        const filters = {};
        AW_FILTER_KEYS.forEach((k) => {
          const arr = STATE?.awFilters && Array.isArray(STATE.awFilters[k]) ? STATE.awFilters[k] : [];
          filters[k] = [...arr];
        });
        const awSec = document.getElementById("page-allworks");
        const nowStr = new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit", month: "2-digit", year: "numeric",
          hour: "2-digit", minute: "2-digit", hour12: true
        });
        return {
          active: true,
          awFilters: filters,
          awCostRange: {
            min: String(STATE?.awCostRange?.min ?? "").trim(),
            max: String(STATE?.awCostRange?.max ?? "").trim()
          },
          awAbstractBy: STATE?.awAbstractBy || "division",
          allWorksOverdueOnly: Boolean(STATE?.allWorksOverdueOnly),
          awHiddenCols: Array.isArray(STATE?.awHiddenCols) ? [...STATE.awHiddenCols] : [],
          awCabsHiddenCols: Array.isArray(STATE?.awCabsHiddenCols) ? [...STATE.awCabsHiddenCols] : [],
          filtersHidden: Boolean(awSec && awSec.classList.contains("aw-filters-hidden")),
          savedAt: nowStr
        };
      }

      function syncFilterPanelVisibility(shouldHide) {
        const awSec = document.getElementById("page-allworks");
        const toggleBtn = document.getElementById("aw-toggle-filters-btn");
        if (awSec) awSec.classList.toggle("aw-filters-hidden", Boolean(shouldHide));
        if (toggleBtn) {
          toggleBtn.classList.toggle("is-hidden-mode", Boolean(shouldHide));
          toggleBtn.textContent = shouldHide ? "▼ Show Filters" : "▲ Hide Filters";
        }
      }

      function refreshPresetButtonUi(flashMsg) {
        const saveBtn = document.getElementById("aw-preset-save-btn");
        if (!saveBtn) return;
        if (flashMsg) {
          saveBtn.innerHTML = flashMsg;
          return;
        }
        if (activePresetMeta) {
          saveBtn.classList.add("has-preset");
          saveBtn.innerHTML = `<span class="aw-preset-dot" aria-hidden="true"></span><span>Preset</span>`;
          saveBtn.title = `Cloud Preset Active${activePresetMeta.savedAt ? " (Saved: " + activePresetMeta.savedAt + ")" : ""} • Click again to overwrite with current filters & hidden columns`;
        } else {
          saveBtn.classList.remove("has-preset");
          saveBtn.textContent = "Preset";
          saveBtn.title = "Save current filters, grouping & hidden columns to cloud (persists across reloads & all devices)";
        }
      }

      function applyPresetToState(preset, rerenderIfVisible = true) {
        if (!preset || typeof STATE === "undefined") return;
        AW_FILTER_KEYS.forEach((k) => {
          STATE.awFilters[k] = [...(preset.awFilters[k] || [])];
        });
        STATE.awHoaDefaultApplied = true;
        STATE.awCostRange = {
          min: preset.awCostRange?.min || "",
          max: preset.awCostRange?.max || ""
        };
        STATE.awAbstractBy = preset.awAbstractBy || "division";
        STATE.allWorksOverdueOnly = Boolean(preset.allWorksOverdueOnly);
        STATE.awHiddenCols = [...(preset.awHiddenCols || [])];
        STATE.awCabsHiddenCols = [...(preset.awCabsHiddenCols || [])];
        syncFilterPanelVisibility(preset.filtersHidden);
        if (typeof syncAwCostInputsUi === "function") syncAwCostInputsUi();

        activePresetMeta = preset;
        refreshPresetButtonUi();

        if (
          rerenderIfVisible &&
          STATE.activePage === "allworks" &&
          Array.isArray(STATE.masterRows) &&
          STATE.masterRows.length > 0 &&
          typeof renderAllWorksPage === "function"
        ) {
          renderAllWorksPage();
        }
      }

      async function savePresetToCloud() {
        const adminPass = typeof window.getMiAdminPass === "function"
          ? window.getMiAdminPass("save shared cloud Preset")
          : "";
        if (!adminPass) return;

        const saveBtn = document.getElementById("aw-preset-save-btn");
        const payload = captureCurrentPreset();
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = "Saving...";
        }

        const fbUrl = getFbUrlSafe();
        let cloudOk = false;
        if (fbUrl) {
          try {
            const resp = await fbWrite(PRESET_CLOUD_PATH, "PUT", payload, { timeoutMs: 8000, adminPass });
            if (resp && resp.status === 403) {
              if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
              alert("Incorrect admin password. Cloud preset was not updated.");
              if (saveBtn) {
                saveBtn.disabled = false;
                refreshPresetButtonUi();
              }
              return;
            }
            cloudOk = Boolean(resp && resp.ok);
          } catch (err) {
            console.warn("MMR Preset cloud save failed:", err);
          }
        }

        try { localStorage.setItem(PRESET_LOCAL_KEY, JSON.stringify(payload)); } catch (_) {}
        activePresetMeta = payload;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.classList.add("has-preset");
          refreshPresetButtonUi(cloudOk ? "Preset Saved ✓" : "Saved Locally ✓");
          setTimeout(() => refreshPresetButtonUi(), 1800);
        }
      }

      async function resetToDefaultFilters() {
        const resetBtn = document.getElementById("aw-preset-reset-btn");
        const hadCloudPreset = Boolean(activePresetMeta);
        let adminPass = "";

        if (hadCloudPreset && typeof window.getMiAdminPass === "function") {
          adminPass = window.getMiAdminPass("clear the shared cloud Preset (or click Cancel to reset only your view)");
        }

        if (resetBtn) {
          resetBtn.disabled = true;
          resetBtn.textContent = "Resetting...";
        }

        // Restore default MMR Meeting Abstract filters on this screen
        AW_FILTER_KEYS.forEach((k) => { STATE.awFilters[k] = []; });
        STATE.awHoaDefaultApplied = false;
        STATE.awCostRange = { min: "", max: "" };
        STATE.awAbstractBy = "division";
        STATE.allWorksOverdueOnly = false;
        STATE.awHiddenCols = [];
        STATE.awCabsHiddenCols = [];
        syncFilterPanelVisibility(false);
        if (typeof syncAwCostInputsUi === "function") syncAwCostInputsUi();

        if (
          Array.isArray(STATE.masterRows) &&
          STATE.masterRows.length > 0 &&
          typeof renderAllWorksPage === "function"
        ) {
          renderAllWorksPage();
        }

        // Clear shared cloud preset only when admin password is provided
        const fbUrl = getFbUrlSafe();
        if (fbUrl && adminPass) {
          try {
            const resp = await fbWrite(PRESET_CLOUD_PATH, "DELETE", undefined, { timeoutMs: 8000, adminPass });
            if (resp && resp.status === 403) {
              if (typeof window.clearMiAdminPass === "function") window.clearMiAdminPass();
              alert("Incorrect admin password. Your screen was reset, but the shared cloud preset was kept.");
            } else if (resp && resp.ok) {
              activePresetMeta = null;
              try { localStorage.removeItem(PRESET_LOCAL_KEY); } catch (_) {}
              refreshPresetButtonUi();
            }
          } catch (err) {
            console.warn("MMR Preset cloud delete failed:", err);
          }
        }

        if (resetBtn) {
          resetBtn.disabled = false;
          resetBtn.textContent = "Reset ✓";
          setTimeout(() => { resetBtn.textContent = "Reset"; }, 1500);
        }
      }

      async function loadPresetFromCloud(applyOnFinish = true) {
        if (cloudPresetPromise) return cloudPresetPromise;
        cloudPresetPromise = (async () => {
          const fbUrl = getFbUrlSafe();
          let loaded = null;
          let cloudChecked = false;

          if (fbUrl) {
            try {
              const fetcher = typeof fetchWithTimeout === "function"
                ? (u, o) => fetchWithTimeout(u, o, 6500)
                : (u, o) => fetch(u, o);
              const resp = await fetcher(`${fbUrl}/${PRESET_CLOUD_PATH}.json`, { cache: "no-store" });
              if (resp && resp.ok) {
                cloudChecked = true;
                const data = await resp.json();
                loaded = normalizePresetPayload(data);
              }
            } catch (err) {
              console.warn("MMR Preset cloud fetch failed, checking local fallback:", err);
            }
          }

          if (cloudChecked) {
            if (loaded) {
              try { localStorage.setItem(PRESET_LOCAL_KEY, JSON.stringify(loaded)); } catch (_) {}
            } else {
              try { localStorage.removeItem(PRESET_LOCAL_KEY); } catch (_) {}
            }
          } else {
            try {
              const rawLocal = localStorage.getItem(PRESET_LOCAL_KEY);
              if (rawLocal) loaded = normalizePresetPayload(JSON.parse(rawLocal));
            } catch (_) {}
          }

          cloudPresetLoaded = true;
          cloudPresetPromise = null;
          if (loaded && applyOnFinish) {
            applyPresetToState(loaded, true);
          } else if (!loaded) {
            activePresetMeta = null;
            refreshPresetButtonUi();
          }
          return loaded;
        })();
        return cloudPresetPromise;
      }

      function mountPresetButtons() {
        const titleEl = document.getElementById("p4-section-title");
        const badgeEl = document.getElementById("p4-scope-badge");
        const banner = titleEl?.parentElement;
        if (!banner || !badgeEl || document.getElementById("aw-preset-controls")) return;

        const wrap = document.createElement("div");
        wrap.id = "aw-preset-controls";
        wrap.innerHTML = `
          <button type="button" id="aw-preset-save-btn" class="aw-preset-btn" title="Save current filters, grouping &amp; hidden columns to cloud (persists across reloads &amp; all devices)">Preset</button>
          <button type="button" id="aw-preset-reset-btn" class="aw-preset-btn" title="Reset all filters &amp; hidden columns back to default (clears saved cloud preset)">Reset</button>
        `;
        banner.insertBefore(wrap, badgeEl);

        wrap.querySelector("#aw-preset-save-btn")?.addEventListener("click", savePresetToCloud);
        wrap.querySelector("#aw-preset-reset-btn")?.addEventListener("click", resetToDefaultFilters);
        refreshPresetButtonUi();
      }

      function boot() {
        mountPresetButtons();
        window.__miWhenReady(function () { loadPresetFromCloud(true); });

        // If user opens MMR Meeting Abstract before initial cloud fetch finishes, wait & apply
        document.getElementById("allworks-switch-btn")?.addEventListener("click", () => {
          if (!cloudPresetLoaded) loadPresetFromCloud(true);
        });
      }

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
      } else {
        boot();
      }
    })();
  