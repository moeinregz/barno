const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/deliveryCode.controller");

// کد تحویل فقط برای ادمین/کارمند است؛ تایید کد را وب‌سرویس پاکشوما خودکار انجام می‌دهد.
router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));

router.get("/", c.list);
router.get("/lookup", c.lookup);
router.post("/submit", c.submit);
router.post("/resend-pending", c.resendPending);
router.post("/:parcelId/resend", c.resend);
router.post("/:parcelId/reopen", requireRole("ADMIN"), c.reopen);

module.exports = router;
