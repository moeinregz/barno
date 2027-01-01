const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const reminders = require("../controllers/parcelReminders.controller");
const c = require("../controllers/crm.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));
router.get("/ambassadors", c.ambassadors);
router.get("/parcels", c.list);
router.get("/parcels/:id", c.detail);
router.get("/parcels/:id/reminder", reminders.get);
router.put("/parcels/:id/reminder", reminders.save);
router.delete("/parcels/:id/reminder", reminders.remove);
router.post("/parcels/:id/delivery-otp",c.sendDeliveryOtp);
router.put("/parcels/:id/flags", c.setFlags);
router.put("/parcels/:id/info", c.setInfo);
router.put("/parcels/:id/arrival-notes", c.saveArrivalNotes);
router.put("/parcels/:id/arrival-expense", c.setArrivalExpense);
router.put("/parcels/:id/receiver-payment-consent", c.setReceiverPaymentConsent);
router.post("/parcels/:id/resend-sms", c.resendSms);

module.exports = router;
