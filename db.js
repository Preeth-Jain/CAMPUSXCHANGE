const mongoose = require("mongoose");

// Cache the connection so serverless (Vercel) invocations reuse it instead of reconnecting every request.
let cached = global.__mongoose;
if (!cached) cached = global.__mongoose = { conn: null, promise: null };

module.exports = async () => {
  if (cached.conn) return cached.conn;
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/campusxchange", { bufferCommands: false })
      .then(m => m);
  }
  try { cached.conn = await cached.promise; } catch (e) { cached.promise = null; throw e; }
  return cached.conn;
};
