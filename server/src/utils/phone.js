// نرمال‌سازی شماره‌ی موبایل ایران برای ارسال پیامک.
// ورودی‌های رایج: ارقام فارسی/عربی، فاصله و خط‌تیره، +98 و 0098 و 98 و بدون صفر اول.
// خروجی: «09xxxxxxxxx» یا null اگر موبایل معتبر نباشد (مثلاً تلفن ثابت).
const DIGIT_MAP = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

function normalizeIranMobile(raw) {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).replace(/[۰-۹٠-٩]/g, (d) => DIGIT_MAP[d]).replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("0098")) s = s.slice(4);
  else if (s.startsWith("98")) s = s.slice(2);
  if (s.startsWith("9") && s.length === 10) s = `0${s}`;
  return /^09\d{9}$/.test(s) ? s : null;
}

module.exports = { normalizeIranMobile };
