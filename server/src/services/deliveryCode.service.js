// منطق «کد تحویل» (پاکشوما):
//   ۱) شرکت (پاکشوما) به گیرنده یک کد تحویل می‌دهد.
//   ۲) تحویل‌دهنده‌ی ما موقع تحویل بار، کد را از گیرنده می‌گیرد و با شماره حواله ثبت می‌کند.
//   ۳) همان لحظه کد + شماره حواله به وب‌سرویس پاکشوما فرستاده می‌شود و پاسخ «درست/نادرست» آن، نتیجه را
//      خودکار تعیین می‌کند. دیگر تاییدِ دستیِ شرکت وجود ندارد (جزئیات ارسال: services/pakshoma.service.js).
//
// وضعیت‌ها: NONE ثبت نشده | SUBMITTED ثبت شده، پاسخ پاکشوما هنوز نرسیده (قطعی شبکه، تنظیم‌نشده یا پاسخ نامشخص؛
//   با «ارسال مجدد» دوباره فرستاده می‌شود) | CONFIRMED پاکشوما تایید کرد | REJECTED پاکشوما رد کرد (کد اشتباه).
const prisma = require("../config/prisma");
const pakshoma = require("./pakshoma.service");
const { normalizeRef, normalizeCode } = require("../utils/refs");

// یادداشتِ کدهایی که اصلاً به پاکشوما نرسیده‌اند (قطعی شبکه/تنظیم‌نشده)؛ این‌ها خودکار دوباره فرستاده می‌شوند.
const NOT_SENT_PREFIX = "ارسال نشد: ";

// سقف دفعاتی که تحویل‌دهنده برای هر مرسوله کد «پاسخ‌داده‌شده» ثبت می‌کند (جلوی حدس‌زدن کد را می‌گیرد).
// خطای شبکه/تنظیم یک تلاش حساب نمی‌شود. بعد از سقف، فقط ادمین می‌تواند «باز کردن مجدد» بزند.
const DELIVERY_CODE_MAX_ATTEMPTS = 3;

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const INCLUDE = { invoice: { include: { partnerCompany: { select: { id: true, name: true } } } } };

// مرسوله‌های «تایید‌شده» که با شماره حواله / کد رهگیری / شماره رسید / شماره بیجک این مرجع جور باشند.
// فقط شرکت‌هایی که «سیستم کد تحویل» برایشان روشن است.
async function findParcelsByRef(ref, { take = 10 } = {}) {
  const r = normalizeRef(ref);
  if (!r) return [];
  return prisma.parcel.findMany({
    where: {
      AND: [
        { OR: [{ havaleNumber: r }, { trackingCode: r.toUpperCase() }, { trackingCode: r }, { receiptNumber: r }, { bijakNumber: r }] },
        { invoice: { approvalStatus: "APPROVED", partnerCompany: { deliveryCodeEnabled: true } } },
      ],
    },
    include: INCLUDE,
    orderBy: { createdAt: "desc" },
    take,
  });
}

// صفحه‌ی عمومی راننده (بدون حساب کاربری): فقط با «شماره حواله» جستجو می‌شود، نه کد رهگیری/رسید/بیجک.
async function findParcelsByHavale(havale, { take = 20 } = {}) {
  const r = normalizeRef(havale);
  if (!r) return [];
  return prisma.parcel.findMany({
    where: { havaleNumber: r, invoice: { approvalStatus: "APPROVED", partnerCompany: { deliveryCodeEnabled: true } } },
    include: INCLUDE,
    orderBy: { id: "asc" },
    take,
  });
}

// نام گیرنده برای صفحه‌ی بدون‌ورود نیمه‌پنهان می‌شود: «مهدی افضلی» -> «مهدی ا…».
function maskName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return [parts[0], ...parts.slice(1).map((p) => `${p[0]}…`)].join(" ");
}

function attemptsLeftOf(parcel) {
  return Math.max(DELIVERY_CODE_MAX_ATTEMPTS - (parcel.deliveryCodeAttempts || 0), 0);
}

// خروجی صفحه‌ی عمومی راننده: حداقل اطلاعات لازم برای انتخاب گیرنده (بدون تلفن، آدرس و کد ثبت‌شده).
function serializePublic(parcel) {
  const attemptsLeft = attemptsLeftOf(parcel);
  const confirmed = parcel.deliveryCodeStatus === "CONFIRMED";
  return {
    id: parcel.id,
    receiverName: maskName(parcel.receiverName),
    receiverCity: parcel.receiverCity || null,
    companyName: parcel.invoice?.partnerCompany?.name || null,
    state: parcel.deliveryCodeStatus || "NONE", // NONE | SUBMITTED | CONFIRMED | REJECTED
    canSubmit: !confirmed && attemptsLeft > 0,
    attemptsLeft,
  };
}

