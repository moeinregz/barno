const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/staffOverview.controller");

const multer = require("multer");
const { previewWarehouseSpreadsheet } = require("../controllers/warehouseSpreadsheet.controller");
const workbook = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 + 1 } }).single("file");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE"));
router.post(["/warehouse-stock/spreadsheet", "/warehouse-stock/:id/spreadsheet"], (req, res, next) => {
  workbook(req, res, (error) => {
    if (error) return res.status(400).json({ error: "بارگذاری اکسل انجام نشد. سقف حجم فایل ۵ مگابایت است." });
    return previewWarehouseSpreadsheet(req, res, next);
  });
});
router.get("/warehouse-stock", c.warehouseStock);
router.get("/staff-summary", c.staffSummary);

module.exports = router;
