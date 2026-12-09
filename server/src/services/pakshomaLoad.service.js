// ---------------------------------------------------------------------
// دریافت خودکار «اطلاعات بار» از وب‌سرویس SOAP پاکشوما با «تاریخ خروج + پلاک»
//   متد: spGetRetailCarrierbarno  ←  PFMWebService/Bijack.asmx   (فقط SOAP XML)
//   آدرس سرویس همیشه ثابت است (http://2.57.3.86:5780/PFMWebService/Bijack.asmx)؛ نام کاربری/رمز/مهلت از .env قابل تغییرند:
//     PAKSHOMA_USER / PAKSHOMA_PASS / PAKSHOMA_TIMEOUT_MS
//
//   خروجی fetchLoad: { items:[...ردیف‌های کالا], totalCount, message, raw }
//   registerLoadAsInvoice: همان ردیف‌ها را به‌صورت «یک فاکتور برای شرکت پاکشوما» ثبت می‌کند
//   (هر شماره حواله = یک گیرنده/مرسوله).
// ---------------------------------------------------------------------
const prisma = require("../config/prisma");
const { buildEnvelope, splitJsonPrefix, unescapeXml, SOAP_ACTION } = require("./pakshoma.service");
const { normalizeRef } = require("../utils/refs");

const DEFAULT_URL = "http://2.57.3.86:5780/PFMWebService/Bijack.asmx";

function loadConfig() {
  return {
    url: DEFAULT_URL, // ثابت: همیشه همین آدرس (مستقل از .env)
    user: process.env.PAKSHOMA_USER || "",
    pass: process.env.PAKSHOMA_PASS || "",
    timeoutMs: Number(process.env.PAKSHOMA_TIMEOUT_MS) || 20000,
  };
}

function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const tehranDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date(ms));

function addGregorian(items) {
  return items.slice(0, 2000).map((it) => {
    const m = /\/Date\((-?\d+)/.exec(it?.date || "");
    return m && !it.dateGregorian ? { ...it, dateGregorian: tehranDate(Number(m[1])) } : it;
  });
}

// اگر نتیجه داخل یک تگ XML (به‌صورت متن/اسکیپ‌شده) برگشته باشد، آرایه‌ی JSON را از آن بیرون می‌کشد.
function itemsFromXmlText(xml) {
  const re = /<([A-Za-z_][\w:.-]*)(?:\s[^>]*)?>([^<]+)<\/\1>/g; // فقط تگ‌های درونی (بدون زیرتگ)
  let m;
  while ((m = re.exec(xml))) {
    const text = unescapeXml(m[2]).trim();
    if (text[0] !== "[" && text[0] !== "{") continue;
    try {
      let obj = JSON.parse(text);
      if (obj && !Array.isArray(obj) && typeof obj.Data === "string") obj = JSON.parse(obj.Data);
      else if (obj && !Array.isArray(obj) && Array.isArray(obj.Data)) obj = obj.Data;
      if (Array.isArray(obj)) return obj;
    } catch { /* تگ بعدی */ }
  }
  return null;
}

async function fetchLoad({ dateKhoroj, pelak }) {
  const cfg = loadConfig();
  const date = String(dateKhoroj || "").trim();
  const plate = normalizeRef(pelak);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw fail(400, "تاریخ خروج معتبر نیست.");
  if (!plate) throw fail(400, "پلاک را وارد کنید.");

  if (!cfg.user || !cfg.pass) throw fail(503, "تنظیمات نام کاربری و رمز پاکشوما کامل نیست.");

  let res;
  const startedAt = Date.now();
  try {
    res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: SOAP_ACTION },
      body: buildEnvelope({ user: cfg.user, pass: cfg.pass, dateKhoroj: date, pelak: plate }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch (err) {
    const why = err?.name === "TimeoutError" ? "مهلت پاسخ تمام شد" : err?.cause?.code || err?.cause?.errors?.[0]?.code || err?.message || "خطای شبکه";
    throw fail(502, `اتصال به سرویس پاکشوما برقرار نشد (${why}). اگر آیپی سرور در فایروال پاکشوما مجاز نیست، از «نمایش آیپی خروجی» پایین صفحه استفاده کنید.`);
  }
  const text = await res.text();
  const fault = /<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i.exec(text)?.[1]?.trim();
  const { payload, rest } = splitJsonPrefix(text);
  if (fault) throw fail(502, `خطا از سرویس پاکشوما: ${unescapeXml(fault).slice(0, 300)}`);
  if (!res.ok) throw fail(502, `پاسخ خطا از پاکشوما (HTTP ${res.status}).`);
  if (payload?.success === false) throw fail(422, payload.message ? `پاکشوما: ${payload.message}` : "پاکشوما درخواست را نپذیرفت.");

  let items = payload?.items;
  if (!Array.isArray(items)) items = itemsFromXmlText(rest || text);
  items = Array.isArray(items) ? addGregorian(items) : [];

  return {
    items,
    totalCount: payload?.totalCount ?? items.length,
    message: payload?.message || "",
    durationMs: Date.now() - startedAt,
    status: res.status,
    raw: text.slice(0, 20000),
  };
}

// ----------------------------- ثبت به‌عنوان فاکتور -----------------------------
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const arabicToPersian = (s) => String(s ?? "").replace(/ي/g, "ی").replace(/ك/g, "ک");

function customerCodeOf(orderInfo) {
  const m = /کد\s*مشتری\s*:?\s*(\d+)/.exec(arabicToPersian(orderInfo));
  return m ? m[1] : null;
}

// هر «شماره حواله» (OrderNumber) = یک مرسوله/گیرنده.
function groupByHavale(items) {
  const groups = new Map();
  for (const it of items) {
    const key = normalizeRef(it.OrderNumber || it.Number || it.ShippingOrderID);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { havale: key, head: it, rows: [] });
    groups.get(key).rows.push(it);
  }
  return [...groups.values()];
}

const VEHICLE_TYPES = new Set(["NISSAN", "KHAVAR", "TAK", "TEN_WHEEL", "TRAILER"]);
const toIsoOrUndef = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : undefined);

