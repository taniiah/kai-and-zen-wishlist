const { cmd, isParent } = require("./_redis");
const crypto = require("crypto");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const flat = (await cmd(["HGETALL", "gift:items"])) || [];
      const items = [];
      for (let i = 1; i < flat.length; i += 2) items.push(JSON.parse(flat[i]));
      items.sort((a, b) => a.created - b.created);
      const claims = (await cmd(["SMEMBERS", "gift:claims"])) || [];
      return res.status(200).json({ items, claims });
    }

    if (!isParent(req)) return res.status(401).json({ error: "Parents only" });

    if (req.method === "POST") {
      const b = req.body || {};
      const kid = b.kid === "Zen" ? "Zen" : b.kid === "Kai" ? "Kai" : null;
      const name = String(b.name || "").trim().slice(0, 120);
      if (!kid || !name) return res.status(400).json({ error: "Missing name or child" });
      let link = String(b.link || "").trim().slice(0, 500);
      if (link && !/^https:\/\//.test(link)) link = "";
      let image = String(b.image || "").trim().slice(0, 500);
      if (image && !/^https:\/\//.test(image)) image = "";
      const item = {
        id: crypto.randomUUID(), kid, name,
        price: String(b.price || "").trim().slice(0, 40),
        link, image,
        note: String(b.note || "").trim().slice(0, 300),
        created: Date.now(),
      };
      await cmd(["HSET", "gift:items", item.id, JSON.stringify(item)]);
      return res.status(200).json(item);
    }

    if (req.method === "DELETE") {
      const id = String(req.query.id || "");
      await cmd(["HDEL", "gift:items", id]);
      await cmd(["SREM", "gift:claims", id]);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
};
