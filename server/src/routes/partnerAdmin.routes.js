const router = require("express").Router();
const {
  listPartners,
  createPartner,
  regenerateApiKey,
  setPartnerActive,
} = require("../controllers/partnerAdmin.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN"));

router.get("/", listPartners);
router.post("/", createPartner);
router.post("/:id/regenerate-key", regenerateApiKey);
router.patch("/:id/active", setPartnerActive);

module.exports = router;
