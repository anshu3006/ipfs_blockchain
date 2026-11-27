// Anomaly alerts (US-35)
const anomaly = require("../services/anomalyService");
const chain = require("../services/blockchainService");

async function list(req, res, next) {
  try {
    const admin = await chain.getAdmin();
    const isAdmin = admin.toLowerCase() === req.user.address.toLowerCase();
    res.json({ alerts: await anomaly.alertsFor(req.user.address, isAdmin), thresholds: anomaly.CFG(), scope: isAdmin ? "all" : "mine" });
  } catch (err) {
    next(err);
  }
}

module.exports = { list };
