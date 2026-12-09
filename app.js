const path = require("path");
const express = require("express");
const cors = require("cors");
const app = express();
app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/auth", require("./routes/auth"));
app.use("/api/listings", require("./routes/listings"));
app.use("/api/admin", require("./routes/admin"));      // admin console API (admins only)
app.use("/api/messages", require("./routes/messages")); // buyer <-> owner chat
app.use("/api", require("./routes/social"));
app.use("/api", require("./routes/misc"));
app.use("/", require("./routes/pages"));
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: "Server error" }); });
module.exports = app;
