const router = require("express").Router();
const {
  listPartners,
  createPartner,
  updatePartner,
  applyHavaleToCompany,
  regenerateApiKey,
  setPartnerActive,
  deletePartner,
} = require("../controllers/partnerAdmin.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN"));

router.get("/", listPartners);
router.post("/", createPartner);
router.patch("/:id", updatePartner);
router.post("/:id/apply-havale", applyHavaleToCompany);
router.post("/:id/regenerate-key", regenerateApiKey);
router.patch("/:id/active", setPartnerActive);
router.delete("/:id", deletePartner);

module.exports = router;
