const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { listHubs, lookupHub, upsertHub, deleteHub } = require("../controllers/hub.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));

router.get("/", listHubs);
router.get("/lookup", lookupHub);
router.post("/", requireRole("ADMIN"), upsertHub);
router.delete("/:id", requireRole("ADMIN"), deleteHub);

module.exports = router;
