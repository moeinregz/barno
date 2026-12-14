const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/crm.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));
router.get("/parcels", c.list);
router.get("/parcels/:id", c.detail);
router.put("/parcels/:id/flags", c.setFlags);
router.put("/parcels/:id/info", c.setInfo);
router.put("/parcels/:id/arrival-expense", c.setArrivalExpense);
router.post("/parcels/:id/resend-sms", c.resendSms);

module.exports = router;
