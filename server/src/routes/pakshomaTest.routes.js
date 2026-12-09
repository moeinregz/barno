const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { fetchBatch, getSchedule, saveSchedule, fetchLoad, registerLoad, getDefaults, runTest, getMyIp, runDeliveryTest, getDeliverySettings, saveDeliverySettings } = require("../controllers/pakshomaTest.controller");

// ابزار تست وب‌سرویس پاکشوما - فقط ادمین
router.use(verifyToken, requireRole("ADMIN"));
router.get("/defaults", getDefaults);
router.get("/my-ip", getMyIp);
router.post("/", runTest);
router.post("/fetch-load", fetchLoad);
router.post("/fetch-batch", fetchBatch);
router.get("/load-schedule", getSchedule);
router.put("/load-schedule", saveSchedule);
router.post("/register-load", registerLoad);
router.post("/delivery-code", runDeliveryTest);
router.get("/delivery-settings", getDeliverySettings);
router.put("/delivery-settings", saveDeliverySettings);

module.exports = router;
