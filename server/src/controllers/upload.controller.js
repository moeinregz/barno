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
  limits: { fileSize: MAX_UPLOAD_BYTES }, // 5MB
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

module.exports = { upload, handleUpload, uploadDir, MAX_UPLOAD_BYTES };
