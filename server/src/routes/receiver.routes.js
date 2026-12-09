const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { lookupByPhone, searchReceivers, setDefaultCarrier } = require("../controllers/receiver.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));

router.get("/search", searchReceivers);
router.get("/by-phone", lookupByPhone);
router.patch("/:id/default-carrier", setDefaultCarrier);

module.exports = router;
