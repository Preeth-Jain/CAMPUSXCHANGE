// users/profile, wishlist, requests, reviews, reports
const router = require("express").Router();
const User = require("../models/User");
const Listing = require("../models/Listing");
const Request = require("../models/Request");
const Review = require("../models/Review");
const Report = require("../models/Report");
const { auth, optionalAuth, isAdminUser } = require("../middleware/auth");
const { wrap, validId, ratingsFor, NO_RATING, liveFilter } = require("../utils");
const { hits } = require("../alerts");

const REPORTS_TO_HIDE = 3;

// ---------- PROFILE ----------
router.get("/me", auth, wrap(async (req, res) => {
  const u = await User.findById(req.userId).lean();
  if (!u) return res.status(401).json({ error: "Please login again" });
  const rating = (await ratingsFor([u._id]))[String(u._id)] || NO_RATING;
  res.json({ _id: u._id, name: u.name, email: u.email, phone: u.phone, alerts: u.alerts, wishlist: u.wishlist, rating, admin: isAdminUser(u) });
}));

router.put("/me", auth, wrap(async (req, res) => {
  const { name, phone, alerts } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: "Name is required" });
  if (!/^\d{10}$/.test(phone || "")) return res.status(400).json({ error: "Phone must be exactly 10 digits" });
  const u = await User.findByIdAndUpdate(req.userId,
    { name: String(name).trim(), phone, alerts: Array.isArray(alerts) ? alerts : [] }, { new: true });
  await Listing.updateMany({ owner: u._id }, { ownerName: u.name });   // keep the name on old listings in sync
  res.json({ message: "Saved" });
}));

// public seller profile  ->  GET /api/users/:id
router.get("/users/:id", optionalAuth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "User not found" });
  const u = await User.findById(req.params.id).lean();
  if (!u) return res.status(404).json({ error: "User not found" });
  const listings = await Listing.find({ owner: u._id, flagged: false }).sort({ createdAt: -1 }).lean();
  const reviews = await Review.find({ seller: u._id }).sort({ createdAt: -1 }).lean();
  const out = { _id: u._id, name: u.name, since: u.createdAt, listings, reviews,
                rating: (await ratingsFor([u._id]))[String(u._id)] || NO_RATING };
  if (req.userId) { out.phone = u.phone; out.email = u.email; }
  res.json(out);
}));

// recent listings that match my alert keywords  ->  GET /api/alerts
router.get("/alerts", auth, wrap(async (req, res) => {
  const u = await User.findById(req.userId).lean();
  if (!u || !(u.alerts || []).length) return res.json([]);
  const list = await Listing.find({ ...liveFilter(), status: "available", owner: { $ne: u._id }, createdAt: { $gte: new Date(Date.now() - 14 * 864e5) } }).sort({ createdAt: -1 }).limit(100).lean();
  res.json(list.filter(l => hits(u.alerts, l)).slice(0, 10));
}));

// ---------- WISHLIST ----------
router.get("/wishlist", auth, wrap(async (req, res) => {
  const u = await User.findById(req.userId).lean();
  res.json(await Listing.find({ _id: { $in: u.wishlist }, flagged: false }).lean());
}));

router.post("/wishlist/:id", auth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Listing not found" });
  if (!(await Listing.exists({ _id: req.params.id }))) return res.status(404).json({ error: "Listing not found" });
  const u = await User.findById(req.userId);
  const has = u.wishlist.some(x => String(x) === req.params.id);
  if (has) u.wishlist.pull(req.params.id); else u.wishlist.push(req.params.id);
  await u.save();
  res.json({ saved: !has });
}));

// ---------- REQUESTS (buy / claim) ----------
router.get("/requests", auth, wrap(async (req, res) => {
  const list = await Request.find({ $or: [{ requester: req.userId }, { owner: req.userId }] }).sort({ createdAt: -1 })
    .populate("requester", "name").populate("owner", "name").lean();   // names are shown in the Requests page
  res.json(list.map(r => ({ ...r, requesterName: r.requester && r.requester.name, ownerName: r.owner && r.owner.name,
                            requester: String(r.requester && r.requester._id), owner: String(r.owner && r.owner._id) })));
}));

