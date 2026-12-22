
/* ============================================================================
 * MI AI BOT — UPLOADED DATASET PROGRESS REPORT ABSTRACT ENGINE (ISOLATED)
 * Parses any 21/23-HOA MI progress workbook (old or current financial years),
 * opens an interactive Progress Report popup with full filters/grouping/column
 * controls, and exports PDF-only reports with native MI AI Bot provenance.
 * Zero mutation of live dashboard STATE.
 * ============================================================================ */
(function initMiUploadProgressReportEngine() {
  if (window.miUploadProgressEngine) return;

  const PORTAL_URL = "https://ae-aee-overdue.vercel.app";
  const STAMP_URL = "https://ae-aee-overdue.vercel.app/MI_AI_BOT/Data_Analysis_Model";

  const DIV_EN_TO_KN = [
    { rx: /\b(bengaluru|bangalore|blr)\b|ಬೆಂಗಳೂರು/i, kn: "ಬೆಂಗಳೂರು" },
    { rx: /\b(mysuru|mysore|mys)\b|ಮೈಸೂರು/i, kn: "ಮೈಸೂರು" },
    { rx: /\b(mangaluru|mangalore|mlr)\b|ಮಂಗಳೂರು/i, kn: "ಮಂಗಳೂರು" },
    { rx: /\b(tumakuru|tumkur)\b|ತುಮಕೂರು/i, kn: "ತುಮಕೂರು" },
    { rx: /\b(kolar)\b|ಕೋಲಾರ/i, kn: "ಕೋಲಾರ" },
    { rx: /\b(hassan)\b|ಹಾಸನ/i, kn: "ಹಾಸನ" },
    { rx: /\b(chikkaballapura|chikballapur|chikkaballapur)\b|ಚಿಕ್ಕಬಳ್ಳಾಪುರ/i, kn: "ಚಿಕ್ಕಬಳ್ಳಾಪುರ" },
    { rx: /\b(chitradurga)\b|ಚಿತ್ರದುರ್ಗ/i, kn: "ಚಿತ್ರದುರ್ಗ" },
    { rx: /\b(mandya)\b|ಮಂಡ್ಯ/i, kn: "ಮಂಡ್ಯ" },
    { rx: /\b(shivamogga|shimoga)\b|ಶಿವಮೊಗ್ಗ/i, kn: "ಶಿವಮೊಗ್ಗ" },
    { rx: /\b(chikkamagaluru|chikmagalur)\b|ಚಿಕ್ಕಮಗಳೂರು/i, kn: "ಚಿಕ್ಕಮಗಳೂರು" },
    { rx: /\b(ramanagara|ramnagar)\b|ರಾಮನಗರ/i, kn: "ರಾಮನಗರ" },
    { rx: /\b(chamarajanagara|chamrajnagar)\b|ಚಾಮರಾಜನಗರ/i, kn: "ಚಾಮರಾಜನಗರ" },
    { rx: /\b(kodagu|coorg)\b|ಕೊಡಗು/i, kn: "ಕೊಡಗು" },
    { rx: /\b(udupi)\b|ಉಡುಪಿ/i, kn: "ಉಡುಪಿ" }
  ];

  // -------------------------------------------------------------------------
  // A. HELPERS & CANONICAL NORMALIZATION
  // -------------------------------------------------------------------------
  function cleanKnHdr(s) {
    return normalizeText(s)
      .normalize("NFC")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\u0CC6\u0CD5/g, "\u0CC7")
      .replace(/\u0CBF\u0CD5/g, "\u0CC0")
      .replace(/\u0CCA\u0CD5/g, "\u0CCB");
  }

  function isValidUploadedDivision(val) {
    if (!isValidDivisionText(val)) return false;
    const s = normalizeText(val);
    // Reject stray 1-2 char flag values like "S", "F", "P", "CP", "CF" found in sheet summary footers
    if (s.length <= 2 && /^[A-Za-z0-9]+$/.test(s)) return false;
    const up = s.toUpperCase();
    if (["CP", "CF", "P", "TBS", "TP", "ETS", "OTH", "CBW", "CEF", "PBW", "CBWPM", "RRR", "BWF", "S", "F", "YES", "NO", "SL.NO", "SL NO"].includes(up)) {
      return false;
    }
    return true;
  }

  function canonicalizeUploadedHoa(rawHoa, sheetName) {
    const cleaned = normalizeText(rawHoa).replace(/[\u200B-\u200D\uFEFF]/g, "");
    const fallback = normalizeText(sheetName);
    const val = cleaned || fallback;
    const up = val.toUpperCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

    if (up === "SCP BOREWELL" || up === "SCP BORE WELL") return "SCP BOREWELL";
    if (up === "SCP CHECKDAM" || up === "SCP CHECK DAM") return "SCP CHECKDAM";
    if (up === "SCP LIS") return "SCP LIS";
    if (up === "TSP BOREWELL" || up === "TSP BORE WELL") return "TSP BOREWELL";
    if (up === "TSP CHECKDAM" || up === "TSP CHECK DAM") return "TSP CHECKDAM";
    if (up === "TSP LIS") return "TSP LIS";
    if (up === "PMKSY SMI") return "PMKSY-SMI";
    if (up === "PMKSY SMI RRR") return "PMKSY-SMI-RRR";
    return val;
  }

  function isDefaultUploadedHoa(hoaVal) {
    const norm = String(hoaVal || "").toUpperCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    if (typeof isDefaultAwHoa === "function" && isDefaultAwHoa(hoaVal)) return true;
    return typeof DEFAULT_AW_HOAS_NORM !== "undefined" && DEFAULT_AW_HOAS_NORM.has(norm);
  }

  function detectDateFromFileName(fileName) {
    const s = String(fileName || "");
    // YYYY-MM-DD or YYYY_MM_DD or YYYY.MM.DD
    let m = s.match(/(20\d{2})[-_./](\d{1,2})[-_./](\d{1,2})/);
    if (m) {
      const y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return {
          iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
          ddmmyyyy: `${String(d).padStart(2, "0")}-${String(mo).padStart(2, "0")}-${y}`,
          dateObj: new Date(Date.UTC(y, mo - 1, d)),
          fromFile: true
        };
      }
    }
    // DD-MM-YYYY or DD_MM_YYYY or DD.MM.YYYY
    m = s.match(/(?:^|[^\d])(\d{1,2})[-_./](\d{1,2})[-_./](20\d{2})(?:$|[^\d])/);
    if (m) {
      const d = parseInt(m[1], 10), mo = parseInt(m[2], 10), y = parseInt(m[3], 10);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        return {
          iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
          ddmmyyyy: `${String(d).padStart(2, "0")}-${String(mo).padStart(2, "0")}-${y}`,
          dateObj: new Date(Date.UTC(y, mo - 1, d)),
          fromFile: true
        };
      }
    }
    const today = getTodayIST();
    return {
      iso: `${today.y}-${String(today.m).padStart(2, "0")}-${String(today.d).padStart(2, "0")}`,
      ddmmyyyy: today.formatted,
      dateObj: today.dateObj,
      fromFile: false
    };
  }

  function isoToDateInfo(isoStr) {
    const m = String(isoStr || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return detectDateFromFileName("");
    const y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    return {
      iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      ddmmyyyy: `${String(d).padStart(2, "0")}-${String(mo).padStart(2, "0")}-${y}`,
      dateObj: new Date(Date.UTC(y, mo - 1, d))
    };
  }

  function findUploadColumnIndices(headers) {
    const map = typeof findMatchingColumnIndices === "function"
      ? { ...findMatchingColumnIndices(headers) }
      : {};

    // Dynamic FY expenditure columns (works for 2024-25, 2025-26, 2026-27, with or without spaces)
    headers.forEach((col, idx) => {
      const norm = cleanKnHdr(col);
      const upper = norm.toUpperCase();

      if (map.exp_mar26 === undefined) {
        if ((norm.includes("ಮಾರ್ಚ್") && (norm.includes("ವೆಚ್ಚ") || /20\d{2}/.test(norm))) ||
            (upper.includes("MARCH") && (upper.includes("EXP") || /20\d{2}/.test(upper)))) {
          map.exp_mar26 = idx;
        }
      }

      if (map.exp_2627 === undefined) {
        const hasFy = /20\d{2}\s*[-–]\s*\d{2}/.test(norm);
        if (hasFy && (norm.includes("ವೆಚ್ಚ") || upper.includes("EXP")) &&
            !norm.includes("ಮಾರ್ಚ್") && !norm.includes("ಒಟ್ಟಾರೆ") && !norm.includes("ಒಟ್ಟು") &&
            !upper.includes("TOTAL") && !upper.includes("MARCH")) {
          map.exp_2627 = idx;
        }
      }

      if (map.status === undefined) {
        const compactUp = upper.replace(/\s+/g, "");
        if (compactUp.includes("CP/CF") || compactUp.includes("PROGRESSSTATUS") ||
            (norm.includes("ಪ್ರಗತಿ") && norm.includes("ಹಂತ") && !norm.includes("ಕಾಮಗಾರಿಯ ಪ್ರಸ್ತುತ"))) {
          map.status = idx;
        }
      }
    });

    return map;
  }

  function isGrantHeaderCell(rawCell) {
    const s = cleanKnHdr(rawCell);
    if (!s || s.length > 75) return false;
    const up = s.toUpperCase();
    // Reject HOA / head-of-account codes (e.g., "8443-00-117-0-27-542 (... ಅನುದಾನ)") & non-allocation columns
    if (/\b\d{4}\s*-\s*\d{2}\s*-\s*\d{2,3}\b/.test(s)) return false;
    if (s.includes("ವೆಚ್ಚ") || s.includes("ಬಾಕಿ") || s.includes("ಅಂದಾಜು") || s.includes("ನಿಧಿ") || s.includes("ಶುಲ್ಕ")) {
      return false;
    }
    // STRICT RULE: Never match bare "ಅನುದಾನ" — BOTH "ಹಂಚಿಕೆಯಾದ" AND "ಅನುದಾನ" must be present
    if (s.includes("ಹಂಚಿಕೆಯಾದ") && s.includes("ಅನುದಾನ")) return true;
    // English equivalent also strictly requires BOTH "ALLOCATED" and "GRANT"
    if (up.includes("ALLOCATED") && up.includes("GRANT") && !up.includes("EXP") && !up.includes("EST")) return true;
    return false;
  }

  function isDivisionAbstractSheetName(name) {
    const low = normalizeText(name).toLowerCase();
    return low === "division_wise abstract" || low === "dabs" || (low.includes("division") && low.includes("abstract"));
  }

  function isScpTspAbstractSheetName(name) {
    const low = normalizeText(name).toLowerCase().replace(/[\s_\-&/+]+/g, " ").trim();
    const hasBoth = /\bscp\b/.test(low) && /\btsp\b/.test(low);
    const hasCompactBoth = low.includes("scptsp");
    if (!hasBoth && !hasCompactBoth) return false;
    // Never match single-scheme work sheets (those have borewell/checkdam/lis)
    if (/\b(borewell|checkdam|lis)\b/.test(low)) return false;
    return true;
  }

  function isWorkDetailHeaderRow(normCells) {
    const joined = normCells.join(" | ");
    const up = joined.toUpperCase();
    const compactUp = up.replace(/\s+/g, "");
    return (
      joined.includes("ಕಾಮಗಾರಿ ಹೆಸರು") ||
      joined.includes("ಕಾಮಗಾರಿಯ ಹೆಸರು") ||
      joined.includes("ಕಾಮಗಾರಿಗಳ ಹೆಸರು") ||
      up.includes("NAME OF WORK") ||
      up.includes("WORK NAME") ||
      joined.includes("ಶಾಖಾಧಿಕಾರಿ") ||
      joined.includes("ಸಹಾಯಕ ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್") ||
      compactUp.includes("CP/CF") ||
      joined.includes("ಮೂಲ ಅಂದಾಜು")
    );
  }

  function isAnyAbstractSummarySheet(sheetName, rows) {
    const low = normalizeText(sheetName).toLowerCase();
    if (isDivisionAbstractSheetName(sheetName) || isScpTspAbstractSheetName(sheetName)) return true;
    if (low === "abstract" || low === "zone abstract" || low === "summary" || low === "grant" || low === "grants") return true;
    if (Array.isArray(rows) && rows.length) {
      const limit = Math.min(20, rows.length);
      // First: if ANY top row is a work-detail table header, this is a WORKS sheet (never an abstract sheet!)
      for (let i = 0; i < limit; i++) {
        const normCells = (rows[i] || []).map(cleanKnHdr);
        if (isWorkDetailHeaderRow(normCells)) return false;
      }
      // Second: confirm it has genuine abstract summary headers (strict "ಹಂಚಿಕೆಯಾದ ಅನುದಾನ" or abstract count columns)
      for (let i = 0; i < Math.min(14, limit); i++) {
        const normCells = (rows[i] || []).map(cleanKnHdr);
        const joined = normCells.join(" | ");
        const hasAbstractContext =
          joined.includes("ವಲಯ") || joined.includes("ವಿಭಾಗ") || joined.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ") ||
          joined.includes("ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ") || joined.includes("ಒಟ್ಟು ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ");
        if (joined.includes("ಮುಂದುವರೆದ ಕಾಮಗಾರಿಗಳ ಸಂಖ್ಯೆ") || (hasAbstractContext && normCells.some(isGrantHeaderCell))) {
          return true;
        }
      }
    }
    return false;
  }

  function normalizeGrantZoneDiv(rawDiv) {
    const s = cleanKnHdr(rawDiv).replace(/\s+/g, " ").trim();
    if (!s) return "";
    if (s.includes("ದಕ್ಷಿಣ ವಲಯ") || (s.includes("ಸಣ್ಣ ನೀರಾವರಿ") && s.includes("ವಲಯ"))) return "ದಕ್ಷಿಣ ವಲಯ";
    return s;
  }

  function mapUploadedGrantHoaKey(rawText) {
    const s = cleanKnHdr(rawText);
    if (!s) return "";
    const up = s.toUpperCase();
    if (s.includes("ವಿ.ಘ.ಯೋ") || s.includes("ವಿಶೇಷ ಘಟಕ") || up.includes("SCSP") || /\bSCP\b/.test(up) || up.startsWith("SCP")) return "SCP";
    if (s.includes("ಗಿ.ಉ.ಯೋ") || s.includes("ಗಿರಿಜನ ಉಪ") || up.includes("TSP") || up.startsWith("TSP")) return "TSP";
    return mapHoaToGrantKey(s);
  }

  function parseGrantsFromSingleSheet(ws, sheetName) {
    const sheetGrants = {};
    let grantHeaderLabel = "";
    if (!ws) return { sheetGrants, grantHeaderLabel };

    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    if (!rows || !rows.length) return { sheetGrants, grantHeaderLabel };

    // Build vertical-merge lookup so merged cells in grantCol / divCol are handled accurately
    const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];
    const isMergedContinuation = (r, c) =>
      merges.some((m) => m && r > m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c);

    // Find header row & all grant columns (checks up to 18 rows; supports single or side-by-side SCP/TSP grant cols)
    let headerIdx = -1;
    let divCol = -1, hoaCol = -1, typeCol = -1;
    let grantCols = [];

    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const rowCur = (rows[i] || []).map(cleanKnHdr);
      const rowPrev = i > 0 ? (rows[i - 1] || []).map(cleanKnHdr) : [];
      const rowNext = i + 1 < rows.length ? (rows[i + 1] || []).map(cleanKnHdr) : [];
      const rowBandJoined = `${rowPrev.join(" | ")} | ${rowCur.join(" | ")} | ${rowNext.join(" | ")}`;
      const hasHeaderContext =
        rowBandJoined.includes("ವಲಯ") || rowBandJoined.includes("ವಿಭಾಗ") ||
        rowBandJoined.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ") || rowBandJoined.includes("ಒಟ್ಟು ಅಂದಾಜು") ||
        rowBandJoined.includes("ಕ್ರ.ಸಂ") || rowBandJoined.toUpperCase().includes("DIVISION");
      if (!hasHeaderContext) continue;

      const matchedCols = [];
      rowCur.forEach((cell, idx) => {
        const stackedUp = `${rowPrev[idx] || ""} ${cell}`.trim();
        const isDirect = isGrantHeaderCell(cell);
        const isStacked = !isDirect && Boolean(rowPrev[idx]) && Boolean(cell) && isGrantHeaderCell(stackedUp);
        if (isDirect || isStacked) {
          matchedCols.push({
            idx,
            label: isDirect ? cell : stackedUp,
            superLabel: `${rowPrev[idx] || ""} ${cell} ${rowNext[idx] || ""}`.trim()
          });
        }
      });

      if (matchedCols.length > 0) {
        headerIdx = i;
        grantCols = matchedCols;
        grantHeaderLabel = matchedCols[0].label;

        const findCol = (pred) => {
          let idx = rowCur.findIndex(pred);
          if (idx === -1 && rowPrev.length) idx = rowPrev.findIndex(pred);
          if (idx === -1 && rowNext.length) idx = rowNext.findIndex(pred);
          return idx;
        };

        divCol = findCol((c) => c.includes("ವಲಯ") || c.includes("ವಿಭಾಗ") || c.toUpperCase().includes("DIVISION"));
        hoaCol = findCol((c) => c.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ") || c.toUpperCase().includes("H.O.A") || c.toUpperCase() === "HOA" || c.toUpperCase().includes("SCHEME"));
        typeCol = findCol((c) => c.includes("ಬೋರ್") || c.includes("ಚೆಕ್") || c.includes("ಏತ ನೀರಾವರಿ") || c.includes("ಯೋಜನೆ"));
        if (divCol === -1) divCol = 1;
        if (hoaCol === -1 && typeCol !== -1) hoaCol = typeCol;
        else if (hoaCol === -1) hoaCol = 2;
        break;
      }
    }

    if (headerIdx === -1 || !grantCols.length) return { sheetGrants, grantHeaderLabel };

    // CASE 1: Multiple side-by-side grant columns (e.g., separate SCP grant col & TSP grant col per division row)
    if (grantCols.length >= 2) {
      const colKeys = grantCols.map((gc) => ({
        ...gc,
        hoaKey: mapUploadedGrantHoaKey(gc.superLabel)
      })).filter((gc) => gc.hoaKey === "SCP" || gc.hoaKey === "TSP" || gc.hoaKey);

      if (colKeys.some((c) => c.hoaKey === "SCP") && colKeys.some((c) => c.hoaKey === "TSP")) {
        for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
          const r = rows[rIdx] || [];
          const divName = normalizeGrantZoneDiv(r[divCol]);
          if (!divName || /^\d+$/.test(divName)) continue;
          if (divName.includes("ಒಟ್ಟು") || divName.toUpperCase().includes("TOTAL")) {
            // Keep South Zone total row only if it explicitly mentions South Zone
            if (!divName.includes("ದಕ್ಷಿಣ ವಲಯ") && !divName.includes("ಸಣ್ಣ ನೀರಾವರಿ")) continue;
          }
          colKeys.forEach((gc) => {
            if (isMergedContinuation(rIdx, gc.idx)) return;
            const gVal = parseCostNumber(r[gc.idx]);
            if (isNaN(gVal)) return;
            if (!sheetGrants[divName]) sheetGrants[divName] = {};
            sheetGrants[divName][gc.hoaKey] = gVal;
          });
        }
        if (Object.keys(sheetGrants).length > 0) return { sheetGrants, grantHeaderLabel };
      }
    }

    // CASE 2: Standard vertical format (Division_wise Abstract OR SCP TSP Abs with zone/division rows)
    const grantCol = grantCols[0].idx;
    const isScpTspSheet = isScpTspAbstractSheetName(sheetName);
    let currentDiv = "";
    let activeGroupHoa = "";

    // Track per (divName, hoaKey) buckets so SCP/TSP combined values or subtotal rows never double/triple count
    const buckets = {};
    const ensureBucket = (divName, hoaKey) => {
      if (!buckets[divName]) buckets[divName] = {};
      if (!buckets[divName][hoaKey]) {
        buckets[divName][hoaKey] = { subtotal: null, combinedVal: null, detailVals: [], sumVal: 0 };
      }
      return buckets[divName][hoaKey];
    };

    for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
      const r = rows[rIdx] || [];
      const col0 = cleanKnHdr(r[0]);
      const rawDivCell = cleanKnHdr(r[divCol]);
      const rawHoaCell = cleanKnHdr(r[hoaCol]);
      const rawTypeCell = typeCol !== -1 ? cleanKnHdr(r[typeCol]) : "";
      const rowJoined = `${col0} ${rawDivCell} ${rawHoaCell} ${rawTypeCell}`.trim();

      // Skip column-numbering row (1, 2, 3, 4...)
      if (col0 === "1" && (rawDivCell === "2" || rawHoaCell === "3")) continue;
      if (!rowJoined) continue;

      // Detect section divider rows (e.g. "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ವಲಯ", "ವಿಭಾಗವಾರು")
      if (rowJoined.includes("ಸಣ್ಣ ನೀರಾವರಿ") && rowJoined.includes("ವಲಯ") && !rowJoined.includes("ಒಟ್ಟು")) {
        currentDiv = "ದಕ್ಷಿಣ ವಲಯ";
        activeGroupHoa = "";
        continue;
      }
      if (col0 === "ವಿಭಾಗವಾರು" || rawDivCell === "ವಿಭಾಗವಾರು") {
        currentDiv = "";
        activeGroupHoa = "";
        continue;
      }

      // Detect SCP / TSP group header rows (e.g. "1 | | | 4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ" or "2 | | | 4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ")
      const maybeGrpText = rawTypeCell || rawHoaCell;
      if (
        (maybeGrpText.includes("4702-ವಿಶೇಷ ಘಟಕ") || maybeGrpText === "ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ" ||
         maybeGrpText.includes("4702-ಗಿರಿಜನ") || maybeGrpText === "ಗಿರಿಜನ ಉಪಯೋಜನೆ") &&
        isNaN(parseCostNumber(r[grantCol]))
      ) {
        activeGroupHoa = mapUploadedGrantHoaKey(maybeGrpText);
        if (rawDivCell && !rawDivCell.includes("ಒಟ್ಟು") && !/^\d+$/.test(rawDivCell)) {
          currentDiv = normalizeGrantZoneDiv(rawDivCell);
        }
        continue;
      }

      // Update carry-forward division whenever divCol has a valid non-total division/zone label
      let rowDiv = "";
      if (rawDivCell && !/^\d+$/.test(rawDivCell)) {
        if (!rawDivCell.includes("ಒಟ್ಟು") && !rawDivCell.toUpperCase().includes("TOTAL")) {
          rowDiv = normalizeGrantZoneDiv(rawDivCell);
          currentDiv = rowDiv;
        }
      }
      const effectiveDiv = rowDiv || currentDiv;
      if (!effectiveDiv) continue;

      // Detect SCP/TSP dedicated subtotal rows ("ಒಟ್ಟಾರೆ (ವಿ.ಘ.ಯೋ)", "ಒಟ್ಟಾರೆ (ಗಿ.ಉ.ಯೋ)", "SCP Total", "TSP Total")
      const isScpSubtotal =
        (rawTypeCell.includes("ಒಟ್ಟಾರೆ") || rawHoaCell.includes("ಒಟ್ಟಾರೆ") || rowJoined.toUpperCase().includes("TOTAL")) &&
        (rowJoined.includes("ವಿ.ಘ.ಯೋ") || rowJoined.includes("ವಿಶೇಷ ಘಟಕ") || /\bSCP\b/i.test(rowJoined));
      const isTspSubtotal =
        (rawTypeCell.includes("ಒಟ್ಟಾರೆ") || rawHoaCell.includes("ಒಟ್ಟಾರೆ") || rowJoined.toUpperCase().includes("TOTAL")) &&
        (rowJoined.includes("ಗಿ.ಉ.ಯೋ") || rowJoined.includes("ಗಿರಿಜನ") || /\bTSP\b/i.test(rowJoined));

      const rawGrantStr = cleanKnHdr(r[grantCol]);
      const grantVal = isMergedContinuation(rIdx, grantCol) ? NaN : parseCostNumber(r[grantCol]);

      if (isScpSubtotal || isTspSubtotal) {
        if (!isNaN(grantVal)) {
          const k = isScpSubtotal ? "SCP" : "TSP";
          ensureBucket(effectiveDiv, k).subtotal = grantVal;
        }
        continue;
      }

      // Skip overall division/zone total rows (e.g., "ಬೆಂಗಳೂರು ಒಟ್ಟು", "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು", "Grand Total")
      if (
        rawDivCell.includes("ಒಟ್ಟು") || rawHoaCell.includes("ಒಟ್ಟು") || rawTypeCell.includes("ಒಟ್ಟು") ||
        rawDivCell.toUpperCase().includes("TOTAL") || rawHoaCell.toUpperCase().includes("TOTAL")
      ) {
        activeGroupHoa = "";
        continue;
      }

      if (isNaN(grantVal)) continue;

      // Determine HOA key from hoaCol, typeCol, or active SCP/TSP group header
      let hoaKey = mapUploadedGrantHoaKey(rawHoaCell);
      if ((!hoaKey || hoaKey === "-") && rawTypeCell) {
        hoaKey = mapUploadedGrantHoaKey(rawTypeCell);
      }
      if ((!hoaKey || hoaKey === "-" || (isScpTspSheet && hoaKey !== "SCP" && hoaKey !== "TSP")) && activeGroupHoa) {
        hoaKey = activeGroupHoa;
      }
      if (!hoaKey || hoaKey === "-") continue;

      const b = ensureBucket(effectiveDiv, hoaKey);
      const isCombinedCell = /combined/i.test(rawGrantStr);
      if (hoaKey === "SCP" || hoaKey === "TSP") {
        if (isCombinedCell) {
          b.combinedVal = grantVal;
        } else {
          b.detailVals.push(grantVal);
        }
      } else {
        b.sumVal += grantVal;
      }
    }

    // Finalize sheetGrants from buckets without double/triple-counting
    Object.keys(buckets).forEach((divName) => {
      Object.keys(buckets[divName]).forEach((hoaKey) => {
        const b = buckets[divName][hoaKey];
        let finalVal = null;
        if (hoaKey === "SCP" || hoaKey === "TSP") {
          if (b.subtotal !== null) {
            finalVal = b.subtotal;
          } else if (b.combinedVal !== null) {
            finalVal = b.combinedVal;
          } else if (b.detailVals.length > 0) {
            // If 3 sub-rows (a,b,c) carry the exact same combined grant copied unmerged, take it once;
            // otherwise sum distinct per-subtype allocations (or single top-of-merge value).
            const allSame = b.detailVals.length >= 2 && b.detailVals.every((v) => Math.abs(v - b.detailVals[0]) < 1e-6);
            finalVal = (allSame && isScpTspSheet)
              ? b.detailVals[0]
              : b.detailVals.reduce((acc, v) => acc + v, 0);
          }
        } else {
          finalVal = b.sumVal;
        }

        if (finalVal !== null && !isNaN(finalVal)) {
          if (!sheetGrants[divName]) sheetGrants[divName] = {};
          sheetGrants[divName][hoaKey] = Number(finalVal.toFixed(6));
        }
      });
    });

    return { sheetGrants, grantHeaderLabel };
  }

  function parseUploadedGrants(wb) {
    const grantMap = {};
    let grantHeaderLabel = "";
    const grantSources = [];
    const names = wb.SheetNames || [];

    // STRICT RULE: Take grant values ONLY from the SCP TSP Abstract sheet(s) present in the uploaded file.
    // If there is no SCP TSP Abstract sheet, return empty grantMap so Column 12 values remain "-".
    const scpTspAbsSheets = names.filter((n) => {
      if (!isScpTspAbstractSheetName(n)) return false;
      const ws = wb.Sheets[n];
      if (!ws) return false;
      const preview = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", range: 0 }).slice(0, 20);
      for (let i = 0; i < preview.length; i++) {
        const normCells = (preview[i] || []).map(cleanKnHdr);
        if (isWorkDetailHeaderRow(normCells)) return false;
      }
      return true;
    });

    scpTspAbsSheets.forEach((sName) => {
      const { sheetGrants, grantHeaderLabel: lbl } = parseGrantsFromSingleSheet(wb.Sheets[sName], sName);
      const divKeys = Object.keys(sheetGrants);
      if (!divKeys.length) return;
      grantSources.push(sName);
      if (lbl) grantHeaderLabel = lbl;
      divKeys.forEach((divName) => {
        if (!grantMap[divName]) grantMap[divName] = {};
        Object.keys(sheetGrants[divName]).forEach((hoaKey) => {
          grantMap[divName][hoaKey] = sheetGrants[divName][hoaKey];
        });
      });
    });

    return { grantMap, grantHeaderLabel, grantSources };
  }

  function recomputeOverdueForDate(dataset, isoDateStr) {
    if (!dataset || !Array.isArray(dataset.rawRows)) return;
    const dInfo = isoToDateInfo(isoDateStr);
    const asOnDt = dInfo.dateObj;
    dataset.asOnIso = dInfo.iso;
    dataset.asOnStr = dInfo.ddmmyyyy;

    dataset.rawRows.forEach((r) => {
      const targetDt = parseIndianDate(r.target_date);
      const actualEmpty = isEmptyDate(r.actual_date);
      const isOd = Boolean(r.is_status_p) && targetDt !== null && targetDt < asOnDt && actualEmpty;
      r.is_overdue = isOd ? 1 : 0;
      r.overdue_by = isOd ? calcOverdueDuration(targetDt, asOnDt) : "-";
      const buckets = isOd ? getAgeBuckets(targetDt, asOnDt) : { age_bucket: "Unknown", tree_bucket: "Unknown" };
      r.age_bucket = buckets.age_bucket;
      r.tree_bucket = buckets.tree_bucket;
      r.od_period = isOd ? getOverduePeriodCategory(targetDt, asOnDt) : "";
    });

    dataset.collapsedRows = typeof collapsePackageRows === "function"
      ? collapsePackageRows(dataset.rawRows)
      : dataset.rawRows;
  }

  // -------------------------------------------------------------------------
  // B. PARSE UPLOADED 21/23-HOA WORKBOOK (ISOLATED FROM LIVE STATE)
  // -------------------------------------------------------------------------
  function parseWorkbook(wbOrBuf, fileName) {
    if (typeof XLSX === "undefined") return null;
    const wb = (wbOrBuf && Array.isArray(wbOrBuf.SheetNames) && wbOrBuf.Sheets)
      ? wbOrBuf
      : XLSX.read(new Uint8Array(wbOrBuf), {
          type: "array",
          cellDates: true,
          cellFormula: false,
          cellHTML: false,
          cellStyles: false
        });

    const asOnInfo = detectDateFromFileName(fileName);
    const asOnDt = asOnInfo.dateObj;

    const rawRows = [];
    const sheetsParsed = [];
    let expPrevHeader = "";
    let expCurrHeader = "";
    let hasOfficerCols = false;

    const fmtDateOrText = (cell) => formatDateObj(parseIndianDate(cell)) || normalizeText(cell);

    (wb.SheetNames || []).forEach((sheetName) => {
      if (isDivisionAbstractSheetName(sheetName) || isScpTspAbstractSheetName(sheetName)) {
        return;
      }

      const ws = wb.Sheets[sheetName];
      if (!ws) return;
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      if (!rows || !rows.length) return;
      if (isAnyAbstractSummarySheet(sheetName, rows)) return;

      // Detect header row by Kannada/English MI columns (does NOT require AE/AEE columns!)
      let headerIdx = null;
      for (let i = 0; i < Math.min(25, rows.length); i++) {
        const normCells = rows[i].map(cleanKnHdr);
        const joined = normCells.join(" | ");
        const upJoined = joined.toUpperCase();
        const hasDiv = joined.includes("ವಿಭಾಗ") || upJoined.includes("DIVISION");
        const hasWorkOrHoa =
          joined.includes("ಲೆಕ್ಕಶೀರ್ಷಿಕೆ") ||
          joined.includes("ಕಾಮಗಾರಿ ಹೆಸರು") ||
          joined.includes("ಕಾಮಗಾರಿಯ ಹೆಸರು") ||
          joined.includes("ಮೂಲ ಅಂದಾಜು") ||
          upJoined.replace(/\s+/g, "").includes("CP/CF") ||
          joined.includes("ಶಾಖಾಧಿಕಾರಿ");
        if (hasDiv && hasWorkOrHoa) {
          headerIdx = i;
          break;
        }
      }
      if (headerIdx === null) return;

      const rawHeaders = rows[headerIdx].map(normalizeText);
      const colMap = findUploadColumnIndices(rawHeaders);

      if (headerIdx + 1 < rows.length) {
        const nextRow = rows[headerIdx + 1].map(normalizeText);
        const combined = rawHeaders.map((h, i) => `${h} ${nextRow[i] || ""}`.trim());
        const altMap = findUploadColumnIndices(combined);
        Object.keys(altMap).forEach((k) => { if (colMap[k] === undefined) colMap[k] = altMap[k]; });
      }
      if (headerIdx > 0) {
        const prevRow = rows[headerIdx - 1].map(normalizeText);
        const combinedPrev = rawHeaders.map((h, i) => `${prevRow[i] || ""} ${h}`.trim());
        const altPrev = findUploadColumnIndices(combinedPrev);
        Object.keys(altPrev).forEach((k) => { if (colMap[k] === undefined) colMap[k] = altPrev[k]; });
      }

      // Must at least have division + one core work metric column
      if (colMap.division === undefined) return;
      if (colMap.work_name === undefined && colMap.hoa === undefined && colMap.est_cost === undefined && colMap.status === undefined) {
        return;
      }

      if (colMap.so !== undefined || colMap.aee !== undefined) hasOfficerCols = true;
      if (!expPrevHeader && colMap.exp_mar26 !== undefined && rawHeaders[colMap.exp_mar26]) {
        expPrevHeader = cleanKnHdr(rawHeaders[colMap.exp_mar26]);
      }
      if (!expCurrHeader && colMap.exp_2627 !== undefined && rawHeaders[colMap.exp_2627]) {
        expCurrHeader = cleanKnHdr(rawHeaders[colMap.exp_2627]);
      }

      let sheetRowCount = 0;

      for (let rIdx = headerIdx + 1; rIdx < rows.length; rIdx++) {
        const r = rows[rIdx];
        if (!Array.isArray(r)) continue;
        const divRaw = normalizeText(r[colMap.division]);
        if (!isValidUploadedDivision(divRaw)) continue;

        const subdivMapped = mapOptionalField(colMap.subdivision !== undefined ? normalizeText(r[colMap.subdivision]) : "");
        const districtMapped = mapOptionalField(colMap.district !== undefined ? normalizeText(r[colMap.district]) : "");
        const talukMapped = mapOptionalField(colMap.taluk !== undefined ? normalizeText(r[colMap.taluk]) : "");
        const constituencyMapped = mapOptionalField(colMap.constituency !== undefined ? normalizeText(r[colMap.constituency]) : "");
        const soMapped = mapOfficerOrUnassigned(colMap.so !== undefined ? normalizeText(r[colMap.so]) : "");
        const aeeMapped = mapOfficerOrUnassigned(colMap.aee !== undefined ? normalizeText(r[colMap.aee]) : "");
        const eeMapped = mapOptionalField(colMap.ee !== undefined ? normalizeText(r[colMap.ee]) : "");
        const taMapped = mapOptionalField(colMap.ta !== undefined ? normalizeText(r[colMap.ta]) : "");
        const asMapped = mapOptionalField(colMap.as_off !== undefined ? normalizeText(r[colMap.as_off]) : "");
        const workName = colMap.work_name !== undefined ? normalizeText(r[colMap.work_name]) : "";
        const startDateStr = colMap.start_date !== undefined ? fmtDateOrText(r[colMap.start_date]) : "";
        const hoa = canonicalizeUploadedHoa(colMap.hoa !== undefined ? r[colMap.hoa] : "", sheetName);
        const bescomReg = colMap.bescom_reg !== undefined ? normalizeText(r[colMap.bescom_reg]) : "";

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
        let isNewWork = 0;
        if (
          sfRaw === "F" || sfRaw.startsWith("F ") || sfRaw.startsWith("F-") || sfRaw.startsWith("F/") ||
          sfRaw.includes("FRESH") || sfRaw.includes("ಹೊಸ") || sfRaw.includes("NEW")
        ) {
          isNewWork = 1;
        }

        const statusRaw = colMap.status !== undefined ? normalizeText(r[colMap.status]) : "";
        const statusUpper = statusRaw.toUpperCase().trim();
        const targetCell = colMap.target_date !== undefined ? r[colMap.target_date] : "";
        const actualCell = colMap.actual_date !== undefined ? r[colMap.actual_date] : "";

        const targetDt = parseIndianDate(targetCell);
        const targetFormatted = targetDt ? formatDateObj(targetDt) : normalizeText(targetCell);
        const actualEmpty = isEmptyDate(actualCell);
        const actualDt = parseIndianDate(actualCell);
        const actualFormatted = actualDt ? formatDateObj(actualDt) : normalizeText(actualCell);

        const isStatusP = statusUpper === "P";
        const isStatusEts = statusUpper === "ETS";
        const isOverdue = isStatusP && targetDt !== null && targetDt < asOnDt && actualEmpty;

        const overdueBy = isOverdue ? calcOverdueDuration(targetDt, asOnDt) : "-";
        const { age_bucket, tree_bucket } = isOverdue ? getAgeBuckets(targetDt, asOnDt) : { age_bucket: "Unknown", tree_bucket: "Unknown" };
        const odPeriodCat = isOverdue ? getOverduePeriodCategory(targetDt, asOnDt) : "";

        sheetRowCount++;
        rawRows.push({
          sheet_name: sheetName,
          work_name: workName,
          division_name: divRaw,
          subdivision_name: subdivMapped,
          district_name: districtMapped,
          taluk_name: talukMapped,
          constituency_name: constituencyMapped,
          ee_name: eeMapped,
          ta_name: taMapped,
          as_name: asMapped,
          so_name: soMapped,
          aee_name: aeeMapped,
          status_raw: statusRaw,
          start_date: startDateStr,
          target_date: targetFormatted,
          actual_date: actualFormatted,
          overdue_by: overdueBy,
          hoa,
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
          achukattu,
          go_no: goNo,
          go_date_str: goDateStr,
          ts_no: tsNo,
          ts_date: tsDateStr,
          contractor_name: contractorName,
          project_duration: projectDuration,
          wo_date_str: woDateStr,
          approved_year: approvedYear,
          is_rrr: 0
        });
      }

      if (sheetRowCount > 0) {
        sheetsParsed.push({ name: sheetName, count: sheetRowCount });
      }
    });

    // Only recognize as an MI Progress Report workbook if at least 1 valid MI sheet & rows parsed
    if (!rawRows.length || !sheetsParsed.length) return null;

    const { grantMap, grantHeaderLabel, grantSources } = parseUploadedGrants(wb);
    const collapsedRows = typeof collapsePackageRows === "function"
      ? collapsePackageRows(rawRows)
      : rawRows;

    // Strictly validate FY (e.g., "2026-27" where 27 === (2026+1)%100) so dates/HOA codes never match
    function extractValidFy(txt) {
      const matches = String(txt || "").matchAll(/(20\d{2})\s*[-–]\s*(\d{2})(?!\d)/g);
      for (const m of matches) {
        const y1 = parseInt(m[1], 10);
        const y2 = parseInt(m[2], 10);
        if (y2 === (y1 + 1) % 100) return { fy: `${y1}-${String(y2).padStart(2, "0")}`, startYr: y1 };
      }
      return null;
    }

    const fyInfo =
      extractValidFy(expCurrHeader) ||
      extractValidFy(grantHeaderLabel) ||
      extractValidFy(fileName);
    const detectedFy = fyInfo ? fyInfo.fy : "2026-27";
    const marchYrMatch = String(expPrevHeader || "").match(/20\d{2}/);
    const prevMarchYr = fyInfo ? String(fyInfo.startYr) : (marchYrMatch ? marchYrMatch[0] : "2026");

    const divisions = Array.from(new Set(collapsedRows.map((r) => r.division_name))).sort((a, b) => a.localeCompare(b));
    const hoas = Array.from(new Set(collapsedRows.map((r) => r.hoa))).sort(compareHoaOrder);

    return {
      fileName: String(fileName || "Uploaded_Workbook.xlsx"),
      detectedFy,
      asOnIso: asOnInfo.iso,
      asOnStr: asOnInfo.ddmmyyyy,
      asOnFromFile: asOnInfo.fromFile,
      rawRows,
      collapsedRows,
      grantMap,
      grantSources: grantSources || [],
      hasGrantSheet: Object.keys(grantMap).length > 0,
      hasOfficerCols,
      sheetsParsed,
      divisions,
      hoas,
      // Strictly lock to the exact 2026-27 Progress Report (AW_HEADERS) column names
      colLabels: {
        grant: AW_HEADERS[11],
        expPrev: AW_HEADERS[12],
        expCurr: AW_HEADERS[13]
      }
    };
  }

  // -------------------------------------------------------------------------
  // C. PROMPT RECOGNITION & GEMINI Q&A CONTEXT ENRICHMENT
  // -------------------------------------------------------------------------
  function isProgressReportAbstractPrompt(query) {
    const q = String(query || "").trim();
    if (!q) return false;
    const hasAbstractOrPr =
      /\b(abstract|progress\s*report|dabs|cabs|division[\s\-]*wise\s*abstract|mathakshethra[\s\-]*wise|constituency[\s\-]*wise|scp[\s\-&]*tsp\s*abs(?:tract)?|mmr\s*(?:meeting\s*)?abstract|complete\s*details)\b/i.test(q) ||
      /ಪ್ರಗತಿ\s*ವರದಿ|ವಿಭಾಗವಾರು\s*ಸಾರಾಂಶ|ಮತಕ್ಷೇತ್ರವಾರು|ಅಬ್ಸ್ಟ್ರಾಕ್ಟ್|ಸಾರಾಂಶ\s*ಪಟ್ಟಿ/.test(q);
    if (!hasAbstractOrPr) return false;

    const asksToBuild =
      /\b(create|generate|make|build|show|open|give|prepare|similar|like|from|for|export|pdf|table|view|report|abstract|dabs|cabs)\b/i.test(q) ||
      /ತಯಾರಿಸಿ|ತೋರಿಸಿ|ಕೊಡಿ|ಮಾಡಿ|ವರದಿ|ಸಾರಾಂಶ/.test(q);
    return asksToBuild;
  }

  function parsePromptOptions(query, dataset) {
    const q = String(query || "");
    let groupBy = "division";
    if (/\bscp[\s\-&]*tsp\b/i.test(q) && /\b(abs|abstract|report|table)\b/i.test(q)) {
      groupBy = "scptsp";
    } else if (/\b(cabs|complete\s*details|work[\s\-]*wise\s*list|detailed\s*list)\b/i.test(q)) {
      groupBy = "cabs";
    } else if (/\b(mathakshethra|constituency|assembly)\b|ಮತಕ್ಷೇತ್ರ/i.test(q)) {
      groupBy = "constituency";
    }

    const overdueOnly = /\b(overdue\s*only|only\s*overdue|overdue\s*works)\b|ಬಾಕಿ\s*ಕಾಮಗಾರಿ/i.test(q);

    // Optional Division pre-selection if prompt mentions specific division(s)
    const divs = [];
    const availDivs = dataset?.divisions || [];
    DIV_EN_TO_KN.forEach((d) => {
      if (d.rx.test(q)) {
        const hit = availDivs.find((ad) => ad.includes(d.kn));
        if (hit && !divs.includes(hit)) divs.push(hit);
      }
    });

    const includeAllHoas = /\b(all\s*hoa|all\s*schemes?|all\s*sheets?|including\s*(?:sdmf|atal|abhy|odf|other\s*dept))\b/i.test(q);

    return { groupBy, overdueOnly, divs, includeAllHoas };
  }

  function buildSummaryContext(dataset) {
    if (!dataset || !Array.isArray(dataset.collapsedRows)) return "";
    const rows = dataset.collapsedRows;
    const divMap = new Map();
    const hoaMap = new Map();
    let totEst = 0, totExp = 0, totBal = 0, totOd = 0, totNew = 0;

    rows.forEach((r) => {
      const est = parseFloat(r.est_cost) || 0;
      const exp = Number(r.total_exp) || 0;
      const bal = Number(r.bal_to_complete) || 0;
      totEst += est; totExp += exp; totBal += bal;
      if (r.is_overdue) totOd++;
      if (r.is_new_work) totNew++;

      const d = r.division_name || "-";
      if (!divMap.has(d)) divMap.set(d, { cnt: 0, est: 0, exp: 0, bal: 0, od: 0 });
      const dg = divMap.get(d);
      dg.cnt++; dg.est += est; dg.exp += exp; dg.bal += bal; if (r.is_overdue) dg.od++;

      const h = r.hoa || "-";
      if (!hoaMap.has(h)) hoaMap.set(h, { cnt: 0, est: 0, exp: 0 });
      const hg = hoaMap.get(h);
      hg.cnt++; hg.est += est; hg.exp += exp;
    });

    const divLines = Array.from(divMap.entries())
      .sort((a, b) => b[1].cnt - a[1].cnt)
      .map(([d, g]) => `  - ${d}: Works=${g.cnt}, Est=${g.est.toFixed(2)}L, TotalExp=${g.exp.toFixed(2)}L, Balance=${g.bal.toFixed(2)}L, Overdue=${g.od}`)
      .join("\n");

    const hoaLines = Array.from(hoaMap.entries())
      .sort((a, b) => compareHoaOrder(a[0], b[0]))
      .map(([h, g]) => `  - ${h}: Works=${g.cnt}, Est=${g.est.toFixed(2)}L, TotalExp=${g.exp.toFixed(2)}L`)
      .join("\n");

    return [
      `\nDETECTED MI PROGRESS REPORT WORKBOOK SUMMARY (EXACT JS-COMPUTED ACROSS ${dataset.sheetsParsed.length} SHEETS):`,
      `TOTAL WORKS (PACKAGE-COLLAPSED): ${rows.length} (Spillover S=${rows.length - totNew}, Fresh F=${totNew}, Overdue as of ${dataset.asOnStr}=${totOd})`,
      `TOTAL EST COST: ${totEst.toFixed(2)} Lakhs | TOTAL EXP: ${totExp.toFixed(2)} Lakhs | BALANCE TO COMPLETE: ${totBal.toFixed(2)} Lakhs`,
      `DIVISION-WISE TOTALS:\n${divLines}`,
      `H.O.A.-WISE TOTALS:\n${hoaLines}`
    ].join("\n");
  }

  // -------------------------------------------------------------------------
  // D. ISOLATED POPUP MODAL STATE & TABLE COMPUTATION
  // -------------------------------------------------------------------------
  const U_STATE = {
    dataset: null,
    overdueOnly: false,
    abstractBy: "division", // division | constituency | cabs | scptsp
    filtersHidden: false,
    hiddenCols: [],
    cabsHiddenCols: [],
    cabsShowAll: false,
    filters: {},
    costRange: { min: "", max: "" },
    tableRows: [],
    filteredRows: [],
    activeDivs: [],
    activeConstsCount: 0
  };

  function resetUploadFilters(dataset, opts = {}) {
    U_STATE.filters = {
      div: Array.isArray(opts.divs) ? [...opts.divs] : [],
      subdiv: [], ee: [], ta: [], as: [],
      period: [], go: [], wo: [],
      hoa: [],
      sf: [], district: [], taluk: [], constituency: [], status: [],
      ae: [], aee: []
    };
    U_STATE.costRange = { min: "", max: "" };
    U_STATE.overdueOnly = Boolean(opts.overdueOnly);
    U_STATE.abstractBy = opts.groupBy || "division";
    U_STATE.hiddenCols = [];
    U_STATE.cabsHiddenCols = [];
    U_STATE.cabsShowAll = false;

    if (dataset && !opts.includeAllHoas) {
      const defHoas = (dataset.hoas || []).filter((h) => isDefaultUploadedHoa(h));
      if (defHoas.length > 0) U_STATE.filters.hoa = defHoas;
    }
  }

  function getUploadGrantInfo(zoneOrDiv, hoaLabel, activeDivisions) {
    const gMap = U_STATE.dataset?.grantMap || {};
    const key = mapHoaToGrantKey(hoaLabel);
    const isCombinedScp = key === "SCP";
    const isCombinedTsp = key === "TSP";

    const normKey = (val) =>
      cleanKnHdr(val).replace(/ವಿಭಾಗ/g, "").replace(/ಜಿಲ್ಲೆ/g, "").replace(/[()\-_.,]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

    function lookupDivGrant(divStr) {
      const rawClean = cleanKnHdr(divStr);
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
      const allDivSelected = (U_STATE.filters?.div || []).length === 0;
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

  function getUploadHeaderLabel(cIdx) {
    if (cIdx === AW_CONST_COL_IDX) return "ಮತಕ್ಷೇತ್ರ";
    if (cIdx === AW_SCPTSP_TYPE_COL_IDX) return "ಬೋರ್‌ವೆಲ್/ ಚೆಕ್‌ಡ್ಯಾಂ/ಏತ ನೀರಾವರಿ";
    return AW_HEADERS[cIdx];
  }

  function getUploadCabsHeaderLabel(cIdx) {
    return AW_CABS_HEADERS[cIdx];
  }

  function getUploadVisibleColIndices() {
    const hiddenSet = new Set(U_STATE.hiddenCols || []);
    const allCols = getAwAllColIndices(
      U_STATE.abstractBy === "constituency",
      U_STATE.abstractBy === "scptsp"
    );
    const vis = allCols.filter((cIdx) => !hiddenSet.has(cIdx));
    return vis.length ? vis : [0];
  }

  function getUploadCabsVisibleColIndices() {
    const hiddenSet = new Set(U_STATE.cabsHiddenCols || []);
    const vis = AW_CABS_HEADERS.map((_, i) => i).filter((i) => !hiddenSet.has(i));
    return vis.length ? vis : [0];
  }

  function buildUploadScpTspRows(filteredRows, f) {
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

      let grpSl = 1, secGrantNum = 0, hasAnyGrant = false;

      if (scpSlotsActive.length > 0) {
        tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", constLabel: "", hoaLabel: "", typeLabel: "4702-ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ" });
        const scpGrant = getUploadGrantInfo(divLabel, "SCP BOREWELL", divsForGrant);
        const hasScpGrant = scpGrant.html !== "-";
        if (hasScpGrant) { secGrantNum += scpGrant.num; hasAnyGrant = true; }
        scpSlotsActive.forEach((slot) => {
          tableRows.push(buildAggRowObject(slot.letter, divLabel, "ವಿಶೇಷ ಘಟಕ ಯೋಜನೆ", slotAggs.get(slot.key), scpGrant, "data", "-", slot.knLabel));
        });
        const scpGrantSingle = hasScpGrant
          ? { num: scpGrant.num, html: scpGrant.num.toFixed(2), excel: Number(scpGrant.num.toFixed(2)) }
          : { num: 0, html: "-", excel: "-" };
        tableRows.push(buildAggRowObject("", "", "", scpSubAgg, scpGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ವಿ.ಘ.ಯೋ)"));
      }

      if (tspSlotsActive.length > 0) {
        tableRows.push({ rowType: "scptsp-head", slNo: grpSl++, divLabel: "", constLabel: "", hoaLabel: "", typeLabel: "4702-ಗಿರಿಜನ ಉಪಯೋಜನೆ" });
        const tspGrant = getUploadGrantInfo(divLabel, "TSP BOREWELL", divsForGrant);
        const hasTspGrant = tspGrant.html !== "-";
        if (hasTspGrant) { secGrantNum += tspGrant.num; hasAnyGrant = true; }
        tspSlotsActive.forEach((slot) => {
          tableRows.push(buildAggRowObject(slot.letter, divLabel, "ಗಿರಿಜನ ಉಪಯೋಜನೆ", slotAggs.get(slot.key), tspGrant, "data", "-", slot.knLabel));
        });
        const tspGrantSingle = hasTspGrant
          ? { num: tspGrant.num, html: tspGrant.num.toFixed(2), excel: Number(tspGrant.num.toFixed(2)) }
          : { num: 0, html: "-", excel: "-" };
        tableRows.push(buildAggRowObject("", "", "", tspSubAgg, tspGrantSingle, "scptsp-sub", "-", "ಒಟ್ಟಾರೆ (ಗಿ.ಉ.ಯೋ)"));
      }

      const totGrantObj = hasAnyGrant
        ? { num: secGrantNum, html: secGrantNum.toFixed(2), excel: Number(secGrantNum.toFixed(2)) }
        : { num: 0, html: "-", excel: "-" };
      tableRows.push(buildAggRowObject(
        "", isZone ? "" : divLabel, "", secTotalAgg, totGrantObj,
        isZone ? "zone-total" : "div-total", "-",
        isZone ? "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು" : `${divLabel} ಒಟ್ಟು`
      ));
    };

    if (f.div.length !== 1 && scpTspRows.length > 0) {
      tableRows.push({ rowType: "divider", label: "ಸಣ್ಣ ನೀರಾವರಿ (ದ) ವಲಯ" });
      appendSection(scpTspRows, "ದಕ್ಷಿಣ ವಲಯ", activeDivs, true);
      tableRows.push({ rowType: "divider", label: "ವಿಭಾಗವಾರು" });
    }

    activeDivs.forEach((divName) => {
      appendSection(scpTspRows.filter((r) => r.division_name === divName), divName, [divName], false);
    });

    return { tableRows, scpTspRows, activeDivs };
  }

  // Isolated multiselect widget bound to U_STATE.filters (never touches global STATE)
  function syncUploadMultiSelect(nativeSelect, rawOptions, stateKey, onSelectionChange, extraConfig = {}) {
    if (!nativeSelect) return;
    let wrapper = nativeSelect.parentElement;
    if (!wrapper) return;

    const normalizedOpts = rawOptions
      .filter((o) => (typeof o === "string" ? o !== ALL_OPTION : o && o.value !== ALL_OPTION))
      .map((o) => (typeof o === "string" ? { value: o, label: o } : o));

    const validValueSet = new Set(normalizedOpts.map((o) => o.value));
    if (!Array.isArray(U_STATE.filters[stateKey])) U_STATE.filters[stateKey] = [];
    U_STATE.filters[stateKey] = U_STATE.filters[stateKey].filter((v) => validValueSet.has(v));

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
    const selectedSet = new Set(U_STATE.filters[stateKey]);
    const valToLabel = new Map(normalizedOpts.map((o) => [o.value, o.label]));

    function refreshTriggerLabel() {
      if (!selectedSet.size) trigger.textContent = "ALL";
      else if (selectedSet.size === 1) {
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
      U_STATE.filters[stateKey] = [];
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
        U_STATE.filters[stateKey] = Array.from(selectedSet);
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

  // -------------------------------------------------------------------------
  // E. MODAL DOM CREATION & STYLING
  // -------------------------------------------------------------------------
  function ensureModalStyles() {
    if (document.getElementById("mi-upload-pr-styles")) return;
    const st = document.createElement("style");
    st.id = "mi-upload-pr-styles";
    st.textContent = `
      #ai-upload-pr-modal .upr-dialog {
        width: calc(100vw - 16px);
        max-width: none;
        height: 95vh;
        max-height: 95vh;
        background: #DCE4EE;
        border: 1.5px solid #94A3B8;
        border-radius: 14px;
        box-shadow: 0 24px 60px rgba(15, 23, 42, 0.42);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      #ai-upload-pr-modal .upr-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        padding: 10px 16px;
        background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%);
        color: #FFFFFF;
        flex-shrink: 0;
      }
      #ai-upload-pr-modal .upr-header-left {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        min-width: 0;
      }
      #ai-upload-pr-modal .upr-title {
        font-family: 'Montserrat', 'Inter', sans-serif;
        font-size: 1.0rem;
        font-weight: 800;
        margin: 0;
        color: #FFFFFF;
      }
      #ai-upload-pr-modal .upr-file-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 10px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(147, 197, 253, 0.42);
        color: #E0F2FE;
        font-size: 0.72rem;
        font-weight: 700;
        max-width: 340px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      #ai-upload-pr-modal .upr-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 10px 14px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      #ai-upload-pr-modal.upr-filters-hidden .upr-filters-wrap {
        display: none !important;
      }
      #ai-upload-pr-modal .upr-action-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 10px;
      }
      #ai-upload-pr-modal .upr-action-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      #ai-upload-pr-modal .upr-ason-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 9px;
        background: #FFFFFF;
        border: 1px solid #94A3B8;
        font-size: 0.75rem;
        font-weight: 700;
        color: #1E293B;
      }
      #ai-upload-pr-modal .upr-ason-input {
        border: 1px solid #CBD5E1;
        border-radius: 6px;
        padding: 3px 6px;
        font-family: inherit;
        font-size: 0.75rem;
        font-weight: 700;
        color: #0F172A;
        background: #F8FAFC;
      }
      #ai-upload-pr-modal .upr-secondary-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 6px 12px;
        border-radius: 9px;
        border: 1.5px solid #94A3B8;
        background: #FFFFFF;
        color: #1E3A8A;
        font-family: 'Inter', sans-serif;
        font-size: 0.77rem;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }
      #ai-upload-pr-modal .upr-secondary-btn:hover {
        background: #EFF6FF;
        border-color: #2563EB;
      }
      #ai-upload-pr-modal #upr-table-wrap .ce-table-wrapper {
        max-height: 54vh;
        min-height: 360px;
      }
      #ai-upload-pr-modal.upr-filters-hidden #upr-table-wrap .ce-table-wrapper {
        max-height: calc(95vh - 180px) !important;
      }
      html.is-mobile-phone #ai-upload-pr-modal .upr-dialog {
        width: 100vw !important;
        height: 95dvh !important;
        max-height: 95dvh !important;
        border-radius: 16px 16px 0 0 !important;
      }
      html.is-mobile-phone #ai-upload-pr-modal .upr-body {
        padding: 8px 10px calc(18px + env(safe-area-inset-bottom)) 10px;
      }
      html.is-mobile-phone #ai-upload-pr-modal .aw-mode-toggle {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
        height: auto;
      }
      /* Strict Anti-Copy-Paste & Read-Only Protection on Data Analysis Popup */
      #ai-upload-pr-modal,
      #ai-upload-pr-modal * {
        -webkit-user-select: none !important;
        -moz-user-select: none !important;
        -ms-user-select: none !important;
        user-select: none !important;
        -webkit-touch-callout: none !important;
      }
      #ai-upload-pr-modal input.aw-cost-input,
      #ai-upload-pr-modal input.upr-ason-input {
        -webkit-user-select: text !important;
        -moz-user-select: text !important;
        -ms-user-select: text !important;
        user-select: text !important;
      }
      #ai-upload-pr-modal .upr-lock-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(220, 38, 38, 0.24);
        border: 1px solid rgba(252, 165, 165, 0.55);
        color: #FEE2E2;
        font-size: 0.70rem;
        font-weight: 800;
        letter-spacing: 0.2px;
        white-space: nowrap;
      }
      #ai-upload-pr-modal #upr-table-wrap {
        position: relative;
      }
      #ai-upload-pr-modal #upr-table-wrap .ce-table-wrapper {
        position: relative;
      }
      #ai-upload-pr-modal .upr-screen-wm {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 25;
        overflow: hidden;
        background-repeat: repeat;
        opacity: 0.42;
      }
      #upr-protect-toast {
        position: fixed;
        bottom: 26px;
        left: 50%;
        transform: translateX(-50%) translateY(16px);
        z-index: 100001;
        background: #0F172A;
        color: #F8FAFC;
        border: 1px solid #60A5FA;
        border-radius: 999px;
        padding: 8px 16px;
        font-family: 'Inter', sans-serif;
        font-size: 0.78rem;
        font-weight: 700;
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.42);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.2s ease, transform 0.22s ease;
      }
      #upr-protect-toast.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
      @media print {
        body.upr-modal-open * {
          display: none !important;
        }
        body.upr-modal-open::before {
          content: "Protected Data Analysis Output — Use Download PDF (.pdf) inside " "https://ae-aee-overdue.vercel.app/MI_AI_BOT/Data_Analysis_Model";
          display: block !important;
          font-family: Inter, Segoe UI, sans-serif;
          font-size: 16pt;
          font-weight: 700;
          color: #1E3A8A;
          text-align: center;
          padding: 48px 24px;
        }
      }
    `;
    document.head.appendChild(st);
  }

  function ensureModalDom() {
    ensureModalStyles();
    let modal = document.getElementById("ai-upload-pr-modal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "ai-upload-pr-modal";
    modal.className = "odm-overlay";
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = `
      <div class="upr-dialog" role="dialog" aria-modal="true" aria-labelledby="upr-modal-title">
        <div class="upr-header">
          <div class="upr-header-left">
            <h2 class="upr-title" id="upr-modal-title">Uploaded Dataset — Progress Report Abstract</h2>
            <span class="upr-file-pill" id="upr-file-pill"></span>
            <span class="upr-lock-pill" title="Copy/Paste disabled. Use Protected PDF export.">🔒 Protected Read-Only</span>
          </div>
          <button type="button" id="upr-close-btn" class="odm-close-btn">✕ Close</button>
        </div>

        <div class="upr-body">
          <div class="upr-filters-wrap">
            <!-- Row 1: Division, Sub-division, District, Constituency, Taluk -->
            <div class="filter-grid-5">
              <div class="filter-card">
                <label for="f-upr-div">ವಿಭಾಗ (Division):</label>
                <select id="f-upr-div" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-subdiv">ಉಪವಿಭಾಗ (Sub-division):</label>
                <select id="f-upr-subdiv" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-district">ಜಿಲ್ಲೆ (District):</label>
                <select id="f-upr-district" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-constituency">ಮತಕ್ಷೇತ್ರ (Constituency):</label>
                <select id="f-upr-constituency" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-taluk">ತಾಲ್ಲೂಕು (Taluk):</label>
                <select id="f-upr-taluk" class="filter-select"></select>
              </div>
            </div>

            <!-- Row 2: Overdue Period, Year (FY), WO FY, Cost Range, HOA -->
            <div class="filter-grid-5">
              <div class="filter-card">
                <label for="f-upr-period">Overdue Period:</label>
                <select id="f-upr-period" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-go">Year (FY)</label>
                <select id="f-upr-go" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-wo">ಕಾರ್ಯಾದೇಶ ನೀಡಿದ ದಿನಾಂಕ:</label>
                <select id="f-upr-wo" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="upr-cost-min">ಮೂಲ ಅಂದಾಜು ಮೊತ್ತ (Lakhs):</label>
                <div class="aw-cost-range-wrap">
                  <input type="text" id="upr-cost-min" class="aw-cost-input" placeholder=">=500" autocomplete="off" />
                  <span class="aw-cost-sep">to</span>
                  <input type="text" id="upr-cost-max" class="aw-cost-input" placeholder="<600" autocomplete="off" />
                  <button type="button" id="upr-cost-clear" class="aw-cost-clear" title="Clear cost range">✕</button>
                </div>
              </div>
              <div class="filter-card">
                <label for="f-upr-hoa">ಲೆಕ್ಕಶೀರ್ಷಿಕೆ (H.O.A.):</label>
                <select id="f-upr-hoa" class="filter-select"></select>
              </div>
            </div>

            <!-- Row 3: S/F, EE, AS, TA, Progress Status -->
            <div class="filter-grid-5">
              <div class="filter-card">
                <label for="f-upr-sf">ಮುಂದುವರೆದ / ಹೊಸ (S/F):</label>
                <select id="f-upr-sf" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-ee">ಕಾರ್ಯಪಾಲಕ ಇಂಜಿನಿಯರ್ (EE):</label>
                <select id="f-upr-ee" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-as">ಲೆಕ್ಕಾಧೀಕ್ಷಕ (AS):</label>
                <select id="f-upr-as" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-ta">ತಾಂತ್ರಿಕ ಸಹಾಯಕ (TA):</label>
                <select id="f-upr-ta" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-status">Progress Status (CP/CF/P/...):</label>
                <select id="f-upr-status" class="filter-select"></select>
              </div>
            </div>

            <!-- Row 4: AE, AEE, Grouping, Work Filter Mode -->
            <div class="filter-grid-aw-extra">
              <div class="filter-card">
                <label for="f-upr-ae">ಸಹಾಯಕ ಅಭಿಯಂತರ (A.E.):</label>
                <select id="f-upr-ae" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label for="f-upr-aee">ಸಹಾಯಕ ಕಾರ್ಯನಿರ್ವಾಹಕ ಅಭಿಯಂತರ (A.E.E.):</label>
                <select id="f-upr-aee" class="filter-select"></select>
              </div>
              <div class="filter-card">
                <label>Abstract Grouping:</label>
                <div class="aw-mode-toggle">
                  <button type="button" id="upr-group-div-btn" class="aw-mode-btn active-all">Division Wise</button>
                  <button type="button" id="upr-group-const-btn" class="aw-mode-btn">Mathakshethra Wise</button>
                  <button type="button" id="upr-group-cabs-btn" class="aw-mode-btn">Complete Details</button>
                  <button type="button" id="upr-group-scptsp-btn" class="aw-mode-btn">SCP - TSP Abs.</button>
                </div>
              </div>
              <div class="filter-card">
                <label>Report Work Filter Mode:</label>
                <div class="aw-mode-toggle">
                  <button type="button" id="upr-mode-all-btn" class="aw-mode-btn active-all">All Works</button>
                  <button type="button" id="upr-mode-od-btn" class="aw-mode-btn">🔴 Overdue Only</button>
                </div>
              </div>
            </div>
          </div>

          <div class="exec-section-banner" style="margin-top:2px;margin-bottom:4px;">
            <div class="exec-section-title" id="upr-section-title">Division Wise Abstract — Uploaded Dataset</div>
            <div class="exec-scope-badge" id="upr-scope-badge"></div>
          </div>

          <div class="upr-action-bar">
            <div class="upr-action-group">
              <button type="button" id="upr-toggle-filters-btn" class="upr-secondary-btn">▲ Hide Filters</button>
              <button type="button" id="upr-reset-filters-btn" class="upr-secondary-btn">↺ Reset Filters</button>
              <label class="upr-ason-wrap" title="Date used to evaluate Overdue status for historical spreadsheets">
                <span>Overdue As-On:</span>
                <input type="date" id="upr-ason-date" class="upr-ason-input" />
              </label>
              <span id="upr-meta-info" style="font-size:0.77rem;font-weight:700;color:#1E293B;"></span>
            </div>
            <div class="upr-action-group">
              <button type="button" id="upr-dl-pdf-btn" class="btn-primary" style="width:auto;padding:0.48rem 1.05rem;">Download PDF (.pdf)</button>
            </div>
          </div>

          <div id="upr-table-wrap"></div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    let toastTimer = null;
    const showProtectToast = (msg) => {
      let t = document.getElementById("upr-protect-toast");
      if (!t) {
        t = document.createElement("div");
        t.id = "upr-protect-toast";
        document.body.appendChild(t);
      }
      t.textContent = msg || "🔒 Copy / Paste is disabled — Use Download PDF (.pdf)";
      t.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => t.classList.remove("show"), 2300);
    };

    const isAllowedFilterInput = (el) =>
      Boolean(el && el.closest && el.closest("input.aw-cost-input, input.upr-ason-input"));

    // Event bindings (bound once)
    const closeModal = () => {
      if (modal.contains(document.activeElement) && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
      document.body.classList.remove("upr-modal-open");
    };
    modal.querySelector("#upr-close-btn")?.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

    // Strict Anti-Copy-Paste / Right-Click / Selection / Drag / Shortcut Protection
    const blockCopyOrCut = (e) => {
      if (!modal.classList.contains("open")) return;
      if (isAllowedFilterInput(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        if (e.clipboardData) {
          e.clipboardData.setData("text/plain", `Protected Output — ${STAMP_URL}`);
        }
      } catch (_) {}
      try { window.getSelection()?.removeAllRanges?.(); } catch (_) {}
      showProtectToast("🔒 Copy / Paste is disabled on Data Analysis output — Use Download PDF (.pdf)");
    };
    modal.addEventListener("copy", blockCopyOrCut, true);
    modal.addEventListener("cut", blockCopyOrCut, true);
    document.addEventListener("copy", blockCopyOrCut, true);
    document.addEventListener("cut", blockCopyOrCut, true);

    modal.addEventListener("contextmenu", (e) => {
      if (isAllowedFilterInput(e.target)) return;
      e.preventDefault();
      showProtectToast("🔒 Right-click copy is disabled — Use Download PDF (.pdf)");
    });
    modal.addEventListener("selectstart", (e) => {
      if (isAllowedFilterInput(e.target)) return;
      e.preventDefault();
    });
    modal.addEventListener("dragstart", (e) => {
      e.preventDefault();
    });

    window.addEventListener("keydown", (e) => {
      if (!modal.classList.contains("open")) return;
      if (e.key === "Escape") { closeModal(); return; }
      const mod = e.ctrlKey || e.metaKey;
      const k = String(e.key || "").toLowerCase();
      if (mod && (k === "p" || k === "s" || k === "u")) {
        e.preventDefault();
        e.stopPropagation();
        showProtectToast("🔒 Direct Print / Save is disabled — Use Download PDF (.pdf)");
        return;
      }
      if (mod && (k === "c" || k === "x" || k === "a") && !isAllowedFilterInput(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        try { window.getSelection()?.removeAllRanges?.(); } catch (_) {}
        showProtectToast("🔒 Copy / Select-All is disabled — Use Download PDF (.pdf)");
      }
    }, true);

    modal.querySelector("#upr-toggle-filters-btn")?.addEventListener("click", (e) => {
      U_STATE.filtersHidden = !U_STATE.filtersHidden;
      modal.classList.toggle("upr-filters-hidden", U_STATE.filtersHidden);
      e.currentTarget.textContent = U_STATE.filtersHidden ? "▼ Show Filters" : "▲ Hide Filters";
    });

    modal.querySelector("#upr-reset-filters-btn")?.addEventListener("click", () => {
      resetUploadFilters(U_STATE.dataset, { groupBy: U_STATE.abstractBy, overdueOnly: false });
      syncUploadCostUi();
      renderUploadModal();
    });

    modal.querySelector("#upr-ason-date")?.addEventListener("change", (e) => {
      const val = e.target.value;
      if (val && U_STATE.dataset) {
        recomputeOverdueForDate(U_STATE.dataset, val);
        renderUploadModal();
      }
    });

    modal.querySelector("#upr-group-div-btn")?.addEventListener("click", () => { U_STATE.abstractBy = "division"; renderUploadModal(); });
    modal.querySelector("#upr-group-const-btn")?.addEventListener("click", () => { U_STATE.abstractBy = "constituency"; renderUploadModal(); });
    modal.querySelector("#upr-group-cabs-btn")?.addEventListener("click", () => { U_STATE.abstractBy = "cabs"; renderUploadModal(); });
    modal.querySelector("#upr-group-scptsp-btn")?.addEventListener("click", () => { U_STATE.abstractBy = "scptsp"; renderUploadModal(); });

    modal.querySelector("#upr-mode-all-btn")?.addEventListener("click", () => { U_STATE.overdueOnly = false; renderUploadModal(); });
    modal.querySelector("#upr-mode-od-btn")?.addEventListener("click", () => { U_STATE.overdueOnly = true; renderUploadModal(); });

    modal.querySelector("#upr-dl-pdf-btn")?.addEventListener("click", exportUploadedAbstractPdf);

    // Cost range inputs
    let costTimer = null;
    const applyCost = (immediate = false) => {
      const minEl = document.getElementById("upr-cost-min");
      const maxEl = document.getElementById("upr-cost-max");
      if (!minEl || !maxEl) return;
      U_STATE.costRange = { min: minEl.value.trim(), max: maxEl.value.trim() };
      syncUploadCostUi();
      clearTimeout(costTimer);
      if (immediate) renderUploadModal();
      else costTimer = setTimeout(renderUploadModal, 240);
    };
    ["upr-cost-min", "upr-cost-max"].forEach((id) => {
      const el = modal.querySelector(`#${id}`);
      el?.addEventListener("input", () => applyCost(false));
      el?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); applyCost(true); } });
    });
    modal.querySelector("#upr-cost-clear")?.addEventListener("click", () => {
      U_STATE.costRange = { min: "", max: "" };
      syncUploadCostUi();
      renderUploadModal();
    });

    // Delegated column hide/show & CABS "Show All" clicks inside table wrapper
    const wrapEl = modal.querySelector("#upr-table-wrap");
    wrapEl?.addEventListener("click", (e) => {
      if (U_STATE.abstractBy === "cabs") {
        const hideBtn = e.target.closest("[data-upr-cabs-hide]");
        if (hideBtn) {
          const cIdx = parseInt(hideBtn.getAttribute("data-upr-cabs-hide"), 10);
          if (getUploadCabsVisibleColIndices().length <= 1) { alert("At least 1 column must remain visible."); return; }
          if (!U_STATE.cabsHiddenCols.includes(cIdx)) { U_STATE.cabsHiddenCols.push(cIdx); renderUploadTableOnly(); }
          return;
        }
        const showBtn = e.target.closest("[data-upr-cabs-show]");
        if (showBtn) {
          const cIdx = parseInt(showBtn.getAttribute("data-upr-cabs-show"), 10);
          U_STATE.cabsHiddenCols = U_STATE.cabsHiddenCols.filter((x) => x !== cIdx);
          renderUploadTableOnly();
          return;
        }
        if (e.target.closest("[data-upr-cabs-show-all]")) { U_STATE.cabsHiddenCols = []; renderUploadTableOnly(); return; }
        if (e.target.closest("[data-upr-cabs-show-more]")) { U_STATE.cabsShowAll = true; renderUploadTableOnly(); return; }
        return;
      }

      const hideBtn = e.target.closest("[data-upr-hide]");
      if (hideBtn) {
        const cIdx = parseInt(hideBtn.getAttribute("data-upr-hide"), 10);
        if (getUploadVisibleColIndices().length <= 1) { alert("At least 1 column must remain visible."); return; }
        if (!U_STATE.hiddenCols.includes(cIdx)) { U_STATE.hiddenCols.push(cIdx); renderUploadTableOnly(); }
        return;
      }
      const showBtn = e.target.closest("[data-upr-show]");
      if (showBtn) {
        const cIdx = parseInt(showBtn.getAttribute("data-upr-show"), 10);
        U_STATE.hiddenCols = U_STATE.hiddenCols.filter((x) => x !== cIdx);
        renderUploadTableOnly();
        return;
      }
      if (e.target.closest("[data-upr-show-all]")) { U_STATE.hiddenCols = []; renderUploadTableOnly(); }
    });

    return modal;
  }

  function syncUploadCostUi() {
    const minEl = document.getElementById("upr-cost-min");
    const maxEl = document.getElementById("upr-cost-max");
    const clrEl = document.getElementById("upr-cost-clear");
    const minVal = U_STATE.costRange?.min || "";
    const maxVal = U_STATE.costRange?.max || "";
    if (minEl && minEl.value !== minVal) minEl.value = minVal;
    if (maxEl && maxEl.value !== maxVal) maxEl.value = maxVal;
    if (minEl && typeof parseAwCostBound === "function") minEl.classList.toggle("invalid", !parseAwCostBound(minVal, ">=").valid);
    if (maxEl && typeof parseAwCostBound === "function") maxEl.classList.toggle("invalid", !parseAwCostBound(maxVal, "<=").valid);
    if (clrEl) clrEl.classList.toggle("show", Boolean(minVal.trim() || maxVal.trim()));
  }

  // -------------------------------------------------------------------------
  // F. RENDER POPUP FILTERS & TABLE
  // -------------------------------------------------------------------------
  function renderUploadModal() {
    const ds = U_STATE.dataset;
    if (!ds) return;

    const f = U_STATE.filters;
    const baseRows = U_STATE.overdueOnly
      ? ds.collapsedRows.filter((r) => r.is_overdue)
      : ds.collapsedRows;
    const rerender = () => renderUploadModal();

    const divOpts = buildOptionsList(baseRows, "division_name");
    const rowsAfterDiv = f.div.length ? baseRows.filter((r) => f.div.includes(r.division_name)) : baseRows;
    const subdivOpts = buildOptionsList(rowsAfterDiv, "subdivision_name");
    const rowsAfterSubdiv = f.subdiv.length ? rowsAfterDiv.filter((r) => f.subdiv.includes(r.subdivision_name)) : rowsAfterDiv;

    const eeOpts = buildOptionsList(rowsAfterSubdiv, "ee_name");
    const taOpts = buildOptionsList(rowsAfterSubdiv, "ta_name");
    const asOpts = buildOptionsList(rowsAfterSubdiv, "as_name");
    const hoaOpts = buildOptionsList(baseRows, "hoa");
    const availableHoas = hoaOpts.filter((o) => o !== ALL_OPTION);

    const distOpts = buildOptionsList(rowsAfterSubdiv, "district_name");
    const rowsForTaluk = f.district.length ? rowsAfterSubdiv.filter((r) => f.district.includes(r.district_name)) : rowsAfterSubdiv;
    const talukOpts = buildOptionsList(rowsForTaluk, "taluk_name");
    const rowsForConst = f.taluk.length ? rowsForTaluk.filter((r) => f.taluk.includes(r.taluk_name)) : rowsForTaluk;
    const constOpts = buildOptionsList(rowsForConst, "constituency_name");

    const statusSet = new Set();
    rowsAfterSubdiv.forEach((r) => {
      const st = String(r.status_raw || "").toUpperCase().trim();
      if (st && st !== "-") statusSet.add(st);
    });
    const orderedStatuses = [
      ...AW_STATUS_COLS.filter((s) => statusSet.has(s)),
      ...Array.from(statusSet).filter((s) => !AW_STATUS_COLS.includes(s)).sort()
    ];

    // Dynamically include any older/newer FYs present in uploaded dataset
    const fySet = new Set(AW_STATIC_FYS);
    baseRows.forEach((r) => {
      if (r.go_fy) fySet.add(r.go_fy);
      if (r.wo_fy) fySet.add(r.wo_fy);
    });
    const dynamicFys = Array.from(fySet).sort();

    const aeOpts = buildOptionsList(rowsAfterSubdiv, "so_name");
    const aeeOpts = buildOptionsList(rowsAfterSubdiv, "aee_name");

    syncUploadMultiSelect(document.getElementById("f-upr-div"), divOpts, "div", rerender, { pluralLabel: "Divisions" });
    syncUploadMultiSelect(document.getElementById("f-upr-subdiv"), subdivOpts, "subdiv", rerender, { pluralLabel: "Sub-divisions" });
    syncUploadMultiSelect(document.getElementById("f-upr-ee"), eeOpts, "ee", rerender, { pluralLabel: "EEs" });
    syncUploadMultiSelect(document.getElementById("f-upr-ta"), taOpts, "ta", rerender, { pluralLabel: "TAs" });
    syncUploadMultiSelect(document.getElementById("f-upr-as"), asOpts, "as", rerender, { pluralLabel: "ASs" });

    syncUploadMultiSelect(document.getElementById("f-upr-period"), AW_STATIC_PERIODS, "period", rerender, { pluralLabel: "Periods" });
    syncUploadMultiSelect(document.getElementById("f-upr-go"), dynamicFys, "go", rerender, { pluralLabel: "FYs" });
    syncUploadMultiSelect(document.getElementById("f-upr-wo"), dynamicFys, "wo", rerender, { pluralLabel: "FYs" });
    syncUploadCostUi();
    syncUploadMultiSelect(document.getElementById("f-upr-hoa"), hoaOpts, "hoa", rerender, {
      pluralLabel: "H.O.A. Selected",
      onResetDefaults: () => {
        f.hoa = availableHoas.filter((h) => isDefaultUploadedHoa(h));
        rerender();
      }
    });

    syncUploadMultiSelect(document.getElementById("f-upr-sf"), AW_STATIC_SF, "sf", rerender, { pluralLabel: "Types" });
    syncUploadMultiSelect(document.getElementById("f-upr-district"), distOpts, "district", rerender, { pluralLabel: "Districts" });
    syncUploadMultiSelect(document.getElementById("f-upr-taluk"), talukOpts, "taluk", rerender, { pluralLabel: "Taluks" });
    syncUploadMultiSelect(document.getElementById("f-upr-constituency"), constOpts, "constituency", rerender, { pluralLabel: "Constituencies" });
    syncUploadMultiSelect(document.getElementById("f-upr-status"), orderedStatuses, "status", rerender, { pluralLabel: "Statuses" });
    syncUploadMultiSelect(document.getElementById("f-upr-ae"), aeOpts, "ae", rerender, { pluralLabel: "AEs" });
    syncUploadMultiSelect(document.getElementById("f-upr-aee"), aeeOpts, "aee", rerender, { pluralLabel: "AEEs" });

    // Mode & Grouping button states
    const isConst = U_STATE.abstractBy === "constituency";
    const isCabs = U_STATE.abstractBy === "cabs";
    const isScpTsp = U_STATE.abstractBy === "scptsp";
    document.getElementById("upr-mode-all-btn").className = "aw-mode-btn" + (!U_STATE.overdueOnly ? " active-all" : "");
    document.getElementById("upr-mode-od-btn").className = "aw-mode-btn" + (U_STATE.overdueOnly ? " active-od" : "");
    document.getElementById("upr-group-div-btn").className = "aw-mode-btn" + (!isConst && !isCabs && !isScpTsp ? " active-all" : "");
    document.getElementById("upr-group-const-btn").className = "aw-mode-btn" + (isConst ? " active-all" : "");
    document.getElementById("upr-group-cabs-btn").className = "aw-mode-btn" + (isCabs ? " active-all" : "");
    document.getElementById("upr-group-scptsp-btn").className = "aw-mode-btn" + (isScpTsp ? " active-all" : "");

    const asOnInput = document.getElementById("upr-ason-date");
    if (asOnInput && asOnInput.value !== ds.asOnIso) asOnInput.value = ds.asOnIso;

    const asOnDt = isoToDateInfo(ds.asOnIso).dateObj;
    const filteredRows = baseRows.filter((r) => {
      const rowPeriod = r.od_period || deriveOverduePeriodFromRow(r, asOnDt);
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
      if (typeof evalCostRange === "function" && !evalCostRange(r.est_cost, U_STATE.costRange)) return false;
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

    if (isScpTsp) {
      const res = buildUploadScpTspRows(filteredRows, f);
      tableRows = res.tableRows;
      effectiveRows = res.scpTspRows;
      activeDivs = res.activeDivs;
    } else {
      // Zone summary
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
        let hasZoneGrant = false;
        const seenCombined = new Set();
        sortedHoas.forEach((h, idx) => {
          const gInfo = getUploadGrantInfo("ದಕ್ಷಿಣ ವಲಯ", h, activeDivs);
          if (gInfo.html !== "-") hasZoneGrant = true;
          if (gInfo.combinedKey) {
            if (!seenCombined.has(gInfo.combinedKey)) { seenCombined.add(gInfo.combinedKey); zoneGrantSum += gInfo.num; }
          } else {
            zoneGrantSum += gInfo.num;
          }
          tableRows.push(buildAggRowObject(idx + 1, "ದಕ್ಷಿಣ ವಲಯ", h, zoneHoaMap.get(h), gInfo, "data", "ಎಲ್ಲಾ"));
        });
        const zGrantFmt = hasZoneGrant ? zoneGrantSum.toFixed(2) : "-";
        tableRows.push(buildAggRowObject(
          "", "ದಕ್ಷಿಣ ವಲಯ", "👉 ಸಣ್ಣ ನೀರಾವರಿ (ದ) ಒಟ್ಟು", zoneTotalAgg,
          { num: zoneGrantSum, html: zGrantFmt, excel: hasZoneGrant ? Number(zGrantFmt) : "-" },
          "zone-total", "-"
        ));
        tableRows.push({ rowType: "divider", label: isConst ? "ವಿಭಾಗ ಮತ್ತು ಮತಕ್ಷೇತ್ರವಾರು" : "ವಿಭಾಗವಾರು" });
      }

      // Division or Mathakshethra sections
      activeDivs.forEach((divName) => {
        const divRows = filteredRows.filter((r) => r.division_name === divName);
        const divTotalAgg = createEmptyAgg();
        const divHoaSet = new Set();
        divRows.forEach((r) => { divHoaSet.add(r.hoa || "-"); addRowToAgg(divTotalAgg, r); });

        let divGrantSum = 0;
        let hasDivGrant = false;
        const seenCombinedDiv = new Set();
        const grantByHoa = new Map();
        Array.from(divHoaSet).sort(compareHoaOrder).forEach((h) => {
          const gInfo = getUploadGrantInfo(divName, h, [divName]);
          if (gInfo.html !== "-") hasDivGrant = true;
          grantByHoa.set(h, gInfo);
          if (gInfo.combinedKey) {
            if (!seenCombinedDiv.has(gInfo.combinedKey)) { seenCombinedDiv.add(gInfo.combinedKey); divGrantSum += gInfo.num; }
          } else {
            divGrantSum += gInfo.num;
          }
        });

        if (!isConst) {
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

        const dGrantFmt = hasDivGrant ? divGrantSum.toFixed(2) : "-";
        tableRows.push(buildAggRowObject(
          "", divName, `${divName} ಒಟ್ಟು`, divTotalAgg,
          { num: divGrantSum, html: dGrantFmt, excel: hasDivGrant ? Number(dGrantFmt) : "-" },
          "div-total", "-"
        ));
      });
    }

    U_STATE.tableRows = tableRows;
    U_STATE.filteredRows = effectiveRows;
    U_STATE.activeDivs = activeDivs;
    U_STATE.activeConstsCount = activeConstsAll.size;
    U_STATE.cabsShowAll = false;

    // Titles & badges
    const fyTag = ds.detectedFy !== "Progress" ? `${ds.detectedFy} ` : "";
    const modeTag = U_STATE.overdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";
    const grpTag = isScpTsp
      ? "SCP - TSP Abstract (6 HOAs)"
      : (isCabs ? "Complete Details (CABS)" : (isConst ? "Mathakshethra Wise" : "Division Wise"));

    const titleEl = document.getElementById("upr-section-title");
    if (titleEl) {
      if (isScpTsp) {
        titleEl.textContent = U_STATE.overdueOnly
          ? `${fyTag}SCP - TSP Abstract - Overdue Works Only`
          : `${fyTag}SCP - TSP Abstract - Zone & Division Wise (6 HOAs)`;
      } else if (isCabs) {
        titleEl.textContent = U_STATE.overdueOnly
          ? `${fyTag}Complete Details (CABS) - Overdue Works List`
          : `${fyTag}Complete Details (CABS) - All Works Detailed Abstract`;
      } else if (isConst) {
        titleEl.textContent = U_STATE.overdueOnly
          ? `${fyTag}Mathakshethra Wise Abstract - Overdue Works`
          : `${fyTag}Mathakshethra Wise Abstract - Zone, Division & Constituency`;
      } else {
        titleEl.textContent = U_STATE.overdueOnly
          ? `${fyTag}Division Wise Abstract - Overdue Works Only`
          : `${fyTag}Division Wise Abstract - Zone & Division Wise`;
      }
    }

    const fmtBadge = (arr) => (arr.length === 0 ? "ALL" : arr.length <= 2 ? arr.join(", ") : `${arr.length} Selected`);
    const badgeEl = document.getElementById("upr-scope-badge");
    if (badgeEl) {
      const hoaBadgeTxt = isScpTsp ? "SCP & TSP (6 HOAs)" : fmtBadge(f.hoa);
      badgeEl.textContent = `${modeTag} | ${grpTag} | Division: ${fmtBadge(f.div)} | H.O.A.: ${hoaBadgeTxt} | S/F: ${fmtBadge(f.sf)} | Status: ${fmtBadge(f.status)}`;
    }
    const metaEl = document.getElementById("upr-meta-info");
    if (metaEl) {
      const constInfo = isConst ? ` &nbsp;|&nbsp; <b>Mathakshethras:</b> ${activeConstsAll.size}` : "";
      metaEl.innerHTML = `<b>Matching Works:</b> ${effectiveRows.length.toLocaleString("en-IN")} &nbsp;|&nbsp; <b>Divisions:</b> ${activeDivs.length}${constInfo}`;
    }

    renderUploadTableOnly();
  }

  function buildScreenWatermarkHtml() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="190"><text x="260" y="95" text-anchor="middle" transform="rotate(-18 260 95)" font-family="Inter,Segoe UI,sans-serif" font-size="11.5" font-weight="700" fill="rgba(30,58,138,0.16)">MI AI BOT • ${STAMP_URL}</text></svg>`;
    const uri = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
    return `<div class="upr-screen-wm" aria-hidden="true" style="background-image:${uri};"></div>`;
  }

  function renderUploadTableOnly() {
    const wrapEl = document.getElementById("upr-table-wrap");
    if (!wrapEl) return;

    if (U_STATE.abstractBy === "cabs") {
      const rows = U_STATE.filteredRows || [];
      if (!rows.length) {
        wrapEl.innerHTML = `<div class="filter-card" style="padding:12px;font-weight:700;">No matching works in the uploaded dataset.</div>`;
        return;
      }
      const visCols = getUploadCabsVisibleColIndices();
      let hiddenBarHtml = "";
      if (U_STATE.cabsHiddenCols.length > 0) {
        const sortedHidden = [...U_STATE.cabsHiddenCols].sort((a, b) => a - b);
        const chipsHtml = sortedHidden
          .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-upr-cabs-show="${cIdx}">+ ${escapeHtml(getUploadCabsHeaderLabel(cIdx))}</button>`)
          .join("");
        hiddenBarHtml = `<div class="aw-hidden-bar"><span>Hidden Columns (${sortedHidden.length}):</span>${chipsHtml}<button type="button" class="aw-show-all-btn" data-upr-cabs-show-all="1">Show All Columns</button></div>`;
      }
      const limit = U_STATE.cabsShowAll ? rows.length : Math.min(rows.length, 300);
      const slice = rows.slice(0, limit);
      const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
      const headerRowHtml = `<tr>${visCols.map((cIdx) => `<th class="${cIdx === 6 ? "aw-col-hoa" : ""}"><div class="aw-th-inner"><span>${escapeHtml(getUploadCabsHeaderLabel(cIdx))}</span><button type="button" class="aw-col-hide-btn" data-upr-cabs-hide="${cIdx}" title="Hide this column">✕</button></div></th>`).join("")}</tr>`;
      const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;
      const tbodyHtml = slice.map((r, idx) => `<tr>${visCols.map((cIdx) => getAwCabsCellHtml(r, idx, cIdx)).join("")}</tr>`).join("");
      const showMoreHtml = rows.length > limit
        ? `<div style="text-align:center;padding:12px;"><button type="button" class="btn-primary" data-upr-cabs-show-more="1" style="width:auto;padding:8px 18px;">Show All ${rows.length.toLocaleString("en-IN")} Works (Currently showing ${limit})</button></div>`
        : "";
      wrapEl.innerHTML = `${hiddenBarHtml}<div class="ce-table-wrapper"><table class="aw-abstract-table"><thead>${unitRowHtml}${headerRowHtml}${colNumRowHtml}</thead><tbody>${tbodyHtml}</tbody></table>${showMoreHtml}</div>${buildScreenWatermarkHtml()}`;
      return;
    }

    const tableRows = U_STATE.tableRows || [];
    if (!tableRows.length) {
      wrapEl.innerHTML = `<div class="filter-card" style="padding:12px;font-weight:700;">No matching works in the uploaded dataset.</div>`;
      return;
    }

    const allActiveCols = getAwAllColIndices(
      U_STATE.abstractBy === "constituency",
      U_STATE.abstractBy === "scptsp"
    );
    const activeSet = new Set(allActiveCols);
    const visCols = getUploadVisibleColIndices();

    let hiddenBarHtml = "";
    const visibleHidden = (U_STATE.hiddenCols || []).filter((c) => activeSet.has(c));
    if (visibleHidden.length > 0) {
      const sortedHidden = [...visibleHidden].sort((a, b) => allActiveCols.indexOf(a) - allActiveCols.indexOf(b));
      const chipsHtml = sortedHidden
        .map((cIdx) => `<button type="button" class="aw-hidden-chip" data-upr-show="${cIdx}">+ ${escapeHtml(getUploadHeaderLabel(cIdx))}</button>`)
        .join("");
      hiddenBarHtml = `<div class="aw-hidden-bar"><span>Hidden Columns (${sortedHidden.length}):</span>${chipsHtml}<button type="button" class="aw-show-all-btn" data-upr-show-all="1">Show All Columns</button></div>`;
    }

    const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
    const headerRowHtml = `<tr>${visCols.map((cIdx) => `
      <th class="${getAwThClass(cIdx)}">
        <div class="aw-th-inner">
          <span>${escapeHtml(getUploadHeaderLabel(cIdx))}</span>
          <button type="button" class="aw-col-hide-btn" data-upr-hide="${cIdx}" title="Hide this column">✕</button>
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

    wrapEl.innerHTML = `${hiddenBarHtml}<div class="ce-table-wrapper"><table class="aw-abstract-table"><thead>${unitRowHtml}${headerRowHtml}${colNumRowHtml}</thead><tbody>${tbodyHtml}</tbody></table></div>${buildScreenWatermarkHtml()}`;
  }

  // -------------------------------------------------------------------------
  // G. PROTECTED FLATTENED PDF EXPORT (ANTI-ILOVEPDF / ANTI-OCR / TOP SEAL)
  //    1. Large, authentic hand-pressed official rubber stamp at the TOP with
  //       "https://ae-aee-overdue.vercel.app/MI_AI_BOT/Data_Analysis_Model"
  //       (multiply-ink blend + rubber-grain texture + real clickable PDF link)
  //    2. Poisoned invisible PDF text layer (Tr 3) mapped to every table cell:
  //       breaks iLovePDF PDF-to-Excel, Smallpdf, Adobe & Excel "From PDF" by
  //       injecting corrupted, non-summable decoy values + portal URL!
  //    3. Bank-cheque guilloché waves + diagonal URL security watermark fused
  //       into pixels to disrupt OCR-to-Excel while staying crisp for humans.
  //    4. Owner-password PDF permissions lock (print-only) + uniform page width.
  // -------------------------------------------------------------------------
  let __uprH2cPromise = null;
  let __uprJsPdfPromise = null;
  let __uprPdfExportBusy = false;

  function loadExternalScriptWithFallback(urls, checkFn) {
    if (checkFn()) return Promise.resolve(true);
    const tryIdx = (idx) => new Promise((resolve, reject) => {
      if (idx >= urls.length) {
        reject(new Error("Could not load required PDF engine library."));
        return;
      }
      const s = document.createElement("script");
      s.src = urls[idx];
      s.async = true;
      s.onload = () => {
        if (checkFn()) resolve(true);
        else tryIdx(idx + 1).then(resolve, reject);
      };
      s.onerror = () => {
        s.remove();
        tryIdx(idx + 1).then(resolve, reject);
      };
      document.head.appendChild(s);
    });
    return tryIdx(0);
  }

  function ensureUprHtml2Canvas() {
    if (typeof window.html2canvas === "function") return Promise.resolve(window.html2canvas);
    if (!__uprH2cPromise) {
      __uprH2cPromise = loadExternalScriptWithFallback(
        [
          "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js",
          "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/html2canvas.min.js"
        ],
        () => typeof window.html2canvas === "function"
      ).then(() => window.html2canvas).catch((e) => { __uprH2cPromise = null; throw e; });
    }
    return __uprH2cPromise;
  }

  function ensureUprJsPdf() {
    const getCtor = () => (window.jspdf && typeof window.jspdf.jsPDF === "function")
      ? window.jspdf.jsPDF
      : (typeof window.jsPDF === "function" ? window.jsPDF : null);
    const existing = getCtor();
    if (existing) return Promise.resolve(existing);
    if (!__uprJsPdfPromise) {
      __uprJsPdfPromise = loadExternalScriptWithFallback(
        [
          "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
          "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"
        ],
        () => Boolean(getCtor())
      ).then(() => getCtor()).catch((e) => { __uprJsPdfPromise = null; throw e; });
    }
    return __uprJsPdfPromise;
  }

  function buildUprPdfStyleCss(sheetWidthPx, fontSizePx, cellPadPx, isCabs) {
    return `
      .upr-pdf-sheet {
        position: relative;
        width: ${sheetWidthPx}px;
        background: #FFFFFF;
        color: #0F172A;
        font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif;
        padding: 6px 8px 8px 8px;
        box-sizing: border-box;
      }
      .upr-pdf-sheet * {
        box-sizing: border-box;
      }
      .upr-pdf-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        background: linear-gradient(90deg, #1E3A8A 0%, #1D4ED8 100%);
        color: #FFFFFF;
        padding: 7px 13px;
        border-radius: 5px 5px 0 0;
      }
      .upr-pdf-banner.compact {
        padding: 5px 12px;
        border-radius: 5px 5px 0 0;
        margin-bottom: 0;
      }
      .upr-pdf-banner-title {
        font-size: 15.5px;
        font-weight: 700;
        line-height: 1.22;
      }
      .upr-pdf-banner.compact .upr-pdf-banner-title {
        font-size: 13px;
      }
      .upr-pdf-banner-meta {
        text-align: right;
        font-size: 10.4px;
        line-height: 1.3;
        white-space: nowrap;
      }
      .upr-pdf-tab-badge {
        display: inline-block;
        background: #DC2626;
        color: #FFFFFF;
        padding: 1.5px 8px;
        border-radius: 999px;
        font-size: 9.8px;
        font-weight: 700;
        margin-bottom: 2px;
      }
      /* White top letterhead & genuine rubber-stamp landing strip (right half open for large official seal) */
      .upr-pdf-summary {
        background: #FFFFFF;
        border: 1px solid #94A3B8;
        border-top: none;
        padding: 7px 690px 7px 12px;
        min-height: 90px;
        margin-bottom: 4px;
        font-size: 10.3px;
        line-height: 1.4;
        color: #1E293B;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .upr-pdf-cont-strip {
        background: #FFFFFF;
        border: 1px solid #94A3B8;
        border-top: none;
        padding: 6px 690px 6px 12px;
        min-height: 82px;
        margin-bottom: 4px;
        font-size: 10px;
        line-height: 1.42;
        color: #334155;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .upr-pdf-sys-meta {
        margin-top: 3px;
        padding-top: 3px;
        border-top: 1px dashed #CBD5E1;
        color: #475569;
        font-size: 9.5px;
        display: flex;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      table.upr-pdf-table {
        width: 100%;
        border-collapse: collapse;
        font-size: ${fontSizePx};
        color: #000000;
        background: #FFFFFF;
      }
      table.upr-pdf-table thead th {
        background: #CFE2F3;
        color: #000000;
        text-align: center;
        vertical-align: middle;
        padding: ${cellPadPx};
        border: 1px solid #475569;
        line-height: 1.18;
        white-space: normal;
        font-weight: 700;
      }
      table.upr-pdf-table thead tr.aw-unit-row th {
        background: #F8FAFC;
        color: #DC2626;
        text-align: right;
        font-size: 10.5px;
        padding: 2.5px 8px;
      }
      table.upr-pdf-table thead tr.aw-colnum-row th {
        background: #EAD1DC;
        color: #000000;
        padding: 3px 3px;
        font-weight: 700;
      }
      table.upr-pdf-table tbody td {
        padding: ${cellPadPx};
        border: 1px solid #64748B;
        text-align: center;
        vertical-align: middle;
        line-height: 1.18;
        white-space: nowrap;
        font-weight: 500;
      }
      table.upr-pdf-table tbody td.aw-wrap-td {
        white-space: normal;
      }
      table.upr-pdf-table tbody td.aw-work-td {
        text-align: left;
        white-space: normal;
        min-width: 160px;
      }
      ${isCabs ? "table.upr-pdf-table tbody tr:nth-child(even) td { background: #F8FAFC; }" : ""}
      table.upr-pdf-table tr.aw-zone-total-row td {
        background: #FCE4D6 !important;
        font-weight: 700;
      }
      table.upr-pdf-table tr.aw-div-total-row td {
        background: #FFF2CC !important;
        font-weight: 700;
      }
      table.upr-pdf-table tr.aw-scptsp-head-row td {
        background: #FFFFFF !important;
        font-weight: 700;
      }
      table.upr-pdf-table tr.aw-scptsp-sub-row td {
        background: #F1F5F9 !important;
        font-weight: 700;
        border-top: 1.5px solid #475569;
        border-bottom: 1.5px solid #475569;
      }
      table.upr-pdf-table tr.aw-section-divider td {
        background: #E2E8F0 !important;
        text-align: left;
        padding-left: 10px;
        font-weight: 700;
      }
      .upr-pdf-footer {
        margin-top: 5px;
        padding-top: 4px;
        border-top: 1.2px solid #94A3B8;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        font-size: 9.6px;
        font-weight: 600;
        color: #334155;
      }
    `;
  }

  // Render curved text evenly along a circle arc (used inside the left emblem of the top rubber seal)
  function drawCircleArcText(ctx, text, radius, startDeg, endDeg, isBottom) {
    const chars = Array.from(text);
    if (!chars.length) return;
    const rad0 = (startDeg * Math.PI) / 180;
    const rad1 = (endDeg * Math.PI) / 180;
    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const tracking = chars.length > 1 ? 0.6 : 0;
    const totalW = charWidths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
    const totalArcLen = Math.abs(rad1 - rad0) * radius;
    const dir = rad1 >= rad0 ? 1 : -1;
    let cursor = (totalArcLen - totalW) / 2;

    chars.forEach((ch, idx) => {
      const w = charWidths[idx];
      const mid = cursor + w / 2;
      cursor += w + tracking;
      const theta = rad0 + dir * (mid / Math.max(1, radius));
      const x = radius * Math.cos(theta);
      const y = radius * Math.sin(theta);
      const rot = isBottom ? (theta - Math.PI / 2) : (theta + Math.PI / 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  }

  // Deterministic pseudo-random helper for authentic ink-grain texture & anti-Excel poisoning
  function detHash(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  // Generate corrupted/poisoned ASCII decoy text for the invisible PDF text layer (Tr 3)
  // Designed so iLovePDF PDF-to-Excel / Smallpdf / Excel "From PDF" produces completely broken,
  // un-summable values & embeds the source attribution URL inside extracted Excel sheets!
  function buildPoisonedExcelCellText(rawText, rIdx, cIdx, isHeader, pageIdx) {
    const clean = String(rawText || "").replace(/\s+/g, " ").trim();
    const h = detHash((pageIdx + 1) * 997 + (rIdx + 1) * 131 + (cIdx + 1) * 17);

    if (isHeader) {
      if (cIdx === 0) return "LOCKED";
      if (cIdx === 1 || cIdx === 2) return STAMP_URL;
      const hdrJunk = ["MI-AI-LOCK", "ERR#COL", "PROTECTED", "NO-EXPORT", "VERIFIED-PDF"];
      return `${hdrJunk[(rIdx + cIdx) % hdrJunk.length]}_${cIdx + 1}`;
    }

    if (!clean || clean === "-") return "MI-LOCK";

    // Detect numeric cells (counts, costs, expenditures, balances, totals)
    const isNumericLike = /^[\d,.\-+\s]+$/.test(clean);
    if (isNumericLike) {
      // Mix scrambled bogus digits with non-numeric symbols/broken decimals so SUM/macros fail completely
      const pick = Math.floor(h * 6);
      const fakeA = Math.floor(11 + detHash(rIdx * 31 + cIdx * 7 + 1) * 88);
      const fakeB = Math.floor(10 + detHash(rIdx * 19 + cIdx * 13 + 3) * 89);
      const fakeC = Math.floor(10 + detHash(rIdx * 43 + cIdx * 23 + 5) * 89);
      if (pick === 0) return `#${fakeA}.${fakeB}X`;
      if (pick === 1) return `${fakeA}#${fakeC}.${fakeB}!`;
      if (pick === 2) return `0.${fakeA}.${fakeB}MI`;
      if (pick === 3) return `ERR#${fakeB}${fakeC}`;
      if (pick === 4) return `${fakeC}L/LOCK`;
      return `PROT-${fakeA}.${fakeC}`;
    }

    // Label / Division / HOA cells: alternate portal URL and protected notice
    if ((rIdx + cIdx) % 3 === 0) return STAMP_URL;
    return `MI_AI_BOT_PROTECTED_${rIdx + 1}`;
  }

  // Fuse anti-OCR security background (bank-cheque guilloché waves + diagonal URL watermark) AND
  // stamp a LARGE, genuine hand-pressed official rubber seal at the TOP of the page.
  function applyProtectionAndTopStampOnCanvas(canvas, renderScale, dateTag, stampAnchorTopPx, tableTopPx) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const w = canvas.width;
    const h = canvas.height;
    const s = renderScale || 2.0;

    // -----------------------------------------------------------------------
    // 1. ANTI-OCR BANK-CHEQUE GUILLOCHÉ WAVES + DIAGONAL WATERMARK (TABLE ZONE)
    //    Effortless for human eyes; disrupts automated OCR-to-Excel parsers.
    // -----------------------------------------------------------------------
    const tTop = Math.max(0, Math.round((tableTopPx || 110) * s));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, tTop, w, Math.max(0, h - tTop));
    ctx.clip();

    // Fine sinusoidal guilloché security waves across the table body
    ctx.globalCompositeOperation = "multiply";
    ctx.strokeStyle = "rgba(24, 52, 145, 0.082)";
    ctx.lineWidth = 0.72 * s;
    const waveStepY = 26 * s;
    const amp = 4.2 * s;
    const freq = (Math.PI * 2) / (155 * s);
    for (let baseY = tTop + 14 * s; baseY < h; baseY += waveStepY) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12 * s) {
        const y = baseY + Math.sin(x * freq + baseY * 0.015) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Interlaced counter-phase micro-wave
      ctx.beginPath();
      ctx.strokeStyle = "rgba(24, 52, 145, 0.048)";
      for (let x = 0; x <= w; x += 14 * s) {
        const y = baseY + Math.cos(x * freq * 1.15 - baseY * 0.012) * (amp * 0.85);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(24, 52, 145, 0.082)";
    }

    // Diagonal repeating attribution watermark across all rows
    ctx.save();
    ctx.translate(w / 2, (tTop + h) / 2);
    ctx.rotate(-22 * Math.PI / 180);
    ctx.font = `700 ${Math.max(18, Math.round(w * 0.0112))}px Inter, Segoe UI, sans-serif`;
    ctx.fillStyle = "rgba(24, 52, 145, 0.072)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const wmText = `MI AI BOT  •  ${STAMP_URL}`;
    const stepX = Math.round(w * 0.44);
    const stepY = Math.round(h * 0.21);
    for (let y = -h; y <= h; y += stepY) {
      for (let x = -w; x <= w; x += stepX) {
        ctx.fillText(wmText, x, y);
      }
    }
    ctx.restore();
    ctx.restore();

    // -----------------------------------------------------------------------
    // 2. LARGE GENUINE OFFICIAL RUBBER STAMP AT THE TOP (~122mm x 18.5mm on A4)
    //    Single-ink deep stamp-pad indigo, beveled double-frame + left circular
    //    seal emblem, subtle hand-press angle (-2.3 deg), multiply ink blend,
    //    and natural stamp-pad micro-grain so it looks authentically hand-stamped.
    // -----------------------------------------------------------------------
    const stampW = 656 * s;
    const stampH = 96 * s;
    const pad = 18 * s;

    const sc = document.createElement("canvas");
    sc.width = Math.ceil(stampW + pad * 2);
    sc.height = Math.ceil(stampH + pad * 2);
    const sctx = sc.getContext("2d");
    if (!sctx) return null;

    const scx = sc.width / 2;
    const scy = sc.height / 2;
    const hw = stampW / 2;
    const hh = stampH / 2;
    // Classic official Indian office stamp-pad indigo-blue ink (monochrome = authentic!)
    const inkStroke = "rgba(23, 47, 138, 0.89)";
    const inkSoft = "rgba(23, 47, 138, 0.065)";

    const traceRoundRect = (c, x, y, rw, rh, rad) => {
      c.beginPath();
      c.moveTo(x + rad, y);
      c.lineTo(x + rw - rad, y);
      c.quadraticCurveTo(x + rw, y, x + rw, y + rad);
      c.lineTo(x + rw, y + rh - rad);
      c.quadraticCurveTo(x + rw, y + rh, x + rw - rad, y + rh);
      c.lineTo(x + rad, y + rh);
      c.quadraticCurveTo(x, y + rh, x, y + rh - rad);
      c.lineTo(x, y + rad);
      c.quadraticCurveTo(x, y, x + rad, y);
      c.closePath();
    };

    sctx.save();
    sctx.translate(scx, scy);

    // Extremely faint transparent ink pad impression wash (paper & borders bleed right through on multiply!)
    traceRoundRect(sctx, -hw, -hh, stampW, stampH, 8 * s);
    sctx.fillStyle = inkSoft;
    sctx.fill();

    // Thick outer rubber border
    traceRoundRect(sctx, -hw, -hh, stampW, stampH, 8 * s);
    sctx.lineWidth = 3.1 * s;
    sctx.strokeStyle = inkStroke;
    sctx.stroke();

    // Crisp inner hairline border (inset 4.8px) — classic engraved official rubber seal frame
    traceRoundRect(sctx, -hw + 4.8 * s, -hh + 4.8 * s, stampW - 9.6 * s, stampH - 9.6 * s, 5 * s);
    sctx.lineWidth = 1.15 * s;
    sctx.strokeStyle = inkStroke;
    sctx.stroke();

    // Left Circular Seal Compartment (inside left side of rectangular official stamp)
    const divX = -hw + 98 * s;
    const sealCx = -hw + 51 * s;
    const sealR = 36.5 * s;

    // Double vertical divider separating circular emblem & link block
    sctx.strokeStyle = inkStroke;
    sctx.lineWidth = 1.6 * s;
    sctx.beginPath();
    sctx.moveTo(divX, -hh + 5.2 * s);
    sctx.lineTo(divX, hh - 5.2 * s);
    sctx.stroke();

    sctx.lineWidth = 0.75 * s;
    sctx.beginPath();
    sctx.moveTo(divX + 3.2 * s, -hh + 5.2 * s);
    sctx.lineTo(divX + 3.2 * s, hh - 5.2 * s);
    sctx.stroke();

    // Circular emblem rings
    sctx.save();
    sctx.translate(sealCx, 0);
    sctx.beginPath();
    sctx.arc(0, 0, sealR, 0, Math.PI * 2);
    sctx.lineWidth = 1.9 * s;
    sctx.strokeStyle = inkStroke;
    sctx.stroke();

    sctx.beginPath();
    sctx.arc(0, 0, sealR - 3.0 * s, 0, Math.PI * 2);
    sctx.lineWidth = 0.7 * s;
    sctx.stroke();

    sctx.beginPath();
    sctx.arc(0, 0, sealR - 13.5 * s, 0, Math.PI * 2);
    sctx.lineWidth = 1.05 * s;
    sctx.stroke();

    sctx.fillStyle = inkStroke;
    sctx.textAlign = "center";
    sctx.textBaseline = "middle";
    sctx.font = `800 ${7.3 * s}px Montserrat, Inter, Segoe UI, sans-serif`;
    drawCircleArcText(sctx, "MI AI BOT", sealR - 8.2 * s, -155, -25, false);
    sctx.font = `800 ${6.5 * s}px Montserrat, Inter, Segoe UI, sans-serif`;
    drawCircleArcText(sctx, "DATA MODEL", sealR - 8.2 * s, 158, 22, true);

    sctx.font = `800 ${7.2 * s}px Inter, Segoe UI, sans-serif`;
    sctx.fillText("★", -(sealR - 8.2 * s), 0.3 * s);
    sctx.fillText("★", (sealR - 8.2 * s), 0.3 * s);

    sctx.font = `900 ${7.5 * s}px Montserrat, Inter, Segoe UI, sans-serif`;
    sctx.fillText("VERIFIED", 0, -4.5 * s);
    sctx.font = `800 ${6.5 * s}px Inter, Segoe UI, sans-serif`;
    sctx.fillText("OFFICIAL", 0, 5.2 * s);
    sctx.restore();

    // Right Compartment: Prominent Top Header + Full Verified URL + Footer Stamp Metadata
    const rLeft = divX + 12 * s;
    const rRight = hw - 12 * s;
    const rMid = (rLeft + rRight) / 2;
    const rMaxW = rRight - rLeft;

    sctx.fillStyle = inkStroke;
    sctx.textAlign = "center";
    sctx.textBaseline = "middle";

    // Row 1: Official Stamp Heading
    sctx.font = `800 ${9.4 * s}px Montserrat, Inter, Segoe UI, sans-serif`;
    sctx.fillText("★   MI AI BOT  •  DATA ANALYSIS MODEL  •  AUTHENTICATED DIGITAL SEAL   ★", rMid, -27.5 * s, rMaxW);

    // Subtle double horizontal rule above URL
    sctx.strokeStyle = inkStroke;
    sctx.lineWidth = 1.25 * s;
    sctx.beginPath();
    sctx.moveTo(rLeft, -16.5 * s);
    sctx.lineTo(rRight, -16.5 * s);
    sctx.stroke();

    // Row 2: BIG BOLD FULL PORTAL MODEL URL (auto-sized cleanly to fill width with crisp readability)
    let urlFontPx = 13.8 * s;
    sctx.font = `800 ${urlFontPx}px Inter, Segoe UI, sans-serif`;
    let measuredW = sctx.measureText(STAMP_URL).width;
    if (measuredW > rMaxW - 6 * s) {
      urlFontPx = urlFontPx * ((rMaxW - 6 * s) / measuredW);
      sctx.font = `800 ${urlFontPx}px Inter, Segoe UI, sans-serif`;
      measuredW = sctx.measureText(STAMP_URL).width;
    }
    sctx.fillText(STAMP_URL, rMid, 0.8 * s);

    // Clean stamped underline beneath the URL
    const uHalf = Math.min((rMaxW - 8 * s) / 2, measuredW / 2);
    sctx.lineWidth = 1.0 * s;
    sctx.beginPath();
    sctx.moveTo(rMid - uHalf, 9.8 * s);
    sctx.lineTo(rMid + uHalf, 9.8 * s);
    sctx.stroke();

    // Subtle horizontal rule below URL
    sctx.lineWidth = 1.25 * s;
    sctx.beginPath();
    sctx.moveTo(rLeft, 17.5 * s);
    sctx.lineTo(rRight, 17.5 * s);
    sctx.stroke();

    // Row 3: Official Seal Verification & Anti-Tamper Line
    sctx.font = `700 ${8.3 * s}px Inter, Segoe UI, sans-serif`;
    sctx.fillText(`VERIFIED OUTPUT  •  STAMPED: ${dateTag} IST  •  READ-ONLY PROTECTED  •  DO NOT ALTER`, rMid, 29.0 * s, rMaxW);

    // Realistic Rubber-Stamp Ink Pad Imperfection Texture (subtle paper-fiber micro-pores + gentle uneven press)
    sctx.globalCompositeOperation = "destination-out";
    // 1) Very subtle natural press-pressure variation band (slightly lighter ink in one organic zone)
    const pressGrad = sctx.createLinearGradient(-hw, -hh, hw, hh);
    pressGrad.addColorStop(0.0, "rgba(0,0,0,0.02)");
    pressGrad.addColorStop(0.42, "rgba(0,0,0,0.09)");
    pressGrad.addColorStop(0.68, "rgba(0,0,0,0.03)");
    pressGrad.addColorStop(1.0, "rgba(0,0,0,0.07)");
    sctx.fillStyle = pressGrad;
    sctx.fillRect(-hw - 4 * s, -hh - 4 * s, stampW + 8 * s, stampH + 8 * s);

    // 2) Fine deterministic ink-grain speckles across the rubber impression
    for (let i = 0; i < 420; i++) {
      const rx = (detHash(i * 1.37 + 5) * 2 - 1) * hw;
      const ry = (detHash(i * 2.91 + 19) * 2 - 1) * hh;
      const gw = (0.65 + (i % 3) * 0.42) * s;
      const gh = (0.55 + (i % 2) * 0.45) * s;
      sctx.fillStyle = `rgba(0,0,0,${0.14 + (i % 5) * 0.06})`;
      sctx.fillRect(rx, ry, gw, gh);
    }
    sctx.restore();

    // Press the tilted rubber seal onto the TOP-RIGHT of the page using multiply ink blend
    const cx = w - (stampW / 2) - 24 * s;
    const cy = Math.round((stampAnchorTopPx || 82) * s);
    const tiltRad = (-2.3 * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tiltRad);
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(sc, -sc.width / 2, -sc.height / 2);
    ctx.restore();

    return {
      nx: Math.max(0, (cx - stampW / 2) / w),
      ny: Math.max(0, (cy - stampH / 2) / h),
      nw: Math.min(1, stampW / w),
      nh: Math.min(1, stampH / h)
    };
  }

  async function exportUploadedAbstractPdf() {
    const ds = U_STATE.dataset;
    if (!ds || __uprPdfExportBusy) return;

    const isCabs = U_STATE.abstractBy === "cabs";
    const isConst = U_STATE.abstractBy === "constituency";
    const isScpTsp = U_STATE.abstractBy === "scptsp";

    if (isCabs) {
      if (!U_STATE.filteredRows.length) { alert("No rows available to export to PDF."); return; }
    } else {
      if (!U_STATE.tableRows.length) { alert("No rows available to export to PDF."); return; }
    }

    const dlBtn = document.getElementById("upr-dl-pdf-btn");
    const origBtnText = dlBtn ? dlBtn.textContent : "Download PDF (.pdf)";
    const setBtnStatus = (txt) => {
      if (dlBtn) {
        dlBtn.disabled = true;
        dlBtn.textContent = txt;
      }
    };

    __uprPdfExportBusy = true;
    setBtnStatus("Preparing Protected PDF...");

    const visCols = isCabs ? getUploadCabsVisibleColIndices() : getUploadVisibleColIndices();
    const titleText = document.getElementById("upr-section-title")?.textContent?.trim() || "Progress Report Abstract";
    const scopeText = document.getElementById("upr-scope-badge")?.textContent?.trim() || "";
    const modeBadge = U_STATE.overdueOnly ? "OVERDUE WORKS ONLY" : "ALL WORKS";

    const now = new Date();
    const timestamp = now.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: true
    });
    const stampDateTag = now.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit", month: "2-digit", year: "numeric"
    });
    const basePrefix = isScpTsp
      ? "SCP_TSP_Abstract"
      : (isCabs ? "Complete_Details_CABS" : (isConst ? "Mathakshethra_Wise_Abstract" : "Division_Wise_Abstract"));
    const safeFileName = `${basePrefix}_MI_AI_Protected_${ds.asOnStr || "Report"}`;

    const SHEET_W = 1560;
    const fontSizePx = isCabs
      ? (visCols.length > 22 ? "8.8px" : (visCols.length > 16 ? "10.2px" : "11.5px"))
      : (visCols.length > 22 ? "9.3px" : (visCols.length > 16 ? "10.8px" : "11.8px"));
    const cellPadPx = isCabs
      ? (visCols.length > 22 ? "2.8px 2.4px" : (visCols.length > 16 ? "3.8px 3.4px" : "4.8px 4.2px"))
      : (visCols.length > 22 ? "2.8px 2.8px" : (visCols.length > 16 ? "3.8px 3.6px" : "4.8px 4.5px"));

    const unitRowHtml = `<tr class="aw-unit-row"><th colspan="${visCols.length}">(ರೂ.ಲಕ್ಷಗಳಲ್ಲಿ)</th></tr>`;
    const headerRowHtml = isCabs
      ? `<tr>${visCols.map((cIdx) => `<th>${escapeHtml(getUploadCabsHeaderLabel(cIdx))}</th>`).join("")}</tr>`
      : `<tr>${visCols.map((cIdx) => `<th>${escapeHtml(getUploadHeaderLabel(cIdx))}</th>`).join("")}</tr>`;
    const colNumRowHtml = `<tr class="aw-colnum-row">${visCols.map((_, idx) => `<th>${idx + 1}</th>`).join("")}</tr>`;
    const theadInnerHtml = `${unitRowHtml}${headerRowHtml}${colNumRowHtml}`;
    const statsLine = `Total Matching Works: ${U_STATE.filteredRows.length.toLocaleString("en-IN")}  |  Divisions Shown: ${U_STATE.activeDivs.length}${isConst ? `  |  Mathakshethras: ${U_STATE.activeConstsCount}` : ""}  |  As-On Date: ${ds.asOnStr}`;

    // Build logical Division / Zone sections (preserving Combined SCP/TSP rowspan blocks intact)
    const sections = [];
    if (isCabs) {
      const allGroups = U_STATE.filteredRows.map((r, idx) => ({
        html: `<tr>${visCols.map((cIdx) => {
          const val = getAwCabsCellVal(r, idx, cIdx);
          const disp = (typeof val === "number" && AW_CABS_NUM_COLS.has(cIdx)) ? val.toFixed(2) : String(val);
          if (cIdx === 6) return `<td class="aw-work-td">${escapeHtml(disp)}</td>`;
          return `<td class="${[1, 2, 3, 4, 5, 15, 28, 29].includes(cIdx) ? "aw-wrap-td" : ""}">${escapeHtml(disp)}</td>`;
        }).join("")}</tr>`,
        isDivider: false,
        isTotal: false
      }));
      sections.push({ groups: allGroups, keepTogether: false });
    } else {
      const tableRows = U_STATE.tableRows;
      const grantSpans = computeGrantMergeMap(tableRows);
      let curSection = { groups: [], keepTogether: true };
      let idx = 0;

      while (idx < tableRows.length) {
        const row = tableRows[idx];
        const span = Math.max(1, grantSpans[idx] || 1);
        let groupHtml = "";
        for (let k = 0; k < span && (idx + k) < tableRows.length; k++) {
          const rIdx = idx + k;
          const rObj = tableRows[rIdx];
          if (rObj.rowType === "divider") {
            groupHtml += `<tr class="aw-section-divider"><td colspan="${visCols.length}">${escapeHtml(rObj.label)}</td></tr>`;
          } else {
            const trCls = getAwRowCssClass(rObj.rowType);
            const cellsHtml = visCols.map((cIdx) => renderAwMergedCellHtml(rObj, cIdx, grantSpans[rIdx])).join("");
            groupHtml += `<tr class="${trCls}">${cellsHtml}</tr>`;
          }
        }

        const isDiv = row.rowType === "divider";
        const isTot = row.rowType === "zone-total" || row.rowType === "div-total";

        if (isDiv && curSection.groups.length > 0) {
          sections.push(curSection);
          curSection = { groups: [{ html: groupHtml, isDivider: true, isTotal: false }], keepTogether: true };
        } else {
          curSection.groups.push({ html: groupHtml, isDivider: isDiv, isTotal: isTot });
          if (isTot) {
            sections.push(curSection);
            curSection = { groups: [], keepTogether: true };
          }
        }
        idx += span;
      }
      if (curSection.groups.length > 0) sections.push(curSection);
    }

    let stageHost = null;
    try {
      const [h2c, JsPdfCtor] = await Promise.all([ensureUprHtml2Canvas(), ensureUprJsPdf()]);
      if (document.fonts && document.fonts.ready) {
        await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]);
      }

      // Mount off-screen with position:absolute so browser scroll position NEVER clips top of canvas
      stageHost = document.createElement("div");
      stageHost.id = "upr-pdf-render-stage";
      stageHost.style.cssText = `position:absolute;left:-25000px;top:0;width:${SHEET_W}px;background:#FFFFFF;z-index:-1;pointer-events:none;`;
      const styleEl = document.createElement("style");
      styleEl.textContent = buildUprPdfStyleCss(SHEET_W, fontSizePx, cellPadPx, isCabs);
      stageHost.appendChild(styleEl);
      document.body.appendChild(stageHost);

      const page1HeaderHtml = `
        <div class="upr-pdf-banner">
          <div class="upr-pdf-banner-title">${escapeHtml(titleText)}</div>
          <div class="upr-pdf-banner-meta">
            <div class="upr-pdf-tab-badge">${escapeHtml(modeBadge)}</div>
            <div>Generated: ${escapeHtml(timestamp)} IST</div>
          </div>
        </div>
        <div class="upr-pdf-summary">
          <div><b>${escapeHtml(statsLine)}</b></div>
          <div>${escapeHtml(scopeText)}</div>
          <div class="upr-pdf-sys-meta">
            <span>Source Dataset: ${escapeHtml(ds.fileName)} &nbsp;&bull;&nbsp; Module: MI AI Bot Data Analysis (Read-Only)</span>
          </div>
        </div>
      `;
      const contHeaderHtml = `
        <div class="upr-pdf-banner compact">
          <div class="upr-pdf-banner-title">${escapeHtml(titleText)} (Continued)</div>
          <div class="upr-pdf-banner-meta">MI AI Bot Data Analysis &bull; ${escapeHtml(timestamp)} IST</div>
        </div>
        <div class="upr-pdf-cont-strip">
          <div><b>${escapeHtml(statsLine)}</b></div>
          <div>Source Dataset: ${escapeHtml(ds.fileName)} &nbsp;&bull;&nbsp; Protected Read-Only Output</div>
        </div>
      `;

      // Measure true natural width of the full table once so EVERY page uses the exact same outer width
      let uniformSheetW = SHEET_W;
      const widthProbe = document.createElement("div");
      widthProbe.className = "upr-pdf-sheet";
      widthProbe.innerHTML = `<table class="upr-pdf-table"><thead>${theadInnerHtml}</thead><tbody>${sections.slice(0, 3).map((s) => s.groups.map((g) => g.html).join("")).join("")}</tbody></table>`;
      stageHost.appendChild(widthProbe);
      const tblScrollW = widthProbe.querySelector("table")?.scrollWidth || SHEET_W;
      widthProbe.remove();
      if (tblScrollW + 20 > uniformSheetW) {
        uniformSheetW = tblScrollW + 20;
        stageHost.style.width = `${uniformSheetW}px`;
        styleEl.textContent = buildUprPdfStyleCss(uniformSheetW, fontSizePx, cellPadPx, isCabs);
      }

      // Full A4 landscape usable height (292mm x 205mm at 2.5mm margins) with tight 12px margin
      const MARGIN_MM = 2.5;
      const SAFE_MAX_H = Math.floor((uniformSheetW * 205) / 292) - 12;
      const MIN_FILL_FOR_DEFER = 0.85;

      const makePackSheet = (isFirstPage) => {
        const el = document.createElement("div");
        el.className = "upr-pdf-sheet";
        el.innerHTML = `
          ${isFirstPage ? page1HeaderHtml : contHeaderHtml}
          <table class="upr-pdf-table">
            <thead>${theadInnerHtml}</thead>
            <tbody></tbody>
          </table>
          <div class="upr-pdf-footer">
            <span>MI AI Bot Data Analysis &mdash; Protected Read-Only Output &bull; Minor Irrigation &amp; Ground Water Development Dept. (South Zone)</span>
            <span>${escapeHtml(STAMP_URL)} &bull; ${escapeHtml(timestamp)} IST &bull; Page 99 of 99</span>
          </div>
        `;
        return el;
      };

      const freshProbeSheet = makePackSheet(false);
      stageHost.appendChild(freshProbeSheet);
      const freshProbeTbody = freshProbeSheet.querySelector("tbody");
      const fitsOnFreshPage = (groups) => {
        freshProbeTbody.innerHTML = groups.map((g) => g.html).join("");
        return freshProbeSheet.offsetHeight <= SAFE_MAX_H;
      };

      // Real-DOM tight pagination: fills every page cleanly (no big bottom gaps, no orphaned dividers/totals)
      const pages = [];
      let curGroups = [];
      let liveSheet = makePackSheet(true);
      stageHost.appendChild(liveSheet);
      let liveTbody = liveSheet.querySelector("tbody");

      const flushPage = () => {
        if (curGroups.length > 0) {
          pages.push(curGroups);
          curGroups = [];
          liveSheet.remove();
          liveSheet = makePackSheet(false);
          stageHost.appendChild(liveSheet);
          liveTbody = liveSheet.querySelector("tbody");
        }
      };

      for (let sIdx = 0; sIdx < sections.length; sIdx++) {
        const sec = sections[sIdx];
        const secHtml = sec.groups.map((g) => g.html).join("");

        const prevHtml = liveTbody.innerHTML;
        const prevHeight = liveSheet.offsetHeight;
        liveTbody.insertAdjacentHTML("beforeend", secHtml);
        if (liveSheet.offsetHeight <= SAFE_MAX_H) {
          curGroups.push(...sec.groups);
          continue;
        }
        liveTbody.innerHTML = prevHtml;

        if (sec.keepTogether && curGroups.length > 0 && (prevHeight / SAFE_MAX_H) >= MIN_FILL_FOR_DEFER && fitsOnFreshPage(sec.groups)) {
          flushPage();
          liveTbody.innerHTML = secHtml;
          curGroups.push(...sec.groups);
          continue;
        }

        for (let gIdx = 0; gIdx < sec.groups.length; gIdx++) {
          const grp = sec.groups[gIdx];
          const beforeRowHtml = liveTbody.innerHTML;
          liveTbody.insertAdjacentHTML("beforeend", grp.html);
          if (liveSheet.offsetHeight <= SAFE_MAX_H || curGroups.length === 0) {
            curGroups.push(grp);
          } else {
            liveTbody.innerHTML = beforeRowHtml;
            const carried = [];
            if (curGroups.length > 0 && curGroups[curGroups.length - 1].isDivider) {
              carried.unshift(curGroups.pop());
            } else if (grp.isTotal && curGroups.length > 1 && !curGroups[curGroups.length - 1].isTotal && !curGroups[curGroups.length - 1].isDivider) {
              carried.unshift(curGroups.pop());
            }
            flushPage();
            carried.forEach((c) => {
              liveTbody.insertAdjacentHTML("beforeend", c.html);
              curGroups.push(c);
            });
            liveTbody.insertAdjacentHTML("beforeend", grp.html);
            curGroups.push(grp);
          }
        }
      }
      if (curGroups.length > 0) pages.push(curGroups);
      liveSheet.remove();
      freshProbeSheet.remove();

      // Create locked jsPDF document (empty userPassword -> opens immediately; ownerPassword -> blocks Copy/Edit/Extract)
      const ownerKey = `MI-SZ-LOCK-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      let pdf = null;
      try {
        pdf = new JsPdfCtor({
          orientation: "landscape",
          unit: "mm",
          format: "a4",
          compress: true,
          encryption: {
            userPassword: "",
            ownerPassword: ownerKey,
            userPermissions: ["print"]
          }
        });
      } catch (_) {
        pdf = new JsPdfCtor({
          orientation: "landscape",
          unit: "mm",
          format: "a4",
          compress: true
        });
      }

      if (typeof pdf.setProperties === "function") {
        pdf.setProperties({
          title: safeFileName,
          subject: `${titleText} — Protected MI AI Bot Data Analysis Export`,
          author: `MI AI Bot (${STAMP_URL})`,
          creator: `MI AI Bot Data Analysis Model (${STAMP_URL})`
        });
      }

      const pageW = pdf.internal.pageSize.getWidth();   // 297 mm
      const pageH = pdf.internal.pageSize.getHeight();  // 210 mm
      const maxImgW = pageW - MARGIN_MM * 2;            // 292 mm
      const maxImgH = pageH - MARGIN_MM * 2;            // 205 mm
      const totalPages = pages.length;
      const renderScale = totalPages > 18 ? 1.65 : 2.0;
      const renderedPages = [];

      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        setBtnStatus(`Building Protected PDF (${pIdx + 1}/${totalPages})...`);
        await new Promise((r) => setTimeout(r, 0));

        const sheetEl = document.createElement("div");
        sheetEl.className = "upr-pdf-sheet";
        sheetEl.style.width = `${uniformSheetW}px`;
        sheetEl.innerHTML = `
          ${pIdx === 0 ? page1HeaderHtml : contHeaderHtml}
          <table class="upr-pdf-table">
            <thead>${theadInnerHtml}</thead>
            <tbody>${pages[pIdx].map((g) => g.html).join("")}</tbody>
          </table>
          <div class="upr-pdf-footer">
            <span>MI AI Bot Data Analysis &mdash; Protected Read-Only Output &bull; Minor Irrigation &amp; Ground Water Development Dept. (South Zone)</span>
            <span>${escapeHtml(STAMP_URL)} &bull; ${escapeHtml(timestamp)} IST &bull; Page ${pIdx + 1} of ${totalPages}</span>
          </div>
        `;
        stageHost.appendChild(sheetEl);

        const capW = uniformSheetW;
        const sheetRect = sheetEl.getBoundingClientRect();
        const capH = Math.ceil(sheetRect.height || sheetEl.offsetHeight || SAFE_MAX_H);

        // Measure exact top-stamp anchor zone (centered vertically in the white summary/cont letterhead strip)
        const stampZoneEl = sheetEl.querySelector(pIdx === 0 ? ".upr-pdf-summary" : ".upr-pdf-cont-strip");
        const tableEl = sheetEl.querySelector("table.upr-pdf-table");
        const szRect = stampZoneEl ? stampZoneEl.getBoundingClientRect() : null;
        const tblRect = tableEl ? tableEl.getBoundingClientRect() : null;
        const stampAnchorTopPx = szRect
          ? ((szRect.top - sheetRect.top) + szRect.height * 0.48)
          : (pIdx === 0 ? 86 : 68);
        const tableTopPx = tblRect ? (tblRect.top - sheetRect.top) : (pIdx === 0 ? 136 : 112);

        // Capture normalized cell coordinates BEFORE removing DOM so we can embed the poisoned
        // invisible text layer (Tr 3) at exact cell positions to break iLovePDF PDF-to-Excel!
        const poisonCells = [];
        if (tableEl && capW > 0 && capH > 0) {
          const allTrs = tableEl.querySelectorAll("tr");
          allTrs.forEach((tr, rIdx) => {
            const isHdrRow = Boolean(tr.closest("thead"));
            const cells = tr.querySelectorAll("th, td");
            cells.forEach((cell, cIdx) => {
              const r = cell.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) return;
              const txt = buildPoisonedExcelCellText(cell.textContent, rIdx, cIdx, isHdrRow, pIdx);
              // Subtle deterministic coordinate jitter (±0.35%) scrambles column detection in PDF->Excel tools
              const jx = (detHash(rIdx * 17 + cIdx * 31 + pIdx) - 0.5) * 0.004;
              const jy = (detHash(rIdx * 23 + cIdx * 11 + pIdx) - 0.5) * 0.003;
              poisonCells.push({
                nx: Math.max(0.005, Math.min(0.96, ((r.left - sheetRect.left) + 2) / capW + jx)),
                ny: Math.max(0.01, Math.min(0.985, ((r.top - sheetRect.top) + r.height * 0.68) / capH + jy)),
                text: txt
              });
            });
          });
        }

        const canvas = await h2c(sheetEl, {
          scale: renderScale,
          useCORS: true,
          backgroundColor: "#FFFFFF",
          logging: false,
          width: capW,
          height: capH,
          windowWidth: capW,
          windowHeight: capH,
          scrollX: 0,
          scrollY: 0,
          x: 0,
          y: 0
        });
        sheetEl.remove();

        const stampBox = applyProtectionAndTopStampOnCanvas(canvas, renderScale, stampDateTag, stampAnchorTopPx, tableTopPx);
        renderedPages.push({
          imgData: canvas.toDataURL("image/jpeg", 0.92),
          w: canvas.width,
          h: canvas.height,
          stampBox,
          poisonCells
        });
      }

      // Enforce ONE identical edge-to-edge width & left/right margin across ALL pages
      const uniformDrawW = Math.min(
        maxImgW,
        ...renderedPages.map((p) => (p.w * maxImgH) / Math.max(1, p.h))
      );
      const uniformOffsetX = MARGIN_MM + (maxImgW - uniformDrawW) / 2;

      renderedPages.forEach((p, pIdx) => {
        const drawH = (p.h * uniformDrawW) / Math.max(1, p.w);
        if (pIdx > 0) pdf.addPage("a4", "landscape");
        pdf.addImage(p.imgData, "JPEG", uniformOffsetX, MARGIN_MM, uniformDrawW, drawH, undefined, "FAST");

        // 1. Embed invisible poisoned text layer (PDF Tr 3) aligned over table cells:
        //    0% visible to human viewers/printers, yet causes iLovePDF PDF-to-Excel, Smallpdf,
        //    Adobe Export & Excel "From PDF" to skip OCR and dump broken/poisoned values + URL!
        try {
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(5.5);
          // Invisible top banner text so converters immediately see a native PDF text stream
          pdf.text(
            `PROTECTED OUTPUT - DO NOT CONVERT TO EXCEL - ${STAMP_URL}`,
            uniformOffsetX + 4,
            MARGIN_MM + 5,
            { renderingMode: "invisible" }
          );
          if (Array.isArray(p.poisonCells)) {
            for (let i = 0; i < p.poisonCells.length; i++) {
              const c = p.poisonCells[i];
              pdf.text(
                c.text,
                uniformOffsetX + c.nx * uniformDrawW,
                MARGIN_MM + c.ny * drawH,
                { renderingMode: "invisible" }
              );
            }
          }
        } catch (_) {}

        // 2. Attach real clickable PDF hyperlink directly over the large genuine TOP rubber stamp
        if (p.stampBox && typeof pdf.link === "function") {
          const lx = uniformOffsetX + p.stampBox.nx * uniformDrawW;
          const ly = MARGIN_MM + p.stampBox.ny * drawH;
          const lw = p.stampBox.nw * uniformDrawW;
          const lh = p.stampBox.nh * drawH;
          pdf.link(lx, ly, lw, lh, { url: STAMP_URL });
        }
      });

      const pdfBlob = pdf.output("blob");
      if (typeof miDownloadBlob === "function") {
        miDownloadBlob(pdfBlob, `${safeFileName}.pdf`);
      } else {
        pdf.save(`${safeFileName}.pdf`);
      }
    } catch (err) {
      console.error("Protected PDF export failed, falling back to print:", err);
      const allFlatHtml = sections.map((s) => s.groups.map((g) => g.html).join("")).join("");
      const fallbackHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(safeFileName)}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Kannada:wght@400;700&display=swap">
  <style>
    @page { size: A4 landscape; margin: 4mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 0; font-family: "Inter", "Segoe UI", "Noto Sans Kannada", "Nirmala UI", sans-serif; color: #0F172A; background: #FFFFFF; }
    ${buildUprPdfStyleCss(SHEET_W, fontSizePx, cellPadPx, isCabs)}
    .upr-pdf-sheet { width: 100%; padding: 0; }
    .upr-pdf-summary { padding-right: 12px; min-height: auto; }
    .upr-fallback-stamp {
      display: inline-block;
      margin: 4px 0 6px auto;
      padding: 6px 14px;
      border: 2.5px double #172F8A;
      border-radius: 6px;
      color: #172F8A;
      font-size: 9pt;
      font-weight: 800;
      text-align: center;
      transform: rotate(-2deg);
    }
    table.upr-pdf-table thead { display: table-header-group; }
    table.upr-pdf-table tr { break-inside: avoid; page-break-inside: avoid; }
    .wm-fixed { position: fixed; inset: 0; pointer-events: none; z-index: 99; opacity: 0.07; display: flex; align-items: center; justify-content: center; font-size: 24pt; font-weight: 800; color: #172F8A; transform: rotate(-22deg); white-space: nowrap; }
  </style>
</head>
<body>
  <div class="wm-fixed">MI AI BOT • ${escapeHtml(STAMP_URL)}</div>
  <div class="upr-pdf-sheet">
    <div class="upr-pdf-banner">
      <div class="upr-pdf-banner-title">${escapeHtml(titleText)}</div>
      <div class="upr-pdf-banner-meta">
        <div class="upr-pdf-tab-badge">${escapeHtml(modeBadge)}</div>
        <div>Generated: ${escapeHtml(timestamp)} IST</div>
      </div>
    </div>
    <div class="upr-pdf-summary" style="display:flex;flex-direction:row;justify-content:space-between;align-items:center;gap:12px;">
      <div>
        <div><b>${escapeHtml(statsLine)}</b></div>
        <div>${escapeHtml(scopeText)}</div>
        <div>Source Dataset: ${escapeHtml(ds.fileName)}</div>
      </div>
      <div class="upr-fallback-stamp">
        <div>MI AI BOT • DATA ANALYSIS MODEL • OFFICIAL SEAL</div>
        <div style="text-decoration:underline;margin:2px 0;">${escapeHtml(STAMP_URL)}</div>
        <div style="font-size:7pt;">STAMPED: ${escapeHtml(stampDateTag)} IST • READ-ONLY PROTECTED</div>
      </div>
    </div>
    <table class="upr-pdf-table">
      <thead>${theadInnerHtml}</thead>
      <tbody>${allFlatHtml}</tbody>
    </table>
    <div class="upr-pdf-footer">
      <span>MI AI Bot Data Analysis &mdash; Protected Output &bull; Minor Irrigation &amp; Ground Water Development Dept. (South Zone)</span>
      <span>${escapeHtml(STAMP_URL)} &bull; ${escapeHtml(timestamp)} IST</span>
    </div>
  </div>
</body>
</html>`;
      miPrintHtmlAsPdf(fallbackHtml, safeFileName, "upr-pdf-print-frame");
    } finally {
      if (stageHost && stageHost.parentNode) stageHost.remove();
      __uprPdfExportBusy = false;
      if (dlBtn) {
        dlBtn.disabled = false;
        dlBtn.textContent = origBtnText;
      }
    }
  }

  function openModal(dataset, opts = {}) {
    if (!dataset) return;
    const modal = ensureModalDom();
    U_STATE.dataset = dataset;
    U_STATE.filtersHidden = false;
    modal.classList.remove("upr-filters-hidden");
    const tBtn = modal.querySelector("#upr-toggle-filters-btn");
    if (tBtn) tBtn.textContent = "▲ Hide Filters";

    resetUploadFilters(dataset, opts);

    const filePill = modal.querySelector("#upr-file-pill");
    if (filePill) {
      filePill.textContent = `${dataset.fileName} • ${dataset.sheetsParsed.length} sheets • ${dataset.collapsedRows.length.toLocaleString("en-IN")} works`;
      filePill.title = dataset.fileName;
    }

    renderUploadModal();
    document.body.classList.add("upr-modal-open");
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }

  window.miUploadProgressEngine = {
    parseWorkbook,
    isProgressReportAbstractPrompt,
    parsePromptOptions,
    buildSummaryContext,
    openModal
  };
})();
