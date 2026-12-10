const { cmd } = require("./_redis");

// Anonymous tick / untick. Only stores the item id, never who ticked it.
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const id = String((req.body && req.body.id) || req.query.id || "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error: "Bad id" });
    const exists = await cmd(["HEXISTS", "gift:items", id]);
    if (!exists) return res.status(404).json({ error: "No such gift" });
    if (req.method === "POST") await cmd(["SADD", "gift:claims", id]);
    else if (req.method === "DELETE") await cmd(["SREM", "gift:claims", id]);
    else return res.status(405).json({ error: "Method not allowed" });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
};
