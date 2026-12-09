const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/staffOverview.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));
router.get("/warehouse-stock", c.warehouseStock);
router.get("/staff-summary", c.staffSummary);

module.exports = router;
