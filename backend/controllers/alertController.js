// Anomaly alerts (US-35)
const anomaly = require("../services/anomalyService");
const chain = require("../services/blockchainService");
const scanner = require("../services/malwareScanService");

async function list(req, res, next) {
  try {
    const admin = await chain.getAdmin();
    const isAdmin = admin.toLowerCase() === req.user.address.toLowerCase();
    // Blocked malware uploads come first: they are always high severity.
    const alerts = [...scanner.alertsFor(req.user.address, isAdmin), ...(await anomaly.alertsFor(req.user.address, isAdmin))];
    res.json({ alerts, thresholds: anomaly.CFG(), scope: isAdmin ? "all" : "mine", scanner: scanner.status() });
  } catch (err) {
    next(err);
  }
}

module.exports = { list };
