const router = require("express").Router();
const Listing = require("../models/Listing");
const User = require("../models/User");
const Review = require("../models/Review");
const Request = require("../models/Request");
const Report = require("../models/Report");
const Message = require("../models/Message");
const { notifyAlerts } = require("../alerts");
const { auth, optionalAuth } = require("../middleware/auth");
const { wrap, validId, ratingsFor, NO_RATING, liveFilter, EXPIRY_DAYS } = require("../utils");

function cleanBody(b) {
  const type = b.type === "donate" ? "donate" : "sell";
  const price = type === "donate" ? 0 : Number(b.price);
  return { title: String(b.title || "").trim(), desc: String(b.desc || "").trim(), cat: b.cat || "Other",
           cond: b.cond || "Good", type, price, emoji: b.emoji, _bad: !(price >= 0) };
}

// READ all (hidden/flagged ones are not shown)  ->  GET /api/listings
router.get("/", wrap(async (req, res) => {
  const list = await Listing.find(liveFilter()).sort({ createdAt: -1 }).lean();
  const ratings = await ratingsFor(list.map(l => l.owner));
  res.json(list.map(l => ({ ...l, sellerRating: ratings[String(l.owner)] || NO_RATING })));
}));

// READ my own listings  ->  GET /api/listings/mine   (must be above "/:id")
router.get("/mine", auth, wrap(async (req, res) => {
  res.json(await Listing.find({ owner: req.userId }).sort({ createdAt: -1 }));
}));

// READ one (with seller + reviews)  ->  GET /api/listings/:id
router.get("/:id", optionalAuth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Listing not found" });
  const l = await Listing.findById(req.params.id).lean();
  if (!l || (l.flagged && String(l.owner) !== req.userId)) return res.status(404).json({ error: "Listing not found" });
  const seller = await User.findById(l.owner).lean();
  const reviews = await Review.find({ seller: l.owner }).sort({ createdAt: -1 }).lean();
  const rating = (await ratingsFor([l.owner]))[String(l.owner)] || NO_RATING;
  const s = { _id: seller._id, name: seller.name, rating };
  if (req.userId) { s.phone = seller.phone; s.email = seller.email; }   // contact only for logged-in users
  res.json({ ...l, seller: s, reviews });
}));

// CREATE  ->  POST /api/listings
router.post("/", auth, wrap(async (req, res) => {
  const b = cleanBody(req.body);
  if (!b.title) return res.status(400).json({ error: "Title is required" });
  if (b._bad) return res.status(400).json({ error: "Enter a valid price" });
  delete b._bad;
  const me = await User.findById(req.userId);
  const l = await Listing.create({ ...b, owner: me._id, ownerName: me.name });
  notifyAlerts(l).catch(e => console.warn("Alerts:", e.message));          // email students whose keywords match (runs in the background)
  res.status(201).json(l);
}));

// UPDATE (only the owner)  ->  PUT /api/listings/:id
router.put("/:id", auth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Listing not found" });
  const l = await Listing.findById(req.params.id);
  if (!l) return res.status(404).json({ error: "Listing not found" });
  if (String(l.owner) !== req.userId) return res.status(403).json({ error: "Not your listing" });
  const b = cleanBody(req.body);
  if (!b.title) return res.status(400).json({ error: "Title is required" });
  if (b._bad) return res.status(400).json({ error: "Enter a valid price" });
  delete b._bad;
  Object.assign(l, b);
  await l.save();
  res.json(l);
}));

// DELETE (only the owner)  ->  DELETE /api/listings/:id
router.delete("/:id", auth, wrap(async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Listing not found" });
  const l = await Listing.findById(req.params.id);
  if (!l) return res.status(404).json({ error: "Listing not found" });
  if (String(l.owner) !== req.userId) return res.status(403).json({ error: "Not your listing" });
  await Message.deleteMany({ request: { $in: await Request.find({ listing: l._id }).distinct("_id") } });
  await Promise.all([l.deleteOne(), Request.deleteMany({ listing: l._id }), Report.deleteMany({ listing: l._id }),
                     User.updateMany({}, { $pull: { wishlist: l._id } })]);
  res.json({ message: "Deleted" });
}));

// owner closes or reopens a listing  ->  PUT /api/listings/:id/status  { status: "closed" | "available" }
async function owned(req, res) {
  const l = validId(req.params.id) && await Listing.findById(req.params.id);
  if (!l) { res.status(404).json({ error: "Listing not found" }); return null; }
  if (String(l.owner) !== req.userId) { res.status(403).json({ error: "Not your listing" }); return null; }
  return l;
}
router.put("/:id/status", auth, wrap(async (req, res) => {
  const l = await owned(req, res); if (!l) return;
  if (req.body.status === "available") {
    l.status = "available";
    if (l.expiresAt && l.expiresAt < new Date()) l.expiresAt = new Date(Date.now() + EXPIRY_DAYS * 864e5);
  } else {
    l.status = l.type === "donate" ? "donated" : "sold";               // sold / donated without going through a request
    await Request.updateMany({ listing: l._id, status: { $in: ["Pending", "Accepted"] } }, { status: "Rejected" });
  }
  await l.save();
  res.json(l);
}));

// give an expiring listing another 60 days  ->  POST /api/listings/:id/renew
router.post("/:id/renew", auth, wrap(async (req, res) => {
  const l = await owned(req, res); if (!l) return;
  l.expiresAt = new Date(Date.now() + EXPIRY_DAYS * 864e5);
  await l.save();
  res.json(l);
}));

module.exports = router;
