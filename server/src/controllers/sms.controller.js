const prisma = require("../config/prisma");
const { getSmsGate, invalidateSmsGateCache, sendSms, ALLOWED_TEMPLATE_KEYS, TEMPLATE_VARIANTS } = require("../services/sms.service");
const { normalizeIranMobile } = require("../utils/phone");

// همه‌ی قالب‌های پیامک (هم پیش‌فرض کلی هر مرحله، هم override های شرکتی).
async function listTemplates(req, res) {
  const items = await prisma.smsTemplate.findMany({
    orderBy: [{ stage: "asc" }, { partnerCompanyId: "asc" }, { variant: "asc" }],
    include: { partnerCompany: { select: { id: true, name: true } } },
  });
  res.json({ items });
}

// ساخت/ویرایش قالب یک مرحله - یا پیش‌فرض کلی (partnerCompanyId نده) یا
// مخصوص یک شرکت خاص (partnerCompanyId بده).
// متن خالی برای یک شرکت یعنی «override نداشته باش و از پیش‌فرض کلی استفاده کن»
// (قالب مخصوص آن شرکت حذف می‌شود)؛ پیش‌فرض کلی نمی‌تواند خالی باشد.
async function upsertTemplate(req, res) {
  const stage = Number(req.body.stage);
  const partnerCompanyId = req.body.partnerCompanyId ? Number(req.body.partnerCompanyId) : null;
  const message = (req.body.message || "").trim();
  const isActive = req.body.isActive !== false;
  const variant = req.body.variant || "DEFAULT";
  if (!TEMPLATE_VARIANTS.includes(variant)) {
    return res.status(400).json({ error: `نوع متن نامعتبر است (مجاز: ${TEMPLATE_VARIANTS.join("، ")}).` });
  }

  // ۱-۴ مرحله‌های عادی، ۱۲-۱۵ مرحله‌های ۲-۵ بار برگشتی، ۱۰۰ پیامک تحویل کامل به فرستنده
  if (!ALLOWED_TEMPLATE_KEYS.includes(stage)) {
    return res.status(400).json({ error: `کلید قالب نامعتبر است (مجاز: ${ALLOWED_TEMPLATE_KEYS.join("، ")}).` });
  }

  // findUnique با null در کلید یکتای ترکیبی خطای «must not be null» می‌دهد،
  // پس برای هر دو حالت (کلی / شرکتی) با findFirst جستجو می‌کنیم.
  const existing = await prisma.smsTemplate.findFirst({ where: { stage, partnerCompanyId, variant } });

  if (!message) {
    // متن اختصاصی (پیش‌کرایه/پس‌کرایه/باربری/محل) اختیاری است: خالی = حذف. فقط پیش‌فرض کلیِ DEFAULT نباید خالی باشد.
    if (!partnerCompanyId && variant === "DEFAULT") {
      return res.status(400).json({ error: "متن پیش‌فرض کلی نمی‌تواند خالی باشد." });
    }
    if (existing) await prisma.smsTemplate.delete({ where: { id: existing.id } });
    return res.json({ template: null, removed: Boolean(existing) });
  }

  const template = existing
    ? await prisma.smsTemplate.update({ where: { id: existing.id }, data: { message, isActive } })
    : await prisma.smsTemplate.create({ data: { stage, partnerCompanyId, variant, message, isActive } });
  res.json({ template });
}

async function deleteTemplate(req, res) {
  const id = Number(req.params.id);
  await prisma.smsTemplate.delete({ where: { id } }).catch(() => {});
  res.json({ ok: true });
}

// متن ثابت مشترک + لیست شرکت‌ها با وضعیت تیک‌شان.
async function getSuffixSettings(req, res) {
  const settings = (await prisma.smsSettings.findUnique({ where: { id: 1 } })) || { globalSuffix: "" };
  const companies = await prisma.partnerCompany.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, smsSuffixEnabled: true },
  });
  res.json({ globalSuffix: settings.globalSuffix || "", companies });
}

async function setGlobalSuffix(req, res) {
  const globalSuffix = (req.body.globalSuffix || "").trim();
  const settings = await prisma.smsSettings.upsert({
    where: { id: 1 },
    update: { globalSuffix },
    create: { id: 1, globalSuffix },
  });
  res.json({ settings });
}

async function setCompanySuffixEnabled(req, res) {
  const id = Number(req.params.id);
  const enabled = Boolean(req.body.enabled);
  const company = await prisma.partnerCompany.update({
    where: { id },
    data: { smsSuffixEnabled: enabled },
  });
  res.json({ company });
}

