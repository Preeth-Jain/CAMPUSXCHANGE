const mongoose = require("mongoose");
// one chat message between the buyer and the owner of a request
const messageSchema = new mongoose.Schema({
  request: { type: mongoose.Schema.Types.ObjectId, ref: "Request", required: true, index: true },
  from:    { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  to:      { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  text:    { type: String, required: true, maxlength: 500 },
  read:    { type: Boolean, default: false }
}, { timestamps: true });
module.exports = mongoose.model("Message", messageSchema);
