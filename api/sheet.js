const crypto = require("crypto");

const ALLOWED_ORIGINS = new Set([
  "https://ae-aee-overdue.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

function safeEqual(a, b) {
  const s1 = Buffer.from(String(a || ""), "utf8");
  const s2 = Buffer.from(String(b || ""), "utf8");
  if (!s1.length || s1.length !== s2.length) return false;
  return crypto.timingSafeEqual(s1, s2);
}

function checkAdminPass(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return "ADMIN_PASSWORD env var not configured on Vercel";
  const provided = req.headers["x-admin-pass"] || "";
  return safeEqual(provided, expected) ? null : "Incorrect admin password";
}

function checkSyncToken(req) {
  const expected = process.env.SYNC_SECRET;
  if (!expected) return "SYNC_SECRET env var not configured on Vercel";
  const provided = req.headers["x-sync-token"] || "";
  return safeEqual(provided, expected) ? null : "Invalid sync token";
}

function checkSyncOrAdmin(req) {
  if (checkSyncToken(req) === null) return null;
  if (checkAdminPass(req) === null) return null;
  return "Unauthorized: valid admin password or sync token required";
}

// Short-lived in-memory copy so rapid syncs do not hammer Google Sheets.
// ?fresh=1 (scheduled sync / admin Force Sync) skips it, throttled to protect Google.
const CACHE_TTL_MS = 3 * 60 * 1000;
const FRESH_MIN_GAP_MS = 20 * 1000;
const FETCH_TIMEOUT_MS = 40 * 1000;
// Both attempts together must finish inside maxDuration (60s in vercel.json),
// otherwise the function is killed before it can serve the stale copy.
const TOTAL_BUDGET_MS = 52 * 1000;
let cached = { buf: null, at: 0 };
let inflight = null;

async function downloadWorkbook(exportUrls) {
  let lastError = "Unknown download error";
  const startedAt = Date.now();
  for (let attempt = 0; attempt < exportUrls.length; attempt++) {
    const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
    if (remaining < 3000) break;
    try {
      const response = await fetch(
        exportUrls[attempt],
        {
          method: "GET",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*",
            "Accept-Encoding": "identity"
          },
          redirect: "follow",
          cache: "no-store",
          // Covers the file download too, not only the response headers
          signal: AbortSignal.timeout(Math.min(FETCH_TIMEOUT_MS, remaining))
        }
      );
      if (!response.ok) {
        lastError = `Google Sheets returned HTTP ${response.status}`;
        continue;
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1000) {
        lastError = "Downloaded file is too small or empty.";
        continue;
      }
      // Verify valid .xlsx (ZIP magic bytes: "PK") so HTML error/rate-limit pages are never cached
      if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
        lastError = "Google Sheets did not return a valid Excel (.xlsx) file.";
        continue;
      }
      const expectedLen = Number(response.headers.get("content-length") || 0);
      if (expectedLen > 0 && buffer.length < expectedLen) {
        lastError = `Incomplete download from Google Sheets (${buffer.length}/${expectedLen} bytes).`;
        continue;
      }
      return { buffer };
    } catch (err) {
      if (err && (err.name === "AbortError" || err.name === "TimeoutError")) {
        lastError = `Google Sheets timed out`;
      } else {
        lastError = (err && err.message) || String(err);
      }
    }
  }
  return { error: lastError };
}

async function handler(req, res) {
  const origin = String(req.headers.origin || "").trim().replace(/\/+$/, "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass, x-sync-token");
  res.setHeader("Cache-Control", "private, no-store, no-transform");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authErr = checkSyncOrAdmin(req);
  if (authErr) {
    return res.status(401).json({ error: authErr });
  }

  // Always use the server-configured spreadsheet (ignores any browser ?url=)
  const pinnedUrl = (
    process.env.MI_SHEET_URL ||
    "https://docs.google.com/spreadsheets/d/13W04z-fdU3RhuVJ5vQFRpK4BBSQRJWfscPqpr7Oj2Y8/edit?usp=sharing"
  ).trim();

  const match = pinnedUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match || !match[1]) {
    return res.status(500).json({ error: "Server Google Spreadsheet URL is misconfigured." });
  }

  const sheetId = match[1];
  const exportUrls = [
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&t=${Date.now()}`,
    `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=xlsx&id=${sheetId}&t=${Date.now()}`
  ];

  const wantsFresh = req.query && String(req.query.fresh || "") === "1";
  const age = Date.now() - cached.at;
  const useCache = cached.buf && (wantsFresh ? age < FRESH_MIN_GAP_MS : age < CACHE_TTL_MS);

  let buffer = useCache ? cached.buf : null;
  let cacheStatus = useCache ? "HIT" : "MISS";

  if (!buffer) {
    // Concurrent requests share one Google download
    if (!inflight) {
      inflight = downloadWorkbook(exportUrls).finally(() => { inflight = null; });
    }
    const result = await inflight;
    if (result.buffer) {
      buffer = result.buffer;
      cached = { buf: buffer, at: Date.now() };
    } else if (cached.buf) {
      buffer = cached.buf; // Google failed or timed out: serve last good copy rather than an error
      cacheStatus = "STALE-FALLBACK";
    } else {
      return res.status(502).json({ error: `Failed to fetch workbook from Google Sheets: ${result.error}` });
    }
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'inline; filename="workbook.xlsx"');
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Sheet-Cache", cacheStatus);
  // Let Node/Vercel frame the response automatically to avoid Content-Length mismatches
  // if an edge/proxy layer re-encodes the binary payload.
  res.status(200);
  return res.end(buffer);
}

module.exports = handler;
