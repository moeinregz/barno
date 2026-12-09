const router = require("express").Router();
const {
  login, me, requestPasswordReset, verifyPasswordResetCode, resetPassword,
} = require("../controllers/auth.controller");
const { verifyToken } = require("../middleware/auth");

router.post("/login", login);
router.get("/me", verifyToken, me);

// «رمز عبور را فراموش کرده‌ام» - سه مرحله، بدون نیاز به لاگین.
router.post("/forgot-password/request", requestPasswordReset);
router.post("/forgot-password/verify", verifyPasswordResetCode);
router.post("/forgot-password/reset", resetPassword);

module.exports = router;
