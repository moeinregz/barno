const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { upload, handleUpload } = require("../controllers/upload.controller");

router.post("/", verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"), upload.single("file"), handleUpload);

// Multer errors (e.g. wrong file type / too large) land here instead of the generic 500 handler.
router.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "حجم فایل نباید بیشتر از ۵ مگابایت باشد." });
  }
  res.status(400).json({ error: err.message || "خطا در بارگذاری فایل." });
});

module.exports = router;
