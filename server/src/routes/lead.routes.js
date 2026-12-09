const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { createLead, listLeads, updateLead } = require("../controllers/lead.controller");

// عمومی - فرم «درخواست همکاری» صفحه‌ی اصلی سایت (بدون نیاز به ورود).
router.post("/", createLead);

// فقط ادمین - مشاهده و مدیریت درخواست‌ها.
router.get("/", verifyToken, requireRole("ADMIN"), listLeads);
router.patch("/:id", verifyToken, requireRole("ADMIN"), updateLead);

module.exports = router;
