// Repeat visits from one IP reuse the lookup, to stay under the provider's rate limit.
const geoCache = new Map();
const GEO_TTL_MS = 60 * 60 * 1000;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const fwd = req.headers["x-forwarded-for"] || "";
  const ip =
    (Array.isArray(fwd) ? fwd[0] : String(fwd)).split(",")[0].trim() ||
    req.headers["x-real-ip"] ||
    "";

  const safeDecode = (val) => {
    if (!val) return "";
    try {
      return decodeURIComponent(String(val));
    } catch {
      return String(val);
    }
  };

  const info = {
    ip: ip || "Unknown",
    city: safeDecode(req.headers["x-vercel-ip-city"]) || "",
    region: safeDecode(req.headers["x-vercel-ip-country-region"]) || "",
    country: safeDecode(req.headers["x-vercel-ip-country"]) || "",
    timezone: safeDecode(req.headers["x-vercel-ip-timezone"]) || "",
    isp: "",
    org: "",
    connClass: "Unknown"
  };

  const hit = geoCache.get(ip);
  if (hit && Date.now() - hit.at < GEO_TTL_MS) return res.status(200).json(hit.info);

  if (ip && ip !== "::1" && ip !== "127.0.0.1") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      // Set IPAPI_KEY in Vercel to use the paid HTTPS service; without it, behaviour is as before.
      const key = (process.env.IPAPI_KEY || "").trim();
      const base = key ? "https://pro.ip-api.com" : "http://ip-api.com";
      const geoResp = await fetch(
        `${base}/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp,org,mobile,proxy,hosting${key ? `&key=${encodeURIComponent(key)}` : ""}`,
        { signal: controller.signal }
      );
      if (geoResp.ok) {
        const geo = await geoResp.json();
        if (geo && geo.status === "success") {
          info.city = geo.city || info.city;
          info.region = geo.regionName || info.region;
          info.country = geo.country || info.country;
          info.isp = geo.isp || "";
          info.org = geo.org || "";

          if (geo.proxy || geo.hosting) info.connClass = "VPN / Proxy / Cloud";
          else if (geo.mobile) info.connClass = "Mobile Data / Hotspot";
          else info.connClass = "Broadband / Office Wi-Fi";

          if (geoCache.size > 500) geoCache.clear();
          geoCache.set(ip, { at: Date.now(), info });
        }
      }
    } catch (_) {
      // Fall back to Vercel headers silently
    } finally {
      clearTimeout(timer);
    }
  }

  return res.status(200).json(info);
}
