const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/reports.controller");

// گزارشات (امور مشتریان، صورت‌حساب مشتریان، گزارش ویژه) - فقط ادمین
router.use(verifyToken, requireRole("ADMIN"));
router.get("/customer-affairs", c.customerAffairs);
router.get("/statement", c.statement);
router.get("/statement-totals", c.statementTotals);
router.get("/special", c.special);

module.exports = router;