// یک گروه (= یک شماره حواله) -> یک مرسوله‌ی کامل. همه‌ی فیلدهای پاکشوما جای مشخص دارند:
//   GirandehName/telephoneGirandeh/city/Province/NeshaniGirandeh -> گیرنده   |   OrderNumber -> شماره حواله
//   partname/Productnumber/Quantity/EffectiveNetPrice -> هر قلم کالا (title / productCode / quantity / goodsValue)
//   kerayehaml -> شیوه‌ی پرداخت (شرکت = پیش‌کرایه، مشتری = پس‌کرایه)   |   CarrierName -> باربری   |   PELAK -> پلاک
//   Number / IssuPermitNumber / transportername / groupname / OrderInfo / VehicleType... -> یادداشت (و نوع وسیله اگر معتبر بود)
function parcelFromGroup(g, { dateKhoroj, pelak }) {
  const h = g.head;
  const city = clean(h.city);
  const addr = clean(h.NeshaniGirandeh);
  const province = clean(arabicToPersian(h.Province).replace(/^استان\s+/, ""));
  // آدرس پاکشوما معمولاً خودش استان/شهر را دارد؛ فقط اگر نداشت اضافه می‌کنیم.
  const fullAddress = city && addr.includes(city)
    ? addr
    : [province && `استان ${province}`, city, addr].filter(Boolean).join("، ");
  const payerText = arabicToPersian(h.kerayehaml);
  const payerIsCustomer = /مشتری/.test(payerText);

  const items = g.rows.map((r) => {
    const quantity = Number(r.Quantity) || 0;
    const goodsValue = Number(r.EffectiveNetPrice) || 0;
    const code = clean(r.Productnumber);
    return {
      title: clean(r.partname) || "کالا",
      quantity,
      goodsValue,
      unitPrice: quantity > 0 && goodsValue ? Math.round(goodsValue / quantity) : null,
      ...(code ? { productCode: code } : {}),
      trackingNo: clean(r.Number) || null, // شماره تحویل پاکشوما
    };
  });

  const vt = String(h.VehicleType || "").trim().toUpperCase();
  const groupNames = [...new Set(g.rows.map((r) => clean(r.groupname)).filter(Boolean))];
  const notes = [
    h.Number ? `شماره تحویل پاکشوما: ${h.Number}` : "",
    h.IssuPermitNumber ? `شماره مجوز خروج: ${h.IssuPermitNumber}` : "",
    h.kerayehaml ? `کرایه بعهده‌ی: ${clean(h.kerayehaml)}` : "",
    clean(h.transportername) ? `حمل‌کننده: ${clean(h.transportername)}` : "",
    groupNames.length ? `گروه کالا: ${groupNames.join("، ")}` : "",
    clean(h.OrderInfo),
  ].filter(Boolean).join(" | ").slice(0, 2000);

  return {
    receiverName: clean(h.GirandehName) || "نامشخص",
    receiverPhone: clean(h.telephoneGirandeh) || undefined,
    receiverCity: city || undefined,
    receiverAddress: fullAddress || undefined,
    items,
    paymentMethod: payerIsCustomer ? "POSTPAID" : "PREPAID",
    deliveryMethod: "AT_TERMINAL",
    havaleNumber: g.havale.slice(0, 100),
    customerCode: customerCodeOf(h.OrderInfo) || undefined,
    carrierName: clean(h.CarrierName) || undefined,
    vehiclePlate: normalizeRef(h.PELAK) || pelak,
    vehicleType: VEHICLE_TYPES.has(vt) ? vt : undefined,
    dispatchDate: toIsoOrUndef(dateKhoroj),
    notes: notes || undefined,
  };
}

