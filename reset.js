// Wipes the WHOLE database and leaves only one admin account.   Run:  npm run reset -- --yes
require("dotenv").config();
const mongoose = require("mongoose"), bcrypt = require("bcryptjs");
const User = require("./models/User"), Listing = require("./models/Listing"), Review = require("./models/Review");
const Request = require("./models/Request"), Report = require("./models/Report"), Message = require("./models/Message");

(async () => {
  if (!process.argv.includes("--yes")) { console.log("This deletes ALL users, listings, requests, reviews and reports.\nRun again with:  npm run reset -- --yes"); process.exit(1); }
  const email = (process.env.ADMIN_EMAILS || "").split(",")[0].trim().toLowerCase() || "admin@campusxchange.com";
  const password = process.env.ADMIN_PASSWORD || "Admin@1234";
  await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/campusxchange");
  await Promise.all([User, Listing, Review, Request, Report, Message].map(m => m.deleteMany({})));
  await User.create({ name: "Campus Admin", phone: "9000000000", email, password: await bcrypt.hash(password, 10), role: "admin" });
  console.log(`Database cleared.\nAdmin login:  ${email}  /  ${password}${process.env.ADMIN_PASSWORD ? "" : "   (default password: set ADMIN_PASSWORD in .env and re-run)"}`);
  process.exit(0);
})();
