// ---------------------------------------------------------------------
// سرویس ارسال پیامک - وصل به پنل ایران پیامک (panel.iranpayamak.com)
// ---------------------------------------------------------------------
// طبق مستندات رسمی (docs.iranpayamak.com/send-simple-sms):
//   POST https://api.iranpayamak.com/ws/v1/sms/simple
//   Header: Api-Key: <کلید از پنل ← وب‌سرویس/API Key>
//   Body: { text, line_number, recipients: [...], number_format: "english" }
//
// این دو متغیر محیطی را روی سرور (.env) پر کنید:
//   SMS_ENABLED=true
//   SMS_API_KEY=...           (از پنل ایران‌پیامک، قسمت وب‌سرویس/API)
//   SMS_LINE_NUMBER=...       (شماره خط ارسال‌کننده‌ی همون پنل)
// تا این موقع پر نشده باشن (یا SMS_ENABLED=true نباشه)، فقط توی لاگ سرور
// چاپ می‌شه (شبیه‌سازی) و درخواستی به بیرون نمی‌ره.
// ---------------------------------------------------------------------

// بقیه‌ی سرویس‌های HTTP این پروژه (مثلاً neshan.service.js) هم از ماژول
// درونیِ https استفاده می‌کنند نه axios - همین روش رو نگه داشتم تا
// dependency جدیدی به package.json اضافه نشه.
const https = require("https");
const { normalizeIranMobile } = require("../utils/phone");
const { finalStage } = require("../utils/stages");
const { computeParcelTotal } = require("../utils/pricing");
const prismaClient = require("../config/prisma");
const { confirmUrl } = require("../utils/confirmLink");

const SMS_ENABLED = process.env.SMS_ENABLED === "true"; // فعلاً پیش‌فرض خاموش (فقط شبیه‌سازی/لاگ)
const SMS_API_KEY = process.env.SMS_API_KEY;
const SMS_LINE_NUMBER = process.env.SMS_LINE_NUMBER;
const SMS_API_HOST = "api.iranpayamak.com";
const SMS_API_PATH = "/ws/v1/sms/simple";

// قالب‌های پیامک - هرکدام را می‌شود از طریق متغیر محیطی هم‌نام عوض کرد،
// بدون نیاز به تغییر کد. جای‌گزین‌ها با {اسم} مشخص شده‌اند.
const TEMPLATES = {
  NEW_TICKET:
    process.env.SMS_TEMPLATE_NEW_TICKET ||
    "تیکت پشتیبانی جدید از {companyName} ثبت شد: «{title}» (کد: {ticketCode})",
  TICKET_ANSWERED:
    process.env.SMS_TEMPLATE_TICKET_ANSWERED ||
    "تیکت شما (کد: {ticketCode}) پاسخ داده شد. برای مشاهده به پنل خود مراجعه کنید.",
  PASSWORD_RESET_OTP:
    process.env.SMS_TEMPLATE_PASSWORD_RESET_OTP ||
    "کد بازیابی رمز عبور شما در پنل بارنو: {code} (تا {minutes} دقیقه معتبر است)",
};

function fillTemplate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ""));
}

// تابع اصلی ارسال - به پنل ایران‌پیامک وصل است.
// کلید اصلی پنل SMS + تاریخ شروع پیامک فاکتورهای فاکس‌پرو (کش ۵ ثانیه‌ای).
let gateCache = null;
let gateCacheAt = 0;
async function getSmsGate() {
  if (gateCache && Date.now() - gateCacheAt < 5000) return gateCache;
  let s = await prismaClient.smsSettings.findUnique({ where: { id: 1 } });
  if (!s) s = await prismaClient.smsSettings.create({ data: { id: 1 } });
  if (!s.foxproStartAt) {
    s = await prismaClient.smsSettings.update({ where: { id: 1 }, data: { foxproStartAt: new Date() } });
  }
  gateCache = { enabled: s.enabled !== false, foxproStartAt: s.foxproStartAt };
  gateCacheAt = Date.now();
  return gateCache;
}
function invalidateSmsGateCache() {
  gateCache = null;
}

