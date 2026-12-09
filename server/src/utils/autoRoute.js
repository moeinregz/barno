// کنترل مسیریاب خودکار برای فاکتورهایی که از VisualFox/FoxPro می‌آیند.
//
// مسیریاب (نزدیک‌ترین انبار به آدرس گیرنده، با geocode) فقط برای مرسوله‌های
// فاکس‌پرو که «تاریخ ثبت فاکتورشان» از تاریخ شروع (پیش‌فرض ۱۲ مهر ۱۴۰۵ =
// 2026-10-04) به بعد است اجرا می‌شود؛ فاکتورهای قدیمی‌تر مسیریاب نمی‌خورند و
// انبار تخلیه‌شان خالی می‌ماند. ادمین از صفحه‌ی «انبارها» هم می‌تواند کلاً
// خاموشش کند و هم تاریخ شروع را عوض کند. فاکتورهایی که دستی در پنل ثبت
// می‌شوند همیشه مسیریاب می‌خورند (این کنترل فقط برای فاکس‌پرو است).
const prisma = require("../config/prisma");

const DEFAULT_FROM = "2026-10-04"; // ۱۲ مهر ۱۴۰۵

let cache = null;
let cacheAt = 0;

async function getAutoRouteGate() {
  if (cache && Date.now() - cacheAt < 5000) return cache;
  let s = await prisma.appSettings.findUnique({ where: { id: 1 } });
  if (!s) s = await prisma.appSettings.create({ data: { id: 1 } });
  if (!s.foxproAutoRouteFrom) {
    s = await prisma.appSettings.update({ where: { id: 1 }, data: { foxproAutoRouteFrom: DEFAULT_FROM } });
  }
  cache = { enabled: s.foxproAutoRouteEnabled !== false, from: s.foxproAutoRouteFrom };
  cacheAt = Date.now();
  return cache;
}

function invalidateAutoRouteGate() {
  cache = null;
}

// تاریخ ثبت فاکتور فاکس‌پرو به‌صورت «تاریخ روز» (00:00 UTC) ذخیره می‌شود، پس
// مقایسه‌ی رشته‌ی YYYY-MM-DD دقیق و بدون مشکل منطقه‌ی زمانی است.
async function shouldAutoRouteFoxpro(registeredAt) {
  const gate = await getAutoRouteGate();
  if (!gate.enabled) return false;
  if (!registeredAt) return false; // تاریخ نامعلوم = فاکتور جدید فرض نمی‌شود
  const day = new Date(registeredAt).toISOString().slice(0, 10);
  return day >= gate.from;
}

module.exports = { getAutoRouteGate, invalidateAutoRouteGate, shouldAutoRouteFoxpro, DEFAULT_FROM };
