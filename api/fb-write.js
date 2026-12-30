const crypto = require("crypto");
const zlib = require("zlib");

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

function isOriginAllowed(req) {
  const origin = String(req.headers.origin || "").trim().replace(/\/+$/, "");
  if (origin && ALLOWED_ORIGINS.has(origin)) return true;
  const referer = String(req.headers.referer || "").trim();
  if (referer) {
    try {
      if (ALLOWED_ORIGINS.has(new URL(referer).origin)) return true;
    } catch (_) {}
  }
  return false;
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

function validateCompressedSnapshot(wrapper, rowField, minRows = 1000) {
  if (!wrapper || typeof wrapper !== "object") return "Invalid snapshot object";
  if (typeof wrapper.data !== "string" || wrapper.data.length < 5000) return "Snapshot payload too small";
  if (wrapper.fmt !== "gzip" && wrapper.fmt !== "raw") return "Invalid snapshot format";
  try {
    const buf = Buffer.from(wrapper.data, "base64");
    const rawStr = wrapper.fmt === "gzip" ? zlib.gunzipSync(buf).toString("utf8") : buf.toString("utf8");
    const parsed = JSON.parse(rawStr);
    const rows = parsed && parsed[rowField];
    if (!Array.isArray(rows) || rows.length < minRows) {
      return `Row count too low (${Array.isArray(rows) ? rows.length : 0} < ${minRows})`;
    }
    return null;
  } catch (_) {
    return "Snapshot failed gzip/JSON integrity check";
  }
}

function validateVisitPayload(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "Invalid visit log payload";
  }
  const size = Buffer.byteLength(JSON.stringify(data), "utf8");
  if (size > 32768) return "Visit log payload too large";
  return null;
}

function isOlderThanDays(isoDate, minDays) {
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  return (Date.now() - Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) > minDays * 86400000;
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
  return "Unauthorized: valid sync token or admin password required";
}

function validateWriteRequest(req, path, method, data) {
  if (!path || typeof path !== "string") return "Missing path";
  if (path.includes("..") || path.startsWith("/") || path.includes("?") || path.includes("#")) {
    return "Invalid path";
  }
  const m = String(method || "").toUpperCase();
  if (!["PUT", "POST", "PATCH", "DELETE"].includes(m)) return "Unsupported method";

  // 1. Live Dashboard Cache (Requires GitHub SYNC_SECRET or ADMIN_PASSWORD)
  if (path === "mi_cloud_cache_v11") {
    const authErr = checkSyncOrAdmin(req);
    if (authErr) return authErr;
    if (m !== "PUT") return "Only PUT allowed on cache";
    if (data?.v !== 10) return "Invalid cache version";
    return validateCompressedSnapshot(data, "r", 1000);
  }

  // 2. Daily History Snapshots & Index (Requires SYNC_SECRET or ADMIN_PASSWORD)
  if (path === "mi_history_v1") {
    if (m !== "DELETE") return "Only admin DELETE allowed on history root";
    return checkAdminPass(req);
  }
  const histSnap = path.match(/^mi_history_v1\/snaps\/(\d{4}-\d{2}-\d{2})$/);
  if (histSnap) {
    if (m === "PUT") {
      const authErr = checkSyncOrAdmin(req);
      if (authErr) return authErr;
      return validateCompressedSnapshot(data, "rows", 1000);
    }
    if (m === "DELETE") {
      return isOlderThanDays(histSnap[1], 360) ? checkSyncOrAdmin(req) : checkAdminPass(req);
    }
    return "Method not allowed on history snap";
  }
  const histIdx = path.match(/^mi_history_v1\/index\/(\d{4}-\d{2}-\d{2})$/);
  if (histIdx) {
    if (m === "PUT") {
      const authErr = checkSyncOrAdmin(req);
      if (authErr) return authErr;
      if (!data || typeof data !== "object" || !data.from || !data.to || !data.hash) {
        return "Invalid history index entry";
      }
      return null;
    }
    if (m === "DELETE") {
      return isOlderThanDays(histIdx[1], 360) ? checkSyncOrAdmin(req) : checkAdminPass(req);
    }
    return "Method not allowed on history index";
  }

  // 3. SCP & TSP Weekly (Requires ADMIN_PASSWORD on server)
  if (/^mi_scp_tsp_weekly_v1\/remarks\/[A-Za-z0-9_\-]+$/.test(path)) {
    const authErr = checkAdminPass(req);
    if (authErr) return authErr;
    if (m !== "PUT") return "Only PUT allowed on remarks";
    if (typeof data !== "string" || data.length > 600) return "Remark must be <= 600 chars";
    return null;
  }
  if (/^mi_scp_tsp_weekly_v1\/(baseline|baselineWorks|prevProgress|weekHistory|weekHistory\/w\d{1,2}|meta)$/.test(path)) {
    const authErr = checkAdminPass(req);
    if (authErr) return authErr;
    if (m !== "PUT") return "Only PUT allowed on SCP/TSP state";
    if (!data || typeof data !== "object") return "Invalid SCP/TSP payload";
    return null;
  }

  // 4. MMR Abstract Preset (Requires ADMIN_PASSWORD on server)
  if (path === "mi_mmr_abstract_preset_v1") {
    const authErr = checkAdminPass(req);
    if (authErr) return authErr;
    if (m === "DELETE") return null;
    if (m === "PUT" && data && typeof data === "object" && data.active === true) return null;
    return "Invalid preset payload";
  }

  // 5. Visitor Logs (Public POST/PATCH capped at 4KB; Admin-only DELETE)
  if (path === "mi_visit_logs") {
    if (m === "POST") return validateVisitPayload(data);
    if (m === "DELETE") return checkAdminPass(req);
    return "Method not allowed on visit logs root";
  }
  if (/^mi_visit_logs\/[A-Za-z0-9_\-]+$/.test(path)) {
    if (m === "PATCH") return validateVisitPayload(data);
    return "Only PATCH allowed on single visit log";
  }

  return "Path not allowed";
}

async function handler(req, res) {
  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pass, x-sync-token");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isOriginAllowed(req) && checkSyncToken(req) !== null) {
    return res.status(403).json({ error: "Forbidden origin" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const { path, method, data } = body;

    const validationErr = validateWriteRequest(req, path, method, data);
    if (validationErr) {
      return res.status(403).json({ error: validationErr });
    }

    const authQuery = await getFirebaseAuthQuery();
    const fbOpts = {
      signal: AbortSignal.timeout(25000),
      method: String(method).toUpperCase(),
      headers: { "Content-Type": "application/json" }
    };
    if (fbOpts.method !== "DELETE") {
      fbOpts.body = JSON.stringify(data);
    }

    const silent = fbOpts.method !== "POST";
    const fbResp = await fetch(
      `${FIREBASE_DB_URL}/${path}.json?${authQuery}${silent ? "&print=silent" : ""}`,
      fbOpts
    );

    if (!fbResp.ok) {
      const errText = await fbResp.text().catch(() => "");
      return res.status(fbResp.status).json({
        error: "Firebase write failed",
        detail: errText.slice(0, 200)
      });
    }

    if (silent) {
      return res.status(200).json({ ok: true });
    }

    const respText = await fbResp.text();
    res.setHeader("Content-Type", "application/json");
    return res.status(200).send(respText || "null");
  } catch (err) {
    console.error("fb-write error:", err);
    return res.status(500).json({ error: err?.message || "Internal server error" });
  }
}

handler.config = {
  api: {
    bodyParser: {
      sizeLimit: "4mb"
    }
  }
};

module.exports = handler;
