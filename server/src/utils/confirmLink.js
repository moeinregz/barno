// لینک «تایید دریافت بار» که در پیامک مرحله‌ی «رسید به مقصد» برای گیرنده می‌رود: <سایت>/c/<کد رهگیری>/<امضا>
// امضا یک HMAC کوتاه از شناسه و کد رهگیری مرسوله است؛ پس بدون دانستن کلید سرور قابل حدس‌زدن نیست و
// نیازی به ستون جدا در دیتابیس ندارد.
const crypto = require("crypto");

const secret = () => process.env.CONFIRM_LINK_SECRET || process.env.JWT_SECRET || "barno-confirm-link";
const baseUrl = () => String(process.env.PUBLIC_BASE_URL || process.env.SITE_URL || "https://www.barnoexpress.ir").replace(/\/+$/, "");

function signParcel(parcel) {
  return crypto.createHmac("sha256", secret()).update(`confirm:${parcel.id}:${parcel.trackingCode}`).digest("hex").slice(0, 12);
}

function verifySignature(parcel, sig) {
  const a = Buffer.from(signParcel(parcel));
  const b = Buffer.from(String(sig || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function confirmUrl(parcel) {
  if (parcel?.id == null || !parcel?.trackingCode) return "";
  return `${baseUrl()}/c/${encodeURIComponent(parcel.trackingCode)}/${signParcel(parcel)}`;
}

module.exports = { confirmUrl, signParcel, verifySignature };
