const router = require("express").Router();
const { listUsers, createUser, setUserActive } = require("../controllers/user.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN"));

router.get("/", listUsers);
router.post("/", createUser);
router.patch("/:id/active", setUserActive);

module.exports = router;
