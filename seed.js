// Optional: fills the database with demo users + items.  Run:  npm run seed
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User"), Listing = require("./models/Listing"), Review = require("./models/Review");
const Request = require("./models/Request"), Report = require("./models/Report"), Message = require("./models/Message");

(async () => {
  await mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/campusxchange");
  await Promise.all([User, Listing, Review, Request, Report, Message].map(m => m.deleteMany({})));
  const pw = await bcrypt.hash("Demo@1234", 10);
  const [a, b] = await User.create([
    { name: "Asha", phone: "9876543210", email: "asha@college.edu", password: pw },
    { name: "Rahul", phone: "9123456780", email: "rahul@college.edu", password: pw }]);
  await User.create({ name: "Campus Admin", phone: "9000000000", email: (process.env.ADMIN_EMAILS || "").split(",")[0].trim().toLowerCase() || "admin@campusxchange.com", password: await bcrypt.hash(process.env.ADMIN_PASSWORD || "Admin@1234", 10), role: "admin" });
  await Listing.create([
    { owner: a._id, ownerName: a.name, title: "Engineering Mathematics textbook", desc: "Lightly used, no markings.", cat: "Books", cond: "Good", type: "sell", price: 250 },
    { owner: a._id, ownerName: a.name, title: "Study lamp", desc: "Works perfectly.", cat: "Furniture", cond: "Like new", type: "sell", price: 150 },
    { owner: b._id, ownerName: b.name, title: "Hero Cycle", desc: "Good condition, new tyres.", cat: "Cycles", cond: "Good", type: "sell", price: 2500 },
    { owner: b._id, ownerName: b.name, title: "Scientific calculator", desc: "Free for juniors!", cat: "Electronics", cond: "Good", type: "donate", price: 0 }]);
  await Review.create({ seller: a._id, reviewer: b._id, reviewerName: b.name, rating: 5, comment: "Smooth deal, honest seller." });
  console.log("Seeded. Login with asha@college.edu or rahul@college.edu, password Demo@1234");
  process.exit(0);
})();
