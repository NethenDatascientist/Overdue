
    (function initMobileProExperience() {
      if (!document.documentElement.classList.contains("is-mobile-phone")) return;
      if (window.__miMobileProInit) return;
      window.__miMobileProInit = true;

      /* --- A. BULLETPROOF MOBILE PDF ENGINE (FIXES iOS SAFARI & ANDROID CHROME) --- */
      if (typeof window.miPrintHtmlAsPdf === "function") {
        const origDesktopPrint = window.miPrintHtmlAsPdf;
        window.miPrintHtmlAsPdf = function (html, fileName = "Report", frameId = "mi-pdf-print-frame", onDone = null) {
          if (!document.documentElement.classList.contains("is-mobile-phone")) {
            return origDesktopPrint(html, fileName, frameId, onDone);
          }

          const safeTitle = typeof miSanitizeFileName === "function"
            ? miSanitizeFileName(fileName, "Report")
            : String(fileName || "Report");

          const stripped = String(html || "").replace(
            /<script>\s*window\.addEventListener\(\s*["']load["'][\s\S]*?window\.print\(\)[\s\S]*?<\/script>/gi,
            ""
          );

          const mobToolbarCss = `<style>
            .mi-mob-top-printbar {
              position: sticky; top: 0; z-index: 99999;
              display: flex; align-items: center; justify-content: space-between; gap: 8px;
              padding: 10px 12px; background: #0F172A; color: #FFFFFF;
              font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif;
              box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
            }
            .mi-mob-top-printbar .pb-title { font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .mi-mob-top-printbar .pb-btns { display: flex; gap: 8px; flex-shrink: 0; }
            .mi-mob-top-printbar button { border: none; border-radius: 8px; padding: 8px 14px; font-size: 13px; font-weight: 800; cursor: pointer; }
            .mi-mob-top-printbar .pb-save { background: #10B981; color: #FFFFFF; }
            .mi-mob-top-printbar .pb-close { background: #334155; color: #FFFFFF; }
            @media print { .mi-mob-top-printbar { display: none !important; } }
          </style>`;

          const mobToolbarHtml = `
            <div class="mi-mob-top-printbar">
              <span class="pb-title">PDF Ready — Tap Save PDF</span>
              <div class="pb-btns">
                <button type="button" class="pb-save" onclick="window.print()">Save / Print PDF</button>
                <button type="button" class="pb-close" onclick="window.close()">✕ Close</button>
              </div>
            </div>`;

          const autoPrintScript = `<script>
            (function(){
              document.title = ${JSON.stringify(safeTitle)};
              var run = function(){ setTimeout(function(){ try { window.focus(); window.print(); } catch(_) {} }, 220); };
              if (document.fonts && document.fonts.ready) {
                Promise.race([document.fonts.ready, new Promise(function(r){ setTimeout(r, 900); })]).then(run);
              } else {
                window.addEventListener("load", run, { once: true });
              }
            })();
          <\/script>`;

          let enhanced = stripped;
          enhanced = /<\/head>/i.test(enhanced)
            ? enhanced.replace(/<\/head>/i, `${mobToolbarCss}</head>`)
            : (mobToolbarCss + enhanced);
          enhanced = /<body[^>]*>/i.test(enhanced)
            ? enhanced.replace(/<body[^>]*>/i, (m) => `${m}${mobToolbarHtml}`)
            : (mobToolbarHtml + enhanced);
          enhanced = /<\/body>/i.test(enhanced)
            ? enhanced.replace(/<\/body>/i, `${autoPrintScript}</body>`)
            : (enhanced + autoPrintScript);

          const finishDone = () => {
            if (typeof onDone === "function") {
              try { onDone(); } catch (_) {}
            }
          };

          // Primary: Open cleanly in a native mobile tab (works on iOS Safari & Android Chrome)
          let win = null;
          try { win = window.open("", "_blank"); } catch (_) {}
          if (win && !win.closed) {
            try {
              win.document.open();
              win.document.write(enhanced);
              win.document.close();
              setTimeout(finishDone, 400);
              return;
            } catch (_) {}
          }

          // Fallback if phone blocks window.open: Full-screen in-page preview sheet
          const oldSheet = document.getElementById("mi-mob-pdf-sheet");
          if (oldSheet) oldSheet.remove();
          const sheet = document.createElement("div");
          sheet.id = "mi-mob-pdf-sheet";
          sheet.innerHTML = `
            <div class="mi-mob-pdf-bar">
              <span style="font-size:0.80rem;font-weight:700;">PDF Preview</span>
              <div style="display:flex;gap:8px;">
                <button type="button" class="mi-mob-pdf-print">Save / Print PDF</button>
                <button type="button" class="mi-mob-pdf-close">✕ Close</button>
              </div>
            </div>
            <iframe title="PDF Preview"></iframe>
          `;
          document.body.appendChild(sheet);
          const ifr = sheet.querySelector("iframe");
          const iDoc = ifr.contentWindow.document;
          iDoc.open();
          iDoc.write(stripped);
          iDoc.close();
          sheet.querySelector(".mi-mob-pdf-print")?.addEventListener("click", () => {
            try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (_) { window.print(); }
          });
          sheet.querySelector(".mi-mob-pdf-close")?.addEventListener("click", () => {
            sheet.remove();
            finishDone();
          });
          setTimeout(finishDone, 400);
        };
      }

      /* --- B. Short Phone-Only Button Labels + Segmented Radio Sync --- */
      function syncSegmentedRadios() {
        document.querySelectorAll(".inline-radio-bar label").forEach((lbl) => {
          const inp = lbl.querySelector('input[type="radio"]');
          if (!inp) return;
          lbl.classList.toggle("mob-seg-active", Boolean(inp.checked));
          if (!lbl.dataset.mobShortDone) {
            lbl.dataset.mobShortDone = "1";
            const txtNode = Array.from(lbl.childNodes).find((n) => n.nodeType === 3 && n.textContent.trim());
            if (txtNode) {
              const raw = txtNode.textContent.trim();
              if (raw === "Assistant Engineer") txtNode.textContent = " AE";
              else if (raw === "Assistant Executive Engineer") txtNode.textContent = " AEE";
              else if (raw === "Highest Overdue Count at Top") txtNode.textContent = " Overdue Count";
              else if (raw === "Highest Overdue Percentage (%) at Top") txtNode.textContent = " Overdue %";
            }
          }
        });
      }

      document.addEventListener("change", (e) => {
        if (e.target && e.target.type === "radio") syncSegmentedRadios();
      });

      function applyMobileShortLabels() {
        const p4Wrap = document.getElementById("aw-toggle-filters-btn")?.parentElement;
        if (p4Wrap) p4Wrap.classList.add("mob-p4-actions-grid");

        const labelMap = {
          "p4-dl-xlsx-btn": "Download Excel",
          "p4-dl-pdf-btn": "Download PDF",
          "p3-dl-xlsx-btn": "Download Excel",
          "p1-summary-dl-pdf-btn": "Download PDF",
          "scp-tsp-dl-xlsx-btn": "Download Excel",
          "scp-tsp-dl-pdf-btn": "Download PDF",
          "scp-tsp-rollover-btn": "🔒 Next Week →",
          "scp-tsp-relock-btn": "🔒 Re-lock",
          "bdm-dl-xlsx-btn": "Download Excel",
          "bdm-dl-pdf-btn": "Download PDF",
          "chronic-dl-xlsx-btn": "Download Excel",
          "chronic-dl-csv-btn": "Download CSV",
          "chronic-close-btn": "✕ Close"
        };
        Object.keys(labelMap).forEach((id) => {
          const el = document.getElementById(id);
          if (el && !el.disabled) el.textContent = labelMap[id];
        });
        document.querySelectorAll("#officer-detail-modal .odm-actions button").forEach((b) => {
          if (b.disabled) return;
          if (/excel|xlsx/i.test(b.textContent)) b.textContent = "Download Excel";
          else if (/pdf/i.test(b.textContent)) b.textContent = "Download PDF";
          else if (/csv/i.test(b.textContent)) b.textContent = "Download CSV";
        });
        const aiStrip = document.querySelector("#page-allworks .mmr-ai-inline-strip");
        if (aiStrip) aiStrip.innerHTML = '<span>🤖</span><span>Ask <b>MI AI</b></span>';
        syncSegmentedRadios();
      }

      /* --- C. Crisp SVG Hamburger & Fixed Drawer State --- */
      const hamBtn = document.getElementById("sidebar-toggle-btn");
if (hamBtn) hamBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="transition:transform 0.2s ease;"><polyline points="9 6 15 12 9 18"/></svg>`;      function syncMobileSidebarState() {
        const sb = document.getElementById("app-sidebar");
        if (!sb) return;
        document.documentElement.classList.toggle("mi-mob-sidebar-open", !sb.classList.contains("collapsed"));
      }
      document.getElementById("sidebar-toggle-btn")?.addEventListener("click", () => setTimeout(syncMobileSidebarState, 15));
      document.addEventListener("click", (e) => {
        if (e.target && e.target.id === "mobile-sidebar-backdrop") setTimeout(syncMobileSidebarState, 15);
      });

      /* --- D. Skip Heavy Plotly SVG for #p1-bar-chart on Phones --- */
      function patchPlotlyForMobile() {
        if (!window.Plotly || window.Plotly.__miMobPatched) return;
        window.Plotly.__miMobPatched = true;
        ["newPlot", "react"].forEach((fn) => {
          const orig = window.Plotly[fn];
          if (typeof orig !== "function") return;
          window.Plotly[fn] = function (gd, ...rest) {
            const el = typeof gd === "string" ? document.getElementById(gd) : gd;
            if (el && el.id === "p1-bar-chart" && document.documentElement.classList.contains("is-mobile-phone")) {
              return Promise.resolve(el);
            }
            return orig.apply(this, [gd, ...rest]);
          };
        });
      }
      patchPlotlyForMobile();
      window.addEventListener("load", patchPlotlyForMobile);

      let mobOfficerSearchVal = "";
      let mobOfficerLimit = 25;
      let mobSumLimit = 25;
      let mobLastScopeSig = "";

      function renderMobileOfficerList(keepLimits = false) {
        const chartEl = document.getElementById("p1-bar-chart");
        if (!chartEl || typeof getFilteredScopeRows !== "function") return;

        const scopeRows = getFilteredScopeRows();
        const viewChoice = document.querySelector('input[name="p1-view"]:checked')?.value || "Assistant Engineer";
        const sortChoice = document.querySelector('input[name="p1-sort"]:checked')?.value || "count";
        const hideZero = document.getElementById("chk-hide-zero")?.checked ?? true;
        const includeUnassigned = document.getElementById("chk-unassigned")?.checked ?? true;
        const isAeeMode = viewChoice !== "Assistant Engineer";
        const groupKey = isAeeMode ? "aee_name" : "so_name";

        const sig = `${scopeRows.length}|${viewChoice}|${sortChoice}|${hideZero}|${includeUnassigned}|${mobOfficerSearchVal}`;
        if (!keepLimits && sig !== mobLastScopeSig) {
          mobOfficerLimit = 25;
          mobSumLimit = 25;
          mobLastScopeSig = sig;
        }

        const map = new Map();
        scopeRows.forEach((r) => {
          const name = r[groupKey];
          if (!name) return;
          if (!includeUnassigned && name === UNASSIGNED_LABEL) return;
          if (!map.has(name)) map.set(name, { name, total: 0, ets: 0, overdue: 0, ongoing: 0 });
          const g = map.get(name);
          g.total += 1;
          g.ets += r.is_status_ets ? 1 : 0;
          g.overdue += r.is_overdue ? 1 : 0;
          g.ongoing += r.is_status_p ? 1 : 0;
        });

        const list = Array.from(map.values()).map((g) => ({
          ...g,
          rest: Math.max(0, g.total - g.overdue - g.ets),
          pct: g.total > 0 ? Number(((g.overdue / g.total) * 100).toFixed(1)) : 0,
          isUnassigned: g.name === UNASSIGNED_LABEL
        }));

        list.sort((a, b) => {
          if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
          if (sortChoice === "pct") return (b.pct - a.pct) || (b.overdue - a.overdue) || (b.total - a.total);
          return (b.overdue - a.overdue) || (b.pct - a.pct) || (b.total - a.total);
        });

        const visible = hideZero ? list.filter((r) => r.overdue > 0 || r.isUnassigned) : list;
        const q = mobOfficerSearchVal.trim().toLowerCase();
        const filtered = q ? visible.filter((r) => String(r.name || "").toLowerCase().includes(q)) : visible;

        const chartBox = chartEl.parentElement;
        if (chartBox && !document.getElementById("mo-toolbar")) {
          const tb = document.createElement("div");
          tb.id = "mo-toolbar";
          tb.className = "mo-toolbar";
          tb.innerHTML = `
            <input type="search" id="mo-officer-search" class="mo-search-input" placeholder="🔍 Search AE / AEE name..." autocomplete="off" />
            <div class="mo-sub-hint">
              <span>Tap any officer to view full details</span>
              <span id="mo-count-badge"></span>
            </div>
          `;
          chartBox.insertBefore(tb, chartEl);
          let tmr = null;
          tb.querySelector("#mo-officer-search")?.addEventListener("input", (e) => {
            mobOfficerSearchVal = e.target.value || "";
            mobOfficerLimit = 25;
            clearTimeout(tmr);
            tmr = setTimeout(() => renderMobileOfficerList(true), 90);
          });
        }

        const badge = document.getElementById("mo-count-badge");
        if (badge) badge.textContent = `${filtered.length} ${isAeeMode ? "AEEs" : "AEs"}`;

        const prevListScroll = keepLimits ? (chartEl.querySelector(".mo-list")?.scrollTop || 0) : 0;
        if (!filtered.length) {
          chartEl.innerHTML = `<div style="padding:20px;text-align:center;font-weight:700;color:#475569;background:#FFF;border-radius:10px;border:1px solid #CBD5E1;">No matching officers found.</div>`;
        } else {
          const shown = filtered.slice(0, mobOfficerLimit);
          const rem = filtered.length - shown.length;
          const moreBtn = rem > 0
            ? `<button type="button" class="mob-load-more-btn" data-mo-more="officers">Show ${Math.min(25, rem)} more (${rem} remaining)</button>`
            : "";
          chartEl.innerHTML = `<div class="mo-list">${shown.map((r, i) => `
            <div class="mo-card${r.overdue === 0 ? " is-zero" : ""}" role="button" tabindex="0" data-mo-name="${escapeHtml(r.name)}" data-mo-aee="${isAeeMode ? "1" : "0"}">
              <div class="mo-card-top">
                <span class="mo-rank">${i + 1}</span>
                <span class="mo-name">${escapeHtml(r.name)}</span>
                <span class="mo-chev" aria-hidden="true">›</span>
              </div>
              <div class="mo-metrics">
                <div class="mo-pill od"><span class="mo-pill-lbl">OD</span><span class="mo-pill-val">${r.overdue}</span></div>
                <div class="mo-pill ets"><span class="mo-pill-lbl">ETS</span><span class="mo-pill-val">${r.ets}</span></div>
                <div class="mo-pill"><span class="mo-pill-lbl">Total</span><span class="mo-pill-val">${r.total}</span></div>
                <div class="mo-pill pct"><span class="mo-pill-lbl">OD %</span><span class="mo-pill-val">${r.pct.toFixed(1)}%</span></div>
              </div>
            </div>
          `).join("")}${moreBtn}</div>`;
          const newList = chartEl.querySelector(".mo-list");
          if (newList && prevListScroll > 0) newList.scrollTop = prevListScroll;
        }

        if (!chartEl.dataset.moClickBound) {
          chartEl.dataset.moClickBound = "1";
          chartEl.addEventListener("click", (e) => {
            if (e.target.closest('[data-mo-more="officers"]')) {
              mobOfficerLimit += 25;
              renderMobileOfficerList(true);
              return;
            }
            const card = e.target.closest(".mo-card");
            if (!card || typeof openOfficerDetailsModal !== "function") return;
            openOfficerDetailsModal(card.getAttribute("data-mo-name"), card.getAttribute("data-mo-aee") === "1");
          });
        }
      }

      if (typeof window.renderDashboardPage === "function") {
        const origDash = window.renderDashboardPage;
        window.renderDashboardPage = function (...args) {
          patchPlotlyForMobile();
          const res = origDash.apply(this, args);
          document.querySelectorAll("#p1-kpi-grid .kpi-label").forEach((el) => {
            const t = (el.textContent || "").trim();
            if (/Date\s*\(Today\)/i.test(t)) el.textContent = "Date";
            else if (/Assistant Executive Engineers/i.test(t)) el.textContent = "AEEs (OD)";
            else if (/Assistant Engineers/i.test(t)) el.textContent = "AEs (OD)";
            else if (/Total Works/i.test(t)) el.textContent = "Total Works";
            else if (/Overdue Works/i.test(t)) el.textContent = "Overdue ('P')";
            else if (/Chronic Overdue/i.test(t)) el.textContent = "Chronic >2Y";
            else if (/Estimation To be Sanctioned/i.test(t)) el.textContent = "ETS Works";
          });
          document.querySelectorAll("#p1-ageing-tree .p1-age-card > div > span:first-child").forEach((sp) => {
            const t = (sp.textContent || "").trim();
            if (/UNDER\s*6|<6/i.test(t)) sp.textContent = "< 6 Mos";
            else if (/6\s*MONTHS/i.test(t)) sp.textContent = "6M – 1 Yr";
            else if (/1\s*[–-]\s*2/i.test(t)) sp.textContent = "1 – 2 Yrs";
            else if (/2\s*[–-]\s*3/i.test(t)) sp.textContent = "2 – 3 Yrs";
            else if (/3\s*[–-]\s*4/i.test(t)) sp.textContent = "3 – 4 Yrs";
            else if (/4\+/i.test(t)) sp.textContent = "4+ Yrs";
          });
          renderMobileOfficerList();
          applyMobileShortLabels();
          return res;
        };
      }

      /* --- F. BESCOM Registration Number Pending — Tappable Mobile Cards --- */
      if (typeof window.renderBescomPendingSection === "function") {
        const origBescom = window.renderBescomPendingSection;
        window.renderBescomPendingSection = function (...args) {
          const res = origBescom.apply(this, args);
          const wrapEl = document.getElementById("bescom-ae-table-wrap");
          if (!wrapEl || typeof getBescomPendingRows !== "function") return res;

          const allPending = getBescomPendingRows();
          const aeMap = new Map();
          allPending.forEach((r) => {
            const ae = r.so_name || UNASSIGNED_LABEL;
            if (!aeMap.has(ae)) aeMap.set(ae, { ae, cf: 0, cp: 0, total: 0, divs: new Set(), aees: new Set() });
            const g = aeMap.get(ae);
            const st = String(r.status_raw || "").toUpperCase().trim();
            if (st === "CF") g.cf += 1;
            if (st === "CP") g.cp += 1;
            g.total += 1;
            if (r.division_name) g.divs.add(r.division_name);
            if (r.aee_name && r.aee_name !== UNASSIGNED_LABEL) g.aees.add(r.aee_name);
          });

          const aeList = Array.from(aeMap.values()).sort(
            (a, b) => (b.total - a.total) || (b.cf - a.cf) || (b.cp - a.cp) || a.ae.localeCompare(b.ae)
          );
          const q = (document.getElementById("bescom-ae-search")?.value || "").trim().toLowerCase();
          const filteredAEs = q
            ? aeList.filter((g) => g.ae.toLowerCase().includes(q) || Array.from(g.divs).some((x) => x.toLowerCase().includes(q)))
            : aeList;

          if (!filteredAEs.length) return res;

          wrapEl.innerHTML = `<div class="mob-card-scroll-box">${filteredAEs.map((g, idx) => {
            const divStr = Array.from(g.divs).join(", ") || "-";
            const aeeStr = Array.from(g.aees).join(", ") || "-";
            return `
              <div class="mob-bescom-card" role="button" tabindex="0" data-bescom-ae="${escapeHtml(g.ae)}">
                <div class="mo-card-top" style="margin-bottom:4px;">
                  <span class="mo-rank" style="background:#B45309;">${idx + 1}</span>
                  <span class="mo-name">${escapeHtml(g.ae)}</span>
                  <span class="mo-chev" style="color:#B45309;" aria-hidden="true">›</span>
                </div>
                <div class="mob-bescom-sub"><b>Div:</b> ${escapeHtml(divStr)} &nbsp;•&nbsp; <b>AEE:</b> ${escapeHtml(aeeStr)}</div>
                <div class="mo-metrics cols-3">
                  <div class="mo-pill amber"><span class="mo-pill-lbl">CF Pending</span><span class="mo-pill-val">${g.cf}</span></div>
                  <div class="mo-pill blue"><span class="mo-pill-lbl">CP Pending</span><span class="mo-pill-val">${g.cp}</span></div>
                  <div class="mo-pill od"><span class="mo-pill-lbl">Total</span><span class="mo-pill-val">${g.total}</span></div>
                </div>
              </div>
            `;
          }).join("")}</div>`;
          return res;
        };
      }

      /* --- G. SCP & TSP Weekly Report — Portrait Executive Card View (+ 1-Tap Table Toggle) --- */
      let mobScpTspMode = "cards";

      function renderMobileScpTspCards() {
        const wrap = document.getElementById("scp-tsp-table-wrap");
        if (!wrap || typeof SCP_TSP_STATE === "undefined") return;
        const rows = SCP_TSP_STATE.renderedRows || [];
        const gt = SCP_TSP_STATE.grandTotal;
        if (!rows.length || !gt) return;

        let modeBar = document.getElementById("mob-st-mode-bar");
        if (!modeBar && wrap.parentElement) {
          modeBar = document.createElement("div");
          modeBar.id = "mob-st-mode-bar";
          modeBar.className = "mob-st-mode-bar";
          modeBar.innerHTML = `
            <span>₹ in Lakhs • Mobile View</span>
            <div class="mob-st-switch">
              <button type="button" data-st-view="cards" class="active">Cards</button>
              <button type="button" data-st-view="table">Full Table</button>
            </div>
          `;
          wrap.parentElement.insertBefore(modeBar, wrap);
          modeBar.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-st-view]");
            if (!btn) return;
            mobScpTspMode = btn.getAttribute("data-st-view");
            modeBar.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
            if (typeof window.renderScpTspWeeklySection === "function") window.renderScpTspWeeklySection();
          });
        }
        if (mobScpTspMode === "table") return;

        const f2 = (n) => Number(n || 0).toFixed(2);
        const valCls = (n) => (Number(n || 0) < -0.004 ? "neg" : (Number(n || 0) > 0.004 ? "pos" : ""));
        const pctPill = (pct) => {
          const p = Number(pct || 0);
          const cls = p < -0.04 ? "neg" : (p >= 75 ? "high" : (p >= 35 ? "mid" : (p > 0.04 ? "low" : "zero")));
          return `<span class="st-pct-pill ${cls}">${p.toFixed(1)}%</span>`;
        };
        const wkNo = SCP_TSP_STATE.weekNo || 1;
        const bDate = SCP_TSP_STATE.baselineDate || STATE.todayStr || "Baseline";
        const blocks = typeof buildScpTspEeAeeSubtotalBlocks === "function"
          ? buildScpTspEeAeeSubtotalBlocks(rows)
          : [{ aeeBlocks: [{ rows, sub: null }], sub: null }];

        const gtCombRem = Number(((gt.curScpBal || 0) + (gt.curTspBal || 0)).toFixed(2));
        const gtCardHtml = `
          <div class="mob-st-gt-card">
            <div class="mob-st-gt-head">
              <div class="mob-st-gt-title">Grand Total — Week ${wkNo}</div>
              ${pctPill(gt.combPct)}
            </div>
            <div class="mob-st-gt-grid">
              <div class="mob-st-gt-box"><span>Baseline (${escapeHtml(bDate)})</span><b>SCP ${f2(gt.baseScp)} | TSP ${f2(gt.baseTsp)}</b></div>
              <div class="mob-st-gt-box"><span>Week ${wkNo} Target</span><b>SCP ${f2(gt.wkScpTgt)} | TSP ${f2(gt.wkTspTgt)}</b></div>
              <div class="mob-st-gt-box"><span>Week ${wkNo} Progress</span><b>SCP ${f2(gt.wkScpPrg)} | TSP ${f2(gt.wkTspPrg)}</b></div>
              <div class="mob-st-gt-box"><span>Combined (Tgt / Prg)</span><b>${f2(gt.combTgt)} / ${f2(gt.combPrg)} (${f2(gtCombRem)} bal)</b></div>
            </div>
          </div>
        `;

        const renderFinCard = (obj, kind) => {
          const isAe = kind === "ae";
          const isAee = kind === "aee";
          const cls = isAee ? " is-aee-sub" : (kind === "ee" ? " is-ee-sub" : "");
          const titleHtml = isAe
            ? `<div class="mob-st-div">#${obj.sl} • ${escapeHtml(obj.div)} / ${escapeHtml(obj.sub)}</div>
               <div class="mob-st-ae">${escapeHtml(obj.ae)}</div>
               <div class="mob-st-hier"><b>AEE:</b> ${escapeHtml(obj.aee)} &nbsp;•&nbsp; <b>EE:</b> ${escapeHtml(obj.ee)}</div>`
            : (isAee
              ? `<div class="mob-st-div">${escapeHtml(obj.div)} • AEE SUBTOTAL (${obj.aeCount || 0} AEs)</div>
                 <div class="mob-st-ae">${escapeHtml(obj.aee)}</div>`
              : `<div class="mob-st-div">${escapeHtml(obj.div)} • EE SUBTOTAL (${obj.aeCount || 0} AEs)</div>
                 <div class="mob-st-ae">${escapeHtml(obj.ee)}</div>`);

          const scpCf = isAe && obj.scpShortfall > 0.004 ? ` (+${f2(obj.scpShortfall)} c/f)` : "";
          const tspCf = isAe && obj.tspShortfall > 0.004 ? ` (+${f2(obj.tspShortfall)} c/f)` : "";
          const remarkHtml = isAe
            ? `<div class="mob-st-remark-wrap">
                 <textarea rows="1" class="st-remark-input" data-st-remark-key="${escapeHtml(obj.safeKey)}" placeholder="Tap to add remark (autosaves)...">${escapeHtml(obj.remark || "")}</textarea>
               </div>`
            : "";

          return `
            <div class="mob-st-card${cls}">
              <div class="mob-st-card-head">
                <div class="mob-st-who">${titleHtml}</div>
                ${pctPill(obj.combPct)}
              </div>
              <div class="mob-st-fin-grid">
                <div class="mob-st-fin-box scp">
                  <div class="mob-st-fin-hdr">SCP (₹ Lakhs)</div>
                  <div class="mob-st-fin-row"><span>Baseline</span><b>${f2(obj.baseScp)}</b></div>
                  <div class="mob-st-fin-row"><span>W${wkNo} Tgt</span><b>${f2(obj.wkScpTgt)}${scpCf}</b></div>
                  <div class="mob-st-fin-row"><span>W${wkNo} Prg</span><b class="${valCls(obj.wkScpPrg)}">${f2(obj.wkScpPrg)}</b></div>
                  <div class="mob-st-fin-row"><span>Cum. Prg</span><b class="${valCls(obj.cumScpPrg)}">${f2(obj.cumScpPrg)}</b></div>
                  <div class="mob-st-fin-row"><span>Rem. Bal</span><b>${f2(obj.curScpBal)}</b></div>
                </div>
                <div class="mob-st-fin-box tsp">
                  <div class="mob-st-fin-hdr">TSP (₹ Lakhs)</div>
                  <div class="mob-st-fin-row"><span>Baseline</span><b>${f2(obj.baseTsp)}</b></div>
                  <div class="mob-st-fin-row"><span>W${wkNo} Tgt</span><b>${f2(obj.wkTspTgt)}${tspCf}</b></div>
                  <div class="mob-st-fin-row"><span>W${wkNo} Prg</span><b class="${valCls(obj.wkTspPrg)}">${f2(obj.wkTspPrg)}</b></div>
                  <div class="mob-st-fin-row"><span>Cum. Prg</span><b class="${valCls(obj.cumTspPrg)}">${f2(obj.cumTspPrg)}</b></div>
                  <div class="mob-st-fin-row"><span>Rem. Bal</span><b>${f2(obj.curTspBal)}</b></div>
                </div>
              </div>
              <div class="mob-st-comb-strip">
                <div><span>Comb. Tgt</span><b>${f2(obj.combTgt)}</b></div>
                <div><span>Comb. Prg</span><b style="color:${obj.combPrg < -0.004 ? "#B91C1C" : "#047857"};">${f2(obj.combPrg)}</b></div>
                <div><span>Rem. Bal</span><b>${f2(obj.combRemBal)}</b></div>
              </div>
              ${remarkHtml}
            </div>
          `;
        };

        const cardsHtml = blocks.map((eeBlk) => {
          const inner = (eeBlk.aeeBlocks || []).map((aBlk) => {
            const aeCards = (aBlk.rows || []).map((r) => renderFinCard(r, "ae")).join("");
            const aeeSub = aBlk.sub ? renderFinCard(aBlk.sub, "aee") : "";
            return aeCards + aeeSub;
          }).join("");
          const eeSub = eeBlk.sub ? renderFinCard(eeBlk.sub, "ee") : "";
          return inner + eeSub;
        }).join("");

        wrap.innerHTML = `<div class="mob-st-cards-wrap">${gtCardHtml}${cardsHtml}</div>`;
      }

      if (typeof window.renderScpTspWeeklySection === "function") {
        const origScpTsp = window.renderScpTspWeeklySection;
        window.renderScpTspWeeklySection = async function (...args) {
          const res = await origScpTsp.apply(this, args);
          renderMobileScpTspCards();
          applyMobileShortLabels();
          return res;
        };
      }

      let chronicMobQuery = "";
      let chronicMobLimit = 25;

      function renderMobileChronicCards(rows) {
        const listEl = document.getElementById("mob-chronic-card-list");
        if (!listEl) return;
        const q = chronicMobQuery.trim().toLowerCase();
        const filtered = q
          ? rows.filter((r) =>
              `${r["Work Name"] || ""} ${r["Division"] || ""} ${r["Sub-division"] || ""} ${r["Assistant Engineer"] || ""} ${r["Assistant Executive Engineer"] || ""} ${r["H.O.A."] || ""}`
                .toLowerCase()
                .includes(q)
            )
          : rows;

        if (!filtered.length) {
          listEl.innerHTML = `<div style="padding:20px;text-align:center;font-weight:700;color:#475569;">No matching overdue works found.</div>`;
          return;
        }

        const shown = filtered.slice(0, chronicMobLimit);
        const rem = filtered.length - shown.length;
        const moreBtn = rem > 0
          ? `<button type="button" class="mob-load-more-btn" id="mob-chronic-more-btn">Show ${Math.min(25, rem)} more (${rem} remaining)</button>`
          : "";

        listEl.innerHTML = shown.map((r) => `
          <div class="mob-work-card">
            <div class="mob-wc-head">
              <span class="mob-wc-left">
                <span class="mob-wc-sl">#${escapeHtml(r["Sl. No."])}</span>
                <span class="mob-wc-hoa">${escapeHtml(r["H.O.A."] || "-")}</span>
              </span>
              <span class="mob-wc-od">OD ${escapeHtml(r["Overdue By"] || "-")}</span>
            </div>
            <div class="mob-wc-name">${escapeHtml(r["Work Name"] || "-")}</div>
            <div class="mob-wc-grid">
              <div class="mob-wc-kv"><span>Division / Sub-div</span><b>${escapeHtml(r["Division"] || "-")} / ${escapeHtml(r["Sub-division"] || "-")}</b></div>
              <div class="mob-wc-kv"><span>AE</span><b>${escapeHtml(r["Assistant Engineer"] || "-")}</b></div>
              <div class="mob-wc-kv"><span>AEE</span><b>${escapeHtml(r["Assistant Executive Engineer"] || "-")}</b></div>
              <div class="mob-wc-kv red"><span>Start → Target</span><b>${escapeHtml(r["Start Date"] || "-")} → ${escapeHtml(r["Target Date"] || "-")}</b></div>
            </div>
          </div>
        `).join("") + moreBtn;

        listEl.querySelector("#mob-chronic-more-btn")?.addEventListener("click", () => {
          chronicMobLimit += 25;
          renderMobileChronicCards(rows);
        });
      }

      if (typeof window.renderChronicModalContent === "function") {
        const origChronic = window.renderChronicModalContent;
        window.renderChronicModalContent = function (...args) {
          const res = origChronic.apply(this, args);
          chronicMobQuery = "";
          chronicMobLimit = 25;
          const wrapEl = document.getElementById("chronic-modal-table-wrap");
          const rows = (typeof STATE !== "undefined" && Array.isArray(STATE.currentChronicExportRows))
            ? STATE.currentChronicExportRows
            : [];
          if (wrapEl && rows.length) {
            const searchHtml = rows.length > 4
              ? `<input type="search" id="mob-chronic-search" class="mob-work-search" placeholder="🔍 Search ${rows.length} overdue works..." autocomplete="off" />`
              : "";
            wrapEl.innerHTML = `${searchHtml}<div id="mob-chronic-card-list" class="mob-work-list"></div>`;
            renderMobileChronicCards(rows);
            wrapEl.querySelector("#mob-chronic-search")?.addEventListener("input", (e) => {
              chronicMobQuery = e.target.value || "";
              chronicMobLimit = 25;
              renderMobileChronicCards(rows);
            });
            wrapEl.scrollTop = 0;
          }
          applyMobileShortLabels();
          return res;
        };
      }

      /* --- I. Officer Details Modal & BESCOM Modal -> Mobile Bottom-Sheet Work Cards --- */
      let odmMobQuery = "";
      let odmMobLimit = 25;

      function renderMobileOdmCards(rows, isAeeMode, showStatusCol) {
        const listWrap = document.getElementById("mob-odm-card-list");
        if (!listWrap) return;
        const q = odmMobQuery.trim().toLowerCase();
        const filtered = q
          ? rows.filter((r) =>
              `${r.work_name || ""} ${r.hoa || ""} ${r.division_name || ""} ${r.subdivision_name || ""} ${r.aee_name || ""} ${r.so_name || ""}`
                .toLowerCase()
                .includes(q)
            )
          : rows;

        if (!filtered.length) {
          listWrap.innerHTML = `<div style="padding:18px;text-align:center;font-weight:700;color:#475569;">No matching works found.</div>`;
          return;
        }
        const counterLbl = isAeeMode ? "AE" : "AEE";
        const shown = filtered.slice(0, odmMobLimit);
        const rem = filtered.length - shown.length;
        const moreBtn = rem > 0
          ? `<button type="button" class="mob-load-more-btn" id="mob-odm-more-btn">Show ${Math.min(25, rem)} more (${rem} remaining)</button>`
          : "";

        listWrap.innerHTML = shown.map((r, idx) => {
          const counterVal = isAeeMode ? (r.so_name || "-") : (r.aee_name || "-");
          const workHtml = typeof renderWorkNameCellHtml === "function"
            ? renderWorkNameCellHtml(r, showStatusCol ? "all" : "filtered")
            : escapeHtml(r.work_name || "-");
          const badgeHtml = r.is_overdue
            ? `<span class="mob-wc-od">Overdue ${escapeHtml(r.overdue_by || "")}</span>`
            : `<span class="mob-wc-status">${escapeHtml(r.status_raw || "Active")}</span>`;
          return `
            <div class="mob-work-card${r.is_package ? " is-pkg" : ""}">
              <div class="mob-wc-head">
                <span class="mob-wc-left">
                  <span class="mob-wc-sl">#${idx + 1}${r.is_package ? " • PKG" : ""}</span>
                  <span class="mob-wc-hoa">${escapeHtml(r.hoa || "-")}</span>
                </span>
                ${badgeHtml}
              </div>
              <div class="mob-wc-name">${workHtml}</div>
              <div class="mob-wc-grid">
                <div class="mob-wc-kv"><span>Division / Sub-div</span><b>${escapeHtml(r.division_name || "-")} / ${escapeHtml(r.subdivision_name || "-")}</b></div>
                <div class="mob-wc-kv"><span>${counterLbl}</span><b>${escapeHtml(counterVal)}</b></div>
                <div class="mob-wc-kv"><span>Start Date</span><b>${escapeHtml(r.start_date || "-")}</b></div>
                <div class="mob-wc-kv${r.is_overdue ? " red" : ""}"><span>Target Date</span><b>${escapeHtml(r.target_date || "-")}</b></div>
              </div>
            </div>
          `;
        }).join("") + moreBtn;

        listWrap.querySelector("#mob-odm-more-btn")?.addEventListener("click", () => {
          odmMobLimit += 25;
          renderMobileOdmCards(rows, isAeeMode, showStatusCol);
        });
      }

      if (typeof window.renderOfficerDetailsModal === "function") {
        const origOdm = window.renderOfficerDetailsModal;
        window.renderOfficerDetailsModal = function (...args) {
          const res = origOdm.apply(this, args);
          if (typeof ODM_STATE === "undefined") return res;
          odmMobQuery = "";
          odmMobLimit = 25;
          const { isAeeMode, activeTab, allRows, odRows, etsRows } = ODM_STATE;
          const rows = typeof getOdmActiveRows === "function" ? getOdmActiveRows() : odRows;
          const pct = allRows.length > 0 ? ((odRows.length / allRows.length) * 100).toFixed(1) : "0.0";

          const tOd = document.getElementById("odm-tab-od");
          const tEts = document.getElementById("odm-tab-ets");
          const tAll = document.getElementById("odm-tab-all");
          if (tOd) tOd.textContent = `Overdue (${odRows.length})`;
          if (tEts) tEts.textContent = `ETS (${etsRows.length})`;
          if (tAll) tAll.textContent = `All (${allRows.length})`;

          const clean = (v) => {
            const s = String(v ?? "").trim();
            return (!s || s === "-" || s === UNSPECIFIED_LABEL || s === UNASSIGNED_LABEL) ? "" : s;
          };
          const divs = Array.from(new Set(allRows.map((r) => clean(r.division_name)).filter(Boolean))).join(", ") || "-";
          const subs = Array.from(new Set(allRows.map((r) => clean(r.subdivision_name)).filter(Boolean))).join(", ") || "-";
          const hoas = Array.from(new Set(rows.map((r) => clean(r.hoa)).filter(Boolean))).sort().join(", ") || "-";
          const counterTxt = !isAeeMode
            ? (Array.from(new Set(allRows.map((r) => clean(r.aee_name)).filter(Boolean))).join(", ") || "-")
            : (Array.from(new Set(odRows.map((r) => clean(r.so_name)).filter(Boolean))).join(", ") || "None");

          const sumEl = document.getElementById("odm-summary-bar");
          if (sumEl) {
            sumEl.innerHTML = `
              <div class="mob-odm-stats">
                <div class="mob-odm-stat red"><span class="lbl">Overdue</span><span class="val">${odRows.length}</span></div>
                <div class="mob-odm-stat green"><span class="lbl">ETS</span><span class="val">${etsRows.length}</span></div>
                <div class="mob-odm-stat"><span class="lbl">Total</span><span class="val">${allRows.length}</span></div>
                <div class="mob-odm-stat amber"><span class="lbl">OD %</span><span class="val">${pct}%</span></div>
              </div>
              <div class="mob-odm-meta">
                <span class="mob-odm-tag"><b>Div:</b> ${escapeHtml(divs)}</span>
                <span class="mob-odm-tag"><b>Sub:</b> ${escapeHtml(subs)}</span>
                <span class="mob-odm-tag"><b>${isAeeMode ? "OD AEs" : "AEE"}:</b> ${escapeHtml(counterTxt)}</span>
                <span class="mob-odm-tag"><b>HOA:</b> ${escapeHtml(hoas)}</span>
              </div>
            `;
          }

          const bodyEl = document.getElementById("odm-body");
          if (bodyEl && rows.length) {
            const showStatusCol = activeTab !== "overdue";
            const searchHtml = rows.length > 4
              ? `<input type="search" id="mob-odm-search" class="mob-work-search" placeholder="🔍 Filter ${rows.length} works..." autocomplete="off" />`
              : "";
            bodyEl.innerHTML = `${searchHtml}<div id="mob-odm-card-list" class="mob-work-list"></div>`;
            renderMobileOdmCards(rows, isAeeMode, showStatusCol);
            bodyEl.querySelector("#mob-odm-search")?.addEventListener("input", (e) => {
              odmMobQuery = e.target.value || "";
              odmMobLimit = 25;
              renderMobileOdmCards(rows, isAeeMode, showStatusCol);
            });
            bodyEl.scrollTop = 0;
          }
          applyMobileShortLabels();
          return res;
        };
      }
      if (typeof window.renderBescomAeModal === "function") {
        const origBdm = window.renderBescomAeModal;
        window.renderBescomAeModal = function (...args) {
          const res = origBdm.apply(this, args);
          if (typeof BESCOM_MODAL_STATE === "undefined") return res;
          const { rows } = BESCOM_MODAL_STATE;
          const activeRows = typeof getBescomModalActiveRows === "function" ? getBescomModalActiveRows() : rows;
          const cfCnt = rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CF").length;
          const cpCnt = rows.filter((r) => String(r.status_raw || "").toUpperCase().trim() === "CP").length;
          const divs = Array.from(new Set(rows.map((r) => r.division_name).filter(Boolean))).join(", ") || "-";
          const aees = Array.from(new Set(rows.map((r) => r.aee_name).filter((x) => x && x !== UNASSIGNED_LABEL))).join(", ") || "-";

          const tAll = document.getElementById("bdm-tab-all");
          const tCf = document.getElementById("bdm-tab-cf");
          const tCp = document.getElementById("bdm-tab-cp");
          if (tAll) tAll.textContent = `All (${rows.length})`;
          if (tCf) tCf.textContent = `CF (${cfCnt})`;
          if (tCp) tCp.textContent = `CP (${cpCnt})`;

          const sumEl = document.getElementById("bdm-summary-bar");
          if (sumEl) {
            sumEl.innerHTML = `
              <div class="mob-odm-stats cols-3">
                <div class="mob-odm-stat amber"><span class="lbl">CF Pending</span><span class="val">${cfCnt}</span></div>
                <div class="mob-odm-stat"><span class="lbl">CP Pending</span><span class="val">${cpCnt}</span></div>
                <div class="mob-odm-stat red"><span class="lbl">Total</span><span class="val">${rows.length}</span></div>
              </div>
              <div class="mob-odm-meta">
                <span class="mob-odm-tag"><b>Div:</b> ${escapeHtml(divs)}</span>
                <span class="mob-odm-tag"><b>AEE:</b> ${escapeHtml(aees)}</span>
              </div>
            `;
          }

          const bodyEl = document.getElementById("bdm-body");
          if (bodyEl && activeRows.length) {
            bodyEl.innerHTML = `<div class="mob-work-list">${activeRows.map((r, idx) => {
              const st = String(r.status_raw || "").toUpperCase().trim();
              const stCls = st === "CF" ? "bescom-badge-cf" : "bescom-badge-cp";
              return `
                <div class="mob-work-card">
                  <div class="mob-wc-head">
                    <span class="mob-wc-left">
                      <span class="mob-wc-sl">#${idx + 1}</span>
                      <span class="mob-wc-hoa">${escapeHtml(r.sheet_name || "-")}</span>
                    </span>
                    <span class="${stCls}">${escapeHtml(st)}</span>
                  </div>
                  <div class="mob-wc-name">${escapeHtml(r.work_name || "-")}</div>
                  <div class="mob-wc-grid">
                    <div class="mob-wc-kv"><span>Division / Sub-div</span><b>${escapeHtml(r.division_name || "-")} / ${escapeHtml(r.subdivision_name || "-")}</b></div>
                    <div class="mob-wc-kv"><span>AEE</span><b>${escapeHtml(r.aee_name || "-")}</b></div>
                  </div>
                </div>
              `;
            }).join("")}</div>`;
            bodyEl.scrollTop = 0;
          }
          applyMobileShortLabels();
          return res;
        };
      }

      /* --- J. Page 4 (2026-27 Progress Report) Mobile Cards + Cards/Table Switch --- */
      let mobAwMode = "cards", mobAwSearch = "", mobAwLimit = 25;
      const fmtAwL = (n) => isFinite(Number(n)) ? Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-";

      function renderMobileAwCards() {
        const wrapEl = document.getElementById("p4-allworks-table-wrap");
        if (!wrapEl) return;
        const isCabs = STATE.awAbstractBy === "cabs";
        const modeBar = `<div class="mob-aw-mode-bar"><span>${isCabs ? "ಸಂಪೂರ್ಣ ವಿವರ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)" : "ಸಾರಾಂಶ (ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)"}</span><div class="mob-aw-switch"><button type="button" class="${mobAwMode === "cards" ? "active" : ""}" data-mob-aw-mode="cards">Cards</button><button type="button" class="${mobAwMode === "table" ? "active" : ""}" data-mob-aw-mode="table">Table</button></div></div>`;
        if (mobAwMode === "table") {
          wrapEl.querySelector(".mob-aw-mode-bar")?.remove();
          wrapEl.insertAdjacentHTML("afterbegin", modeBar);
          return;
        }
        const q = mobAwSearch.trim().toLowerCase();
        const box = (lbl, val, cls = "") => `<div class="mob-aw-metric${cls ? " " + cls : ""}"><span>${lbl}</span><b>${escapeHtml(val)}</b></div>`;
        let cardsHtml = "", rem = 0, totalCnt = 0;

        if (isCabs) {
          const allW = STATE.currentAllWorksFilteredRows || [];
          totalCnt = allW.length;
          const filt = q ? allW.filter((r) => `${r.work_name || ""} ${r.division_name || ""} ${r.district_name || ""} ${r.taluk_name || ""} ${r.constituency_name || ""} ${r.hoa || ""} ${r.contractor_name || ""} ${r.so_name || ""} ${r.aee_name || ""} ${r.status_raw || ""}`.toLowerCase().includes(q)) : allW;
          const shown = filt.slice(0, mobAwLimit);
          rem = filt.length - shown.length;
          const getV = (r, i, c) => {
            const v = typeof getAwCabsCellVal === "function" ? getAwCabsCellVal(r, i, c) : "-";
            return (typeof v === "number" && typeof AW_CABS_NUM_COLS !== "undefined" && AW_CABS_NUM_COLS.has(c)) ? `₹${fmtAwL(v)}` : String(v ?? "-");
          };
          const cabsFields = [
            [2, "ಜಿಲ್ಲೆ"], [3, "ತಾಲ್ಲೂಕು"],
            [4, "ಮತಕ್ಷೇತ್ರ"], [7, "ಮುಂದುವರೆದ / ಹೊಸ (S/F)"],
            [8, "ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ", "blue"], [9, "ಅಚ್ಚುಕಟ್ಟು (ಹೆಕ್ಟೇರ್)"],
            [10, "ಸರ್ಕಾರದ ಆದೇಶ ಸಂಖ್ಯೆ"], [11, "ಸರ್ಕಾರದ ಆದೇಶ ದಿನಾಂಕ"],
            [12, "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ಸಂಖ್ಯೆ"], [13, "ತಾಂತ್ರಿಕ ಮಂಜೂರಾತಿ ದಿನಾಂಕ"],
            [14, "ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸಹಿತ)"], [16, "ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ"],
            [15, "ಗುತ್ತಿಗೆದಾರರ ಹೆಸರು", "full"],
            [17, "ನಿಗದಿಪಡಿಸಿದ ಕಾಲಾವಧಿ (ತಿಂಗಳು)"], [18, "ಕಾರ್ಯಾದೇಶ ನೀಡಿದ ದಿನಾಂಕ"],
            [19, "ಪ್ರಾರಂಭಿಸಿದ ದಿನಾಂಕ"], [20, "ಮುಕ್ತಾಯಗೊಳಿಸಬೇಕಾದ ದಿನಾಂಕ"],
            [21, "ಮುಕ್ತಾಯವಾದ ದಿನಾಂಕ"], [27, "ಅನುಮೋದನೆಯಾದ ವರ್ಷ"],
            [22, "ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ"], [23, "ಒಟ್ಟಾರೆ ವೆಚ್ಚ", "green"],
            [24, "ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ", "amber"], [25, "ಪೂರ್ಣಗೊಳಿಸಲು ಬಾಕಿ ಮೊತ್ತ", "blue"],
            [28, "ಶಾಖಾಧಿಕಾರಿಯ ಹೆಸರು (AE)"], [29, "ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ (AEE)"]
          ];
          cardsHtml = shown.length ? shown.map((r, i) => `
            <div class="mob-aw-card">
              <div class="mob-aw-head">
                <div style="min-width:0;flex:1;">
                  <div class="mob-aw-title">#${i + 1}. ${escapeHtml(getV(r, i, 6))}</div>
                  <div class="mob-aw-sub">${escapeHtml(getV(r, i, 1))} • ${escapeHtml(getV(r, i, 5))}</div>
                </div>
                <span class="mob-aw-cnt-pill">${escapeHtml(getV(r, i, 26))}</span>
              </div>
              <div class="mob-aw-grid">
                ${cabsFields.map(([cIdx, lbl, cls]) => box(lbl, getV(r, i, cIdx), (cIdx === 20 && r.is_overdue) ? "amber" : (cls || ""))).join("")}
              </div>
            </div>`).join("") : `<div class="filter-card" style="padding:14px;text-align:center;font-weight:700;">No matching works found.</div>`;
        } else {
          const tRows = STATE.currentAllWorksTableData || [];
          totalCnt = tRows.length;
          const filt = q ? tRows.filter((row) => row.rowType !== "divider" && `${row.divLabel || ""} ${row.hoaLabel || ""} ${row.constLabel || ""} ${row.typeLabel || ""}`.toLowerCase().includes(q)) : tRows;
          const shown = filt.slice(0, mobAwLimit);
          rem = filt.length - shown.length;
          const stCols = (typeof AW_STATUS_COLS !== "undefined" && Array.isArray(AW_STATUS_COLS)) ? AW_STATUS_COLS : ["P", "CF", "CP", "ETS"];
          cardsHtml = shown.length ? shown.map((row) => {
            if (row.rowType === "divider") return `<div class="mob-aw-divider">${escapeHtml(row.label || "")}</div>`;
            const cls = row.rowType === "zone-total" ? " is-zone-total" : (row.rowType === "div-total" ? " is-div-total" : (row.rowType === "scptsp-sub" ? " is-scptsp-sub" : ""));
            const sub = [row.divLabel, row.constLabel && row.constLabel !== "-" && row.constLabel !== "ಎಲ್ಲಾ" ? row.constLabel : "", row.typeLabel && row.typeLabel !== "-" ? row.typeLabel : ""].filter(Boolean).join(" • ");
            const grantTxt = (row.grantHtml && row.grantHtml !== "-") ? String(row.grantHtml).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "-";
            const stChips = stCols.map((k) => [k, Number(row.status?.[k]) || 0]).filter(([, v]) => v > 0).map(([k, v]) => `<span class="mob-aw-st-chip">${escapeHtml(k)}: ${v}</span>`).join("");
            return `
              <div class="mob-aw-card${cls}">
                <div class="mob-aw-head">
                  <div style="min-width:0;flex:1;">
                    <div class="mob-aw-title">${escapeHtml(row.hoaLabel || "-")}</div>
                    <div class="mob-aw-sub">${escapeHtml(sub)}</div>
                  </div>
                  <span class="mob-aw-cnt-pill">${Number(row.tot_cnt || 0).toLocaleString("en-IN")} ಕಾಮಗಾರಿ</span>
                </div>
                <div class="mob-aw-grid">
                  ${box("ಮುಂದುವರೆದ ಕಾಮಗಾರಿ ಸಂಖ್ಯೆ", Number(row.cont_cnt || 0).toLocaleString("en-IN"))}
                  ${box("ಮುಂದುವರೆದ ಅಂದಾಜು ಮೊತ್ತ", `₹${fmtAwL(row.cont_est)}`)}
                  ${box("ಹೊಸ ಕಾಮಗಾರಿ ಸಂಖ್ಯೆ", Number(row.new_cnt || 0).toLocaleString("en-IN"))}
                  ${box("ಹೊಸ ಅಂದಾಜು ಮೊತ್ತ", `₹${fmtAwL(row.new_est)}`)}
                  ${box("ಒಟ್ಟು ಕಾಮಗಾರಿ ಸಂಖ್ಯೆ", Number(row.tot_cnt || 0).toLocaleString("en-IN"), "blue")}
                  ${box("ಒಟ್ಟು ಅಂದಾಜು ಮೊತ್ತ", `₹${fmtAwL(row.tot_est)}`, "blue")}
                  ${box("ಗುತ್ತಿಗೆ ಮೊತ್ತ (ಜಿ.ಎಸ್.ಟಿ ಸಹಿತ)", `₹${fmtAwL(row.contract_amt)}`)}
                  ${box("ಪರಿಷ್ಕೃತ ಅಂದಾಜು ಮೊತ್ತ", `₹${fmtAwL(row.revised_est)}`)}
                  ${box("2026-27 ಹಂಚಿಕೆಯಾದ ಅನುದಾನ", grantTxt)}
                  ${box("ಮಾರ್ಚ್ 2026 ವರೆಗಿನ ವೆಚ್ಚ", `₹${fmtAwL(row.exp_mar26)}`)}
                  ${box("2026-27ನೇ ಸಾಲಿನ ವೆಚ್ಚ", `₹${fmtAwL(row.exp_2627)}`)}
                  ${box("ಒಟ್ಟಾರೆ ವೆಚ್ಚ", `₹${fmtAwL(row.total_exp)}`, "green")}
                  ${box("ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ", `₹${fmtAwL(row.pending_bill)}`, "amber")}
                  ${box("ಪೂರ್ಣಗೊಳಿಸಲು ಬಾಕಿ ಮೊತ್ತ", `₹${fmtAwL(row.bal_to_complete)}`, "blue")}
                </div>
                ${stChips ? `<div class="mob-aw-statuses"><span class="mob-aw-st-chip" style="background:transparent;border:none;padding-left:0;">ಪ್ರಗತಿ ಹಂತ:</span>${stChips}</div>` : ""}
              </div>`;
          }).join("") : `<div class="filter-card" style="padding:14px;text-align:center;font-weight:700;">No matching rows found.</div>`;
        }
        const moreBtn = rem > 0 ? `<button type="button" class="mob-load-more-btn" data-mob-aw-more="1">Show ${Math.min(25, rem)} more (${rem} remaining)</button>` : "";
        wrapEl.innerHTML = `${modeBar}<div class="mob-aw-cards-wrap"><input type="search" id="mob-aw-search-input" class="mob-aw-search" value="${escapeHtml(mobAwSearch)}" placeholder="🔍 Search ${isCabs ? totalCnt + " works, AE, HOA, contractor" : "division, HOA, constituency"}..." autocomplete="off" />${cardsHtml}${moreBtn}</div>`;
        const sIn = wrapEl.querySelector("#mob-aw-search-input");
        if (sIn) {
          let tmr = null;
          sIn.addEventListener("input", (e) => {
            mobAwSearch = e.target.value || ""; mobAwLimit = 25; clearTimeout(tmr);
            tmr = setTimeout(() => { renderMobileAwCards(); const n = document.getElementById("mob-aw-search-input"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 140);
          });
        }
      }

      const p4Wrap = document.getElementById("p4-allworks-table-wrap");
      if (p4Wrap && !p4Wrap.dataset.mobAwBound) {
        p4Wrap.dataset.mobAwBound = "1";
        p4Wrap.addEventListener("click", (e) => {
          const mb = e.target.closest("[data-mob-aw-mode]");
          if (mb) {
            mobAwMode = mb.getAttribute("data-mob-aw-mode");
            if (mobAwMode === "table") {
              if (STATE.awAbstractBy === "cabs" && typeof window.__origAwCabs === "function") window.__origAwCabs();
              else if (typeof window.__origAwTbl === "function") window.__origAwTbl();
            }
            renderMobileAwCards();
            return;
          }
          if (e.target.closest("[data-mob-aw-more]")) { mobAwLimit += 25; renderMobileAwCards(); }
        });
      }
      if (typeof window.renderAllWorksTableOnly === "function") {
        window.__origAwTbl = window.renderAllWorksTableOnly;
        window.renderAllWorksTableOnly = function (...a) { const r = window.__origAwTbl.apply(this, a); mobAwLimit = 25; renderMobileAwCards(); return r; };
      }
      if (typeof window.renderAllWorksCabsTable === "function") {
        window.__origAwCabs = window.renderAllWorksCabsTable;
        window.renderAllWorksCabsTable = function (...a) { const r = window.__origAwCabs.apply(this, a); mobAwLimit = 25; renderMobileAwCards(); return r; };
      }

      if (typeof window.renderActivePage === "function") {
        const origActive = window.renderActivePage;
        window.renderActivePage = function (...args) {
          const res = origActive.apply(this, args);
          applyMobileShortLabels();
          return res;
        };
      }

      /* --- K. Floating Back-to-Top Button --- */
      const topBtn = document.createElement("button");
      topBtn.type = "button";
      topBtn.id = "mi-mob-top-btn";
      topBtn.setAttribute("aria-label", "Scroll to top");
      topBtn.textContent = "↑";
      topBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
      document.body.appendChild(topBtn);

      window.addEventListener("scroll", () => {
        topBtn.classList.toggle("show", window.scrollY > 420);
      }, { passive: true });

      applyMobileShortLabels();
      if (typeof STATE !== "undefined" && STATE.dataReady) {
        if (STATE.activePage === "dashboard" && typeof window.renderDashboardPage === "function") window.renderDashboardPage();
        else if (STATE.activePage === "scptsp" && typeof window.renderScpTspWeeklySection === "function") window.renderScpTspWeeklySection();
        else if (STATE.activePage === "allworks") renderMobileAwCards();
      }
    })();
  