// برچسب «نوع کرایه». برای همه‌ی شرکت‌ها «پیش‌کرایه / پس‌کرایه» است، ولی برای شرکت‌هایی که ادمین در
// «تنظیمات ویژه‌ی شرکت» تیک «نمایش کرایه به‌صورت شرکت / مشتری» را زده (PartnerCompany.freightPayerLabels)
// به‌جای پیش‌کرایه «شرکت» و به‌جای پس‌کرایه «مشتری» نوشته می‌شود. فقط متن نمایشی عوض می‌شود؛ مقدار
// ذخیره‌شده همچنان PREPAID/POSTPAID است.
//
// چون برچسب‌ها در توابع همگام (sync) ساخته می‌شوند، شناسه‌ی شرکت‌های تیک‌خورده در حافظه نگه داشته می‌شود:
// یک middleware (در app.js) حداکثر هر ۳۰ ثانیه یک‌بار آن را از دیتابیس تازه می‌کند و بعد از ذخیره‌ی
// تنظیمات شرکت هم فوراً تازه می‌شود.
const prisma = require("../config/prisma");

const DEFAULT_LABELS = { PREPAID: "پیش‌کرایه", POSTPAID: "پس‌کرایه" };
const PAYER_LABELS = { PREPAID: "شرکت", POSTPAID: "مشتری" };
const TTL_MS = 30 * 1000;

let enabledIds = new Set();
let codeIds = new Set(); // شرکت‌هایی که «نمایش کد مشتری / کد محصول» (showPakshomaCodes) برایشان روشن است
let confirmIds = new Set(); // شرکت‌هایی که «نمایش تایید دریافت توسط گیرنده» برایشان روشن است
let loadedAt = 0;
let loading = null;

async function refreshFreightLabelFlags() {
  // دو تنظیم جدا خوانده می‌شوند تا اگر ستون یکی هنوز در دیتابیس نیست («prisma db push» زده نشده)، دیگری خراب نشود.
  try {
    const rows = await prisma.partnerCompany.findMany({ where: { freightPayerLabels: true }, select: { id: true } });
    enabledIds = new Set(rows.map((r) => r.id));
  } catch (err) {
    console.error("⚠️ خواندن تنظیم برچسب کرایه ناموفق بود (آیا prisma db push زده شده؟):", err.message.split("\n").pop());
  }
  try {
    const rows = await prisma.partnerCompany.findMany({ where: { showPakshomaCodes: true }, select: { id: true } });
    codeIds = new Set(rows.map((r) => r.id));
  } catch (err) {
    console.error("⚠️ خواندن تنظیم «نمایش کد مشتری/کد محصول» ناموفق بود - ستون showPakshomaCodes در دیتابیس نیست؛ «npx prisma db push && npx prisma generate» را بزنید و سرور را ری‌استارت کنید:", err.message.split("\n").pop());
  }
  try {
    const rows = await prisma.partnerCompany.findMany({ where: { showReceiverConfirm: true }, select: { id: true } });
    confirmIds = new Set(rows.map((r) => r.id));
  } catch (err) {
    console.error("⚠️ ستون showReceiverConfirm در دیتابیس نیست؛ «npx prisma db push && npx prisma generate» را بزنید:", err.message.split("\n").pop());
  }
  loadedAt = Date.now();
}

// هیچ‌وقت reject نمی‌شود.
function ensureFreightFlagsFresh() {
  if (Date.now() - loadedAt < TTL_MS) return Promise.resolve();
  if (!loading) loading = refreshFreightLabelFlags().finally(() => { loading = null; });
  return loading;
}

function usesPayerLabels(partnerCompanyId) {
  return partnerCompanyId != null && enabledIds.has(Number(partnerCompanyId));
}

// نمایش «کد مشتری / کد محصول / کد استان و شهر»: تیک تنظیمات شرکت، یا شرکتی که در PAKSHOMA_PARTNER_IDS (.env) باشد.
function showsPakshomaCodes(partnerCompanyId) {
  if (partnerCompanyId == null) return false;
  const id = Number(partnerCompanyId);
  return codeIds.has(id) || require("../services/pakshoma.service").isPakshomaPartner(id);
}

function showsReceiverConfirm(partnerCompanyId) {
  return partnerCompanyId != null && confirmIds.has(Number(partnerCompanyId));
}

function paymentLabel(method, partnerCompanyId) {
  return (usesPayerLabels(partnerCompanyId) ? PAYER_LABELS : DEFAULT_LABELS)[method];
}

module.exports = { paymentLabel, usesPayerLabels, showsPakshomaCodes, showsReceiverConfirm, ensureFreightFlagsFresh, refreshFreightLabelFlags, DEFAULT_LABELS, PAYER_LABELS };
