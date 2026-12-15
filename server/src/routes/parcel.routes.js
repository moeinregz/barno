const router = require("express").Router();
const {
  addParcel, getParcel, updateParcel, updateWarehouseInfo, deleteParcel, updateParcelStatus, getParcelReceipt, getParcelLabel, autoFillWarehouses, listParcels, sendParcelToPakshoma,
} = require("../controllers/parcel.controller");
const { readSingleUpload, saveCarrierReceipt } = require("../controllers/upload.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"));

// Read access: shared (COMPANY scoped to its own parcels in the controller).
router.get("/", (req, res) => listParcels(req, res));
router.get("/warehouse-exit/:status(pending|registered)", requireRole("ADMIN", "EMPLOYEE"), (req, res) => {
  res.set("Cache-Control", "private, no-store");
  return listParcels(req, res, req.params.status);
});
router.get("/:id", getParcel);
router.get("/:id/label", getParcelLabel);
// رسید مالی است؛ کارمند اجازه‌ی مشاهده/چاپ آن را ندارد.
router.get("/:id/receipt", requireRole("ADMIN", "COMPANY"), getParcelReceipt);

// Write access: only ADMIN can add, edit, delete, or change a parcel's stage.
router.post("/invoices/:invoiceId/parcels", requireRole("ADMIN"), addParcel);
// پر کردن خودکار «انبار تخلیه بار» برای مرسوله‌های خالی (رسید خروج از انبار)
router.post("/auto-hub", requireRole("ADMIN", "EMPLOYEE"), autoFillWarehouses);
// اطلاعات انبار: کارمند هم می‌تواند وارد کند
router.post("/:id/carrier-receipt", requireRole("ADMIN", "EMPLOYEE"), readSingleUpload, saveCarrierReceipt);
router.put("/:id/warehouse-info", requireRole("ADMIN", "EMPLOYEE"), updateWarehouseInfo);
router.put("/:id", requireRole("ADMIN"), updateParcel);
router.delete("/:id", requireRole("ADMIN"), deleteParcel);
router.patch("/:id/status", requireRole("ADMIN"), updateParcelStatus);
// ارسال/ارسال مجدد پلاک ماشین به وب‌سرویس پاکشوما
router.post("/:id/pakshoma-send", requireRole("ADMIN"), sendParcelToPakshoma);

module.exports = router;
