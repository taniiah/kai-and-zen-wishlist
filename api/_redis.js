// Tiny Upstash Redis helper (no dependencies). Works with Vercel's Upstash integration env vars.
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

async function cmd(args) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function isParent(req) {
  const given = String(req.headers["x-parent-key"] || "");
  const real = String(process.env.PARENT_PASSPHRASE || "");
  if (!real || given.length !== real.length) return false;
  return require("crypto").timingSafeEqual(Buffer.from(given), Buffer.from(real));
}

module.exports = { cmd, isParent };
