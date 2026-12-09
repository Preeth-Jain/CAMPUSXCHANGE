const mongoose = require("mongoose");
const Review = require("./models/Review");

// async route wrapper: any thrown error goes to the error handler in server.js
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

const validId = id => mongoose.isValidObjectId(id);

// average rating + count for a list of seller ids  ->  { sellerId: {avg, n} }
async function ratingsFor(ids) {
  const objIds = [...new Set(ids.map(String))].filter(validId).map(i => new mongoose.Types.ObjectId(i));
  const rows = await Review.aggregate([
    { $match: { seller: { $in: objIds } } },
    { $group: { _id: "$seller", avg: { $avg: "$rating" }, n: { $sum: 1 } } }
  ]);
  const map = {};
  rows.forEach(r => (map[String(r._id)] = { avg: Math.round(r.avg * 10) / 10, n: r.n }));
  return map;
}
const NO_RATING = { avg: 0, n: 0 };

// listings shown to everyone: not hidden by reports and not expired (old documents without expiresAt stay visible)
const EXPIRY_DAYS = 60;
const liveFilter = () => ({ flagged: false, $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }] });

// allow at most `max` calls per minute from one IP (protects login/reset from guessing)
function rateLimit(max, windowMs = 60000) {
  const hits = new Map();
  setInterval(() => hits.clear(), 10 * 60 * 1000).unref();
  return (req, res, next) => {
    const now = Date.now(), list = (hits.get(req.ip) || []).filter(t => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: "Too many attempts. Please wait a minute." });
    list.push(now); hits.set(req.ip, list); next();
  };
}

module.exports = { wrap, validId, ratingsFor, NO_RATING, rateLimit, liveFilter, EXPIRY_DAYS };
