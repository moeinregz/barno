const router = require("express").Router();
const { listUsers, createUser, updateUser, setUserActive, deleteUser, cityOptions } = require("../controllers/user.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN"));

router.get("/", listUsers);
router.get("/city-options", cityOptions);
router.post("/", createUser);
router.put("/:id", updateUser);
router.patch("/:id/active", setUserActive);
router.delete("/:id", deleteUser);

module.exports = router;
