const {
  testSoapCall, testDefaults, checkOutboundIp, testDeliveryCall,
  resolveDeliveryConfig, loadDeliveryRow, parseDeliveryParams, DEFAULT_DELIVERY_PARAMS,
} = require("../services/pakshoma.service");
const prisma = require("../config/prisma");
const { encryptSecret } = require("../utils/secretBox");
const { retryUnsent } = require("../services/deliveryCode.service");
const loadSvc = require("../services/pakshomaLoad.service");
const loadSync = require("../services/pakshomaLoadSync.service");

// مقادیر پیش‌فرض فرم تست (آدرس/نام کاربری از .env؛ رمز هیچ‌وقت به کلاینت نمی‌رود).
function getDefaults(req, res) {
  // آدرس/کاربر ثابت و پیش‌فرض‌اند؛ رمز هیچ‌وقت به کلاینت نمی‌رود.
  res.json({ ...testDefaults(), ...loadSvc.publicDefaults() });
}

// POST /api/admin/pakshoma-test/fetch-load  { dateKhoroj (yyyy-mm-dd میلادی), pelak }
// فقط SOAP، با آدرس/نام کاربری/رمز ثابت؛ ردیف‌های بار را برمی‌گرداند.
async function fetchLoad(req, res) {
  try {
    const { dateKhoroj, pelak } = req.body || {};
    const out = await loadSvc.fetchLoad({ dateKhoroj, pelak });
    const sync = await loadSync.applyLoads([{ dateKhoroj, pelak, items: out.items }]);
    res.json({ ok: true, ...out, sync, groups: loadSvc.groupByHavale(out.items).length });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message || "دریافت اطلاعات بار ناموفق بود." });
  }
}

// POST /api/admin/pakshoma-test/register-load  { dateKhoroj, pelak, partnerCompanyId, sendSms? }
// اطلاعات را دوباره مستقیم از پاکشوما می‌گیرد (نه از کلاینت) و به‌صورت یک فاکتور برای شرکت پاکشوما ثبت می‌کند.
async function registerLoad(req, res) {
  try {
    const { dateKhoroj, pelak, partnerCompanyId, sendSms } = req.body || {};
    if (!Number(partnerCompanyId)) return res.status(400).json({ ok: false, error: "شرکت پاکشوما را انتخاب کنید." });
    const data = await loadSvc.fetchLoad({ dateKhoroj, pelak });
    if (!data.items.length) return res.status(422).json({ ok: false, error: "پاکشوما برای این تاریخ و پلاک بازدهی نداشت؛ چیزی برای ثبت نیست." });
    const result = await loadSvc.registerLoadAsInvoice({
      items: data.items, dateKhoroj: String(dateKhoroj).trim(), pelak: String(pelak).trim(),
      partnerCompanyId, userId: req.user.id, sendSms: Boolean(sendSms),
    });
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message || "ثبت فاکتور ناموفق بود.", existingInvoiceId: err.existingInvoiceId });
  }
}

// POST /api/admin/pakshoma-test  { url?, username, password, dateKhoroj, pelak }
async function runTest(req, res) {
  const { url, username, password, dateKhoroj, pelak, mode } = req.body || {};
  const clean = (v) => (typeof v === "string" ? v.trim() : "");
  const u = clean(username);
  const d = clean(dateKhoroj);
  const p = clean(pelak);
  if (!u || typeof password !== "string" || !password || !d || !p) {
    return res.status(400).json({ error: "نام کاربری، رمز، تاریخ خروج و پلاک هر چهار لازم است." });
  }
  const result = await testSoapCall({ url: clean(url), username: u, password, dateKhoroj: d, pelak: p, mode: ["soap", "get"].includes(mode) ? mode : "json" });
  res.json(result);
}

async function getMyIp(req, res) {
  res.json(await checkOutboundIp());
}

// POST /api/admin/pakshoma-test/delivery-code  { url?, method?, namespace?, params?, username, password, havale, code }
// تست «تایید کد تحویل» با هر متد/پارامتری، بدون ذخیره در دیتابیس؛ برای پیدا کردن تنظیمات درستِ .env با پاکشوما.
async function runDeliveryTest(req, res) {
  const b = req.body || {};
  const clean = (v) => (typeof v === "string" ? v.trim() : "");
  if (!clean(b.havale) || !clean(b.code)) {
    return res.status(400).json({ error: "شماره حواله و کد تحویل لازم است." });
  }
  const result = await testDeliveryCall({
    url: clean(b.url), method: clean(b.method), ns: clean(b.namespace), soapAction: clean(b.soapAction),
    paramsText: typeof b.params === "string" ? b.params : "", username: clean(b.username), password: typeof b.password === "string" ? b.password : "",
    okRegex: clean(b.okRegex), failRegex: clean(b.failRegex),
    vars: { havale: clean(b.havale), code: clean(b.code), trackingCode: clean(b.havale), pelak: clean(b.pelak) },
  });
  res.json(result);
}

