// صفحه‌ی عمومی «ثبت کد تحویل» برای راننده - بدون حساب کاربری و بدون ورود به پنل.
//   راننده شماره حواله را می‌زند، گیرنده را انتخاب می‌کند و کدی را که از گیرنده گرفته می‌نویسد. کد همان لحظه به
//   وب‌سرویس پاکشوما فرستاده می‌شود و پاسخ «درست/نادرست» همان‌جا به راننده نشان داده می‌شود.
//
// امنیت (چون ورود ندارد):
//   - رمز اختیاری صفحه: اگر DRIVER_PAGE_PIN در .env باشد، همه‌ی درخواست‌ها هدر X-Driver-Pin درست لازم دارند.
//   - محدودیت تعداد درخواست به‌ازای هر آی‌پی (جستجو، ثبت، و تلاش رمز)
//   - سقف ۳ بار ثبت کدِ پاسخ‌داده‌شده برای هر مرسوله (بعدش فقط ادمین «باز کردن مجدد» می‌زند)
//   - نام گیرنده نیمه‌پنهان است و تلفن/آدرس اصلاً داده نمی‌شود
const crypto = require("crypto");
const { findParcelsByHavale, serializePublic, submitCode, DELIVERY_CODE_MAX_ATTEMPTS } = require("../services/deliveryCode.service");
const { normalizeRef } = require("../utils/refs");

const pinRequired = () => Boolean((process.env.DRIVER_PAGE_PIN || "").trim());

function pinMatches(given) {
  const expected = Buffer.from(String(process.env.DRIVER_PAGE_PIN || "").trim());
  const got = Buffer.from(String(given || "").trim());
  return expected.length === got.length && crypto.timingSafeEqual(expected, got);
}

function requirePin(req, res, next) {
  if (!pinRequired()) return next();
  if (!pinMatches(req.headers["x-driver-pin"])) {
    return res.status(401).json({ error: "رمز صفحه‌ی راننده نادرست است.", pinRequired: true });
  }
  next();
}

function getConfig(req, res) {
  res.json({ pinRequired: pinRequired() });
}

function checkPin(req, res) {
  if (pinRequired() && !pinMatches(req.body?.pin)) {
    return res.status(401).json({ error: "رمز نادرست است.", pinRequired: true });
  }
  res.json({ ok: true });
}

async function lookup(req, res) {
  const havale = normalizeRef(req.query.havale);
  if (!havale) return res.status(400).json({ error: "شماره حواله را وارد کنید." });
  const parcels = await findParcelsByHavale(havale);
  if (!parcels.length) {
    return res.status(404).json({ error: "حواله‌ای با این شماره برای ثبت کد تحویل پیدا نشد. شماره را دوباره بررسی کنید." });
  }
  res.json({ havale, receivers: parcels.map(serializePublic) });
}

async function submit(req, res) {
  const havale = normalizeRef(req.body?.havale);
  const parcelId = Number(req.body?.parcelId);
  const driverName = String(req.body?.driverName || "").replace(/\s+/g, " ").trim();
  if (!havale || !Number.isInteger(parcelId)) return res.status(400).json({ error: "شماره حواله و گیرنده را انتخاب کنید." });
  if (driverName.length < 2 || driverName.length > 60) return res.status(400).json({ error: "نام راننده را وارد کنید (۲ تا ۶۰ حرف)." });

  // مرسوله باید واقعاً زیر همین شماره حواله باشد؛ شناسه‌ی تنها کافی نیست.
  const parcels = await findParcelsByHavale(havale);
  const parcel = parcels.find((p) => p.id === parcelId);
  if (!parcel) return res.status(404).json({ error: "این گیرنده زیر این شماره حواله پیدا نشد." });

  try {
    const updated = await submitCode(parcel, req.body?.code, `${driverName} (صفحه‌ی راننده)`);
    console.log(`🚚 کد تحویل از صفحه‌ی راننده: حواله ${havale} مرسوله ${parcel.id} توسط «${driverName}» → ${updated.deliveryCodeStatus} (${req.headers["x-forwarded-for"] || req.ip})`);
    const attemptsLeft = Math.max(DELIVERY_CODE_MAX_ATTEMPTS - (updated.deliveryCodeAttempts || 0), 0);
    // result: CONFIRMED (پاکشوما تایید کرد) | REJECTED (کد اشتباه است) | PENDING (هنوز پاسخی نرسیده؛ کد ذخیره شد)
    const result = updated.deliveryCodeStatus === "CONFIRMED" ? "CONFIRMED" : updated.deliveryCodeStatus === "REJECTED" ? "REJECTED" : "PENDING";
    const message = {
      CONFIRMED: "کد تحویل تایید شد.",
      REJECTED: attemptsLeft > 0 ? "کد اشتباه است. دوباره از گیرنده بگیرید و وارد کنید." : "کد اشتباه است و تعداد دفعات مجاز تمام شد؛ با ادمین تماس بگیرید.",
      PENDING: "کد ثبت شد، ولی هنوز پاسخ پاکشوما نرسیده است؛ بعداً بررسی می‌شود.",
    }[result];
    res.status(201).json({ ok: result !== "REJECTED", result, message, attemptsLeft });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
}

module.exports = { requirePin, getConfig, checkPin, lookup, submit, pinMatches };
