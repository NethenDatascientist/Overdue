
    (function initMmrDailyHistoryArchive() {
      if (window.__miHistoryArchiveInit) return;
      window.__miHistoryArchiveInit = true;

      const HISTORY_ROOT = "mi_history_v1";
      const RETENTION_DAYS = 365; // 1 full year retention
      const NIGHTLY_START_HOUR_IST = 20; // Save automatically every evening after 9:00 PM IST
      
      const CONTENT_HASH_FIELDS = [
        "sheet_name", "work_name", "division_name", "subdivision_name",
        "district_name", "taluk_name", "constituency_name",
        "ee_name", "ta_name", "as_name", "so_name", "aee_name",
        "status_raw", "start_date", "target_date", "actual_date",
        "hoa", "go_fy", "wo_fy", "est_cost", "contract_amt", "revised_est",
        "exp_mar26", "exp_2627", "total_exp", "pending_bill", "bal_to_complete",
        "is_new_work", "bescom_reg", "achukattu", "go_no", "go_date_str",
        "ts_no", "ts_date", "contractor_name", "project_duration",
        "wo_date_str", "approved_year"
      ];

      let historyIndex = {};
      let indexLoaded = false;
      let activeArchiveKey = "LIVE";
      let liveBackup = null;

      // Fast multi-tier cache for Past Date Abstracts (Memory + IndexedDB)
      const SNAP_DB_NAME = "MI_History_Snapshots_DB_v1";
      const SNAP_STORE = "snaps";
      const archiveMemCache = new Map(); // key -> { hash, unpacked, collapsedRows }
      const archiveInflight = new Map(); // key -> Promise<cacheEntry>
      let snapDbPromise = null;
      let prefetchStarted = false;

      function openSnapDB() {
        if (snapDbPromise) return snapDbPromise;
        if (typeof indexedDB === "undefined") return Promise.resolve(null);
        snapDbPromise = new Promise((resolve) => {
          try {
            const reqDb = indexedDB.open(SNAP_DB_NAME, 1);
            reqDb.onupgradeneeded = () => {
              const db = reqDb.result;
              if (!db.objectStoreNames.contains(SNAP_STORE)) {
                db.createObjectStore(SNAP_STORE);
              }
            };
            reqDb.onsuccess = () => resolve(reqDb.result);
            reqDb.onerror = () => resolve(null);
          } catch (_) {
            resolve(null);
          }
        });
        return snapDbPromise;
      }

      async function idbGetSnap(key) {
        const db = await openSnapDB();
        if (!db) return null;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction(SNAP_STORE, "readonly");
            const r = tx.objectStore(SNAP_STORE).get(key);
            r.onsuccess = () => resolve(r.result || null);
            r.onerror = () => resolve(null);
          } catch (_) {
            resolve(null);
          }
        });
      }

      async function idbPutSnap(key, val) {
        const db = await openSnapDB();
        if (!db) return;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction(SNAP_STORE, "readwrite");
            tx.objectStore(SNAP_STORE).put(val, key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch (_) {
            resolve();
          }
        });
      }

      async function idbClearSnaps() {
        const db = await openSnapDB();
        if (!db) return;
        return new Promise((resolve) => {
          try {
            const tx = db.transaction(SNAP_STORE, "readwrite");
            tx.objectStore(SNAP_STORE).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch (_) {
            resolve();
          }
        });
      }

      if (!document.getElementById("mi-history-archive-styles")) {
        const st = document.createElement("style");
        st.id = "mi-history-archive-styles";
        st.textContent = `
          div:has(> #aw-history-controls-group) {
            flex: 1 1 100%;
            width: 100%;
            align-items: center;
          }
          #aw-history-controls-group {
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            margin-right: auto;
          }
          #aw-history-picker-wrap {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            width: auto;
            max-width: 100%;
            background: #FFFFFF;
            border: 1.5px solid #93C5FD;
            border-radius: 10px;
            padding: 0.40rem 0.85rem;
            box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
            transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
          }
          #aw-history-picker-wrap:hover {
            border-color: #2563EB;
            box-shadow: 0 3px 10px rgba(37, 99, 235, 0.14);
          }
          #aw-history-picker-wrap.is-archive {
            background: #FFFBEB;
            border-color: #D97706;
            box-shadow: 0 2px 8px rgba(217, 119, 6, 0.22);
          }
          .aw-history-lbl {
            font-family: 'Montserrat', 'Inter', sans-serif;
            font-size: 0.84rem;
            font-weight: 800;
            letter-spacing: -0.01em;
            color: #1E3A8A;
            white-space: nowrap;
            flex-shrink: 0;
          }
          #aw-history-picker-wrap.is-archive .aw-history-lbl {
            color: #92400E;
          }
          #aw-history-select {
            width: 215px;
            max-width: 235px;
            min-width: 155px;
            border: none;
            border-left: 1.5px solid #CBD5E1;
            padding-left: 8px;
            background: transparent;
            font-family: 'Inter', sans-serif;
            font-size: 0.84rem;
            font-weight: 700;
            color: #0F172A;
            outline: none;
            cursor: pointer;
            text-overflow: ellipsis;
          }
          #aw-history-restart-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0.44rem 0.90rem;
            border-radius: 10px;
            border: 1.5px solid #FCA5A5;
            background: #FFFFFF;
            color: #991B1B;
            font-family: 'Inter', sans-serif;
            font-size: 0.82rem;
            font-weight: 800;
            cursor: pointer;
            white-space: nowrap;
            box-shadow: 0 2px 6px rgba(15, 23, 42, 0.07);
            transition: background 0.15s ease, border-color 0.15s ease, transform 0.14s ease, color 0.15s ease;
          }
          #aw-history-restart-btn:hover:not(:disabled) {
            background: #FEF2F2;
            border-color: #DC2626;
            color: #7F1D1D;
            transform: translateY(-1px);
          }
          #aw-history-restart-btn:disabled {
            opacity: 0.65;
            cursor: wait;
            transform: none;
          }
          #aw-history-restart-btn.is-done {
            background: #ECFDF5;
            border-color: #34D399;
            color: #065F46;
          }
          #aw-archive-banner {
            display: none;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
            background: linear-gradient(90deg, #FEF3C7 0%, #FFFBEB 100%);
            border: 1.5px solid #F59E0B;
            border-left: 5px solid #B45309;
            border-radius: 9px;
            padding: 8px 14px;
            margin-bottom: 10px;
            color: #78350F;
            font-size: 0.82rem;
            font-weight: 700;
          }
          #aw-archive-banner.open {
            display: flex;
          }
          #aw-archive-back-btn {
            padding: 5px 14px;
            border-radius: 999px;
            border: 1px solid #B45309;
            background: #B45309;
            color: #FFFFFF;
            font-family: inherit;
            font-size: 0.76rem;
            font-weight: 800;
            cursor: pointer;
            white-space: nowrap;
          }
          #aw-archive-back-btn:hover {
            background: #92400E;
          }
          html.is-mobile-phone #aw-history-controls-group {
            grid-column: 1 / -1 !important;
            order: 1 !important;
            width: 100% !important;
            margin-right: 0 !important;
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 6px !important;
          }
          html.is-mobile-phone #aw-history-controls-group #aw-history-picker-wrap {
            flex: 1 1 200px !important;
            width: auto !important;
            min-width: 0 !important;
            padding: 7px 10px !important;
          }
          html.is-mobile-phone #aw-history-controls-group .aw-history-lbl {
            font-size: 0.78rem !important;
          }
          html.is-mobile-phone #aw-history-controls-group #aw-history-select {
            flex: 1 1 auto !important;
            width: auto !important;
            min-width: 0 !important;
            max-width: none !important;
            font-size: 0.79rem !important;
          }
          html.is-mobile-phone #aw-history-restart-btn {
            padding: 7px 11px !important;
            font-size: 0.76rem !important;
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

      function req(url, opts = {}, ms = 12000) {
        if (typeof fetchWithTimeout === "function") return fetchWithTimeout(url, opts, ms);
        return fetch(url, opts);
      }

      function getNowISTParts() {
        const ist = new Date(Date.now() + 19800000);
        const y = ist.getUTCFullYear();
        const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
        const d = String(ist.getUTCDate()).padStart(2, "0");
        const hour = ist.getUTCHours();
        return { iso: `${y}-${m}-${d}`, dmy: `${d}/${m}/${y}`, hour };
      }

      function isoToSlash(iso) {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || "-");
      }

      function isoToDash(iso) {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || "-");
      }

      function shiftIsoDate(iso, deltaDays) {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return iso;
        const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
        const y = dt.getUTCFullYear();
        const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
        const d = String(dt.getUTCDate()).padStart(2, "0");
        return `${y}-${mo}-${d}`;
      }

      function formatEntryLabel(entry) {
        if (!entry) return "";
        const f = isoToSlash(entry.from);
        const t = isoToSlash(entry.to);
        if (entry.from && entry.to && entry.from !== entry.to) {
          return `${f} to ${t} (Same data / No edits)`;
        }
        return `${f} (Saved snapshot)`;
      }

      function bytesToB64(bytes) {
        let bin = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
      }

      function b64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }

      async function gzipText(str) {
        const raw = new TextEncoder().encode(str);
        if (typeof CompressionStream !== "undefined") {
          try {
            const cs = new CompressionStream("gzip");
            const w = cs.writable.getWriter();
            w.write(raw);
            w.close();
            const buf = await new Response(cs.readable).arrayBuffer();
            return { fmt: "gzip", data: bytesToB64(new Uint8Array(buf)) };
          } catch (_) {}
        }
        return { fmt: "raw", data: bytesToB64(raw) };
      }

      async function ungzipText(b64, fmt) {
        const bytes = b64ToBytes(b64);
        if (fmt === "gzip" && typeof DecompressionStream !== "undefined") {
          const ds = new DecompressionStream("gzip");
          const w = ds.writable.getWriter();
          w.write(bytes);
          w.close();
          const buf = await new Response(ds.readable).arrayBuffer();
          return new TextDecoder().decode(buf);
        }
        return new TextDecoder().decode(bytes);
      }

      async function packArchiveSnapshot(masterRows, grantMap, todayStr, lastSynced) {
        const keySet = new Set();
        (masterRows || []).forEach((r) => {
          if (r && typeof r === "object") Object.keys(r).forEach((k) => keySet.add(k));
        });
        const keys = Array.from(keySet);
        const strMap = new Map();
        const strList = [];
        const intern = (v) => {
          if (typeof v !== "string") return v;
          let idx = strMap.get(v);
          if (idx === undefined) {
            idx = strList.length;
            strList.push(v);
            strMap.set(v, idx);
          }
          return idx;
        };
        const rows = (masterRows || []).map((r) =>
          keys.map((k) => {
            const v = r[k];
            if (typeof v === "string") return ["$", intern(v)];
            return v === undefined ? null : v;
          })
        );
        const json = JSON.stringify({
          v: 1,
          todayStr: todayStr || "",
          lastSynced: lastSynced || "",
          grantMap: grantMap || {},
          keys,
          strList,
          rows
        });
        const comp = await gzipText(json);
        return { v: 1, fmt: comp.fmt, data: comp.data };
      }

      async function unpackArchiveSnapshot(wrapper) {
        if (!wrapper || !wrapper.data) return null;
        const json = await ungzipText(wrapper.data, wrapper.fmt || "gzip");
        const parsed = JSON.parse(json);
        const keys = parsed.keys || [];
        const keyLen = keys.length;
        const strList = parsed.strList || [];
        const rawRows = parsed.rows || [];
        const rowLen = rawRows.length;
        const masterRows = new Array(rowLen);
        for (let rIdx = 0; rIdx < rowLen; rIdx++) {
          const arr = rawRows[rIdx];
          const obj = {};
          for (let i = 0; i < keyLen; i++) {
            const cell = arr[i];
            obj[keys[i]] = (Array.isArray(cell) && cell[0] === "$") ? strList[cell[1]] : cell;
          }
          masterRows[rIdx] = obj;
        }
        return {
          masterRows,
          grantMap: parsed.grantMap || {},
          todayStr: parsed.todayStr || "",
          lastSynced: parsed.lastSynced || ""
        };
      }

      // Fingerprint strictly from spreadsheet values (ignores daily ticking dates/overdue_by)
      async function computeSpreadsheetFingerprint(masterRows, grantMap) {
        const parts = [];
        (masterRows || []).forEach((r) => {
          if (!r) return;
          const rowVals = CONTENT_HASH_FIELDS.map((f) => {
            const v = r[f];
            return v === null || v === undefined ? "" : String(v).trim();
          });
          parts.push(rowVals.join("\u001f"));
        });
        const gKeys = Object.keys(grantMap || {}).sort();
        gKeys.forEach((k) => parts.push(`G:${k}=${JSON.stringify(grantMap[k])}`));
        const canonical = parts.join("\u001e");

        if (window.crypto && window.crypto.subtle) {
          const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
          return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
        }
        let h1 = 0x811c9dc5, h2 = 0x811c9dc5;
        for (let i = 0; i < canonical.length; i++) {
          const c = canonical.charCodeAt(i);
          h1 = Math.imul(h1 ^ c, 0x01000193);
          h2 = Math.imul(h2 ^ (c + i), 0x01000193);
        }
        return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${canonical.length}`;
      }

      // Called automatically by GitHub Actions after sync (runs >= 9:00 PM IST or when force=true)
      window.__runNightlyArchiveIfDue = async function runNightlyArchiveIfDue(force = false, adminPass = "") {
        const fbUrl = getFbUrlSafe();
        if (!fbUrl) return { status: "skipped", reason: "No Firebase URL" };
        if (!Array.isArray(STATE?.masterRows) || !STATE.masterRows.length) {
          return { status: "skipped", reason: "No masterRows loaded" };
        }

        const params = new URLSearchParams(window.location.search);
        const forceParam = force || params.get("archive") === "1";
        const { iso: todayIso, dmy: todayDmy, hour: istHour } = getNowISTParts();

        if (!forceParam && istHour < NIGHTLY_START_HOUR_IST) {
          return { status: "skipped", reason: `IST hour is ${istHour} (< 21:00)` };
        }

        const hash = await computeSpreadsheetFingerprint(STATE.masterRows, STATE.grantMap || {});
        const nowLabel = new Date().toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit", month: "2-digit", year: "numeric",
          hour: "2-digit", minute: "2-digit", hour12: true
        });

        let idx = {};
        try {
          const rIdx = await req(`${fbUrl}/${HISTORY_ROOT}/index.json`, { cache: "no-store" }, 9000);
          if (rIdx.ok) {
            const raw = await rIdx.json();
            if (raw && typeof raw === "object") idx = raw;
          }
        } catch (err) {
          console.warn("History index fetch error:", err);
        }

        const keysDesc = Object.keys(idx).sort().reverse();
        const latestKey = keysDesc[0] || null;
        const latest = latestKey ? idx[latestKey] : null;
        let action = "saved_new";

        if (latest && latest.hash === hash) {
          if (latest.to !== todayIso && todayIso > latest.to) {
            // Zero spreadsheet edits: extend date range only (0 bytes duplicated!)
            latest.to = todayIso;
            latest.lastCheckedAt = nowLabel;
            await fbWrite(`${HISTORY_ROOT}/index/${latestKey}`, "PUT", latest, { timeoutMs: 9000, adminPass });
            action = `extended_no_edits (${latest.from} -> ${todayIso})`;
          } else {
            action = `already_up_to_date (${latest.from} -> ${latest.to})`;
          }
        } else {
          // Handle rare late edit after today was already folded into an earlier no-edit range
          if (latest && latest.to === todayIso && latest.from < todayIso) {
            latest.to = shiftIsoDate(todayIso, -1);
            await fbWrite(`${HISTORY_ROOT}/index/${latestKey}`, "PUT", latest, { timeoutMs: 9000, adminPass });
          }

          const packed = await packArchiveSnapshot(
            STATE.masterRows,
            STATE.grantMap || {},
            isoToDash(todayIso),
            STATE.lastSynced || nowLabel
          );
          const putSnap = await fbWrite(`${HISTORY_ROOT}/snaps/${todayIso}`, "PUT", packed, { timeoutMs: 25000, adminPass });
          if (!putSnap.ok) throw new Error(`Archive snapshot upload failed (${putSnap.status})`);

          const newEntry = {
            from: todayIso,
            to: todayIso,
            hash,
            rows: STATE.masterRows.length,
            savedAt: nowLabel,
            lastCheckedAt: nowLabel
          };
          idx[todayIso] = newEntry;
          await fbWrite(`${HISTORY_ROOT}/index/${todayIso}`, "PUT", newEntry, { timeoutMs: 9000, adminPass });
          action = `saved_new_snapshot (${todayDmy}, ${STATE.masterRows.length} rows)`;
        }

        // Auto-prune snapshots older than 365 days (1 full year)
        const cutoffIso = shiftIsoDate(todayIso, -RETENTION_DAYS);
        let pruned = 0;
        for (const k of Object.keys(idx)) {
          const endIso = idx[k]?.to || k;
          if (endIso < cutoffIso) {
            await fbWrite(`${HISTORY_ROOT}/snaps/${k}`, "DELETE", undefined, { timeoutMs: 8000, adminPass }).catch(() => {});
            await fbWrite(`${HISTORY_ROOT}/index/${k}`, "DELETE", undefined, { timeoutMs: 8000, adminPass }).catch(() => {});
            pruned++;
          }
        }

        return { status: "ok", action, pruned, date: todayIso };
      };

      // Skip UI mounting during headless autosync
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;

      function updateArchiveBanner() {
        const banner = document.getElementById("aw-archive-banner");
        const pickerWrap = document.getElementById("aw-history-picker-wrap");
        const sel = document.getElementById("aw-history-select");
        if (sel && sel.value !== activeArchiveKey) sel.value = activeArchiveKey;

        if (activeArchiveKey === "LIVE") {
          banner?.classList.remove("open");
          pickerWrap?.classList.remove("is-archive");
          return;
        }
        const entry = historyIndex[activeArchiveKey];
        const label = formatEntryLabel(entry) || isoToSlash(activeArchiveKey);
        const savedInfo = entry?.savedAt ? ` • Captured: ${entry.savedAt}` : "";
        const txtEl = document.getElementById("aw-archive-banner-text");
        if (txtEl) {
          txtEl.innerHTML = `📦 Viewing Archived Abstract: <u>${label}</u>${savedInfo} (Live data is untouched)`;
        }
        banner?.classList.add("open");
        pickerWrap?.classList.add("is-archive");
      }

      async function getCachedOrFetchArchive(key, { silent = false } = {}) {
        const entry = historyIndex[key] || null;
        const expectedHash = entry?.hash || "";

        // 1. Instant Memory Cache hit (0ms network, 0ms gunzip, 0ms collapsePackageRows)
        const mem = archiveMemCache.get(key);
        if (mem && (!expectedHash || mem.hash === expectedHash)) {
          return mem;
        }

        // Deduplicate concurrent fetches for the same snapshot key
        if (archiveInflight.has(key)) {
          return archiveInflight.get(key);
        }

        const task = (async () => {
          let wrapper = null;

          // 2. Persistent IndexedDB hit (instant across page reloads, zero Firebase round-trip)
          const localRec = await idbGetSnap(key);
          if (localRec && localRec.wrapper && localRec.wrapper.data && (!expectedHash || localRec.hash === expectedHash)) {
            wrapper = localRec.wrapper;
          }

          // 3. Network fetch from Firebase only on true cold miss
          if (!wrapper) {
            const fbUrl = getFbUrlSafe();
            if (!fbUrl) throw new Error("Firebase URL not configured.");
            const resp = await req(`${fbUrl}/${HISTORY_ROOT}/snaps/${key}.json`, { cache: "default" }, 15000);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            wrapper = await resp.json();
            if (!wrapper || !wrapper.data) throw new Error("Archived snapshot is empty.");
            idbPutSnap(key, { hash: expectedHash, wrapper, cachedAt: Date.now() }).catch(() => {});
          }

          const unpacked = await unpackArchiveSnapshot(wrapper);
          if (!unpacked || !Array.isArray(unpacked.masterRows) || !unpacked.masterRows.length) {
            throw new Error("Archived snapshot is empty.");
          }

          const collapsedRows = typeof collapsePackageRows === "function"
            ? collapsePackageRows(unpacked.masterRows)
            : unpacked.masterRows;

          const cachedObj = { hash: expectedHash, unpacked, collapsedRows };
          archiveMemCache.set(key, cachedObj);
          return cachedObj;
        })().finally(() => {
          archiveInflight.delete(key);
        });

        archiveInflight.set(key, task);
        if (silent) {
          return task.catch(() => null);
        }
        return task;
      }

      // Silently warm the 2 most recent past snapshots in idle time so clicking them is instant
      function scheduleRecentSnapshotPrefetch() {
        if (prefetchStarted) return;
        const keysDesc = Object.keys(historyIndex || {}).sort().reverse().slice(0, 2);
        if (!keysDesc.length) return;
        prefetchStarted = true;

        const runWarmup = async () => {
          for (let i = 0; i < keysDesc.length; i++) {
            const k = keysDesc[i];
            if (archiveMemCache.has(k)) continue;
            await getCachedOrFetchArchive(k, { silent: true });
            await new Promise((r) => setTimeout(r, 350));
          }
        };

        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(() => { runWarmup(); }, { timeout: 3500 });
        } else {
          setTimeout(() => { runWarmup(); }, 1800);
        }
      }

      function restoreLiveState(rerender = true) {
        if (activeArchiveKey === "LIVE" || !liveBackup) {
          activeArchiveKey = "LIVE";
          updateArchiveBanner();
          return;
        }
        STATE.masterRows = liveBackup.masterRows;
        STATE.grantMap = liveBackup.grantMap;
        STATE.todayStr = liveBackup.todayStr;
        STATE.lastSynced = liveBackup.lastSynced;
        window._awCollapsedCache = liveBackup.collapsedCache || null;
        liveBackup = null;
        activeArchiveKey = "LIVE";
        updateArchiveBanner();
        if (rerender && STATE.activePage === "allworks" && typeof renderAllWorksPage === "function") {
          renderAllWorksPage();
        }
      }

      async function loadArchiveIntoAbstract(key) {
        if (!key || key === "LIVE") {
          restoreLiveState(true);
          return;
        }
        const fbUrl = getFbUrlSafe();
        const sel = document.getElementById("aw-history-select");
        if (!fbUrl) {
          alert("Firebase URL not configured.");
          if (sel) sel.value = activeArchiveKey;
          return;
        }

        const entry = historyIndex[key];
        const expectedHash = entry?.hash || "";
        const cachedMem = archiveMemCache.get(key);
        const isHotHit = Boolean(cachedMem && (!expectedHash || cachedMem.hash === expectedHash));

        const applySnapshot = (rec) => {
          const { unpacked, collapsedRows } = rec;
          if (!liveBackup) {
            liveBackup = {
              masterRows: STATE.masterRows,
              grantMap: STATE.grantMap,
              todayStr: STATE.todayStr,
              lastSynced: STATE.lastSynced,
              collapsedCache: window._awCollapsedCache
            };
          }

          STATE.masterRows = unpacked.masterRows;
          STATE.grantMap = unpacked.grantMap;
          STATE.todayStr = entry?.to ? isoToDash(entry.to) : (unpacked.todayStr || isoToDash(key));
          STATE.lastSynced = entry?.savedAt || unpacked.lastSynced || isoToSlash(key);
          // Reuse pre-collapsed rows directly so renderAllWorksPage skips collapsePackageRows()
          window._awCollapsedCache = { ref: STATE.masterRows, rows: collapsedRows };
          activeArchiveKey = key;

          updateArchiveBanner();
          if (typeof renderAllWorksPage === "function") renderAllWorksPage();
        };

        // Hot cache hit: swap instantly (<50ms) with no loading screen
        if (isHotHit) {
          applySnapshot(cachedMem);
          return;
        }

        if (sel) sel.disabled = true;
        const showLoader = Boolean(window.miTransitionLoader && typeof window.miTransitionLoader.show === "function");
        if (showLoader) {
          window.miTransitionLoader.show(`Loading ${isoToSlash(key)} snapshot…`, false);
        }
        try {
          const rec = await getCachedOrFetchArchive(key, { silent: false });
          applySnapshot(rec);
        } catch (err) {
          console.error("Archive load failed:", err);
          alert("Could not load archived snapshot: " + (err?.message || err));
          if (sel) sel.value = activeArchiveKey;
        } finally {
          if (showLoader) window.miTransitionLoader.hide();
          if (sel) sel.disabled = false;
        }
      }

      async function restartArchiveSaving() {
        const entered = window.prompt("Admin Only — Enter password to Restart Saving (clears saved Past Date Abstracts and starts fresh from today):");
        if (entered === null || !String(entered).trim()) return;
        const ok = window.confirm(
          "This will clear all saved Past Date Abstracts in cloud storage and immediately save today's live data as a fresh Day-1 snapshot. Continue?"
        );
        if (!ok) return;

        const btn = document.getElementById("aw-history-restart-btn");
        const sel = document.getElementById("aw-history-select");
        if (btn) {
          btn.disabled = true;
          btn.classList.remove("is-done");
          btn.textContent = "Restarting...";
        }
        if (sel) sel.disabled = true;

        try {
          if (activeArchiveKey !== "LIVE") restoreLiveState(false);

          const delResp = await fbWrite(HISTORY_ROOT, "DELETE", undefined, { timeoutMs: 12000, adminPass: String(entered).trim() });
          if (delResp.status === 403) {
            alert("Incorrect password. Action cancelled.");
            return;
          }
          if (!delResp.ok) throw new Error(`Could not clear old history (HTTP ${delResp.status})`);

          historyIndex = {};
          archiveMemCache.clear();
          prefetchStarted = false;
          await idbClearSnaps();
          activeArchiveKey = "LIVE";
          indexLoaded = true;
          updateArchiveBanner();

          // Immediately capture today's live data as fresh Day-1 snapshot
          if (typeof window.__runNightlyArchiveIfDue === "function") {
            await window.__runNightlyArchiveIfDue(true, String(entered).trim());
          }
          await fetchHistoryIndex(true);

          if (btn) {
            btn.classList.add("is-done");
            btn.textContent = "✓ Restarted";
            setTimeout(() => {
              btn.classList.remove("is-done");
              btn.textContent = "🔒 Restart Saving";
            }, 2200);
          }
        } catch (err) {
          console.error("Restart archive saving failed:", err);
          alert("Failed to restart archive saving: " + (err?.message || err));
          if (btn) btn.textContent = "🔒 Restart Saving";
        } finally {
          if (btn) btn.disabled = false;
          if (sel) sel.disabled = false;
        }
      }

      function populateHistoryDropdown() {
        const sel = document.getElementById("aw-history-select");
        if (!sel) return;
        const keysDesc = Object.keys(historyIndex || {}).sort().reverse();
        const opts = [`<option value="LIVE">Live (Current Data)</option>`];
        if (!keysDesc.length) {
          opts.push(`<option value="" disabled>No past dates yet (saves 9 PM IST)</option>`);
        } else {
          keysDesc.forEach((k) => {
            const label = formatEntryLabel(historyIndex[k]);
            opts.push(`<option value="${k}">${label}</option>`);
          });
        }
        sel.innerHTML = opts.join("");
        sel.value = activeArchiveKey;
      }

      async function fetchHistoryIndex(force = false) {
        if (indexLoaded && !force) return;
        const fbUrl = getFbUrlSafe();
        if (!fbUrl) return;
        try {
          const resp = await req(`${fbUrl}/${HISTORY_ROOT}/index.json`, { cache: "no-store" }, 8000);
          if (resp.ok) {
            const data = await resp.json();
            historyIndex = (data && typeof data === "object") ? data : {};
            indexLoaded = true;
            populateHistoryDropdown();
            scheduleRecentSnapshotPrefetch();
          }
        } catch (err) {
          console.warn("Could not load archive index:", err);
        }
      }

      function mountHistoryUi() {
        const toggleBtn = document.getElementById("aw-toggle-filters-btn");
        const tableWrap = document.getElementById("p4-allworks-table-wrap");
        if (toggleBtn && !document.getElementById("aw-history-controls-group")) {
          const group = document.createElement("div");
          group.id = "aw-history-controls-group";
          group.innerHTML = `
            <div id="aw-history-picker-wrap" title="View saved daily Past Date Abstracts (1-year history, auto-saved every evening after 9 PM IST when edited)">
              <span class="aw-history-lbl">Past Date Abstract</span>
              <select id="aw-history-select" aria-label="Select past date abstract">
                <option value="LIVE">Live (Current Data)</option>
              </select>
            </div>
            <button type="button" id="aw-history-restart-btn" title="Admin Only: Clear saved past date history and restart saving fresh from today">🔒 Restart Saving</button>
          `;
          toggleBtn.parentElement.insertBefore(group, toggleBtn);
          group.querySelector("#aw-history-select")?.addEventListener("change", (e) => {
            loadArchiveIntoAbstract(e.target.value);
          });
          group.querySelector("#aw-history-restart-btn")?.addEventListener("click", restartArchiveSaving);
        }

        if (tableWrap && !document.getElementById("aw-archive-banner")) {
          const banner = document.createElement("div");
          banner.id = "aw-archive-banner";
          banner.innerHTML = `
            <span id="aw-archive-banner-text"></span>
            <button type="button" id="aw-archive-back-btn">← Return to Live Data</button>
          `;
          tableWrap.parentElement.insertBefore(banner, tableWrap);
          banner.querySelector("#aw-archive-back-btn")?.addEventListener("click", () => restoreLiveState(true));
        }

        populateHistoryDropdown();
      }

      function bindLiveSafetyRestores() {
        const guardIds = [
          "page-switch-btn", "abstract-switch-btn", "allworks-switch-btn",
          "scptsp-switch-btn", "top-sync-btn", "sync-btn"
        ];
        guardIds.forEach((id) => {
          document.getElementById(id)?.addEventListener("click", () => {
            if (activeArchiveKey !== "LIVE") restoreLiveState(false);
          }, true);
        });

        document.addEventListener("click", (e) => {
          if (e.target && e.target.closest && e.target.closest("#mi-live-apply-btn")) {
            liveBackup = null;
            activeArchiveKey = "LIVE";
            updateArchiveBanner();
          }
        }, true);
      }

      function boot() {
        mountHistoryUi();
        bindLiveSafetyRestores();
        window.__miWhenReady(function () { fetchHistoryIndex(false); });
        document.getElementById("allworks-switch-btn")?.addEventListener("click", () => {
          setTimeout(() => {
            if (typeof STATE !== "undefined" && STATE.activePage === "allworks") {
              fetchHistoryIndex(true);
            }
          }, 60);
        });
      }

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
      } else {
        boot();
      }
    })();
  