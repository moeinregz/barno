export const PAYMENT_METHODS = [
  { value: "PREPAID", label: "پیش‌کرایه" },
  { value: "POSTPAID", label: "پس‌کرایه" },
];

export const DELIVERY_METHODS = [
  { value: "AT_TERMINAL", label: "تحویل در باربری" },
  { value: "AT_ADDRESS", label: "تحویل در محل" },
];

// برای شرکت‌هایی که ادمین در «تنظیمات ویژه‌ی شرکت» تیک «شرکت / مشتری» را زده، به‌جای «پیش‌کرایه» نوشته می‌شود
// «شرکت» و به‌جای «پس‌کرایه» «مشتری» (کرایه بعهده‌ی کیست). فقط متن نمایشی است؛ مقدار ذخیره‌شده همچنان
// PREPAID / POSTPAID می‌ماند. پرچم payerLabels را سرور روی فاکتور، مرسوله و کاربر می‌گذارد.
export const PAYER_PAYMENT_LABELS = { PREPAID: "شرکت", POSTPAID: "مشتری" };

export function paymentMethodLabel(value, payerLabels = false) {
  if (payerLabels && PAYER_PAYMENT_LABELS[value]) return PAYER_PAYMENT_LABELS[value];
  return PAYMENT_METHODS.find((t) => t.value === value)?.label || value;
}

// گزینه‌های <select> نوع کرایه، با برچسب مناسب (عادی یا پاکشوما).
export function paymentMethodOptions(payerLabels = false) {
  return PAYMENT_METHODS.map((m) => ({ ...m, label: paymentMethodLabel(m.value, payerLabels) }));
}

export function deliveryMethodLabel(value) {
  return DELIVERY_METHODS.find((t) => t.value === value)?.label || value;
}

// Old names kept as aliases in case any older component still imports them.
export const FREIGHT_PAYMENT_TYPES = PAYMENT_METHODS;
export const freightPaymentLabel = paymentMethodLabel;

export const RECEIPT_STATUSES = [
  { value: "PENDING", label: "در انتظار صدور" },
  { value: "ISSUED", label: "صادر شده" },
];

export function receiptStatusLabel(value) {
  return RECEIPT_STATUSES.find((t) => t.value === value)?.label || value;
}

// Base URL for files under /uploads (photos, receipts, delivery proof).
export function fileUrl(path) {
  if (!path) return null;
  const apiBase = (import.meta.env.VITE_LOCAL_NETWORK === "true" ? window.location.origin + "/api" : import.meta.env.VITE_API_URL || "http://localhost:4000/api");
  const origin = apiBase.replace(/\/api\/?$/, "");
  return `${origin}${path}`;
}
