const mongoose = require("mongoose");

const requestSchema = new mongoose.Schema({
  listing:   { type: mongoose.Schema.Types.ObjectId, ref: "Listing", required: true },
  title:     String,                                                // copy of the listing title for easy display
  requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  owner:     { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  msg:       { type: String, default: "", maxlength: 300 },
  spot:      { type: String, default: "", maxlength: 60 },          // suggested campus meeting spot
  status:    { type: String, enum: ["Pending", "Accepted", "Rejected", "Completed"], default: "Pending" }
}, { timestamps: true });

module.exports = mongoose.model("Request", requestSchema);
