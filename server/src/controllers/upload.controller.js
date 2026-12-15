const path = require("path");
const fs = require("fs");
const multer = require("multer");

const uploadDir = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, "..", "..", "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const extensions = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "application/pdf": ".pdf",
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = extensions[file.mimetype];
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, unique);
  },
});

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // حداکثر حجم هر فایل: ۵ مگابایت

const allowedTypes = Object.keys(extensions);

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES + 1 }, // Multer rejects a file when it reaches this limit.
  fileFilter: (req, file, cb) => {
    if (!allowedTypes.includes(file.mimetype)) {
      return cb(new Error("فقط فایل تصویر (jpg/png/webp/gif) یا PDF مجاز است."));
    }
    cb(null, true);
  },
});

function handleUpload(req, res) {
  if (!req.file) return res.status(400).json({ error: "فایلی ارسال نشده است." });
  res.status(201).json({ url: `/uploads/${req.file.filename}` });
}

async function saveCarrierReceipt(req, res, next) {
  if (!req.file) return res.status(400).json({ error: "فایلی ارسال نشده است." });
  const carrierReceiptUrl = `/uploads/${req.file.filename}`;
  try {
    const id = Number(req.params.id);
    const where = req.user.role === "EMPLOYEE" ? { id, invoice: { approvalStatus: "APPROVED" } } : { id };
    if (Number.isSafeInteger(id) && id > 0 && id <= 2147483647) {
      const updated = await require("../config/prisma").parcel.updateMany({ where, data: { carrierReceiptUrl } });
      if (updated.count) return res.status(201).json({ url: carrierReceiptUrl });
    }
    await fs.promises.unlink(req.file.path).catch(() => {});
    return res.status(404).json({ error: "گیرنده پیدا نشد." });
  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => {});
    next(error);
  }
}

function handleUploadError(err, res) {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "حجم فایل نباید بیشتر از ۵ مگابایت باشد." });
  }
  return res.status(400).json({ error: err.message || "خطا در بارگذاری فایل." });
}

function readSingleUpload(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (error) return handleUploadError(error, res);
    next();
  });
}

module.exports = { upload, handleUpload, readSingleUpload, saveCarrierReceipt, uploadDir, MAX_UPLOAD_BYTES };
