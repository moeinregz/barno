// نرمال‌سازی مرجع‌ها (شماره حواله / کد رهگیری / شماره رسید) و کد تحویل:
// ارقام فارسی و عربی به انگلیسی، حذف فاصله‌ی اضافی و (برای کد) حروف بزرگ.
const DIGITS = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};
const toEnglishDigits = (v) => String(v ?? "").replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d]);

// مرجع (شماره حواله/کد رهگیری/...): فقط ارقام و فاصله‌ها اصلاح می‌شود.
function normalizeRef(v) {
  return toEnglishDigits(v).trim();
}

// کد تحویل: بدون هیچ فاصله و با حروف بزرگ - تا «ab 12» و «AB12» یکی حساب شوند.
function normalizeCode(v) {
  return toEnglishDigits(v).replace(/\s+/g, "").toUpperCase();
}

module.exports = { normalizeRef, normalizeCode, toEnglishDigits };
