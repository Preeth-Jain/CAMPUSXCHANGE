const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true, maxlength: 60 },
  phone:    { type: String, required: true, match: /^\d{10}$/ },
  email:    { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },                       // bcrypt hash, never plain text
  role:     { type: String, enum: ["user", "admin"], default: "user" },
  banned:   { type: Boolean, default: false },                      // suspended by an admin
  alerts:   [{ type: String, trim: true }],                         // keywords the user wants alerts for
  wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Listing" }],
  // forgot-password: only a hash of the 6-digit code is stored, never the code itself
  resetHash:     String,
  resetExpires:  Date,
  resetAttempts: { type: Number, default: 0 },
  resetSentAt:   Date
}, { timestamps: true });                                           // adds createdAt / updatedAt

module.exports = mongoose.model("User", userSchema);