const clip = (s, n = 300) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

// نتیجه‌ی پاسخ پاکشوما -> فیلدهایی که روی مرسوله ذخیره می‌شود.
// consumed: آیا یک تلاش از سقف ۳‌تایی مصرف شود (فقط وقتی پاکشوما واقعاً پاسخ داده).
function outcomeOf(result, now = new Date()) {
  const msg = clip(result.message);
  switch (result.verdict) {
    case "OK":
      return { status: "CONFIRMED", verifiedAt: now, note: msg ? `تایید پاکشوما: ${msg}` : "تایید پاکشوما", consumed: true, text: "تایید شد" };
    case "REJECT":
      return { status: "REJECTED", verifiedAt: now, note: msg ? `رد شد (پاسخ پاکشوما): ${msg}` : "رد شد (پاسخ پاکشوما)", consumed: true, text: "رد شد" };
    case "UNKNOWN":
      return { status: "SUBMITTED", verifiedAt: null, note: `پاسخ پاکشوما قابل تشخیص نبود${msg ? `: ${msg}` : ""}`, consumed: true, text: "پاسخ نامشخص" };
    case "NOT_CONFIGURED":
    case "NO_HAVALE":
      return { status: "SUBMITTED", verifiedAt: null, note: `${NOT_SENT_PREFIX}${msg}`, consumed: false, text: "ارسال نشد" };
    default: // ERROR
      return { status: "SUBMITTED", verifiedAt: null, note: `${NOT_SENT_PREFIX}${msg} (دوباره خودکار تلاش می‌شود)`, consumed: false, text: "ارسال نشد" };
  }
}

// مقدارهایی که در تنظیمات پارامترها می‌شود جاگذاری کرد: {havale} {code} {pelak} {trackingCode} {receiptNumber}
// {bijakNumber} {invoiceNumber} {receiverName} {receiverPhone} {receiverCity} {driverName} {date} {user} {pass}
function sendToPakshoma(parcel, code) {
  return pakshoma.verifyDeliveryCode({
    havale: parcel.havaleNumber,
    code,
    pelak: normalizeRef(parcel.vehiclePlate),
    trackingCode: parcel.trackingCode,
    receiptNumber: parcel.receiptNumber,
    bijakNumber: parcel.bijakNumber,
    invoiceNumber: parcel.invoice?.invoiceNumber,
    receiverName: parcel.receiverName,
    receiverPhone: parcel.receiverPhone,
    receiverCity: parcel.receiverCity,
    driverName: parcel.deliveryCodeByName,
  });
}

// تحویل‌دهنده کد گرفته‌شده از گیرنده را ثبت می‌کند؛ همان لحظه به پاکشوما فرستاده و نتیجه ذخیره می‌شود.
async function submitCode(parcel, rawCode, byName) {
  const code = normalizeCode(rawCode);
  if (!code) throw httpError(400, "کد تحویل را وارد کنید.");
  if (code.length > 100) throw httpError(400, "کد تحویل بیش از حد طولانی است.");
  if (parcel.deliveryCodeStatus === "CONFIRMED") {
    throw httpError(409, "کد تحویل این مرسوله قبلاً تایید شده است.");
  }
  if (attemptsLeftOf(parcel) <= 0) {
    throw httpError(423, "تعداد دفعات مجاز ثبت کد برای این مرسوله تمام شده است؛ برای باز شدن دوباره با ادمین تماس بگیرید.");
  }

  const result = await sendToPakshoma(parcel, code);
  const now = new Date();
  const o = outcomeOf(result, now);
  return prisma.parcel.update({
    where: { id: parcel.id },
    data: {
      deliveryCode: code,
      deliveryCodeAt: now,
      deliveryCodeByName: byName || null,
      deliveryCodeStatus: o.status,
      deliveryCodeVerifiedAt: o.verifiedAt,
      deliveryCodeNote: o.note,
      ...(o.consumed ? { deliveryCodeAttempts: { increment: 1 } } : {}),
      history: { create: { stage: parcel.stage, note: `کد تحویل توسط ${byName || "تحویل‌دهنده"} ثبت شد (${o.text})` } },
    },
  });
}

