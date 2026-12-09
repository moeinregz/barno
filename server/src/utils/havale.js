// «شماره حواله» هر مرسوله و استفاده‌ی آن به‌عنوان کد رهگیری (مثلاً برای پاکشوما).
//
// PartnerCompany.havaleSource:
//   NONE           -> شماره حواله فقط وقتی ثبت می‌شود که خود شرکت/ادمین آن را بفرستد/بنویسد
//   RECEIPT_NUMBER -> همان «شماره رسید» مرسوله
//   INVOICE_NUMBER -> همان «شماره فاکتور»
// PartnerCompany.havaleAsTracking:
//   روشن = کد رهگیری (trackingCode) خودِ شماره حواله می‌شود. چون trackingCode در
//   کل سیستم یکتاست، اگر شماره حواله تکراری بود (مثلاً چند گیرنده در یک فاکتور با
//   منبع «شماره فاکتور») به ترتیب «-۲»، «-۳» ... به آخرش اضافه می‌شود.
const prisma = require("../config/prisma");
const { normalizeRef } = require("./refs");

function computeHavale(company, { receiptNumber, invoiceNumber }) {
  if (!company) return null;
  let v = null;
  if (company.havaleSource === "RECEIPT_NUMBER") v = receiptNumber;
  else if (company.havaleSource === "INVOICE_NUMBER") v = invoiceNumber;
  v = normalizeRef(v);
  return v || null;
}

// اولین کد رهگیریِ آزاد: base ، base-2 ، base-3 ...
// taken: مجموعه‌ی کدهایی که در همین دسته (قبل از ذخیره) انتخاب شده‌اند.
async function uniqueTrackingCode(base, { excludeParcelId, taken } = {}) {
  for (let i = 1; i <= 200; i += 1) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    if (taken?.has(candidate)) continue;
    const clash = await prisma.parcel.findUnique({ where: { trackingCode: candidate }, select: { id: true } });
    if (!clash || clash.id === excludeParcelId) {
      taken?.add(candidate);
      return candidate;
    }
  }
  return null;
}

// برای ساخت مرسوله‌ی جدید: data (خروجی buildParcelCreateData) را اصلاح می‌کند.
async function applyHavaleOnCreate(data, company, invoiceNumber, taken) {
  if (!company) return;
  if (!data.havaleNumber && company.havaleSource !== "NONE") {
    data.havaleNumber = computeHavale(company, { receiptNumber: data.receiptNumber, invoiceNumber });
  }
  if (company.havaleAsTracking && data.havaleNumber) {
    const code = await uniqueTrackingCode(data.havaleNumber, { taken });
    if (code) data.trackingCode = code;
  }
}

// برای مرسوله‌ی موجود: فقط «تغییرات لازم» را به‌صورت patch برمی‌گرداند (ممکن است خالی باشد).
async function havalePatchForExisting(company, parcel, { receiptNumber, invoiceNumber, havaleNumber } = {}) {
  if (!company) return {};
  const patch = {};
  let havale = havaleNumber !== undefined ? normalizeRef(havaleNumber) || null : parcel.havaleNumber;
  if (havaleNumber === undefined && company.havaleSource !== "NONE") {
    const computed = computeHavale(company, {
      receiptNumber: receiptNumber !== undefined ? receiptNumber : parcel.receiptNumber,
      invoiceNumber,
    });
    if (computed) havale = computed;
  }
  if ((havale || null) !== (parcel.havaleNumber || null)) patch.havaleNumber = havale;
  if (company.havaleAsTracking && havale) {
    // اگر کد رهگیری فعلی همین حواله (یا با پسوند -۲ ...) است، دست نمی‌زنیم
    const ok = parcel.trackingCode === havale || new RegExp(`^${havale.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d+$`).test(parcel.trackingCode);
    if (!ok) {
      const code = await uniqueTrackingCode(havale, { excludeParcelId: parcel.id });
      if (code && code !== parcel.trackingCode) patch.trackingCode = code;
    }
  }
  return patch;
}

module.exports = { computeHavale, uniqueTrackingCode, applyHavaleOnCreate, havalePatchForExisting };
