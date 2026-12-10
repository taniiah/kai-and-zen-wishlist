const { isParent } = require("./_redis");
module.exports = (req, res) => res.status(isParent(req) ? 200 : 401).json({ ok: isParent(req) });