// نتیجه: { sent, reason?, detail? }. reason یکی از: NO_PHONE | ENV_DISABLED |
// NO_API_KEY | PANEL_DISABLED | API_ERROR. فراخواننده‌های قدیمی نتیجه را نادیده
// می‌گیرند؛ دکمه‌ی «پیامک آزمایشی» پنل SMS از آن برای تشخیص علت استفاده می‌کند.
async function sendSms(rawPhone, message) {
  if (!rawPhone) return { sent: false, reason: "NO_PHONE" };
  // شماره‌های فارسی/با +98 را به 09xxxxxxxxx تبدیل می‌کند؛ اگر موبایل معتبر
  // نبود همان مقدار خام می‌ماند تا خطای واقعی در لاگ دیده شود.
  const phone = normalizeIranMobile(rawPhone) || rawPhone;
  if (!SMS_ENABLED) {
    console.log(`📱 [شبیه‌سازی پیامک - SMS_ENABLED خاموش است] به ${phone}: ${message}`);
    return { sent: false, reason: "ENV_DISABLED" };
  }
  if (!SMS_API_KEY || !SMS_LINE_NUMBER) {
    console.error(`📱 پیامک ارسال نشد: SMS_API_KEY یا SMS_LINE_NUMBER روی سرور تنظیم نشده. (گیرنده: ${phone})`);
    return { sent: false, reason: "NO_API_KEY" };
  }
  // کلید اصلی «ارسال پیامک» در پنل SMS - خاموش باشد هیچ پیامکی نمی‌رود.
  try {
    const gate = await getSmsGate();
    if (!gate.enabled) {
      console.log(`📱 [پیامک از پنل SMS خاموش است] به ${phone} ارسال نشد.`);
      return { sent: false, reason: "PANEL_DISABLED" };
    }
  } catch (err) {
    console.error("📱 خواندن تنظیمات پنل SMS ناموفق بود:", err.message);
  }
  const payload = JSON.stringify({
    text: message,
    line_number: SMS_LINE_NUMBER,
    recipients: [phone],
    number_format: "english",
  });

  try {
    const body = await postJson(payload);
    console.log(`📱 پیامک به ${phone} تحویل ایران‌پیامک شد.`);
    return { sent: true, detail: String(body).slice(0, 300) };
  } catch (err) {
    // خطای ارسال پیامک نباید کل عملیات اصلی (تغییر مرحله، جواب تیکت و...)
    // را متوقف کند - فقط لاگ می‌شود.
    console.error(`📱 خطا در ارسال پیامک به ${phone}:`, err.message);
    return { sent: false, reason: "API_ERROR", detail: err.message };
  }
}

