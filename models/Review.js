const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema({
  seller:       { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  reviewer:     { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reviewerName: String,
  rating:       { type: Number, required: true, min: 1, max: 5 },
  comment:      { type: String, default: "", maxlength: 300 }
}, { timestamps: true });

reviewSchema.index({ seller: 1, reviewer: 1 }, { unique: true });   // one review per person per seller

module.exports = mongoose.model("Review", reviewSchema);