// کلید اصلی پنل SMS: روشن/خاموش‌کردن کل ارسال پیامک + تاریخ شروع فاکتورهای فاکس‌پرو.
async function getMasterSettings(req, res) {
  const gate = await getSmsGate();
  res.json({
    enabled: gate.enabled,
    foxproStartAt: gate.foxproStartAt,
    // اگر SMS_ENABLED روی سرور true نباشد، حتی با روشن‌بودن کلید هم پیامکی نمی‌رود.
    envEnabled: process.env.SMS_ENABLED === "true",
  });
}

async function setMasterSettings(req, res) {
  const data = {};
  if (req.body.enabled !== undefined) data.enabled = Boolean(req.body.enabled);
  if (req.body.foxproStartFromNow) data.foxproStartAt = new Date();
  await prisma.smsSettings.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, foxproStartAt: new Date(), ...data },
  });
  invalidateSmsGateCache();
  const gate = await getSmsGate();
  res.json({ enabled: gate.enabled, foxproStartAt: gate.foxproStartAt, envEnabled: process.env.SMS_ENABLED === "true" });
}

const REASON_TEXT = {
  NO_PHONE: "شماره وارد نشده است.",
  ENV_DISABLED: "روی سرور SMS_ENABLED=true تنظیم نشده (در .env). با false فقط شبیه‌سازی می‌شود و پیامکی نمی‌رود. بعد از اصلاح، اپ را restart کنید.",
  NO_API_KEY: "SMS_API_KEY یا SMS_LINE_NUMBER روی سرور (.env) تنظیم نشده است.",
  PANEL_DISABLED: "کلید اصلی «ارسال پیامک» در همین پنل خاموش است؛ آن را روشن کنید.",
  API_ERROR: "ایران‌پیامک درخواست را نپذیرفت (کلید API، شماره‌ی خط یا اعتبار پنل را بررسی کنید).",
};

// ارسال پیامک آزمایشی از داخل پنل، با توضیح علت اگر نرفت.
async function sendTestSms(req, res) {
  const phone = normalizeIranMobile(req.body.phone);
  if (!phone) return res.status(400).json({ error: "شماره باید یک موبایل معتبر مثل 09123456789 باشد." });
  const text = (req.body.message || "").trim() || "این یک پیامک آزمایشی از پنل بارنو است.";
  const result = await sendSms(phone, text);
  res.json({
    sent: result.sent,
    reason: result.reason || null,
    explanation: result.sent ? "پیامک به ایران‌پیامک تحویل داده شد. اگر تا یک دقیقه نرسید، وضعیت ارسال را در پنل ایران‌پیامک ببینید." : REASON_TEXT[result.reason] || "ارسال نشد.",
    detail: result.detail || null,
  });
}

// تست «تایید تحویل»: پیامک واقعی «رسید به مقصد» با لینک تایید به شماره‌ی داده‌شده می‌رود.
// بدون کد رهگیری: لینک آزمایشی (چیزی ثبت نمی‌شود). با کد رهگیری: لینک همان بار واقعی (زدن «به دستم رسید» آن را تحویل‌شده می‌کند).
async function sendTestConfirmSms(req, res) {
  const prisma = require("../config/prisma");
  const { arrivalSmsText } = require("../services/sms.service");
  const phone = normalizeIranMobile(req.body.phone);
  if (!phone) return res.status(400).json({ error: "شماره باید یک موبایل معتبر مثل 09123456789 باشد." });
  const code = String(req.body.trackingCode || "").trim();
  let parcel; let inv = {};
  if (code) {
    parcel = await prisma.parcel.findUnique({ where: { trackingCode: code }, include: { invoice: { select: { senderName: true, partnerCompanyId: true } } } });
    if (!parcel) return res.status(404).json({ error: "باری با این کد رهگیری پیدا نشد." });
    inv = parcel.invoice || {};
  } else {
    parcel = { id: 0, trackingCode: "TEST", receiverName: "گیرنده‌ی آزمایشی", receiverCity: "تهران", paymentMethod: "PREPAID", deliveryMethod: "AT_TERMINAL", isReturnLoad: false };
    inv = { senderName: "فرستنده‌ی آزمایشی" };
  }
  const text = await arrivalSmsText(prisma, parcel, inv);
  const result = await sendSms(phone, text);
  const { confirmUrl } = require("../utils/confirmLink");
  res.json({
    sent: result.sent, reason: result.reason || null, detail: result.detail || null,
    explanation: result.sent ? "پیامک به ایران‌پیامک تحویل داده شد." : REASON_TEXT[result.reason] || "ارسال نشد.",
    message: text, link: confirmUrl(parcel), real: Boolean(code),
  });
}

module.exports = {
  sendTestConfirmSms,
  sendTestSms,
  getMasterSettings,
  setMasterSettings,
  listTemplates,
  upsertTemplate,
  deleteTemplate,
  getSuffixSettings,
  setGlobalSuffix,
  setCompanySuffixEnabled,
};
