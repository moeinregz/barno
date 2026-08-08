const router = require("express").Router();
const {
  listShipments,
  getShipment,
  createShipment,
  updateShipmentStatus,
  exportShipmentsExcel,
} = require("../controllers/shipment.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));

router.get("/", listShipments);
router.get("/export", exportShipmentsExcel);
router.get("/:id", getShipment);
router.post("/", createShipment);
router.patch("/:id/status", updateShipmentStatus);

module.exports = router;