router.post("/requests", auth, wrap(async (req, res) => {
  const { listingId, msg } = req.body;
  if (!validId(listingId)) return res.status(404).json({ error: "Listing not found" });
  const l = await Listing.findById(listingId);
  if (!l || l.flagged) return res.status(404).json({ error: "Listing not found" });
  if (String(l.owner) === req.userId) return res.status(400).json({ error: "You cannot request your own item" });
  if (l.status !== "available") return res.status(400).json({ error: "This item is no longer available" });
  if (l.expiresAt && l.expiresAt < new Date()) return res.status(400).json({ error: "This listing has expired" });
  if (await Request.exists({ listing: l._id, requester: req.userId, status: { $in: ["Pending", "Accepted"] } }))
    return res.status(409).json({ error: "You already requested this item" });
  const r = await Request.create({ listing: l._id, title: l.title, requester: req.userId, owner: l.owner, msg: String(msg || "").slice(0, 300), spot: String(req.body.spot || "").slice(0, 60) });
  res.status(201).json(r);
}));

// owner moves a request forward: Pending -> Accepted/Rejected, Accepted -> Completed
router.put("/requests/:id", auth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Request not found" });
  const r = await Request.findById(req.params.id);
  if (!r) return res.status(404).json({ error: "Request not found" });
  if (String(r.owner) !== req.userId) return res.status(403).json({ error: "Only the item owner can do this" });
  const { status } = req.body;
  const ok = (r.status === "Pending" && ["Accepted", "Rejected"].includes(status)) || (r.status === "Accepted" && status === "Completed");
  if (!ok) return res.status(400).json({ error: `Cannot change ${r.status} to ${status}` });
  r.status = status;
  await r.save();
  if (status === "Completed") {                                   // deal done: mark item and close other requests
    const l = await Listing.findById(r.listing);
    if (l) { l.status = l.type === "donate" ? "donated" : "sold"; await l.save(); }
    await Request.updateMany({ listing: r.listing, _id: { $ne: r._id }, status: { $in: ["Pending", "Accepted"] } }, { status: "Rejected" });
  }
  res.json(r);
}));

// ---------- REVIEWS ----------
router.post("/reviews", auth, wrap(async (req, res) => {
  const { sellerId, rating, comment } = req.body;
  if (!validId(sellerId) || !(await User.exists({ _id: sellerId }))) return res.status(404).json({ error: "Seller not found" });
  if (sellerId === req.userId) return res.status(400).json({ error: "You cannot review yourself" });
  const n = Number(rating);
  if (!(n >= 1 && n <= 5)) return res.status(400).json({ error: "Rating must be 1 to 5" });
  const me = await User.findById(req.userId);
  await Review.findOneAndUpdate({ seller: sellerId, reviewer: me._id },      // UPDATE if already reviewed, else CREATE
    { rating: Math.round(n), comment: String(comment || "").slice(0, 300), reviewerName: me.name },
    { upsert: true, new: true, setDefaultsOnInsert: true });
  res.json({ message: "Review saved" });
}));

// ---------- REPORTS ----------
router.post("/reports", auth, wrap(async (req, res) => {
  const { listingId, reason } = req.body;
  if (!validId(listingId)) return res.status(404).json({ error: "Listing not found" });
  const l = await Listing.findById(listingId);
  if (!l) return res.status(404).json({ error: "Listing not found" });
  if (String(l.owner) === req.userId) return res.status(400).json({ error: "You cannot report your own listing" });
  if (!reason || !String(reason).trim()) return res.status(400).json({ error: "Please give a reason" });
  try { await Report.create({ listing: l._id, reporter: req.userId, reason: String(reason).slice(0, 300) }); }
  catch (e) { if (e.code === 11000) return res.status(409).json({ error: "You already reported this listing" }); throw e; }
  const count = await Report.countDocuments({ listing: l._id });
  if (count >= REPORTS_TO_HIDE && !l.flagged) { l.flagged = true; await l.save(); }
  res.json({ message: l.flagged ? "Thanks! Listing hidden for review." : "Thanks, report received." });
}));

module.exports = router;
