// Chat between buyer and owner, one thread per request.  Mounted at /api/messages
const router = require("express").Router();
const mongoose = require("mongoose");
const Request = require("../models/Request"), Message = require("../models/Message");
const { auth } = require("../middleware/auth");
const { wrap, validId, rateLimit } = require("../utils");
const sendLimit = rateLimit(40);

async function myRequest(req, res) {        // only the buyer or the owner may open the chat
  const r = validId(req.params.id) && await Request.findById(req.params.id).lean();
  if (!r || ![String(r.requester), String(r.owner)].includes(req.userId)) { res.status(404).json({ error: "Chat not found" }); return null; }
  return r;
}

router.get("/unread", auth, wrap(async (req, res) => {        // { requestId: count }
  const rows = await Message.aggregate([{ $match: { to: new mongoose.Types.ObjectId(req.userId), read: false } }, { $group: { _id: "$request", n: { $sum: 1 } } }]);
  const out = {}; rows.forEach(r => (out[String(r._id)] = r.n));
  res.json(out);
}));

router.get("/:id", auth, wrap(async (req, res) => {
  const r = await myRequest(req, res); if (!r) return;
  await Message.updateMany({ request: r._id, to: req.userId, read: false }, { read: true });
  res.json(await Message.find({ request: r._id }).sort({ createdAt: 1 }).limit(200).lean());
}));

router.post("/:id", auth, sendLimit, wrap(async (req, res) => {
  const r = await myRequest(req, res); if (!r) return;
  if (r.status === "Rejected") return res.status(400).json({ error: "This request was rejected, so the chat is closed" });
  const text = String(req.body.text || "").trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: "Type a message" });
  const to = String(r.requester) === req.userId ? r.owner : r.requester;
  res.status(201).json(await Message.create({ request: r._id, from: req.userId, to, text }));
}));

module.exports = router;
