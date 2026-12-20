const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/parcelCalls.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE")); // فقط کارکنان؛ شرکت‌های همکار به این اطلاعات دسترسی ندارند
router.get("/receiver-fund", requireRole("ADMIN"), c.receiverFund);
router.get("/:parcelId", c.get);
router.post("/:parcelId/calls", c.addCall);
router.delete("/calls/:id", c.removeCall);
router.post("/:parcelId/issues", c.addIssue);
router.delete("/issues/:id", c.removeIssue);
router.put("/:parcelId/type", c.saveType);
router.put("/:parcelId/info", c.saveInfo);

module.exports = router;