// ارسال مجدد کدِ ثبت‌شده به پاکشوما (مثلاً وقتی اتصال قطع بود یا تنظیمات بعداً کامل شد). تلاشی مصرف نمی‌شود.
// auto: ارسال خودکار پس‌زمینه؛ تا وقتی هنوز ارسال نشده، در تاریخچه‌ی مرسوله خط تکراری ثبت نمی‌کند.
async function recheckCode(parcel, byName, { auto = false } = {}) {
  if (!parcel.deliveryCode) throw httpError(400, "هنوز کد تحویلی برای این مرسوله ثبت نشده است.");
  if (parcel.deliveryCodeStatus === "CONFIRMED") throw httpError(409, "کد این مرسوله قبلاً تایید شده است.");
  const result = await sendToPakshoma(parcel, parcel.deliveryCode);
  const now = new Date();
  const o = outcomeOf(result, now);
  return prisma.parcel.update({
    where: { id: parcel.id },
    data: {
      deliveryCodeStatus: o.status,
      deliveryCodeVerifiedAt: o.verifiedAt,
      deliveryCodeNote: o.note,
      ...(auto && o.status === "SUBMITTED"
        ? {}
        : { history: { create: { stage: parcel.stage, note: `ارسال مجدد کد تحویل به پاکشوما توسط ${byName || "کاربر"} (${o.text})` } } }),
    },
  });
}

// ارسال خودکار کدهایی که قبلاً به پاکشوما نرسیده‌اند (اتصال قطع بود یا تنظیمات هنوز کامل نبود). هر چند دقیقه از
// index.js و بعد از هر ذخیره‌ی تنظیمات صدا زده می‌شود. فقط کدهای ۳ روز اخیر؛ «پاسخ نامشخص» دوباره فرستاده نمی‌شود.
let retrying = false;
async function retryUnsent({ limit = 20, maxAgeDays = 3 } = {}) {
  if (retrying) return { skipped: true, reason: "busy" };
  retrying = true;
  try {
    const dc = pakshoma.resolveDeliveryConfig(await pakshoma.loadDeliveryRow());
    if (!dc.configured) return { skipped: true, reason: "not-configured" };
    const parcels = await prisma.parcel.findMany({
      where: {
        deliveryCode: { not: null },
        deliveryCodeStatus: "SUBMITTED",
        deliveryCodeNote: { startsWith: NOT_SENT_PREFIX },
        deliveryCodeAt: { gte: new Date(Date.now() - maxAgeDays * 86400000) },
        invoice: { approvalStatus: "APPROVED", partnerCompany: { deliveryCodeEnabled: true } },
      },
      include: INCLUDE,
      orderBy: { deliveryCodeAt: "asc" },
      take: limit,
    });
    const out = { tried: 0, confirmed: 0, rejected: 0, stillPending: 0 };
    for (const p of parcels) {
      try {
        const u = await recheckCode(p, "سیستم (ارسال خودکار)", { auto: true });
        out.tried += 1;
        if (u.deliveryCodeStatus === "CONFIRMED") out.confirmed += 1;
        else if (u.deliveryCodeStatus === "REJECTED") out.rejected += 1;
        else out.stillPending += 1;
      } catch (err) {
        out.stillPending += 1;
      }
    }
    return out;
  } finally {
    retrying = false;
  }
}

// ادمین: کد پاک و شمارنده صفر می‌شود تا تحویل‌دهنده دوباره بتواند ثبت کند.
async function reopenCode(parcel, byName) {
  return prisma.parcel.update({
    where: { id: parcel.id },
    data: {
      deliveryCode: null, deliveryCodeAt: null, deliveryCodeByName: null,
      deliveryCodeStatus: "NONE", deliveryCodeVerifiedAt: null, deliveryCodeNote: null,
      deliveryCodeAttempts: 0,
      history: { create: { stage: parcel.stage, note: `ثبت کد تحویل توسط ${byName || "ادمین"} دوباره باز شد` } },
    },
  });
}

// خروجی ساده برای لیست‌های پنل (ادمین/کارمند).
function serialize(parcel) {
  return {
    id: parcel.id,
    trackingCode: parcel.trackingCode,
    havaleNumber: parcel.havaleNumber || null,
    receiptNumber: parcel.receiptNumber || null,
    invoiceNumber: parcel.invoice?.invoiceNumber || null,
    companyName: parcel.invoice?.partnerCompany?.name || parcel.invoice?.companyName || null,
    receiverName: parcel.receiverName,
    receiverCity: parcel.receiverCity || null,
    receiverPhone: parcel.receiverPhone || null,
    deliveryCode: parcel.deliveryCode || null,
    deliveryCodeStatus: parcel.deliveryCodeStatus,
    deliveryCodeAt: parcel.deliveryCodeAt || null,
    deliveryCodeByName: parcel.deliveryCodeByName || null,
    deliveryCodeVerifiedAt: parcel.deliveryCodeVerifiedAt || null,
    deliveryCodeNote: parcel.deliveryCodeNote || null,
    attemptsLeft: attemptsLeftOf(parcel),
  };
}

module.exports = {
  DELIVERY_CODE_MAX_ATTEMPTS, INCLUDE, httpError,
  findParcelsByRef, findParcelsByHavale, maskName, serializePublic, serialize,
  submitCode, recheckCode, reopenCode, retryUnsent, outcomeOf, NOT_SENT_PREFIX,
};
