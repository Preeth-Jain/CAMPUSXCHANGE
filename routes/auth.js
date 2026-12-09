const router = require("express").Router();
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { sign, envAdmins, isAdminUser } = require("../middleware/auth");
const crypto = require("crypto");
const { wrap, rateLimit } = require("../utils");
const { sendMail } = require("../mailer");

const strong = p => p.length >= 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

// CREATE a user  ->  POST /api/auth/register
router.post("/register", wrap(async (req, res) => {
  const { name, phone, email, password } = req.body;
  if (!name || !phone || !email || !password) return res.status(400).json({ error: "All fields are required" });
  if (!/^\d{10}$/.test(phone)) return res.status(400).json({ error: "Phone must be exactly 10 digits" });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email" });
  if (!strong(password)) return res.status(400).json({ error: "Password does not meet all rules" });
  if (envAdmins().includes(String(email).trim().toLowerCase())) return res.status(403).json({ error: "This email is reserved for the admin account" });
  if (await User.findOne({ email: email.toLowerCase() })) return res.status(409).json({ error: "Email already registered" });

  const hash = await bcrypt.hash(password, 10);
  await User.create({ name, phone, email, password: hash });
  res.status(201).json({ message: "Registered" });
}));

// READ + verify  ->  POST /api/auth/login
router.post("/login", wrap(async (req, res) => {
  const { email, password } = req.body;
  const user = email && (await User.findOne({ email: String(email).toLowerCase() }));
  if (!user || !(await bcrypt.compare(String(password || ""), user.password)))
    return res.status(401).json({ error: "Wrong email or password" });
  if (user.banned) return res.status(403).json({ error: "This account has been suspended" });
  res.json({ token: sign(user._id), name: user.name, admin: isAdminUser(user) });
}));

// ---------- FORGOT PASSWORD ----------
// Step 1: POST /api/auth/forgot {email}  -> makes a 6-digit code (valid 10 minutes) and emails it
// Step 2: POST /api/auth/reset  {email, code, password} -> checks the code and saves the new password
const CODE_MINUTES = 10, MAX_TRIES = 5;
const sha = text => crypto.createHash("sha256").update(String(text)).digest("hex");
const limiter = rateLimit(10);

router.post("/forgot", limiter, wrap(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email" });
  // always the same answer, so nobody can find out which emails have an account
  const answer = { message: "If this email is registered, a 6-digit code has been sent. It is valid for 10 minutes." };
  const user = await User.findOne({ email });
  if (!user) return res.json(answer);
  if (user.resetSentAt && Date.now() - user.resetSentAt.getTime() < 60 * 1000) return res.json(answer);   // 1 code per minute

  const code = String(crypto.randomInt(100000, 1000000));
  await User.updateOne({ _id: user._id }, { $set: {
    resetHash: sha(code + user._id), resetExpires: new Date(Date.now() + CODE_MINUTES * 60 * 1000), resetAttempts: 0, resetSentAt: new Date() } });

  const sent = await sendMail({ to: user.email, subject: "Your CampusXchange password reset code",
    text: `Hi ${user.name},\n\nYour password reset code is ${code}.\nIt is valid for ${CODE_MINUTES} minutes.\n\nIf you did not ask for this, you can ignore this email.\n` });
  if (!sent) console.log(`\n[DEMO MODE] Password reset code for ${user.email}:  ${code}\n`);   // no email set up: code appears only in this terminal
  res.json(answer);
}));

router.post("/reset", limiter, wrap(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const code = String(req.body.code || "").trim(), password = String(req.body.password || "");
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the 6-digit code" });
  if (!strong(password)) return res.status(400).json({ error: "Password does not meet all rules" });

  const bad = { error: "Invalid or expired code" };
  const user = await User.findOne({ email });
  if (!user || !user.resetHash || !user.resetExpires || user.resetExpires < new Date() || user.resetAttempts >= MAX_TRIES) return res.status(400).json(bad);

  const a = Buffer.from(sha(code + user._id)), b = Buffer.from(user.resetHash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {              // wrong code: count the try (5 tries, then the code is dead)
    await User.updateOne({ _id: user._id }, { $inc: { resetAttempts: 1 } });
    return res.status(400).json(bad);
  }
  await User.updateOne({ _id: user._id }, { $set: { password: await bcrypt.hash(password, 10), resetAttempts: 0 },
                                            $unset: { resetHash: 1, resetExpires: 1, resetSentAt: 1 } });
  res.json({ message: "Password changed. Please login." });
}));

module.exports = router;