async function registerLoadAsInvoice({ items, dateKhoroj, pelak, partnerCompanyId, userId, sendSms }) {
  const { createInvoiceInternal } = require("../controllers/invoice.controller");
  const { notifyParcelsRegistered } = require("./sms.service");

  const partner = await prisma.partnerCompany.findUnique({ where: { id: Number(partnerCompanyId) } });
  if (!partner) throw fail(400, "شرکت پاکشوما انتخاب نشده یا پیدا نشد.");

  const groups = groupByHavale(items);
  if (!groups.length) throw fail(422, "ردیفی با شماره حواله برای ثبت وجود ندارد.");

  // جلوگیری از ثبت تکراری: حواله‌ای که قبلاً برای همین شرکت ثبت شده دوباره ثبت نمی‌شود.
  const existing = await prisma.parcel.findMany({
    where: { havaleNumber: { in: groups.map((g) => g.havale) }, invoice: { partnerCompanyId: partner.id } },
    select: { havaleNumber: true, invoice: { select: { id: true, invoiceNumber: true } } },
  });
  const existingSet = new Set(existing.map((e) => e.havaleNumber));
  const fresh = groups.filter((g) => !existingSet.has(g.havale));
  if (!fresh.length) {
    const e = fail(409, `همه‌ی حواله‌های این بار قبلاً ثبت شده‌اند (فاکتور ${existing[0]?.invoice?.invoiceNumber || ""}).`);
    e.existingInvoiceId = existing[0]?.invoice?.id;
    throw e;
  }

  const invoice = await createInvoiceInternal({
    body: {
      senderName: partner.name,
      companyName: partner.name,
      notes: `ثبت خودکار از وب‌سرویس پاکشوما — پلاک ${pelak} — تاریخ خروج ${dateKhoroj} — ${fresh.length} حواله / ${fresh.reduce((n, g) => n + g.rows.length, 0)} قلم کالا`,
      parcels: fresh.map((g) => parcelFromGroup(g, { dateKhoroj, pelak })),
    },
    partnerCompanyId: partner.id,
    approvalStatus: "APPROVED",
    createdByUserId: userId,
  });

  // همین درخواست، خودش «ثبت پلاک» روی پاکشوماست؛ پس علامت می‌زنیم که دوباره برای پاکشوما فرستاده نشود.
  await prisma.parcel.updateMany({
    where: { invoiceId: invoice.id },
    data: { pakshomaSentKey: `${dateKhoroj}|${normalizeRef(pelak)}`, pakshomaSentAt: new Date(), pakshomaError: null },
  }).catch(() => {});

  if (sendSms) notifyParcelsRegistered(prisma, invoice.parcels);

  return {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    created: invoice.parcels.length,
    skipped: groups.length - fresh.length,
  };
}

function publicDefaults() {
  const cfg = loadConfig();
  const ids = (process.env.PAKSHOMA_PARTNER_IDS || "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);
  return { url: cfg.url, username: cfg.user, partnerIds: ids };
}

module.exports = { fetchLoad, registerLoadAsInvoice, groupByHavale, parcelFromGroup, publicDefaults, loadConfig };
