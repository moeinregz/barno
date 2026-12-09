const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/arrivals.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));
router.get("/", c.list);
router.post("/mark", c.bulkMark);

module.exports = router;
