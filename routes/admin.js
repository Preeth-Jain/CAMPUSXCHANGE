// Admin console API: every route needs a logged-in admin.  Mounted at /api/admin
const router = require("express").Router();
const User = require("../models/User"), Listing = require("../models/Listing"), Request = require("../models/Request");
const Review = require("../models/Review"), Report = require("../models/Report"), Message = require("../models/Message");
const { auth, adminOnly, envAdmins, isAdminUser } = require("../middleware/auth");
const { wrap, validId } = require("../utils");
router.use(auth, adminOnly);
const REPORTS_TO_HIDE = 3;
const bad = (res, code, error) => res.status(code).json({ error });

// remove anything that points to a deleted user / listing, so no orphans are left behind
async function tidy() {
  const [live, users] = await Promise.all([Listing.distinct("_id"), User.distinct("_id")]);
  await Promise.all([
    Request.deleteMany({ $or: [{ listing: { $nin: live } }, { requester: { $nin: users } }, { owner: { $nin: users } }] }),
    Report.deleteMany({ $or: [{ listing: { $nin: live } }, { reporter: { $nin: users } }] }),
    Review.deleteMany({ $or: [{ seller: { $nin: users } }, { reviewer: { $nin: users } }] }),
    User.updateMany({}, { $pull: { wishlist: { $nin: live } } })]);
  await Message.deleteMany({ request: { $nin: await Request.distinct("_id") } });
}
const adminIds = async () => (await User.find().select("email role").lean()).filter(isAdminUser).map(u => u._id);

router.get("/stats", wrap(async (req, res) => {
  const week = new Date(Date.now() - 7 * 864e5);
  const [users, newUsers, listings, available, sold, donated, flagged, requests, pending, reviews, reports, cats] = await Promise.all([
    User.countDocuments(), User.countDocuments({ createdAt: { $gte: week } }), Listing.countDocuments(),
    Listing.countDocuments({ status: "available" }), Listing.countDocuments({ status: "sold" }), Listing.countDocuments({ status: "donated" }),
    Listing.countDocuments({ flagged: true }), Request.countDocuments(), Request.countDocuments({ status: "Pending" }),
    Review.countDocuments(), Report.countDocuments(), Listing.aggregate([{ $group: { _id: "$cat", n: { $sum: 1 } } }])]);
  const byCat = {}; cats.forEach(c => (byCat[c._id] = c.n));
  res.json({ users, newUsers, listings, available, sold, donated, flagged, requests, pending, reviews, reports, byCat });
}));

// ---------- users ----------
router.get("/users", wrap(async (req, res) => {
  const [users, counts] = await Promise.all([User.find().sort({ createdAt: -1 }).select("name email phone role banned createdAt").lean(),
    Listing.aggregate([{ $group: { _id: "$owner", n: { $sum: 1 } } }])]);
  const n = {}; counts.forEach(c => (n[String(c._id)] = c.n));
  res.json(users.map(u => ({ ...u, listings: n[String(u._id)] || 0, admin: isAdminUser(u), fixed: envAdmins().includes(u.email) })));
}));

router.put("/users/:id", wrap(async (req, res) => {          // { role: "admin"|"user" } and/or { banned: true|false }
  if (!validId(req.params.id)) return bad(res, 404, "User not found");
  if (req.params.id === req.userId) return bad(res, 400, "You cannot change your own account here");
  const u = await User.findById(req.params.id);
  if (!u) return bad(res, 404, "User not found");
  if (envAdmins().includes(u.email)) return bad(res, 400, "This admin is set in .env (ADMIN_EMAILS)");
  if (["admin", "user"].includes(req.body.role)) u.role = req.body.role;
  if (typeof req.body.banned === "boolean" && u.role !== "admin") u.banned = req.body.banned;
  if (u.role === "admin") u.banned = false;
  await u.save();
  res.json({ message: "Updated" });
}));

router.delete("/users/:id", wrap(async (req, res) => {
  if (!validId(req.params.id)) return bad(res, 404, "User not found");
  if (req.params.id === req.userId) return bad(res, 400, "You cannot delete your own account");
  const u = await User.findById(req.params.id);
  if (!u) return bad(res, 404, "User not found");
  if (isAdminUser(u)) return bad(res, 400, "Remove admin rights first");
  await Promise.all([Listing.deleteMany({ owner: u._id }), u.deleteOne()]);
  await tidy();
  res.json({ message: "Deleted" });
}));

// ---------- listings (including hidden ones) ----------
router.get("/listings", wrap(async (req, res) => res.json(await Listing.find().sort({ createdAt: -1 }).lean())));

router.put("/listings/:id", wrap(async (req, res) => {       // { flagged: true|false } = hide / show
  if (!validId(req.params.id) || !(await Listing.findByIdAndUpdate(req.params.id, { flagged: !!req.body.flagged }))) return bad(res, 404, "Listing not found");
  res.json({ message: "Updated" });
}));

router.delete("/listings/:id", wrap(async (req, res) => {
  if (!validId(req.params.id) || !(await Listing.findByIdAndDelete(req.params.id))) return bad(res, 404, "Listing not found");
  await tidy();
  res.json({ message: "Deleted" });
}));

// ---------- reports ----------
router.get("/reports", wrap(async (req, res) => {
  const r = await Report.find().sort({ createdAt: -1 }).populate("listing", "title flagged").populate("reporter", "name").lean();
  res.json(r.filter(x => x.listing));
}));

router.delete("/reports/:id", wrap(async (req, res) => {      // dismiss; un-hide the listing if it is below the report limit again
  if (!validId(req.params.id)) return bad(res, 404, "Report not found");
  const r = await Report.findByIdAndDelete(req.params.id);
  if (!r) return bad(res, 404, "Report not found");
  if ((await Report.countDocuments({ listing: r.listing })) < REPORTS_TO_HIDE) await Listing.updateOne({ _id: r.listing }, { flagged: false });
  res.json({ message: "Dismissed" });
}));

// ---------- clear data (admin accounts are never deleted) ----------
router.post("/clear", wrap(async (req, res) => {              // { target, confirm: "DELETE" }
  const { target, confirm } = req.body;
  if (confirm !== "DELETE") return bad(res, 400, "Type DELETE to confirm");
  const keep = await adminIds();
  const wipeUsers = () => Promise.all([User.deleteMany({ _id: { $nin: keep } }), Listing.deleteMany({ owner: { $nin: keep } })]);
  const actions = {
    reports:  () => Promise.all([Report.deleteMany({}), Listing.updateMany({ flagged: true }, { flagged: false })]),
    reviews:  () => Review.deleteMany({}),
    requests: () => Request.deleteMany({}),
    listings: () => Listing.deleteMany({}),
    users:    wipeUsers,
    everything: async () => { await wipeUsers(); await Promise.all([Listing.deleteMany({}), Request.deleteMany({}), Review.deleteMany({}), Report.deleteMany({})]); }
  };
  if (!actions[target]) return bad(res, 400, "Unknown target");
  await actions[target]();
  await tidy();
  res.json({ message: "Cleared " + target });
}));

module.exports = router;
