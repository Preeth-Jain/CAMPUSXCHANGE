const mongoose = require("mongoose");

const listingSchema = new mongoose.Schema({
  owner:     { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  ownerName: { type: String, required: true },
  title:     { type: String, required: true, trim: true, maxlength: 100 },
  desc:      { type: String, default: "", maxlength: 1000 },
  cat:       { type: String, default: "Other" },
  cond:      { type: String, default: "Good" },
  type:      { type: String, enum: ["sell", "donate"], default: "sell" },
  price:     { type: Number, default: 0, min: 0 },
  emoji:     String,
  status:    { type: String, enum: ["available", "sold", "donated"], default: "available" },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 60 * 864e5), index: true },   // auto-expires after 60 days unless renewed
  flagged:   { type: Boolean, default: false }                      // hidden after enough fake-listing reports
}, { timestamps: true });

module.exports = mongoose.model("Listing", listingSchema);
