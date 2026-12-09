// تاریخ شمسی عددی «سال/ماه/روز» بدون صفر ابتدایی (مثلاً 1405/8/1) به وقت تهران؛ برای خروجی اکسل.
// ارقام انگلیسی‌اند تا با بقیه‌ی ستون‌های عددیِ اکسل هماهنگ باشند.
const FMT = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function jalaliDateText(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const parts = FMT.formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}/${get("month")}/${get("day")}`;
}

module.exports = { jalaliDateText };