function postJson(payload) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: SMS_API_HOST,
        path: SMS_API_PATH,
        method: "POST",
        headers: {
          Accept: "application/json",
          "Api-Key": SMS_API_KEY,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
        timeout: 10000,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 300)}`));
          }
          resolve(body);
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("درخواست به ایران‌پیامک بیش از حد طول کشید")));
    req.on("error", (err) => reject(new Error(`خطای اتصال به ایران‌پیامک: ${err.message}`)));
    req.write(payload);
    req.end();
  });
}

// کلید قالب‌های پیامک (SmsTemplate.stage):
//   ۱ تا ۴: مرحله‌های مرسوله‌ی عادی (برای گیرنده)
//   ۱۲ تا ۱۵: مرحله‌های ۲ تا ۵ «بار برگشتی» (برای گیرنده؛ مرحله‌ی ۱ بار برگشتی همان قالب ۱ است)
//   ۱۰۰: پیامک «تحویل کامل» برای فرستنده‌ی آن گیرنده (هم عادی هم برگشتی؛ مرحله‌ی آخر)
const SENDER_DELIVERED_KEY = 100;

// نوع متن هر قالب: DEFAULT برای همه؛ بقیه فقط وقتی استفاده می‌شوند که با مرسوله بخوانند.
//   PREPAID/POSTPAID = پیش‌کرایه/پس‌کرایه ، TERMINAL/ADDRESS = تحویل در باربری/تحویل در محل ، و چهار ترکیب.
// اولویت (از اختصاصی به عمومی): ترکیبی ← نحوه‌ی تحویل ← نوع کرایه ← DEFAULT؛ و همه‌ی این‌ها اول در قالب‌های
// خودِ شرکت، بعد در قالب‌های کلی.
const TEMPLATE_VARIANTS = [
  "DEFAULT", "PREPAID", "POSTPAID", "TERMINAL", "ADDRESS",
  "PREPAID_TERMINAL", "PREPAID_ADDRESS", "POSTPAID_TERMINAL", "POSTPAID_ADDRESS",
];
const PAYMENT_TEXT = { PREPAID: "پیش‌کرایه", POSTPAID: "پس‌کرایه" };
const DELIVERY_TEXT = { AT_TERMINAL: "تحویل در باربری", AT_ADDRESS: "تحویل در محل" };

function variantOrder(parcel) {
  const pay = parcel.paymentMethod === "POSTPAID" || parcel.paymentMethod === "PREPAID" ? parcel.paymentMethod : null;
  const del = parcel.deliveryMethod === "AT_TERMINAL" ? "TERMINAL" : parcel.deliveryMethod === "AT_ADDRESS" ? "ADDRESS" : null;
  const order = [];
  if (pay && del) order.push(`${pay}_${del}`);
  if (del) order.push(del);
  if (pay) order.push(pay);
  order.push("DEFAULT");
  return order;
}

// متغیرهای قابل‌استفاده در متن پیامک
function smsVars(parcel, inv) {
  const total = computeParcelTotal(parcel);
  return {
    trackingCode: parcel.trackingCode,
    city: parcel.receiverCity || "",
    receiverName: parcel.receiverName || "",
    bijakNumber: parcel.bijakNumber || "",
    // لینک صفحه‌ی «تایید دریافت بار» (مخصوص پیامک مرحله‌ی رسید به مقصد)
    confirmLink: confirmUrl(parcel),
    senderName: parcel.pickupSender || inv?.senderName || "",
    paymentMethod: PAYMENT_TEXT[parcel.paymentMethod] || "",
    deliveryMethod: DELIVERY_TEXT[parcel.deliveryMethod] || "",
    // مبلغ کل این گیرنده (کرایه + ارزش افزوده + ...)؛ برای پیامک پس‌کرایه. واحد پول را خودتان در متن بنویسید.
    amount: total > 0 ? Math.round(total).toLocaleString("fa-IR") : "",
  };
}
const ALLOWED_TEMPLATE_KEYS = [1, 2, 3, 4, 12, 13, 14, 15, SENDER_DELIVERED_KEY];
const smsStageKey = (stage, isReturn) => (isReturn && stage >= 2 ? 10 + stage : stage);

// فقط وقتی برای یک کلید «اصلاً ردیفی در پنل نیست» استفاده می‌شود (ردیف خاموش = پیامک نمی‌رود).
// مرحله‌ی ۲ بار برگشتی و پیامک فرستنده طبق خواسته باید همیشه پیامک داشته باشند.
const ARRIVAL_CONFIRM_LINE = "هنگامی که بار شما به دستتان رسید، در این لینک وارد شوید و تایید کنید:\n{confirmLink}";
const DEFAULT_STAGE_TEMPLATES = {
  // «رسید به مقصد» (عادی: ۳ ، برگشتی: ۱۴) - فقط وقتی هیچ ردیفی در پنل نیست؛ لینک تایید دریافت همیشه همراهش است.
  3: `بار شما با کد رهگیری {trackingCode} به مقصد رسید.\n${ARRIVAL_CONFIRM_LINE}`,
  14: `بار شما با کد رهگیری {trackingCode} به مقصد رسید.\n${ARRIVAL_CONFIRM_LINE}`,
  12: "بار برگشتی شما با کد رهگیری {trackingCode} تحویل گرفته شد.",
  [SENDER_DELIVERED_KEY]: "بار ارسالی شما به {receiverName} ({city}) با کد رهگیری {trackingCode} تحویل داده شد.",
};

// کلید اصلی پنل SMS + فاکتورهای قدیمیِ فاکس‌پرو: مرسوله‌ی واردشده از فاکس‌پرو فقط وقتی پیامک می‌گیرد که
// تاریخ ثبتش (createdAt = تاریخ فاکتور در فاکس‌پرو) از «تاریخ شروع پیامک» قدیمی‌تر نباشد.
async function passesGate(parcel, tag, manual) {
  const gate = await getSmsGate();
  if (!gate.enabled) {
    console.log(`📱 [${tag}] پیامک نرفت: کلید اصلی پنل SMS خاموش است.`);
    return false;
  }
  const isFoxpro = parcel.foxproRowId !== null && parcel.foxproRowId !== undefined;
  if (!manual && isFoxpro && parcel.createdAt) {
    const cutoff = new Date(gate.foxproStartAt);
    cutoff.setHours(0, 0, 0, 0);
    if (new Date(parcel.createdAt) < cutoff) {
      console.log(`📱 [${tag}] پیامک نرفت: فاکتور قدیمی فاکس‌پرو است (قبل از تاریخ شروع پیامک).`);
      return false;
    }
  }
  return true;
}

// بعضی صدازننده‌ها فقط partnerCompanyId فاکتور را می‌دهند؛ بقیه‌ی اطلاعات لازم را از دیتابیس می‌خوانیم.
async function loadInvoiceInfo(prisma, parcel) {
  let invoice = parcel.invoice;
  if ((invoice?.senderPhone === undefined || invoice?.partnerCompanyId === undefined || invoice?.senderName === undefined) && parcel.invoiceId) {
    invoice = await prisma.invoice.findUnique({
      where: { id: parcel.invoiceId },
      select: { partnerCompanyId: true, senderPhone: true, senderName: true },
    });
  }
  return { partnerCompanyId: invoice?.partnerCompanyId ?? null, senderPhone: invoice?.senderPhone ?? null, senderName: invoice?.senderName ?? "" };
}

// قالب مخصوص شرکت، و در نبودش قالب پیش‌فرض کلی (partnerCompanyId = null).
// توجه: findUnique با null در کلید یکتای ترکیبی در Prisma خطا می‌دهد، برای همین findFirst.
async function loadTemplate(prisma, key, partnerCompanyId, parcel = {}) {
  const order = variantOrder(parcel);
  const scopes = partnerCompanyId ? [partnerCompanyId, null] : [null];
  for (const scope of scopes) {
    const rows = await prisma.smsTemplate.findMany({ where: { stage: key, partnerCompanyId: scope, variant: { in: order } } });
    for (const v of order) {
      const row = rows.find((r) => (r.variant || "DEFAULT") === v);
      if (row) return row;
    }
  }
  return null;
}

// متن نهایی: ردیف فعال پنل، یا (فقط اگر هیچ ردیفی نیست) متن پیش‌فرضِ داخلی؛ null یعنی پیامک نرود.
function resolveTemplateText(template, key) {
  if (!template) return DEFAULT_STAGE_TEMPLATES[key] || null;
  if (!template.isActive || !template.message) return null;
  return template.message;
}

// پیامکِ هر مرحله از پنل SMS (جدول SmsTemplate) مدیریت می‌شود، نه از متغیر محیطی - چون باید هم قابل تغییر از
// پنل باشد و هم بتواند برای هر شرکت طرف قرارداد جدا تنظیم شود. اول override همین شرکت، بعد پیش‌فرض کلی.
// پیامک مرحله برای «گیرنده‌ی بار» می‌رود (receiverPhone). در مرحله‌ی آخر (تحویل) یک پیامک جدا هم برای
// «فرستنده‌ی» همان گیرنده می‌رود (نگاه کنید به notifySenderDelivered).
// متن واقعی پیامک «رسید به مقصد» (طبق پنل SMS + جمله‌ی لینک تایید) برای یک مرسوله؛ برای تست دستی از پنل.
async function arrivalSmsText(prisma, parcel, inv = {}) {
  const isReturn = Boolean(parcel.isReturnLoad);
  const key = smsStageKey(finalStage(isReturn) - 1, isReturn);
  const template = await loadTemplate(prisma, key, inv.partnerCompanyId || null, parcel);
  let text = resolveTemplateText(template, key) || DEFAULT_STAGE_TEMPLATES[key];
  if (!/\{confirmLink\}/.test(text)) text = `${text}\n${ARRIVAL_CONFIRM_LINE}`;
  return fillTemplate(text, smsVars(parcel, inv));
}

async function notifyReceiverStage(prisma, parcel, stage, { manual = false } = {}) {
  const isReturn = Boolean(parcel.isReturnLoad);
  const key = smsStageKey(stage, isReturn);
  const tag = `${parcel.trackingCode || parcel.id || "?"} مرحله ${stage}${isReturn ? " (برگشتی)" : ""}`;
  const receiverMobile = normalizeIranMobile(parcel.receiverPhone)||normalizeIranMobile(parcel.receiverTel);
  if (!receiverMobile) {
    console.log(`📱 [${tag}] پیامک نرفت: شماره‌ی گیرنده موبایل معتبر نیست (${parcel.receiverPhone || "خالی"}).`);
    return { sent: false, reason: "INVALID_PHONE" };
  }
  if (!(await passesGate(parcel, tag, manual))) return { sent: false, reason: "GATE" };

  const inv = await loadInvoiceInfo(prisma, parcel);
  const partnerCompanyId = inv.partnerCompanyId;

  // اگر شماره‌ی گیرنده همان شماره‌ی تماس خود شرکت همکار یا شماره‌ی فرستنده‌ی فاکتور بود، پیامک مرحله برایش نمی‌رود.
  const blocked = new Set();
  if (partnerCompanyId) {
    const company = await prisma.partnerCompany.findUnique({ where: { id: partnerCompanyId }, select: { contactPhone: true } });
    const m = normalizeIranMobile(company?.contactPhone);
    if (m) blocked.add(m);
  }
  const senderMobile = normalizeIranMobile(inv.senderPhone);
  if (senderMobile) blocked.add(senderMobile);
  if (blocked.has(receiverMobile) && !(parcel.pickupSender?.trim() && parcel.pickupSender.trim() !== inv.senderName?.trim() && receiverMobile!==senderMobile)) {
    console.log(`📱 [${tag}] پیامک نرفت: شماره‌ی گیرنده با شماره‌ی تماس شرکت یا فرستنده یکی است.`);
    return { sent: false, reason: "SAME_AS_SENDER" };
  }

  const template = await loadTemplate(prisma, key, partnerCompanyId, parcel);
  const text = resolveTemplateText(template, key);
  if (!text) {
    console.log(`📱 [${tag}] پیامک نرفت: برای این مرحله متن فعال در پنل SMS ثبت نشده (نه برای شرکت، نه پیش‌فرض کلی).`);
    return { sent: false, reason: "NO_TEMPLATE" };
  }

  // پیامک «رسید به مقصد» همیشه لینک تایید دریافت دارد؛ اگر متن پنل {confirmLink} نداشت، جمله‌ی لینک به انتهایش اضافه می‌شود.
  let finalText = text;
  if (stage === finalStage(isReturn) - 1 && !/\{confirmLink\}/.test(finalText)) finalText = `${finalText}\n${ARRIVAL_CONFIRM_LINE}`;
  let message = fillTemplate(finalText, smsVars(parcel, inv));

  // متن ثابت اختیاری - فقط اگر خودِ شرکت این گیرنده تیک «افزودن متن ثابت» را زده باشد به انتهای پیامک اضافه می‌شود.
  if (partnerCompanyId) {
    const company = await prisma.partnerCompany.findUnique({ where: { id: partnerCompanyId } });
    if (company?.smsSuffixEnabled) {
      const settings = await prisma.smsSettings.findUnique({ where: { id: 1 } });
      if (settings?.globalSuffix) message = `${message}\n${settings.globalSuffix}`;
    }
  }

  const result = await sendSms(receiverMobile, message);
  return { ...result, message };
}

// وقتی یک گیرنده به مرحله‌ی آخر (تحویل داده شد) رسید، به «فرستنده‌ی» همان گیرنده پیامک می‌رود.
// شماره‌ی فرستنده: Invoice.senderPhone؛ اگر خالی بود شماره‌ی تماس شرکت همکار (PartnerCompany.contactPhone).
async function notifySenderDelivered(prisma, parcel, { manual = false } = {}) {
  const tag = `${parcel.trackingCode || parcel.id || "?"} تحویل کامل ← فرستنده`;
  if (!(await passesGate(parcel, tag, manual))) return;

  const inv = await loadInvoiceInfo(prisma, parcel);
  let mobile = normalizeIranMobile(inv.senderPhone);
  if (!mobile && inv.partnerCompanyId) {
    const company = await prisma.partnerCompany.findUnique({ where: { id: inv.partnerCompanyId }, select: { contactPhone: true } });
    mobile = normalizeIranMobile(company?.contactPhone);
  }
  if (!mobile) {
    console.log(`📱 [${tag}] پیامک نرفت: شماره‌ی موبایل فرستنده (و تماس شرکت) ثبت نشده.`);
    return;
  }
  if (mobile === normalizeIranMobile(parcel.receiverPhone)) {
    console.log(`📱 [${tag}] پیامک نرفت: شماره‌ی فرستنده با گیرنده یکی است (پیامک تحویل برای گیرنده رفته).`);
    return;
  }

  const template = await loadTemplate(prisma, SENDER_DELIVERED_KEY, inv.partnerCompanyId, parcel);
  const text = resolveTemplateText(template, SENDER_DELIVERED_KEY);
  if (!text) {
    console.log(`📱 [${tag}] پیامک نرفت: متن «تحویل کامل به فرستنده» در پنل SMS خاموش است.`);
    return;
  }
  const message = fillTemplate(text, smsVars(parcel, inv));
  await sendSms(mobile, message);
}

// هر بار مرحله‌ی یک مرسوله عوض شد صدا زده می‌شود: پیامک مرحله برای گیرنده، و اگر مرحله‌ی آخر بود
// پیامک تحویل کامل برای فرستنده. دو پیامک مستقل‌اند؛ خطای یکی جلوی دیگری را نمی‌گیرد.
async function notifyStageChange(prisma, parcel, stage, opts = {}) {
  let result={sent:false,reason:"API_ERROR"};
  try {
    result=await notifyReceiverStage(prisma, parcel, stage, opts);
  } catch (err) {
    console.error("📱 خطا در پیامک مرحله (گیرنده):", err.message);
  }
  if (stage === finalStage(Boolean(parcel.isReturnLoad))) {
    try {
      await notifySenderDelivered(prisma, parcel, opts);
    } catch (err) {
      console.error("📱 خطا در پیامک تحویل کامل (فرستنده):", err.message);
    }
  }
  return {sent:!!result?.sent,reason:result?.reason};
}

// وقتی فاکتوری دستی ثبت یا توسط ادمین تایید شد (یا از فاکس‌پرو تازه آمد)، گیرنده‌های آن «مرحله‌ی اول» خود را
// دارند و طبق پنل SMS (اگر متن آن مرحله فعال باشد) پیامک می‌گیرند. برای «بار برگشتی» مرحله‌ی اول عملاً ۲
// («بار تحویل گرفته شد») است، پس پیامک همان مرحله می‌رود. عمداً برای فاکتورهای قدیمی فاکس‌پرو (قبل از تاریخ
// شروع پیامک) فرستاده نمی‌شود (در passesGate).
function notifyParcelsRegistered(prisma, parcels) {
  (async () => {
    for (const p of parcels || []) {
      try {
        const stage = p.isReturnLoad ? Number(p.stage)||1 : 1;
        await notifyStageChange(prisma, p, stage);
      } catch (err) {
        console.error("📱 خطا در پیامک مرحله ثبت:", err.message);
      }
    }
  })();
}

// وقتی تیکت جدید ثبت شد یا شرکت پیام جدیدی به تیکت اضافه کرد - به همه‌ی
// کارمندان/ادمین‌های دارای شماره تماس فعال اطلاع می‌دهد.
// staff (اختیاری): فهرست کارکنانی که باید پیامک بگیرند (با رعایت محدودیت شهرِ کارمندها). اگر نیاید به همه‌ی ادمین/کارمندها.
async function notifyStaffNewTicket(prisma, { companyName, title, ticketCode, staff }) {
  const list =
    staff ||
    (await prisma.user.findMany({
      where: { role: { in: ["ADMIN", "EMPLOYEE"] }, isActive: true },
      select: { phone: true },
    }));
  const message = fillTemplate(TEMPLATES.NEW_TICKET, { companyName, title, ticketCode });
  await Promise.all(list.filter((u) => u.phone).map((u) => sendSms(u.phone, message)));
}

// وقتی کارمند/ادمین به تیکت پاسخ داد - به شرکت/مشتری اطلاع می‌دهد.
async function notifyCompanyTicketAnswered(phone, { ticketCode }) {
  if (!phone) return;
  const message = fillTemplate(TEMPLATES.TICKET_ANSWERED, { ticketCode });
  await sendSms(phone, message);
}

// کد یک‌بارمصرف «فراموشی رمز عبور» را پیامک می‌کند.
async function sendPasswordResetOtp(phone, { code, minutes }) {
  if (!phone) return;
  const message = fillTemplate(TEMPLATES.PASSWORD_RESET_OTP, { code, minutes });
  await sendSms(phone, message);
}

module.exports = {
  sendSms,
  TEMPLATE_VARIANTS,
  ALLOWED_TEMPLATE_KEYS,
  SENDER_DELIVERED_KEY,
  smsStageKey,
  notifyStageChange,
  notifySenderDelivered,
  notifyReceiverStage,
  arrivalSmsText,
  getSmsGate,
  invalidateSmsGateCache,
  notifyParcelsRegistered,
  notifyStaffNewTicket,
  notifyCompanyTicketAnswered,
  sendPasswordResetOtp,
};
