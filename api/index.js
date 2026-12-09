// Vercel serverless entry: wraps the Express app and makes sure MongoDB is connected.
require("dotenv").config();
const app = require("../app");
const connectDB = require("../db");

module.exports = async (req, res) => {
  try {
    await connectDB();
  } catch (err) {
    console.error("MongoDB connection failed:", err.message);
    return res.status(500).json({ error: "Database connection failed" });
  }
  return app(req, res);
};
