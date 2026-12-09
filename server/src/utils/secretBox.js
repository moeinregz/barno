// رمزنگاری ساده‌ی رمزهایی که داخل دیتابیس نگه داشته می‌شوند (مثلاً رمز وب‌سرویس پاکشوما)، تا اگر نسخه‌ی پشتیبان
// یا دامپ دیتابیس جایی افتاد، رمز به‌صورت متن ساده در آن نباشد. AES-256-GCM با کلیدی که از JWT_SECRET ساخته
// می‌شود. اگر JWT_SECRET عوض شود رمزهای قبلی خوانده نمی‌شوند و باید دوباره وارد شوند.
const crypto = require("crypto");

function key() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET در .env تنظیم نشده است.");
  return crypto.createHash("sha256").update(`secret-box:${secret}`).digest();
}

function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}

function decryptSecret(text) {
  const [v, iv, tag, data] = String(text || "").split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("رمز ذخیره‌شده نامعتبر است.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

module.exports = { encryptSecret, decryptSecret };
