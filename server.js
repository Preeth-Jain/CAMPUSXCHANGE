
require("dotenv").config();
const app = require("./app");
const connectDB = require("./db");

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    console.log("MongoDB connected");

    app.listen(PORT, () => {
      console.log(`CampusXchange running at http://localhost:${PORT}`);
      console.log(
        "Admin emails: " +
        (process.env.ADMIN_EMAILS || "NONE SET (add ADMIN_EMAILS to .env and restart)")
      );

      console.log(
        process.env.GROQ_API_KEY
          ? "Groq AI: key found (check http://localhost:" + PORT + "/api/ai/status)"
          : "Groq AI: no key in .env, built-in replies are used"
      );
    });
  })
  .catch((err) => {
    console.error("Could not connect to MongoDB:", err.message);
    process.exit(1);
  });
