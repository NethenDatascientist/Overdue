const crypto = require("crypto");

const FIREBASE_DB_URL = (
  process.env.FIREBASE_DB_URL ||
  "https://ae-aee-overdue-default-rtdb.asia-southeast1.firebasedatabase.app"
).replace(/\/+$/, "");

const ALLOWED_ORIGINS = new Set([
  "https://ae-aee-overdue.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

let cachedToken = { value: "", expiresAt: 0 };

function safeEqual(a, b) {
  const s1 = Buffer.from(String(a || ""), "utf8");
  const s2 = Buffer.from(String(b || ""), "utf8");
  if (!s1.length || s1.length !== s2.length) return false;
  return crypto.timingSafeEqual(s1, s2);
}

async function getFirebaseAuthQuery() {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (saRaw) {
    const now = Math.floor(Date.now() / 1000);
    if (cachedToken.value && cachedToken.expiresAt > now + 120) {
      return `access_token=${encodeURIComponent(cachedToken.value)}`;
    }
    const sa = JSON.parse(saRaw);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const claim = Buffer.from(JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
      aud: sa.token_uri || "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    })).toString("base64url");
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${header}.${claim}`);
    const sig = signer.sign(sa.private_key, "base64url");

    const tokenResp = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
      signal: AbortSignal.timeout(5000),
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(`${header}.${claim}.${sig}`)}`
    });
    if (!tokenResp.ok) {
      const errTxt = await tokenResp.text().catch(() => "");
      throw new Error(`OAuth token error (${tokenResp.status}): ${errTxt.slice(0, 160)}`);
    }
    const tokenJson = await tokenResp.json();
    cachedToken = {
      value: tokenJson.access_token,
      expiresAt: now + (Number(tokenJson.expires_in) || 3600)
    };
    return `access_token=${encodeURIComponent(cachedToken.value)}`;
  }

  const dbSecret = process.env.FIREBASE_DB_SECRET;
  if (dbSecret) {
    return `auth=${encodeURIComponent(dbSecret.trim())}`;
  }

  throw new Error("Missing FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_DB_SECRET in Vercel Env Vars");
}

module.exports = async function handler(req, res) {
  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass");
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    return res.status(500).json({ error: "ADMIN_PASSWORD not configured on Vercel" });
  }
  const provided = req.headers["x-admin-pass"] || "";
  if (!safeEqual(provided, expected)) {
    return res.status(401).json({ error: "Incorrect admin password" });
  }

  // Fast password verification (used by SCP-TSP Admin actions) without downloading logs
  if (req.query && String(req.query.verify || "") === "1") {
    return res.status(200).json({ ok: true });
  }

  const wantsAll = req.query && String(req.query.all || "") === "1";
  const reqLimit = Number(req.query && req.query.limit);
  const limit = wantsAll
    ? 0
    : Math.min(2000, Math.max(1, Number.isFinite(reqLimit) && reqLimit > 0 ? Math.floor(reqLimit) : 300));

  try {
    const authQuery = await getFirebaseAuthQuery();
    const querySuffix = limit > 0
      ? `orderBy=${encodeURIComponent('"$key"')}&limitToLast=${limit}&${authQuery}`
      : authQuery;

    let fbResp = await fetch(`${FIREBASE_DB_URL}/mi_visit_logs.json?${querySuffix}`, {
      signal: AbortSignal.timeout(8000)
    });
    let respText = await fbResp.text();

    // Fallback if Firebase rejects ordered query for any reason: fetch and slice server-side
    if (!fbResp.ok && limit > 0 && fbResp.status === 400) {
      fbResp = await fetch(`${FIREBASE_DB_URL}/mi_visit_logs.json?${authQuery}`, {
        signal: AbortSignal.timeout(8000)
      });
      respText = await fbResp.text();
      if (fbResp.ok && respText && respText !== "null") {
        try {
          const parsed = JSON.parse(respText);
          if (parsed && typeof parsed === "object") {
            const keys = Object.keys(parsed).sort().slice(-limit);
            const sliced = {};
            for (const k of keys) sliced[k] = parsed[k];
            respText = JSON.stringify(sliced);
          }
        } catch (_) {}
      }
    }

    if (!fbResp.ok) {
      return res.status(fbResp.status).json({ error: "Failed to read logs" });
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Logs-Limit", limit > 0 ? String(limit) : "all");
    return res.status(200).send(respText || "{}");
  } catch (err) {
    console.error("logs api error:", err);
    return res.status(500).json({ error: err?.message || "Internal server error" });
  }
};
