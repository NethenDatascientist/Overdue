
    (function initScpTspOfficerRanksModal() {
      if (new URLSearchParams(window.location.search).get("autosync") === "1") return;
      if (window.__miScpTspRanksInit) return;
      window.__miScpTspRanksInit = true;

      const RANK_STATE = {
        cadre: "so_name", // so_name | aee_name | ee_name | ta_name | as_name
        topN: 5,
        divFilter: "ALL"
      };

      const CADRE_META = {
        so_name:  { tab: "Assistant Engineer (AE)",            short: "AEs",            single: "AE" },
        aee_name: { tab: "Assistant Executive Engineer (AEE)", short: "AEEs",           single: "AEE" },
        ee_name:  { tab: "Executive Engineer (EE)",            short: "EEs",            single: "EE" }
      };

      if (!document.getElementById("mi-scptsp-ranks-styles")) {
        const st = document.createElement("style");
        st.id = "mi-scptsp-ranks-styles";
        st.textContent = `
          /* Clean Flush Two-Row Header + Far-Left Ranks Button + Division Dropdown */
       #scp-tsp-weekly-section { border-top: 3.5px solid #1E3A8A !important; border-radius: 14px !important; }
       #scp-tsp-weekly-section .scp-tsp-subbar,
       .sidebar.collapsed ~ .main-container #scp-tsp-weekly-section .scp-tsp-subbar {
         padding: 10px 16px !important; background: linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%) !important;
         border-bottom: 1px solid #E2E8F0 !important; gap: 10px 14px !important; align-items: center !important;
       }
       #scp-tsp-weekly-section .scp-tsp-input, #scp-tsp-weekly-section .scp-tsp-week-end-pill, #scp-tsp-weekly-section .scp-tsp-btn { height: 32px; border-radius: 8px; }
       #scp-tsp-dl-xlsx-btn { margin-left: 4px; background: linear-gradient(180deg, #059669 0%, #047857 100%) !important; border-color: #047857 !important; }
       #scp-tsp-dl-pdf-btn { background: linear-gradient(180deg, #1E40AF 0%, #1E3A8A 100%) !important; border-color: #1E3A8A !important; }
       #scp-tsp-weekly-section .scp-tsp-toolbar {
         display: flex !important; flex-wrap: wrap !important; align-items: center !important;
         gap: 10px 12px !important; padding: 10px 16px !important; background: #F1F5F9 !important; border-bottom: 1.5px solid #CBD5E1 !important;
       }
       #scp-tsp-ranks-open-btn {
         position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 8px;
         margin-right: 0 !important; height: 34px; padding: 0 14px; border-radius: 9px;
         border: 1.5px solid #F59E0B; background: linear-gradient(135deg, #1E3A8A 0%, #1D4ED8 55%, #0F766E 100%);
         color: #FFFFFF; font-family: 'Montserrat', 'Inter', sans-serif; font-size: 0.78rem; font-weight: 800;
         letter-spacing: 0.02em; cursor: pointer; white-space: nowrap;
         box-shadow: 0 3px 10px rgba(30, 58, 138, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.22);
         transition: transform 0.16s ease, box-shadow 0.16s ease, filter 0.16s ease;
       }
       #scp-tsp-ranks-open-btn:hover { transform: translateY(-1px); filter: brightness(1.06); }
       .st-rank-btn-badge { padding: 1.5px 7px; border-radius: 999px; background: #FEF08A; color: #78350F; font-size: 0.64rem; font-weight: 900; text-transform: uppercase; }
       #scp-tsp-div-wrap {
         display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px 0 11px;
         border-radius: 9px; background: #FFFFFF; border: 1.5px solid #93C5FD; box-shadow: 0 2px 5px rgba(15, 23, 42, 0.06);
       }
       #scp-tsp-div-wrap.is-filtered { background: #EFF6FF; border-color: #1D4ED8; }
       .st-div-filter-lbl { font-family: 'Montserrat', 'Inter', sans-serif; font-size: 0.77rem; font-weight: 800; color: #1E3A8A; white-space: nowrap; }
       #scp-tsp-div-filter {
         height: 100%; min-width: 175px; max-width: 235px; border: none; border-left: 1.5px solid #CBD5E1;
         padding-left: 8px; background: transparent; color: #0F172A; font-family: 'Inter', 'Noto Sans Kannada', sans-serif;
         font-size: 0.80rem; font-weight: 700; outline: none; cursor: pointer;
       }
       #scp-tsp-meta-info.st-meta-strip { margin-left: auto; display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }
       #scp-tsp-meta-info .st-meta-chip { height: 32px; padding: 0 10px; border-radius: 8px; }
       html.is-mobile-phone #scp-tsp-div-wrap { width: 100%; height: 38px; }
       html.is-mobile-phone #scp-tsp-div-filter { flex: 1; width: 100%; min-width: 0; max-width: none; font-size: 14px; }
       html.is-mobile-phone #scp-tsp-meta-info.st-meta-strip { margin-left: 0; }

          /* Modal Shell */
          #scp-tsp-ranks-backdrop {
            position: fixed;
            inset: 0;
            z-index: 99992;
            background: rgba(15, 23, 42, 0.72);
            display: none;
            align-items: center;
            justify-content: center;
            padding: 12px;
          }
          #scp-tsp-ranks-backdrop.open {
            display: flex;
          }
          .str-dialog {
            width: min(1420px, calc(100vw - 24px));
            max-height: 94vh;
            background: #E8EEF5;
            border: 1.5px solid #94A3B8;
            border-top: 5px solid #1E3A8A;
            border-radius: 14px;
            box-shadow: 0 26px 64px rgba(15, 23, 42, 0.46);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            font-family: 'Inter', 'Noto Sans Kannada', system-ui, sans-serif;
          }
          .str-header {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 13px 18px;
            background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 65%, #1D4ED8 100%);
            color: #FFFFFF;
          }
          .str-header-title {
            font-family: 'Montserrat', 'Inter', sans-serif;
            font-size: 1.12rem;
            font-weight: 800;
            display: flex;
            align-items: center;
            gap: 9px;
          }
          .str-header-sub {
            font-size: 0.74rem;
            font-weight: 600;
            color: #BFDBFE;
            margin-top: 2px;
          }
          .str-close-btn {
            background: rgba(255, 255, 255, 0.14);
            border: 1px solid rgba(255, 255, 255, 0.35);
            color: #FFFFFF;
            border-radius: 8px;
            padding: 6px 14px;
            font-family: inherit;
            font-size: 0.80rem;
            font-weight: 800;
            cursor: pointer;
          }
          .str-close-btn:hover {
            background: #DC2626;
            border-color: #DC2626;
          }

          .str-body {
            overflow-y: auto;
            padding: 14px 16px 18px 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
          }
          .str-kpi-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 10px;
          }
          @media (max-width: 900px) {
            .str-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          }
          .str-kpi-card {
            border-radius: 11px;
            padding: 9px 13px;
            box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
          }
          .str-kpi-card.comb { background: linear-gradient(145deg, #FEE2E2 0%, #FECDD3 100%); border: 1px solid #FCA5A5; border-top: 4px solid #B91C1C; }
          .str-kpi-card.scp  { background: linear-gradient(145deg, #DBEAFE 0%, #E0F2FE 100%); border: 1px solid #93C5FD; border-top: 4px solid #1D4ED8; }
          .str-kpi-card.tsp  { background: linear-gradient(145deg, #FEF3C7 0%, #FDE68A 100%); border: 1px solid #FCD34D; border-top: 4px solid #B45309; }
          .str-kpi-card.cnt  { background: linear-gradient(145deg, #D1FAE5 0%, #A7F3D0 100%); border: 1px solid #6EE7B7; border-top: 4px solid #047857; }
          .str-kpi-lbl { font-size: 0.72rem; font-weight: 800; color: #1E293B; }
          .str-kpi-val { font-size: 1.24rem; font-weight: 900; color: #0F172A; font-variant-numeric: tabular-nums; margin-top: 2px; }
          .str-kpi-sub { font-size: 0.68rem; font-weight: 700; color: #334155; margin-top: 2px; }

          .str-controls-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 10px 14px;
            background: #FFFFFF;
            border: 1px solid #CBD5E1;
            border-radius: 10px;
            padding: 9px 12px;
          }
          .str-tabs {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }
          .str-tab-btn {
            background: #E2E8F0;
            border: 1px solid #94A3B8;
            border-radius: 8px;
            padding: 6px 12px;
            font-family: inherit;
            font-size: 0.78rem;
            font-weight: 700;
            color: #1E293B;
            cursor: pointer;
            transition: all 0.14s ease;
          }
          .str-tab-btn:hover { background: #DBEAFE; border-color: #3B82F6; }
          .str-tab-btn.active {
            background: #1E3A8A;
            border-color: #1E3A8A;
            color: #FFFFFF;
          }
          .str-right-controls {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
          }
          .str-ctrl-group {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            font-size: 0.77rem;
            font-weight: 800;
            color: #0F172A;
            background: #F1F5F9;
            border: 1px solid #CBD5E1;
            border-radius: 8px;
            padding: 5px 10px;
          }
          .str-ctrl-group label {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            cursor: pointer;
            font-weight: 700;
          }
          #str-div-select {
            border: 1px solid #94A3B8;
            border-radius: 6px;
            background: #FFFFFF;
            color: #0F172A;
            font-family: inherit;
            font-size: 0.77rem;
            font-weight: 700;
            padding: 3px 8px;
            max-width: 210px;
            cursor: pointer;
          }

          /* Rank Panels & Rows */
          .str-panels-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 14px;
          }
          @media (max-width: 960px) {
            .str-panels-grid { grid-template-columns: 1fr; }
          }
          .str-panel {
            border-radius: 14px;
            padding: 14px 15px;
            box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
          }
          .str-panel.danger {
            background: linear-gradient(160deg, #FDF2F4 0%, #F1F5F9 100%);
            border: 1px solid #FDA4AF;
            border-top: 4.5px solid #B91C1C;
          }
          .str-panel.success {
            background: linear-gradient(160deg, #ECFDF5 0%, #F1F5F9 100%);
            border: 1px solid #6EE7B7;
            border-top: 4.5px solid #047857;
          }
          .str-panel-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding-bottom: 8px;
            margin-bottom: 8px;
            border-bottom: 1px solid #CBD5E1;
          }
          .str-panel-title {
            font-size: 0.96rem;
            font-weight: 800;
            color: #0F172A;
          }
          .str-panel-meta-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 10px;
            padding: 6px 10px;
            border-radius: 8px;
            background: rgba(255, 255, 255, 0.82);
            border: 1px solid #CBD5E1;
            font-size: 0.71rem;
            font-weight: 700;
            color: #334155;
          }
          .str-legend-inline {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
          }
          .str-legend-dot {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-weight: 800;
            color: #0F172A;
          }
          .str-legend-dot i {
            display: inline-block;
            width: 10px;
            height: 10px;
            border-radius: 3px;
          }

          .str-row {
            background: #FFFFFF;
            border: 1px solid #CBD5E1;
            border-radius: 10px;
            padding: 9px 11px;
            margin-bottom: 8px;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
          }
          .str-row:last-child { margin-bottom: 0; }
          .str-row-top {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 6px 10px;
            margin-bottom: 6px;
          }
          .str-officer-left {
            display: flex;
            align-items: center;
            gap: 7px;
            flex-wrap: wrap;
            min-width: 0;
          }
          .str-rank-num {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 28px;
            height: 23px;
            padding: 0 6px;
            border-radius: 6px;
            font-size: 0.74rem;
            font-weight: 900;
            background: #1E3A8A;
            color: #FFFFFF;
          }
          .str-rank-num.top1 { background: #B91C1C; }
          .str-rank-num.top2 { background: #C2410C; }
          .str-rank-num.top3 { background: #B45309; }
          .str-panel.success .str-rank-num.top1 { background: #047857; }
          .str-panel.success .str-rank-num.top2 { background: #0D9488; }
          .str-panel.success .str-rank-num.top3 { background: #0284C7; }

          .str-name {
            font-size: 0.87rem;
            font-weight: 800;
            color: #0F172A;
          }
          .str-div-pill {
            font-size: 0.69rem;
            font-weight: 700;
            color: #1E293B;
            background: #E2E8F0;
            border: 1px solid #94A3B8;
            padding: 1.5px 7px;
            border-radius: 6px;
          }
          .str-works-tag {
            font-size: 0.69rem;
            font-weight: 700;
            color: #475569;
          }

          .str-amt-badges {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 5px;
            font-variant-numeric: tabular-nums;
          }
          .str-pill-comb-danger {
            background: #FEE2E2;
            color: #991B1B;
            border: 1px solid #F87171;
            padding: 2px 9px;
            border-radius: 999px;
            font-size: 0.76rem;
            font-weight: 900;
          }
          .str-pill-comb-success {
            background: #D1FAE5;
            color: #065F46;
            border: 1px solid #34D399;
            padding: 2px 9px;
            border-radius: 999px;
            font-size: 0.76rem;
            font-weight: 900;
          }
          .str-pill-scp {
            background: #EFF6FF;
            color: #1D4ED8;
            border: 1px solid #93C5FD;
            padding: 2px 8px;
            border-radius: 999px;
            font-size: 0.71rem;
            font-weight: 800;
          }
          .str-pill-tsp {
            background: #FFFBEB;
            color: #B45309;
            border: 1px solid #FCD34D;
            padding: 2px 8px;
            border-radius: 999px;
            font-size: 0.71rem;
            font-weight: 800;
          }

          .str-bar-track {
            width: 100%;
            height: 8px;
            background: #E2E8F0;
            border-radius: 999px;
            overflow: hidden;
            display: flex;
          }
          .str-bar-scp {
            background: linear-gradient(90deg, #1D4ED8, #3B82F6);
            height: 100%;
          }
          .str-bar-tsp {
            background: linear-gradient(90deg, #D97706, #F59E0B);
            height: 100%;
          }
          .str-subdiv-note {
            font-size: 0.67rem;
            font-weight: 600;
            color: #64748B;
            margin-top: 4px;
            line-height: 1.3;
          }
          .str-jpg-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 11px;
            border-radius: 999px;
            border: 1.5px solid #1D4ED8;
            background: #EFF6FF;
            color: #1E3A8A;
            font-family: inherit;
            font-size: 0.74rem;
            font-weight: 800;
            cursor: pointer;
            white-space: nowrap;
            transition: background 0.15s ease, color 0.15s ease;
          }
          .str-jpg-btn:hover {
            background: #1D4ED8;
            color: #FFFFFF;
          }
          .str-jpg-btn:disabled {
            opacity: 0.65;
            cursor: wait;
          }
          .str-card-footer {
            margin-top: 9px;
            padding-top: 6px;
            border-top: 1px dashed #CBD5E1;
            display: flex;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px;
            font-size: 0.66rem;
            font-weight: 700;
            color: #64748B;
          }
          html.is-mobile-phone #scp-tsp-ranks-open-btn { margin-right: 0; width: 100%; justify-content: center; }
          html.is-mobile-phone #scp-tsp-ranks-backdrop { padding: 0; align-items: flex-end; }
          html.is-mobile-phone .str-dialog { width: 100vw; max-width: 100vw; height: 94dvh; max-height: 94dvh; border-radius: 18px 18px 0 0; border: none; border-top: 4px solid #2563EB; background: #F1F5F9; overflow: hidden; }
          html.is-mobile-phone .str-header { padding: 11px 12px; flex-wrap: nowrap; gap: 8px; }
          html.is-mobile-phone .str-header-title { font-size: 14px; line-height: 1.25; }
          html.is-mobile-phone .str-header-sub { display: none; }
          html.is-mobile-phone .str-close-btn { padding: 6px 12px; border-radius: 999px; font-size: 12px; white-space: nowrap; flex-shrink: 0; }
          html.is-mobile-phone .str-body { padding: 10px 10px calc(16px + env(safe-area-inset-bottom)); gap: 9px; overflow-x: hidden; width: 100%; }
          html.is-mobile-phone .str-controls-bar { flex-direction: column; align-items: stretch; gap: 7px; padding: 8px; border-radius: 11px; width: 100%; max-width: 100%; min-width: 0; }
          html.is-mobile-phone .str-tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; width: 100%; }
          html.is-mobile-phone .str-tab-btn { width: 100%; min-height: 36px; padding: 5px 4px; font-size: 12px; text-align: center; }
          html.is-mobile-phone .str-right-controls { display: flex; flex-direction: column; gap: 6px; width: 100%; min-width: 0; }
          html.is-mobile-phone .str-ctrl-group { display: flex; align-items: center; justify-content: space-between; width: 100%; min-width: 0; padding: 6px 10px; font-size: 12px; min-height: 36px; gap: 8px; white-space: nowrap; }
          html.is-mobile-phone .str-ctrl-group label { white-space: nowrap; flex-shrink: 0; gap: 5px; }
          html.is-mobile-phone #str-div-select { flex: 1; width: 100%; min-width: 0; max-width: none; font-size: 12.5px; padding: 4px 6px; }
          html.is-mobile-phone .str-panels-grid { width: 100%; min-width: 0; }
          html.is-mobile-phone .str-panel { padding: 10px; border-radius: 12px; width: 100%; max-width: 100%; min-width: 0; overflow: hidden; }
          html.is-mobile-phone .str-panel-head { flex-wrap: nowrap; gap: 6px; margin-bottom: 6px; padding-bottom: 6px; }
          html.is-mobile-phone .str-panel-title { font-size: 13px; line-height: 1.25; min-width: 0; }
          html.is-mobile-phone .str-jpg-btn { padding: 5px 10px; font-size: 11.5px; flex-shrink: 0; }
          html.is-mobile-phone .str-panel-meta-row { padding: 5px 8px; font-size: 11px; margin-bottom: 8px; }
          html.is-mobile-phone .str-row { padding: 9px 10px; border-radius: 11px; margin-bottom: 7px; min-width: 0; }
          html.is-mobile-phone .str-row-top { flex-direction: column; align-items: stretch; gap: 6px; }
          html.is-mobile-phone .str-officer-left { width: 100%; flex-wrap: wrap; align-items: center; gap: 5px 6px; }
          html.is-mobile-phone .str-name { font-size: 13.5px; flex: 1 1 auto; min-width: 0; line-height: 1.25; }
          html.is-mobile-phone .str-div-pill, html.is-mobile-phone .str-works-tag { font-size: 11px; flex-shrink: 0; }
          html.is-mobile-phone .str-amt-badges { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; width: 100%; }
          html.is-mobile-phone .str-pill-comb-danger, html.is-mobile-phone .str-pill-comb-success { grid-column: 1 / -1; border-radius: 8px; padding: 5px 8px; text-align: center; font-size: 12px; }
          html.is-mobile-phone .str-pill-scp, html.is-mobile-phone .str-pill-tsp { border-radius: 8px; padding: 5px 4px; text-align: center; font-size: 11.5px; white-space: nowrap; }
          html.is-mobile-phone .str-subdiv-note { font-size: 11px; }
          html.is-mobile-phone .str-card-footer { font-size: 10.5px; }
        `;
        document.head.appendChild(st);
      }

      const esc = (s) => (typeof escapeHtml === "function")
        ? escapeHtml(s)
        : String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

      const normName = (s) => (typeof scpTspNormName === "function")
        ? scpTspNormName(s)
        : String(s || "").replace(/^(?:ಶ್ರೀಮತಿ|ಶ್ರೀ|sri|smt|mr|ms|dr)[\s.\-,]*/i, "").replace(/[\s.,\-_]+/g, " ").trim().toLowerCase();

      const isEmptyName = (s) => {
        if (typeof isScpTspEmptyName === "function") return isScpTspEmptyName(s);
        const raw = String(s ?? "").trim();
        if (!raw || raw === "-" || raw === "—" || raw === "–") return true;
        if (/^(?:unassigned|not\s+specified|nil|na|n\/a|none|nan|null|0|ಇಲ್ಲ|ಖಾಲಿ)\b/i.test(raw)) return true;
        return normName(raw) === "";
      };

      const isScpRow = (r) => (typeof isScpWorkRow === "function")
        ? isScpWorkRow(r)
        : (String(r?.hoa || "").toUpperCase().trim().startsWith("SCP") || String(r?.sheet_name || "").toUpperCase().trim().startsWith("SCP"));

      const isTspRow = (r) => (typeof isTspWorkRow === "function")
        ? isTspWorkRow(r)
        : (String(r?.hoa || "").toUpperCase().trim().startsWith("TSP") || String(r?.sheet_name || "").toUpperCase().trim().startsWith("TSP"));

      const fmtLakhs = (n) => Number(n || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });

      function loadHtml2CanvasSafe() {
        if (typeof window.html2canvas === "function") return Promise.resolve();
        const urls = [
          "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js",
          "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"
        ];
        const tryIdx = (idx) => new Promise((resolve, reject) => {
          if (idx >= urls.length) {
            reject(new Error("Could not load image export library."));
            return;
          }
          const existing = document.querySelector(`script[src="${urls[idx]}"]`);
          if (existing) {
            if (typeof window.html2canvas === "function") { resolve(); return; }
            existing.addEventListener("load", () => resolve(), { once: true });
            existing.addEventListener("error", () => tryIdx(idx + 1).then(resolve, reject), { once: true });
            return;
          }
          const s = document.createElement("script");
          s.src = urls[idx];
          s.async = true;
          s.onload = () => (typeof window.html2canvas === "function" ? resolve() : tryIdx(idx + 1).then(resolve, reject));
          s.onerror = () => { s.remove(); tryIdx(idx + 1).then(resolve, reject); };
          document.head.appendChild(s);
        });
        return tryIdx(0);
      }

      async function downloadRankPanelJpg(cardEl, fileTitle, btn) {
        if (!cardEl) return;
        const origText = btn ? btn.textContent : "";
        if (btn) { btn.disabled = true; btn.textContent = "Saving..."; }
        try {
          await loadHtml2CanvasSafe();
          if (document.fonts && document.fonts.ready) {
            await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
          }
          const canvas = await window.html2canvas(cardEl, {
            scale: 2.5,
            useCORS: true,
            backgroundColor: "#FFFFFF",
            logging: false,
            ignoreElements: (el) => el.classList && el.classList.contains("str-jpg-btn")
          });
          const dateTag = (typeof STATE !== "undefined" && STATE.todayStr) ? STATE.todayStr : new Date().toISOString().slice(0, 10);
          const safeName = `${fileTitle} (${dateTag})`.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim();
          if (typeof canvas.toBlob === "function") {
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
            if (blob) {
              if (typeof miDownloadBlob === "function") {
                miDownloadBlob(blob, `${safeName}.jpg`);
              } else {
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${safeName}.jpg`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 15000);
              }
              return;
            }
          }
          const a = document.createElement("a");
          a.download = `${safeName}.jpg`;
          a.href = canvas.toDataURL("image/jpeg", 0.95);
          document.body.appendChild(a);
          a.click();
          a.remove();
        } catch (err) {
          console.error("SCP/TSP Rank JPG export failed:", err);
          alert("Could not save JPG image. Please try again.");
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = origText; }
        }
      }

      // Compute LIVE Current Balance rankings: All SCP & TSP HOAs, All Statuses Excl. CF,
      // Formula: (bal_to_complete - pending_bill) using current live values (NOT baseline)
      function computeLiveScpTspRanks(cadreKey, divFilter) {
        const rawRows = (typeof STATE !== "undefined" && Array.isArray(STATE.masterRows)) ? STATE.masterRows : [];
        const divSet = new Set();
        const officerMap = new Map();
        let totScp = 0;
        let totTsp = 0;
        let totWorks = 0;

        rawRows.forEach((r) => {
          if (!r) return;
          const isScp = isScpRow(r);
          const isTsp = isTspRow(r);
          if (!isScp && !isTsp) return;

          const statusUp = String(r.status_raw || "").toUpperCase().trim();
          if (statusUp === "CF") return; // All statuses EXCEPT CF

          const div = String(r.division_name || "").trim();
          if (div && !isEmptyName(div)) divSet.add(div);
          if (divFilter !== "ALL" && div !== divFilter) return;

          const bal = (Number(r.bal_to_complete) || 0) - (Number(r.pending_bill) || 0);
          if (isScp) totScp += bal;
          if (isTsp) totTsp += bal;
          totWorks += 1;

          const rawName = String(r[cadreKey] || "").trim();
          if (isEmptyName(rawName)) return; // Ignore empty / unassigned officer names

          const nKey = `${div || "-"}||${normName(rawName)}`;
          if (!officerMap.has(nKey)) {
            officerMap.set(nKey, {
              name: rawName,
              div: div || "-",
              subs: new Set(),
              scpBal: 0,
              tspBal: 0,
              scpWorks: 0,
              tspWorks: 0,
              totalWorks: 0
            });
          }
          const g = officerMap.get(nKey);
          const sub = String(r.subdivision_name || "").trim();
          if (sub && !isEmptyName(sub)) g.subs.add(sub);
          if (isScp) { g.scpBal += bal; g.scpWorks += 1; }
          if (isTsp) { g.tspBal += bal; g.tspWorks += 1; }
          g.totalWorks += 1;
        });

        const list = Array.from(officerMap.values()).map((g) => ({
          ...g,
          subsList: Array.from(g.subs).sort((a, b) => a.localeCompare(b)),
          combBal: g.scpBal + g.tspBal
        }));

        return {
          list,
          divisions: Array.from(divSet).sort((a, b) => a.localeCompare(b)),
          totScp,
          totTsp,
          totComb: totScp + totTsp,
          totWorks
        };
      }

      function buildRankPanelHtml(rows, opts) {
        const { title, subtitle, isDanger, panelId, maxScale, scopeLabel } = opts;
        const panelCls = isDanger ? "danger" : "success";
        const combPillCls = isDanger ? "str-pill-comb-danger" : "str-pill-comb-success";
        const todayLbl = (typeof STATE !== "undefined" && STATE.todayStr) ? STATE.todayStr : "-";
        const syncLbl = (typeof STATE !== "undefined" && STATE.lastSynced) ? STATE.lastSynced : "-";

        if (!rows.length) {
          return `
            <div class="str-panel ${panelCls}" id="${panelId}">
              <div class="str-panel-head">
                <span class="str-panel-title">${esc(title)}</span>
              </div>
              <div style="padding:18px;text-align:center;font-size:0.82rem;font-weight:700;color:#475569;">
                No officers with positive live SCP/TSP balance match this scope.
              </div>
            </div>
          `;
        }

        const scaleDenom = Math.max(maxScale, 0.01);
        const rowsHtml = rows.map((r, i) => {
          const rankIdx = i + 1;
          const rankCls = rankIdx === 1 ? "top1" : (rankIdx === 2 ? "top2" : (rankIdx === 3 ? "top3" : ""));
          const posScp = Math.max(0, r.scpBal);
          const posTsp = Math.max(0, r.tspBal);
          const posSum = posScp + posTsp;

          const totalBarPct = posSum > 0 ? Math.min(100, Math.max(5, (posSum / scaleDenom) * 100)) : 0;
          const scpBarPct = posSum > 0 ? (posScp / posSum) * totalBarPct : 0;
          const tspBarPct = posSum > 0 ? (posTsp / posSum) * totalBarPct : 0;

          const subNote = r.subsList.length
            ? `<div class="str-subdiv-note">Sub-division${r.subsList.length > 1 ? "s" : ""}: ${esc(r.subsList.join(", "))}</div>`
            : "";

          return `
            <div class="str-row">
              <div class="str-row-top">
                <div class="str-officer-left">
                  <span class="str-rank-num ${rankCls}">#${rankIdx}</span>
                  <span class="str-name">${esc(r.name)}</span>
                  <span class="str-div-pill">${esc(r.div)}</span>
                  <span class="str-works-tag">(${r.totalWorks} ${r.totalWorks === 1 ? "Work" : "Works"})</span>
                </div>
                <div class="str-amt-badges">
                  <span class="${combPillCls}">Total: ₹${fmtLakhs(r.combBal)} L</span>
                  <span class="str-pill-scp">SCP: ₹${fmtLakhs(r.scpBal)} L</span>
                  <span class="str-pill-tsp">TSP: ₹${fmtLakhs(r.tspBal)} L</span>
                </div>
              </div>
              <div class="str-bar-track" title="SCP: ₹${fmtLakhs(r.scpBal)} L | TSP: ₹${fmtLakhs(r.tspBal)} L">
                <div class="str-bar-scp" style="width:${scpBarPct.toFixed(2)}%;"></div>
                <div class="str-bar-tsp" style="width:${tspBarPct.toFixed(2)}%;"></div>
              </div>
              ${subNote}
            </div>
          `;
        }).join("");

        return `
          <div class="str-panel ${panelCls}" id="${panelId}">
            <div class="str-panel-head">
              <span class="str-panel-title">${esc(title)}</span>
              <button type="button" class="str-jpg-btn" data-str-jpg="${panelId}" data-str-title="${esc(title)}">Download JPG</button>
            </div>
            <div class="str-panel-meta-row">
              <span>${esc(subtitle)} • Scope: <b>${esc(scopeLabel)}</b></span>
              <span class="str-legend-inline">
                <span class="str-legend-dot"><i style="background:#2563EB;"></i>SCP</span>
                <span class="str-legend-dot"><i style="background:#D97706;"></i>TSP</span>
                <span style="color:#64748B;">₹ in Lakhs</span>
              </span>
            </div>
            ${rowsHtml}
            <div class="str-card-footer">
              <span>Live Balance = (ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ - ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ) • All SCP &amp; TSP HOAs • Excl. CF</span>
              <span>Date: ${esc(todayLbl)} | Synced: ${esc(syncLbl)}</span>
            </div>
          </div>
        `;
      }

      function ensureModalDom() {
        if (document.getElementById("scp-tsp-ranks-backdrop")) return;
        const backdrop = document.createElement("div");
        backdrop.id = "scp-tsp-ranks-backdrop";
        backdrop.innerHTML = `
          <div class="str-dialog" role="dialog" aria-modal="true" aria-labelledby="str-modal-title">
            <div class="str-header">
              <div>
                <div class="str-header-title" id="str-modal-title">
                  <span>SCP &amp; TSP - Officer Wise Live Balance Ranks</span>
                </div>
                <div class="str-header-sub">Ranked on Current Live Balance (ಕಾಮಗಾರಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಬೇಕಾಗುವ ಬಾಕಿ ಮೊತ್ತ - ಬಾಕಿ ಬಿಲ್ಲಿನ ಮೊತ್ತ) • SCP &amp; TSP HOAs • All Statuses Excluding CF • Empty Names Excluded</div>
              </div>
              <button type="button" class="str-close-btn" id="str-close-btn">${document.documentElement.classList.contains("is-mobile-phone") ? "✕ Close" : "✕ Close (Esc)"}</button>
            </div>
            <div class="str-body">
              <div class="str-controls-bar">
                <div class="str-tabs" id="str-cadre-tabs">
                  ${Object.entries(CADRE_META).map(([key, info]) =>
                    `<button type="button" class="str-tab-btn${key === RANK_STATE.cadre ? " active" : ""}" data-str-cadre="${key}">${document.documentElement.classList.contains("is-mobile-phone") ? info.single : info.tab}</button>`
                  ).join("")}
                </div>
                <div class="str-right-controls">
                  <div class="str-ctrl-group">
                    <span>Division:</span>
                    <select id="str-div-select">
                      <option value="ALL">All Divisions (South Zone)</option>
                    </select>
                  </div>
                  <div class="str-ctrl-group">
                    <span>Show:</span>
                    <label><input type="radio" name="str-top-n" value="5" checked /> Top 5</label>
                    <label><input type="radio" name="str-top-n" value="10" /> Top 10</label>
                  </div>
                </div>
              </div>
              <div class="str-panels-grid" id="str-panels-wrap"></div>
            </div>
          </div>
        `;
        document.body.appendChild(backdrop);

        backdrop.querySelector("#str-close-btn")?.addEventListener("click", closeRanksModal);
        backdrop.addEventListener("click", (e) => {
          if (e.target === backdrop) closeRanksModal();
        });
        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape" && backdrop.classList.contains("open")) closeRanksModal();
        });

        backdrop.querySelector("#str-cadre-tabs")?.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-str-cadre]");
          if (!btn) return;
          RANK_STATE.cadre = btn.getAttribute("data-str-cadre");
          backdrop.querySelectorAll(".str-tab-btn").forEach((b) =>
            b.classList.toggle("active", b.getAttribute("data-str-cadre") === RANK_STATE.cadre)
          );
          renderRanksModal();
        });

        backdrop.querySelector("#str-div-select")?.addEventListener("change", (e) => {
          RANK_STATE.divFilter = e.target.value || "ALL";
          renderRanksModal();
        });

        backdrop.querySelectorAll('input[name="str-top-n"]').forEach((inp) => {
          inp.addEventListener("change", (e) => {
            RANK_STATE.topN = parseInt(e.target.value, 10) || 5;
            renderRanksModal();
          });
        });

        backdrop.querySelector("#str-panels-wrap")?.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-str-jpg]");
          if (!btn) return;
          const panelId = btn.getAttribute("data-str-jpg");
          const title = btn.getAttribute("data-str-title") || "SCP_TSP_Officer_Ranks";
          const cardEl = document.getElementById(panelId);
          downloadRankPanelJpg(cardEl, title, btn);
        });
      }

      function renderRanksModal() {
        ensureModalDom();
        const meta = CADRE_META[RANK_STATE.cadre] || CADRE_META.so_name;
        const { list, divisions, totScp, totTsp, totComb, totWorks } = computeLiveScpTspRanks(
          RANK_STATE.cadre,
          RANK_STATE.divFilter
        );

        const divSel = document.getElementById("str-div-select");
        if (divSel) {
          const curVal = divisions.includes(RANK_STATE.divFilter) ? RANK_STATE.divFilter : "ALL";
          RANK_STATE.divFilter = curVal;
          divSel.innerHTML = [
            `<option value="ALL">All Divisions (South Zone)</option>`,
            ...divisions.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`)
          ].join("");
          divSel.value = curVal;
        }

        const positivePool = list.filter((r) => r.combBal > 0.005);
        const topN = RANK_STATE.topN;

        const highest = [...positivePool]
          .sort((a, b) => (b.combBal - a.combBal) || (b.scpBal - a.scpBal) || (b.totalWorks - a.totalWorks))
          .slice(0, topN);

        const least = [...positivePool]
          .sort((a, b) => (a.combBal - b.combBal) || (a.scpBal - b.scpBal) || (b.totalWorks - a.totalWorks))
          .slice(0, topN);

        const kpiEl = document.getElementById("str-kpi-grid");
        if (kpiEl) {
          kpiEl.innerHTML = `
            <div class="str-kpi-card comb">
              <div class="str-kpi-lbl">Live Combined Pending (SCP + TSP)</div>
              <div class="str-kpi-val">₹${fmtLakhs(totComb)} L</div>
              <div class="str-kpi-sub">Current balance (Not baseline)</div>
            </div>
            <div class="str-kpi-card scp">
              <div class="str-kpi-lbl">Live SCP Pending Balance</div>
              <div class="str-kpi-val">₹${fmtLakhs(totScp)} L</div>
              <div class="str-kpi-sub">${totComb > 0 ? ((totScp / totComb) * 100).toFixed(1) : "0.0"}% of total pending</div>
            </div>
            <div class="str-kpi-card tsp">
              <div class="str-kpi-lbl">Live TSP Pending Balance</div>
              <div class="str-kpi-val">₹${fmtLakhs(totTsp)} L</div>
              <div class="str-kpi-sub">${totComb > 0 ? ((totTsp / totComb) * 100).toFixed(1) : "0.0"}% of total pending</div>
            </div>
            <div class="str-kpi-card cnt">
              <div class="str-kpi-lbl">Unique ${esc(meta.short)} Ranked</div>
              <div class="str-kpi-val">${positivePool.length.toLocaleString("en-IN")}</div>
              <div class="str-kpi-sub">${totWorks.toLocaleString("en-IN")} eligible works (Excl. CF)</div>
            </div>
          `;
        }

        const scopeLabel = RANK_STATE.divFilter === "ALL" ? "All Divisions (South Zone)" : RANK_STATE.divFilter;
        const maxHigh = highest.length ? Math.max(...highest.map((r) => Math.max(0, r.scpBal) + Math.max(0, r.tspBal)), 0.01) : 1;
        const maxLeast = least.length ? Math.max(...least.map((r) => Math.max(0, r.scpBal) + Math.max(0, r.tspBal)), 0.01) : 1;

        const wrap = document.getElementById("str-panels-wrap");
        if (wrap) {
          wrap.innerHTML = `
            ${buildRankPanelHtml(highest, {
              title: `Top ${topN} ${meta.short} - Highest Pending Balance (SCP + TSP)`,
              subtitle: "Highest Combined First",
              isDanger: true,
              panelId: "str-panel-highest",
              maxScale: maxHigh,
              scopeLabel
            })}
            ${buildRankPanelHtml(least, {
              title: `Top ${topN} ${meta.short} - Least Pending Balance (SCP + TSP)`,
              subtitle: "Least Combined First",
              isDanger: false,
              panelId: "str-panel-least",
              maxScale: maxLeast,
              scopeLabel
            })}
          `;
        }
      }

      function openRanksModal() {
        ensureModalDom();
        renderRanksModal();
        const backdrop = document.getElementById("scp-tsp-ranks-backdrop");
        if (backdrop) {
          backdrop.classList.add("open");
          document.body.style.overflow = "hidden";
        }
      }

      function closeRanksModal() {
        const backdrop = document.getElementById("scp-tsp-ranks-backdrop");
        if (backdrop) {
          backdrop.classList.remove("open");
          document.body.style.overflow = "";
        }
      }

      function mountTriggerButton() {
     const toolbar = document.querySelector("#scp-tsp-weekly-section .scp-tsp-toolbar");
     if (!toolbar || document.getElementById("scp-tsp-ranks-open-btn")) return;

     const btn = document.createElement("button");
     btn.type = "button";
     btn.id = "scp-tsp-ranks-open-btn";
     btn.title = "View Top 5 / Top 10 Officer Wise Live Balance Ranks for SCP & TSP (Excl. CF) with JPG export";
     btn.innerHTML = `<span>Officer Wise Ranks</span><span class="st-rank-btn-badge">Top 5 / 10</span>`;
     btn.addEventListener("click", openRanksModal);
     toolbar.insertBefore(btn, toolbar.firstChild);
   }

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountTriggerButton);
      } else {
        mountTriggerButton();
      }
    })();
  