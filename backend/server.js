// Express server
require("dotenv").config({ path: require("path").join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const fileRoutes = require("./routes/fileRoutes");
const accessRoutes = require("./routes/accessRoutes");
const requestRoutes = require("./routes/requestRoutes");
const alertRoutes = require("./routes/alertRoutes");
const keyManager = require("./utils/keyManager");
const ipfsService = require("./services/ipfsService");
const blockchainService = require("./services/blockchainService");
const malwareScan = require("./services/malwareScanService");

if (!process.env.JWT_SECRET || !process.env.MASTER_KEY) {
  console.error("JWT_SECRET / MASTER_KEY missing. Run `npm run setup` in backend/ first.");
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

// FRONTEND_ORIGIN may list several origins separated by commas (e.g. localhost + your Vercel URL)
const origins = (process.env.FRONTEND_ORIGIN || "*").split(",").map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
app.use(
  cors({
    origin: origins.includes("*") ? "*" : origins,
    exposedHeaders: ["Content-Disposition", "X-Content-Hash-Verified"],
  })
);
app.use(express.json());

app.get("/", (req, res) => res.json({ name: "Secure IPFS Storage API", health: "/api/health" }));

app.get("/api/health", async (req, res) => {
  res.json({
    status: "ok",
    ipfs: await ipfsService.status(),
    blockchain: await blockchainService.status(),
    keyStore: keyManager.storeName(),
    malwareScan: malwareScan.status(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/access", accessRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/alerts", alertRoutes);

app.use((req, res) => res.status(404).json({ error: "Not found" }));

// Central error handler: controllers throw errors with an optional `status`.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.code === "LIMIT_FILE_SIZE" ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
