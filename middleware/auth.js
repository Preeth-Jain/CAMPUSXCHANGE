const jwt = require("jsonwebtoken");
const User = require("../models/User");
const SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

const sign = id => jwt.sign({ id }, SECRET, { expiresIn: "7d" });

// admins = users with role "admin" OR an email listed in ADMIN_EMAILS (.env, comma separated)
const envAdmins = () => (process.env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const isAdminUser = u => !!u && (u.role === "admin" || envAdmins().includes(String(u.email).toLowerCase()));

function readToken(req) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return null;
  try { return jwt.verify(h.slice(7), SECRET).id; } catch { return null; }
}

// route needs a logged-in user (suspended users are blocked even with an old token)
async function auth(req, res, next) {
  const id = readToken(req);
  if (!id) return res.status(401).json({ error: "Please login first" });
  try { if (await User.exists({ _id: id, banned: true })) return res.status(403).json({ error: "This account has been suspended" }); }
  catch (e) { return next(e); }
  req.userId = id; next();
}

// route works for everyone, but we still want to know who is asking (for hiding phone/email)
function optionalAuth(req, res, next) { req.userId = readToken(req); next(); }

// use after auth: only admins pass
async function adminOnly(req, res, next) {
  try {
    const u = await User.findById(req.userId).select("email role").lean();
    if (!isAdminUser(u)) return res.status(403).json({ error: "Admins only" });
    next();
  } catch (e) { next(e); }
}

module.exports = { sign, auth, optionalAuth, adminOnly, envAdmins, isAdminUser };
