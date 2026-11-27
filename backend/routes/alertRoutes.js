// Anomaly alert routes (US-35)
const router = require("express").Router();
const alerts = require("../controllers/alertController");
const { requireAuth } = require("../middleware/authMiddleware");

router.use(requireAuth);
router.get("/", alerts.list);

module.exports = router;
