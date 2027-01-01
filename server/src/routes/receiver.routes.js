const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { callerName, lookupByPhone, searchReceivers, setDefaultCarrier } = require("../controllers/receiver.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));

router.get("/search", searchReceivers);
router.get("/by-phone", lookupByPhone);
// POST keeps private phone numbers out of query-string request logs.
router.post("/caller-name", callerName);
router.patch("/:id/default-carrier", setDefaultCarrier);

module.exports = router;
