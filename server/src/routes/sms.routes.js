const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const {
  listTemplates,
  upsertTemplate,
  deleteTemplate,
  getSuffixSettings,
  setGlobalSuffix,
  setCompanySuffixEnabled,
  getMasterSettings,
  setMasterSettings,
  sendTestSms,
  sendTestConfirmSms,
} = require("../controllers/sms.controller");

// پنل SMS فقط برای ادمین است.
router.use(verifyToken, requireRole("ADMIN"));

router.get("/templates", listTemplates);
router.put("/templates", upsertTemplate);
router.delete("/templates/:id", deleteTemplate);

router.post("/test", sendTestSms);
router.post("/test-confirm", sendTestConfirmSms);
router.get("/master", getMasterSettings);
router.put("/master", setMasterSettings);

router.get("/suffix-settings", getSuffixSettings);
router.put("/suffix-settings", setGlobalSuffix);
router.patch("/companies/:id/suffix", setCompanySuffixEnabled);

module.exports = router;
