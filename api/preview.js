const dns = require("dns").promises;
const net = require("net");
const { isParent } = require("./_redis");

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivate(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}

async function safeGet(u, hops = 0) {
  const url = new URL(u);
  if (url.protocol !== "https:") throw new Error("https only");
  const addrs = await dns.lookup(url.hostname, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) throw new Error("blocked");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, {
      redirect: "manual", signal: ctl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WishlistPreview/1.0)", Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-AU,en;q=0.9" },
    });
    const loc = r.headers.get("location");
    if (r.status >= 300 && r.status < 400 && loc) {
      if (hops >= 3) throw new Error("too many redirects");
      return safeGet(new URL(loc, url).href, hops + 1);
    }
    if (!r.ok) throw new Error("status " + r.status);
    const reader = r.body.getReader();
    let got = 0; const chunks = [];
    while (got < 1500000) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
    }
    try { reader.cancel(); } catch (e) {}
    return { html: Buffer.concat(chunks).toString("utf8"), base: url.href };
  } finally { clearTimeout(timer); }
}

const dec = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'").trim();

function metas(html) {
  const m = {};
  (html.match(/<meta\s[^>]*>/gi) || []).forEach((tag) => {
    const k = (tag.match(/(?:property|name|itemprop)=["']([^"']+)["']/i) || [])[1];
    const c = (tag.match(/content=["']([^"']*)["']/i) || [])[1];
    if (k && c != null && !(k.toLowerCase() in m)) m[k.toLowerCase()] = dec(c);
  });
  return m;
}

function ldOffer(html) {
  for (const s of html.match(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []) {
    try {
      const j = JSON.parse(s.replace(/^<script[^>]*>|<\/script>$/gi, ""));
      const stack = Array.isArray(j) ? [...j] : [j];
      while (stack.length) {
        const o = stack.pop();
        if (!o || typeof o !== "object") continue;
        if (o["@graph"]) stack.push(...o["@graph"]);
        if (o.offers) { const f = Array.isArray(o.offers) ? o.offers[0] : o.offers; const p = f && (f.price || (f.priceSpecification && f.priceSpecification.price)); if (p) return { amount: p, currency: f.priceCurrency }; }
      }
    } catch (e) {}
  }
  return null;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!isParent(req)) return res.status(401).json({ error: "Parents only" });
  try {
    const { html, base } = await safeGet(String(req.query.url || ""));
    const m = metas(html);
    const ld = ldOffer(html);
    let title = m["og:title"] || m["twitter:title"] || dec((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
    let image = m["og:image:secure_url"] || m["og:image"] || m["twitter:image"] || "";
    try { image = image ? new URL(image, base).href : ""; } catch (e) { image = ""; }
    if (!/^https:\/\//.test(image)) image = "";
    const amount = m["product:price:amount"] || m["og:price:amount"] || (ld && ld.amount) || "";
    const cur = (m["product:price:currency"] || m["og:price:currency"] || (ld && ld.currency) || "").toUpperCase();
    let price = "";
    if (amount) price = ["AUD", "USD", "NZD", "CAD", ""].includes(cur) ? "$" + amount : cur + " " + amount;
    return res.status(200).json({ title: title.slice(0, 120), image: image.slice(0, 500), price: price.slice(0, 40) });
  } catch (e) {
    return res.status(502).json({ error: "Couldn't read that page" });
  }
};
