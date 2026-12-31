import { isoToJalali } from "./utils/jalali";
// Keep this in sync with server/src/utils/stages.js if you rename stages.
// ۴ مرحله - برچسب‌ها دقیقاً طبق متنی که کاربر خواسته:
export const STAGES = [
  { stage: 1, label: "ثبت فاکتور" },
  { stage: 2, label: "ارسال شده" },
  { stage: 3, label: "رسید به مقصد" },
  { stage: 4, label: "تحویل گیرنده" },
];

// «بار برگشتی»: ۵ مرحله (مرحله‌ی ۲ آن با خودِ فلگ برگشتی فعال می‌شود). با server/src/utils/stages.js یکی نگه دارید.
export const RETURN_STAGES = [
  { stage: 1, label: "ثبت فاکتور" },
  { stage: 2, label: "بار تحویل گرفته شد" },
  { stage: 3, label: "ارسال شد" },
  { stage: 4, label: "رسیده به باربری برگشت" },
  { stage: 5, label: "تحویل به فرستنده" },
];

export const stagesFor = (isReturn) => (isReturn ? RETURN_STAGES : STAGES);

export function stageLabel(stage, isReturn = false) {
  return stagesFor(isReturn).find((s) => s.stage === stage)?.label || "نامشخص";
}

// قالب‌های پنل پیامک. «stage» همان کلید ذخیره‌شده در SmsTemplate است:
//   ۱-۴ مرحله‌های عادی ، ۱۲-۱۵ مرحله‌های ۲-۵ بار برگشتی ، ۱۰۰ پیامک تحویل کامل به فرستنده.
export const SMS_SLOTS = [
  ...STAGES.map((s) => ({ stage: s.stage, group: "normal", title: `مرحله ${s.stage} - ${s.label}`, short: `مرحله ${s.stage}` })),
  ...RETURN_STAGES.filter((s) => s.stage >= 2).map((s) => ({
    stage: 10 + s.stage, group: "return", title: `بار برگشتی - مرحله ${s.stage} - ${s.label}`, short: `برگشتی ${s.stage}`,
    hint: s.stage === 2 ? "اگر اینجا چیزی ننویسید، متن پیش‌فرض «بار برگشتی شما ... تحویل گرفته شد» می‌رود." : undefined,
  })),
  {
    stage: 100, group: "sender", title: "پیامک به فرستنده - وقتی گیرنده‌اش تحویل کامل شد (عادی و برگشتی)", short: "پیامک فرستنده",
    hint: "به شماره‌ی فرستنده‌ی فاکتور (و اگر نبود، شماره‌ی تماس شرکت) می‌رود. اگر چیزی ننویسید، متن پیش‌فرض می‌رود. متغیر {senderName} هم قابل‌استفاده است.",
  },
];
// متن‌های اختصاصی هر قالب پیامک (اولویت: ترکیبی ← نحوه‌ی تحویل ← نوع کرایه ← پیش‌فرض)
export const SMS_VARIANTS = [
  { key: "PREPAID", label: "پیش‌کرایه" },
  { key: "POSTPAID", label: "پس‌کرایه" },
  { key: "TERMINAL", label: "تحویل در باربری" },
  { key: "ADDRESS", label: "تحویل در محل" },
  { key: "PREPAID_TERMINAL", label: "پیش‌کرایه + تحویل در باربری" },
  { key: "PREPAID_ADDRESS", label: "پیش‌کرایه + تحویل در محل" },
  { key: "POSTPAID_TERMINAL", label: "پس‌کرایه + تحویل در باربری" },
  { key: "POSTPAID_ADDRESS", label: "پس‌کرایه + تحویل در محل" },
];
export const SMS_GROUP_TITLES = {
  normal: "گیرنده‌های عادی (۴ مرحله)",
  return: "بار برگشتی (۵ مرحله) - پیامک به گیرنده",
  sender: "پیامک به فرستنده",
};

// همه‌ی تاریخ‌های برنامه کاملاً عددی و شمسی نمایش داده می‌شوند: سال/ماه/روز بدون صفر ابتدایی،
// مثلاً «۱۴۰۵/۸/۱» یعنی اول آبان ۱۴۰۵ (نه «۱ آبان ۱۴۰۵»). برای ارقام انگلیسی (1405/8/1)
// DATE_LATIN_DIGITS را true کنید.
const DATE_LATIN_DIGITS = true;
const DATE_LOCALE = DATE_LATIN_DIGITS ? "fa-IR-u-ca-persian-nu-latn" : "fa-IR-u-ca-persian";
const DATE_FMT = new Intl.DateTimeFormat(DATE_LOCALE, { year: "numeric", month: "numeric", day: "numeric" });
const TIME_FMT = new Intl.DateTimeFormat(DATE_LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false });

export function formatDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const part = (type) => DATE_FMT.formatToParts(d).find((x) => x.type === type)?.value ?? "";
  return `${part("year")}/${part("month")}/${part("day")}`;
}

// رشته‌ی میلادی "YYYY-MM-DD" (مثل مقدار input تاریخ یا پاسخ APIها) -> «سال/ماه/روز» شمسی عددی.
// تبدیل فقط محاسبه‌ی تقویمی است، پس به منطقه‌ی زمانی مرورگر وابسته نیست.
export function formatIsoDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(iso || ""))) return "—";
  const { jy, jm, jd } = isoToJalali(String(iso).slice(0, 10));
  const dig = (n) => String(n);
  return `${dig(jy)}/${dig(jm)}/${dig(jd)}`;
}

// تاریخ + ساعت (مثلاً «۱۴۰۵/۸/۱، ۱۴:۳۰») - برای تیکت‌ها و پیام‌هایشان.
export function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${formatDate(d)}، ${TIME_FMT.format(d)}`;
}

export function formatMoney(amount, currency) {
  const n = new Intl.NumberFormat("en-US").format(amount || 0);
  return `${n} ${currency || "ریال"}`;
}
