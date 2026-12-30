const FIREBASE_DB_URL = (
  process.env.FIREBASE_DB_URL ||
  "https://ae-aee-overdue-default-rtdb.asia-southeast1.firebasedatabase.app"
).replace(/\/+$/, "");

const ALLOWED_ORIGINS = new Set([
  "https://ae-aee-overdue.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

// Short-lived in-memory + Vercel Edge CDN cache (pinned to sin1 next to Firebase asia-southeast1)
// so cold/incognito office Wi-Fi visits load in ~100-300ms and are never blocked by 3rd-party rules.
const CACHE_TTL_MS = 30 * 60 * 1000;
const FRESH_MIN_GAP_MS = 15 * 1000;
const FETCH_TIMEOUT_MS = 10000;

let cached = { buf: null, at: 0 };
let inflight = null;

async function fetchSnapshotFromFirebase() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(`${FIREBASE_DB_URL}/mi_cloud_cache_v11.json`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal
    });
    if (!resp.ok) {
      return { error: `Firebase returned HTTP ${resp.status}` };
    }
    const text = await resp.text();
    if (!text || text === "null" || text.length < 100) {
      return { error: "Cloud snapshot is empty" };
    }
    return { buffer: Buffer.from(text, "utf8") };
  } catch (err) {
    if (err && err.name === "AbortError") {
      return { error: `Firebase timed out after ${Math.round(FETCH_TIMEOUT_MS / 1000)}s` };
    }
    return { error: (err && err.message) || String(err) };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  const origin = String(req.headers.origin || "").trim().replace(/\/+$/, "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const wantsFresh = req.query && String(req.query.fresh || "") === "1";
  const age = Date.now() - cached.at;
  const useCache = cached.buf && (wantsFresh ? age < FRESH_MIN_GAP_MS : age < CACHE_TTL_MS);

  let buffer = useCache ? cached.buf : null;
  let cacheStatus = useCache ? "HIT" : "MISS";

  if (!buffer) {
    if (!inflight) {
      inflight = fetchSnapshotFromFirebase().finally(() => { inflight = null; });
    }
    const result = await inflight;
    if (result.buffer) {
      buffer = result.buffer;
      cached = { buf: buffer, at: Date.now() };
    } else if (cached.buf) {
      buffer = cached.buf;
      cacheStatus = "STALE-FALLBACK";
    } else {
      return res.status(502).json({ error: result.error || "Failed to fetch cloud snapshot" });
    }
  }

  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Snapshot-Cache", cacheStatus);
  res.setHeader(
    "Cache-Control",
    wantsFresh ? "no-store" : "public, max-age=120, s-maxage=3600, stale-while-revalidate=86400"
  );
  res.status(200);
  return res.end(buffer);
};
