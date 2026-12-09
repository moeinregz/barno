// جدا از کلید API هر شرکت (که فقط برای ثبت/خواندن محموله‌های همون شرکت
// استفاده می‌شه)، این یه رمز مشترک سطح‌بالاتره که فقط به عامل همگام‌سازی
// اجازه می‌ده شرکت جدید بسازه یا کلید API یه شرکت موجود رو بگیره. باید
// در .env سرور به‌عنوان SYNC_PROVISION_SECRET تنظیم بشه و دقیقاً همون
// مقدار توی foxpro-sync-agent/.env هم قرار بگیره.
function verifyProvisionSecret(req, res, next) {
  const secret = req.header("X-Provision-Secret");
  if (!process.env.SYNC_PROVISION_SECRET) {
    return res.status(500).json({ error: "SYNC_PROVISION_SECRET روی سرور تنظیم نشده است." });
  }
  if (!secret || secret !== process.env.SYNC_PROVISION_SECRET) {
    return res.status(401).json({ error: "رمز غیرمجاز." });
  }
  next();
}

module.exports = { verifyProvisionSecret };
