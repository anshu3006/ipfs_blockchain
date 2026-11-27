// Approval workflow routes (US-19)
const router = require("express").Router();
const requests = require("../controllers/requestController");
const { requireAuth } = require("../middleware/authMiddleware");

router.use(requireAuth);
router.get("/incoming", requests.incoming); // requests on my files / files delegated to me
router.get("/mine", requests.mine); // requests I made

module.exports = router;
