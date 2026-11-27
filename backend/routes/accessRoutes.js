// Access routes
const router = require("express").Router();
const access = require("../controllers/accessController");
const { requireAuth } = require("../middleware/authMiddleware");

router.use(requireAuth);
router.get("/audit", access.audit);
router.get("/audit/export", access.exportAudit); // ?format=csv|json (US-33)
router.get("/tx/:hash", access.transaction); // transaction details (US-34)
router.get("/user/:address", access.userAttributes);
router.get("/:id/check", access.check);

module.exports = router;