// ----- تنظیمات ذخیره‌شده‌ی تایید کد تحویل (فقط ادمین) -----
const PLACEHOLDERS = ["havale", "code", "pelak", "trackingCode", "receiptNumber", "bijakNumber", "invoiceNumber", "receiverName", "receiverPhone", "receiverCity", "driverName", "date", "user", "pass"];

function publicSettings(row) {
  const dc = resolveDeliveryConfig(row);
  return {
    settings: {
      url: row?.url || "", username: row?.username || "", hasPassword: Boolean(row?.passwordEnc),
      method: row?.method || "", namespace: row?.namespace || "", soapAction: row?.soapAction || "",
      params: row?.params || "", okRegex: row?.okRegex || "", failRegex: row?.failRegex || "",
      updatedAt: row?.updatedAt || null,
    },
    // مقدارهای نهایی (ذخیره‌شده یا .env) برای نمایش در فرم؛ رمز هرگز برنمی‌گردد.
    effective: { url: dc.url, username: dc.user, method: dc.method, namespace: dc.ns, params: dc.params, passwordFrom: dc.passFrom },
    status: { configured: dc.configured, missing: dc.missing },
    defaultParams: DEFAULT_DELIVERY_PARAMS,
    placeholders: PLACEHOLDERS,
  };
}

async function getDeliverySettings(req, res) {
  res.json(publicSettings(await loadDeliveryRow()));
}

async function saveDeliverySettings(req, res) {
  const b = req.body || {};
  const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const data = {
    url: str(b.url, 500), username: str(b.username, 200), method: str(b.method, 200), namespace: str(b.namespace, 300),
    soapAction: str(b.soapAction, 500), params: str(b.params, 4000), okRegex: str(b.okRegex, 500), failRegex: str(b.failRegex, 500),
  };
  const bad = (m) => res.status(400).json({ error: m });
  if (data.url && !/^https?:\/\//i.test(data.url)) return bad("آدرس سرویس باید با http:// یا https:// شروع شود.");
  if (data.method && !/^[A-Za-z_][\w.-]*$/.test(data.method)) return bad("نام متد فقط می‌تواند حروف انگلیسی، عدد، _ و . باشد.");
  if (data.params) {
    try { parseDeliveryParams(data.params); } catch (err) { return bad(err.message); }
  }
  for (const [k, label] of [["okRegex", "عبارت «درست»"], ["failRegex", "عبارت «نادرست»"]]) {
    if (data[k]) {
      try { new RegExp(data[k], "i"); } catch { return bad(`${label} یک عبارت منظم (regex) معتبر نیست.`); }
    }
  }
  // رمز: خالی = بدون تغییر، clearPassword = پاک کردن، مقدار = رمزنگاری و ذخیره
  const update = { ...data };
  if (b.clearPassword) update.passwordEnc = null;
  else if (typeof b.password === "string" && b.password) {
    try { update.passwordEnc = encryptSecret(b.password); } catch (err) { return res.status(500).json({ error: err.message }); }
  }
  const row = await prisma.pakshomaDeliverySettings.upsert({ where: { id: 1 }, update, create: { id: 1, ...update } });
  // کدهایی که قبلاً به‌خاطر نبودن تنظیمات ارسال نشده بودند همین حالا (در پس‌زمینه) فرستاده می‌شوند.
  setImmediate(() => retryUnsent().catch((err) => console.error("🔑 ارسال خودکار کدهای معوق:", err.message)));
  res.json(publicSettings(row));
}

async function fetchBatch(req, res) {
  res.json(await loadSync.fetchBatch(loadSync.validateLoads(req.body?.loads)));
}

async function getSchedule(req, res) {
  res.json(await loadSync.getSchedule());
}

async function saveSchedule(req, res) {
  res.json(await loadSync.saveSchedule(req.body || {}));
}

module.exports = { fetchBatch, getSchedule, saveSchedule, fetchLoad, registerLoad, getDefaults, runTest, getMyIp, runDeliveryTest, getDeliverySettings, saveDeliverySettings };
