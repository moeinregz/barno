const prisma = require("../config/prisma");
const { generateInvoiceNumber } = require("../utils/invoiceNumber");
const { generateTrackingCode } = require("../utils/trackingCode");
const { upsertReceiverFromShipment } = require("./receiver.controller");
const { buildParcelCreateData, buildParcelUpdateData, decorateInvoice } = require("./invoice.controller");
const { withParsedItems } = require("../utils/parcelItems");
const { notifyStageChange, notifyParcelsRegistered } = require("../services/sms.service");
const { havalePatchForExisting } = require("../utils/havale");
const { buildLabel } = require("../utils/label");
const { normalizeRef } = require("../utils/refs");
const { mergeReceiversIntoInvoice } = require("../services/partnerMerge.service");
const pakshomaSvc = require("../services/pakshoma.service");
const { showsPakshomaCodes } = require("../utils/freightLabels");
const { shouldNotifyStageChange } = require("../utils/stages");
const { applyProductNames } = require("../utils/productCatalog");

// فقط برای شرکت‌هایی که «نمایش کد مشتری / کد محصول» (پاکشوما) دارند: کد محصول فاکس‌پرو را در کاتالوگ پاکشوما
// پیدا می‌کنیم و نام آن را به‌جای نام فاکس‌پرو در اقلام و «محتوای محصول» می‌گذاریم (تعداد همان تعداد فاکس‌پرو).
function applyPakshomaNamesToReceivers(receivers, companyId) {
  if (!showsPakshomaCodes(companyId) || !Array.isArray(receivers)) return;
  for (const r of receivers) {
    if (!r || !Array.isArray(r.items) || !r.items.length) continue;
    const named = applyProductNames(r.items);
    if (named.every((it, i) => it === r.items[i])) continue;
    r.items = named;
    r.content = named.map((it) => String(it.title || "").trim()).filter(Boolean).join("، ");
  }
}

// کدهای شهر/کالای پاکشوما فقط برای شرکت‌هایی که در PAKSHOMA_PARTNER_IDS هستند به خروجی بیجک اضافه می‌شود.
const labelOpts = (company) => ({ pakshomaCodes: showsPakshomaCodes(company?.id) });
const { nextOrphanRowIds } = require("../utils/orphanRows");

const MERGE_DEPS = {
  prisma,
  buildParcelCreateData,
  buildParcelUpdateData,
  generateTrackingCode,
  upsertReceiver: upsertReceiverFromShipment,
  notifyRegistered: (db, parcels) => notifyParcelsRegistered(db, parcels),
};

// Called by partner sender-companies (e.g. your Visual FoxPro bridge) to
// automatically register an invoice. A single invoice can carry several
// receivers/parcels - pass an array under "receivers" (or "parcels").
//
// Backward-compatible: if the company still sends flat top-level fields
// (receiverName, receiverPhone, ...) instead of an array, we treat that as
// a single-receiver invoice.
async function createPartnerShipment(req, res) {
  const { invoiceNumber, senderName, senderPhone, senderCity, senderAddress, notes, registeredAt } = req.body;
  // «تاریخ ثبت» - طبق تایید کاربر باید تاریخ واقعی ثبت فاکتور توی فاکسپرو
  // (Factors.Tarikh) باشد، نه لحظه‌ای که این درخواست به سرور می‌رسد.
  const registeredAtDate = registeredAt ? new Date(registeredAt) : undefined;

  if (!senderName) {
    return res.status(400).json({ error: "senderName الزامی است." });
  }

  let receivers = req.body.receivers || req.body.parcels;
  if (!Array.isArray(receivers) || receivers.length === 0) {
    // Legacy single-receiver shape.
    if (!req.body.receiverName) {
      return res.status(400).json({ error: "receiverName یا آرایه receivers الزامی است." });
    }
    receivers = [{
      receiverName: req.body.receiverName,
      receiverPhone: req.body.receiverPhone,
      receiverCity: req.body.receiverCity,
      receiverAddress: req.body.receiverAddress,
      content: req.body.content,
      goodsQuantity: req.body.goodsQuantity,
      goodsValue: req.body.goodsValue,
      paymentMethod: req.body.freightPaymentType || req.body.paymentMethod,
      freightCost: req.body.declaredFreightCost || req.body.freightCost,
      insuranceCost: req.body.insuranceCost,
      otherCosts: req.body.otherCosts,
      declaredCityCost: req.body.declaredCityCost,
      currency: req.body.currency,
      promisedDeliveryDate: req.body.promisedDeliveryDate,
      notes: req.body.notes,
    }];
  }

  // عامل همگام‌سازی فاکس‌پرو (شرکتی که externalCode دارد): گیرنده‌ی بی‌نام نباید کل فاکتور را رد کند
  // (قبلاً یک گیرنده‌ی بی‌نام ۴۰۰ می‌داد و همه‌ی گیرنده‌های فاکتور گیر می‌کردند).
  const isFromVfp = Boolean(req.partnerCompany.externalCode);
  // عامل موقع «بازیابی گیرنده‌های جاافتاده» این هدر را می‌فرستد تا پیامک انبوه نرود.
  const skipSms = req.headers["x-skip-notifications"] === "true";
  applyPakshomaNamesToReceivers(receivers, req.partnerCompany.id);
  for (const r of receivers) {
    if (!r.receiverName) {
      if (isFromVfp) r.receiverName = `بدون نام (رسید ${r.receiptNumber ?? "؟"})`;
      else return res.status(400).json({ error: "receiverName برای هر گیرنده الزامی است." });
    }
  }

  const finalInvoiceNumber = invoiceNumber?.trim() || (await generateInvoiceNumber());
  const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: finalInvoiceNumber } });

  // اگه این شماره فاکتور از قبل توسط خود شرکت توی سایت ثبت و توسط ادمین
  // تایید شده بود ولی هنوز توی VFP وارد نشده بود (pendingFoxproEntry=true)،
  // یعنی الان همین لحظه کارمند آن را توی VFP ثبت کرده و عامل sync آن را
  // پیدا کرده - به‌جای خطای «تکراری»، این فاکتور را از حالت انتظار خارج
  // می‌کنیم تا توی داشبورد/محموله‌ها نشان داده شود. داده‌های فاکتور (که
  // قبلاً توسط ادمین تایید و تکمیل شده بود) دست‌نخورده می‌ماند.
  if (existing) {
    if (existing.pendingFoxproEntry) {
      const updated = await prisma.invoice.update({
        where: { id: existing.id },
        data: { pendingFoxproEntry: false },
        include: { parcels: true },
      });
      return res.status(200).json({
        invoiceId: updated.id,
        invoiceNumber: updated.invoiceNumber,
        approvalStatus: updated.approvalStatus,
        parcels: updated.parcels.map((p) => ({ id: p.id, trackingCode: p.trackingCode, receiverName: p.receiverName })),
        message: "این فاکتور قبلاً توی سایت ثبت و تایید شده بود؛ حالا که توی VFP هم پیدا شد، در داشبورد نمایش داده می‌شود.",
      });
    }
    // فاکتورِ همین شرکتِ فاکس‌پرو که قبلاً ثبت شده: گیرنده‌های تازه/جاافتاده به همان فاکتور اضافه
    // می‌شوند (به‌جای 409 که باعث گم‌شدن بقیه‌ی گیرنده‌ها می‌شد). فاکتور شرکت دیگر / شرکت API-ای = 409.
    if (isFromVfp && existing.partnerCompanyId === req.partnerCompany.id) {
      // فاکتور قبلاً بدون تلفن/شهر/آدرس فرستنده ثبت شده بود؟ اگر حالا فرستاده شده، فقط جاهای خالی پر می‌شود.
      const fill = {};
      if (!existing.senderPhone && typeof senderPhone === "string" && senderPhone.trim()) fill.senderPhone = senderPhone.trim();
      if (!existing.senderCity && typeof senderCity === "string" && senderCity.trim()) fill.senderCity = senderCity.trim();
      if (!existing.senderAddress && typeof senderAddress === "string" && senderAddress.trim()) fill.senderAddress = senderAddress.trim();
      if (Object.keys(fill).length) {
        await prisma.invoice.update({ where: { id: existing.id }, data: fill });
        Object.assign(existing, fill);
      }
      const m = await mergeReceiversIntoInvoice({
        deps: MERGE_DEPS, invoice: existing, receivers, registeredAtDate,
        notify: !skipSms, senderPhone: existing.senderPhone, partnerCompanyId: req.partnerCompany.id,
      });
      return res.status(200).json({
        merged: true,
        invoiceId: existing.id,
        invoiceNumber: existing.invoiceNumber,
        approvalStatus: existing.approvalStatus,
        added: m.added, existing: m.existing, adopted: m.adopted, invalid: m.invalid, conflicts: m.conflicts, failed: m.failed,
        parcels: m.parcels,
        message: `به فاکتور موجود ${m.added} گیرنده‌ی جدید اضافه شد (${m.existing} گیرنده از قبل بود).`,
      });
    }
    return res.status(409).json({ error: "این شماره فاکتور قبلاً استفاده شده است." });
  }

  // گیرنده‌های «orphan» (فقط در FactorsRiz/Pool/Info، بدون FactorsGir): سرور شناسه‌ی مصنوعی می‌دهد.
  const orphans = receivers.filter((r) => r.orphan === true);
  if (orphans.length) {
    const ids = await nextOrphanRowIds(prisma, orphans.length);
    orphans.forEach((r) => { r.foxproRowId = ids.shift(); });
  }

  const parcelsData = [];
  for (const r of receivers) {
    r.paymentMethod = r.paymentMethod === "POSTPAID" ? "POSTPAID" : "PREPAID";
    // کد رهگیری دیگر تصادفی (CRG-xxxxxxxx) و دیگر با پیشوند/خط‌تیره هم
    // نیست - طبق تایید کاربر، دقیقاً همون عدد خام دیتابیس (FactorsGir.ID -
    // که یکتاست، برخلاف ShResid که توی چند فاکتور تکرار می‌شود) است. فقط
    // برای فاکتورهایی که کاملاً دستی/بدون رکورد فاکسپرو ثبت می‌شوند، به
    // همان روش قدیمی (کد تصادفی) برمی‌گردد.
    const trackingCode = r.foxproRowId ? String(r.foxproRowId) : await generateTrackingCode();
    const pd = await buildParcelCreateData(r, trackingCode);
    if (registeredAtDate) pd.createdAt = registeredAtDate; // «تاریخ ثبت گیرنده»
    parcelsData.push(pd);
  }

  // این endpoint هم توسط عامل همگام‌سازی VFP (foxpro-sync-agent) صدا زده
  // می‌شود و هم می‌تواند مستقیماً توسط یک شرکت همکار واقعی (با کلید API
  // خودش) صدا زده شود. این دو مورد باید متفاوت رفتار کنند:
  //   - شرکتی که externalCode دارد یعنی از طریق autoProvisionPartner و
  //     توسط خودِ عامل sync ساخته شده - یعنی این فاکتور از VFP می‌آید و
  //     از قبل توی VFP هم ثبت شده، پس نیازی به تایید ادمین یا ثبت دوباره
  //     در VFP ندارد و خودش خودکار تایید می‌شود.
  //   - شرکتی که externalCode ندارد (ادمین دستی از پنل «شرکت‌های طرف
  //     قرارداد» ساخته) یک شرکت همکار واقعی است که مستقیماً از طریق API
  //     خودش برای ما فاکتور می‌فرستد - این‌ها فقط نیاز به تایید ادمین
  //     دارند (مثل createOwnInvoice) و بعد از تایید هم هنوز باید توسط
  //     کارمندان دستی توی VFP وارد شوند.
  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber: finalInvoiceNumber,
      companyName: req.partnerCompany.name,
      senderName, senderPhone, senderCity, senderAddress,
      notes,
      ...(registeredAtDate ? { registeredAt: registeredAtDate } : {}),
      partnerCompanyId: req.partnerCompany.id,
      approvalStatus: isFromVfp ? "APPROVED" : "PENDING",
      pendingFoxproEntry: !isFromVfp,
      parcels: { create: parcelsData },
    },
    include: { parcels: true },
  });

  for (const parcel of invoice.parcels) {
    await upsertReceiverFromShipment(parcel);
  }

  // فاکتور تازه‌ی VisualFox: گیرنده‌ها به مرحله ۱ (ثبت فاکتور) رسیده‌اند و طبق
  // پنل SMS (متن مرحله ۱) پیامک می‌گیرند. فاکتورهای قدیمی (تاریخ ثبت قبل از
  // «تاریخ شروع پیامک» در پنل SMS) داخل notifyStageChange خودکار رد می‌شوند، پس
  // همگام‌سازی فاکتورهای قدیمی پیامک انبوه نمی‌فرستد. بدون تاریخ ثبت هم پیامک
  // نمی‌رود تا تاریخ نامعلوم «جدید» فرض نشود.
  if (isFromVfp && registeredAtDate && !skipSms) {
    notifyParcelsRegistered(
      prisma,
      invoice.parcels.map((p) => ({ ...p, invoice: { partnerCompanyId: req.partnerCompany.id, senderPhone: invoice.senderPhone } }))
    );
  }

  res.status(201).json({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    approvalStatus: invoice.approvalStatus,
    parcels: invoice.parcels.map((p) => ({ id: p.id, trackingCode: p.trackingCode, foxproRowId: p.foxproRowId ?? null, receiptNumber: p.receiptNumber ?? null, receiverName: p.receiverName })),
    message: isFromVfp
      ? "فاکتور ثبت و به‌طور خودکار تایید شد."
      : "فاکتور ثبت شد و در انتظار تایید ادمین است.",
  });
}

// Called by partner sender-companies to fetch every shipment/invoice they
// have registered (their own "products"), so an external system (e.g. the
// Visual FoxPro bridge) can pull status/updates instead of only pushing new
// ones. Authenticated the same way as POST /shipments - via X-API-Key.
//
// Supports simple filtering + pagination:
//   GET /api/partner/shipments
//   GET /api/partner/shipments?approvalStatus=PENDING
//   GET /api/partner/shipments?search=رضا&page=2&pageSize=50
async function listPartnerShipments(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 20, 100);
  const { search, approvalStatus, receiptStatus } = req.query;

  const where = { AND: [{ partnerCompanyId: req.partnerCompany.id }] };
  if (approvalStatus) where.AND.push({ approvalStatus });
  if (receiptStatus) where.AND.push({ receiptStatus });
  if (search) {
    where.AND.push({
      OR: [
        { invoiceNumber: { contains: search } },
        { senderName: { contains: search } },
        { parcels: { some: { receiverName: { contains: search } } } },
        { parcels: { some: { trackingCode: { contains: search } } } },
        { parcels: { some: { havaleNumber: { contains: search } } } },
      ],
    });
  }

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { registeredAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { parcels: true },
    }),
    prisma.invoice.count({ where }),
  ]);

  res.json({
    items: items.map((invoice) => {
      const decorated = decorateInvoice(invoice);
      decorated.parcels = invoice.parcels.map(withParsedItems);
      return decorated;
    }),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

// معادل API همون دکمه‌ی «درخواست پرداخت» توی سایت - برای اینکه شرکت‌ها یا
// سیستم‌های بیرونی هم بتوانند همین کار را بدون لاگین وب، فقط با
// X-API-Key انجام دهند.
async function requestPartnerInvoicePayment(req, res) {
  const invoiceNumber = req.params.invoiceNumber;
  const invoice = await prisma.invoice.findFirst({
    where: { invoiceNumber, partnerCompanyId: req.partnerCompany.id },
  });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });
  if (invoice.paymentStatus === "PAID") {
    return res.status(400).json({ error: "این فاکتور قبلاً پرداخت‌شده ثبت شده است." });
  }
  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: { paymentRequestedAt: new Date() },
    include: { parcels: true },
  });
  const decorated = decorateInvoice(updated);
  decorated.parcels = updated.parcels.map(withParsedItems);
  res.json({ invoice: decorated });
}

// ---------------------------------------------------------------------
// API اطلاعات حمل (برچسب بیجک) - فقط برای شرکت‌هایی که ادمین فعال کرده
//   GET /api/partner/labels/:ref                 (ref = کد رهگیری | شماره حواله | شماره رسید | شماره بیجک)
//   GET /api/partner/invoices/:invoiceNumber/labels
// ---------------------------------------------------------------------
function requireLabelApi(req, res) {
  if (!req.partnerCompany.labelApiEnabled) {
    res.status(403).json({ error: "API اطلاعات حمل برای این شرکت فعال نیست؛ با پشتیبانی تماس بگیرید." });
    return false;
  }
  return true;
}

async function getPartnerLabel(req, res) {
  if (!requireLabelApi(req, res)) return;
  const ref = normalizeRef(req.params.ref);
  if (!ref) return res.status(400).json({ error: "مرجع خالی است." });
  const parcels = await prisma.parcel.findMany({
    where: {
      invoice: { partnerCompanyId: req.partnerCompany.id, approvalStatus: "APPROVED" },
      OR: [{ trackingCode: ref }, { trackingCode: ref.toUpperCase() }, { havaleNumber: ref }, { receiptNumber: ref }, { bijakNumber: ref }],
    },
    include: { invoice: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  if (!parcels.length) return res.status(404).json({ error: "مرسوله‌ای با این مرجع پیدا نشد." });
  const labels = parcels.map((p) => buildLabel(p, p.invoice, labelOpts(req.partnerCompany)));
  if (labels.length === 1) return res.json({ label: labels[0] });
  res.json({ ambiguous: true, labels });
}

async function getPartnerInvoiceLabels(req, res) {
  if (!requireLabelApi(req, res)) return;
  const invoice = await prisma.invoice.findFirst({
    where: { invoiceNumber: req.params.invoiceNumber, partnerCompanyId: req.partnerCompany.id, approvalStatus: "APPROVED" },
    include: { parcels: { orderBy: { id: "asc" } } },
  });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });
  res.json({ invoiceNumber: invoice.invoiceNumber, labels: invoice.parcels.map((p) => buildLabel(p, invoice, labelOpts(req.partnerCompany))) });
}

// ---------------------------------------------------------------------
// وب‌سرویس «اطلاعات بیجک با شماره حواله» (برای پاکشوما و شرکت‌های مشابه)
//   GET  /api/partner/bijak/:havale
//   POST /api/partner/bijak/batch      { "havaleNumbers": ["123", "124", ...] }   (حداکثر ۱۰۰)
// هر حواله ممکن است چند گیرنده داشته باشد؛ برای هر گیرنده اطلاعات کامل بیجک و «کالا» برمی‌گردد.
// فقط به مرسوله‌های تاییدشده‌ی خودِ همان شرکت دسترسی دارد و فعال‌بودن «API اطلاعات حمل» را می‌خواهد.
// ---------------------------------------------------------------------
async function findOwnParcelsByHavale(company, rawHavale) {
  const ref = normalizeRef(rawHavale);
  if (!ref) return { ref, parcels: [] };
  const or = [{ havaleNumber: ref }];
  // تا وقتی شماره حواله روی مرسوله‌های قدیمی ذخیره نشده، از همان منبعی که برای شرکت تنظیم شده می‌خوانیم
  if (company.havaleSource === "RECEIPT_NUMBER") or.push({ receiptNumber: ref });
  if (company.havaleSource === "INVOICE_NUMBER") or.push({ invoice: { invoiceNumber: ref } });
  const parcels = await prisma.parcel.findMany({
    where: { AND: [{ invoice: { partnerCompanyId: company.id, approvalStatus: "APPROVED" } }, { OR: or }] },
    include: { invoice: true },
    orderBy: { id: "asc" },
    take: 200,
  });
  return { ref, parcels };
}

function bijakPayload(ref, parcels, company) {
  return { havaleNumber: ref, count: parcels.length, receivers: parcels.map((p) => buildLabel(p, p.invoice, labelOpts(company))) };
}

async function getBijakByHavale(req, res) {
  if (!requireLabelApi(req, res)) return;
  const { ref, parcels } = await findOwnParcelsByHavale(req.partnerCompany, req.params.havale);
  if (!ref) return res.status(400).json({ error: "شماره حواله خالی است." });
  if (!parcels.length) return res.status(404).json({ error: `برای شماره حواله «${ref}» گیرنده‌ای پیدا نشد.`, havaleNumber: ref });
  res.json(bijakPayload(ref, parcels, req.partnerCompany));
}

async function getBijakBatch(req, res) {
  if (!requireLabelApi(req, res)) return;
  const list = Array.isArray(req.body?.havaleNumbers) ? req.body.havaleNumbers : [];
  const refs = [...new Set(list.map((x) => normalizeRef(x)).filter(Boolean))];
  if (refs.length === 0 || refs.length > 100) {
    return res.status(400).json({ error: "havaleNumbers باید آرایه‌ای از ۱ تا ۱۰۰ شماره حواله باشد." });
  }
  const results = {};
  for (const r of refs) {
    const { parcels } = await findOwnParcelsByHavale(req.partnerCompany, r);
    results[r] = parcels.length ? bijakPayload(r, parcels, req.partnerCompany) : { havaleNumber: r, count: 0, receivers: [], error: "NOT_FOUND" };
  }
  res.json({ requested: refs.length, found: Object.values(results).filter((x) => x.count > 0).length, results });
}

// جدول‌های مرجع پاکشوما (فقط شرکت‌های پاکشوما): GET /api/partner/pakshoma/products  و  /api/partner/pakshoma/geo
// کد زیرگروه (۵ رقمی) زیرمجموعه‌ی کد گروه (۳ رقمی) است؛ هر شهر هم شناسه‌ی استان خودش را دارد (مثلاً جلفا ۲۱۳ در استان آذربایجان شرقی ۱۳).
function pakshomaProducts(req, res) {
  if (!showsPakshomaCodes(req.partnerCompany?.id)) return res.status(403).json({ error: "این وب‌سرویس برای شرکت شما فعال نیست." });
  res.json({ groups: require("../utils/pakshomaCodes").productTree() });
}
function pakshomaGeo(req, res) {
  if (!showsPakshomaCodes(req.partnerCompany?.id)) return res.status(403).json({ error: "این وب‌سرویس برای شرکت شما فعال نیست." });
  res.json({ provinces: require("../utils/pakshomaCodes").geoTree() });
}

module.exports = {
  pakshomaProducts, pakshomaGeo,
  getBijakByHavale, getBijakBatch,
  getPartnerLabel, getPartnerInvoiceLabels,
  createPartnerShipment, listPartnerShipments, requestPartnerInvoicePayment, syncShipmentUpdates, syncShipmentDeletions };

// ---------------------------------------------------------------------
// همگام‌سازی دوطرفه با VFP (foxpro-sync-agent): علاوه بر ثبت گیرنده‌های
// جدید (createPartnerShipment)، عامل sync به‌طور دوره‌ای همان ردیف‌هایی
// را که قبلاً فرستاده، دوباره با VFP چک می‌کند - اگر ویرایش شده بود این
// endpoint، اگر حذف شده بود endpoint بعدی صدا زده می‌شود. تطبیق همیشه از
// روی foxproRowId (شناسه‌ی ردیف FactorsGir در VFP) انجام می‌شود، نه نام،
// چون نام/آدرس و... دقیقاً همان چیزهایی هستند که ممکن است ویرایش شده
// باشند. هر دو endpoint با همان X-API-Key شرکت مربوطه احراز هویت
// می‌شوند تا یک شرکت نتواند مرسوله‌ی شرکت دیگری را دستکاری کند.
// ---------------------------------------------------------------------

// PATCH /api/partner/shipments/sync
// body: { invoiceNumber, senderName?, notes?, receivers: [{ foxproRowId, ...همان فیلدهای گیرنده... }] }
async function syncShipmentUpdates(req, res) {
  const { invoiceNumber, senderName, senderPhone, senderCity, senderAddress, notes, receivers } = req.body;

  if (!invoiceNumber || !Array.isArray(receivers) || receivers.length === 0) {
    return res.status(400).json({ error: "invoiceNumber و آرایه receivers الزامی است." });
  }

  const invoice = await prisma.invoice.findFirst({
    where: { invoiceNumber, partnerCompanyId: req.partnerCompany.id },
  });
  if (!invoice) {
    return res.status(404).json({ error: "این فاکتور برای این شرکت پیدا نشد - احتمالاً هنوز ثبت اولیه‌اش انجام نشده." });
  }

  // اطلاعات فرستنده (تلفن/شهر/آدرس) فقط وقتی مقدار واقعی فرستاده شده عوض می‌شود (خالی = دست نزن).
  const nonEmpty = (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const sp = nonEmpty(senderPhone), sc = nonEmpty(senderCity), sa = nonEmpty(senderAddress);
  if (senderName !== undefined || notes !== undefined || sp || sc || sa) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        ...(senderName !== undefined ? { senderName } : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(sp ? { senderPhone: sp } : {}),
        ...(sc ? { senderCity: sc } : {}),
        ...(sa ? { senderAddress: sa } : {}),
      },
    });
  }

  const updated = [];
  const notFound = [];
  // عامل sync موقع «--force-reconcile» (بازنویسی کل رکوردها بعد از عوض‌شدن
  // نگاشت) این هدر را می‌فرستد تا جابه‌جایی گروهی مرحله‌ها پیامک انبوه نسازد.
  const skipSms = req.headers["x-skip-notifications"] === "true";

  applyPakshomaNamesToReceivers(receivers, req.partnerCompany.id);
  for (const r of receivers) {
    const foxproRowId = Number(r.foxproRowId);
    if (!foxproRowId) {
      notFound.push(r.foxproRowId);
      continue;
    }
    const parcel = await prisma.parcel.findFirst({
      where: { foxproRowId, invoice: { partnerCompanyId: req.partnerCompany.id } },
    });
    if (!parcel) {
      // شاید این گیرنده به‌خاطر یک خطای موقت هیچ‌وقت با موفقیت ثبت اولیه
      // نشده - آپدیتش را رد می‌کنیم (نه خطای کلی) تا بقیه‌ی گیرنده‌های
      // همین دسته هم پردازش شوند؛ ثبت اولیه‌اش هروقت که سیستم sync دوباره
      // آن را با شماره‌ی جدید ببیند، از طریق createPartnerShipment انجام می‌شود.
      notFound.push(foxproRowId);
      continue;
    }

    const data = await buildParcelUpdateData(r, parcel);
    // کد رهگیری مرسوله‌ی فاکس‌پرو باید خودِ شماره‌ی ردیف فاکس‌پرو باشد؛ مرسوله‌های
    // قدیمی که با کد تصادفی CRG-... ساخته شده بودند، موقع همین sync اصلاح می‌شوند.
    if (parcel.trackingCode && parcel.trackingCode.startsWith("CRG-")) {
      const wanted = String(foxproRowId);
      const taken = await prisma.parcel.findUnique({ where: { trackingCode: wanted }, select: { id: true } });
      if (!taken) data.trackingCode = wanted;
    }
    // شماره حواله / کد رهگیری = حواله (طبق تنظیمات همین شرکت)
    const havalePatch = await havalePatchForExisting(req.partnerCompany, parcel, {
      receiptNumber: data.receiptNumber,
      invoiceNumber: invoice.invoiceNumber,
      havaleNumber: r.havaleNumber,
    });
    Object.assign(data, havalePatch);
    const updatedParcel = await prisma.parcel.update({ where: { id: parcel.id }, data });
    await upsertReceiverFromShipment(updatedParcel);
    // فقط وقتی مرحله واقعاً عوض شده (نه هر بار که دوباره sync می‌شود)، طبق
    // پنل SMS برای همون مرحله + همین شرکت (req.partnerCompany) پیامک می‌رود.
    // فقط وقتی مرحله «جلو» رفته (نه اصلاح/برگشت داده‌ی فاکس‌پرو) پیامک می‌رود.
    if (!skipSms && shouldNotifyStageChange(parcel, updatedParcel, { forwardOnly: true })) {
      notifyStageChange(prisma, { ...updatedParcel, invoice: { partnerCompanyId: req.partnerCompany.id } }, updatedParcel.stage).catch(() => {});
    }
    updated.push({ id: updatedParcel.id, foxproRowId, trackingCode: updatedParcel.trackingCode });
  }

  res.json({ updatedCount: updated.length, updated, notFoundFoxproRowIds: notFound });
}

// DELETE /api/partner/shipments/sync
// body: { foxproRowIds: [123, 456, ...] }
async function syncShipmentDeletions(req, res) {
  const { foxproRowIds } = req.body;
  const ids = Array.isArray(foxproRowIds) ? foxproRowIds.map(Number).filter((v) => Number.isInteger(v) && v > 0) : [];

  if (ids.length === 0) {
    return res.status(400).json({ error: "آرایه foxproRowIds الزامی است." });
  }

  const parcels = await prisma.parcel.findMany({
    where: { foxproRowId: { in: ids }, invoice: { partnerCompanyId: req.partnerCompany.id } },
    select: { id: true, invoiceId: true, foxproRowId: true },
  });

  if (parcels.length === 0) {
    return res.json({ deletedCount: 0, deletedInvoiceIds: [] });
  }

  const affectedInvoiceIds = [...new Set(parcels.map((p) => p.invoiceId))];

  await prisma.parcel.deleteMany({ where: { id: { in: parcels.map((p) => p.id) } } });

  // اگر بعد از این حذف، فاکتوری دیگر هیچ مرسوله‌ای نداشت (یعنی همه‌ی
  // گیرنده‌هایش توی VFP حذف شده بودند)، خود فاکتور را هم پاک می‌کنیم تا
  // یک فاکتور خالی و بی‌فایده توی داشبورد نماند.
  const deletedInvoiceIds = [];
  for (const invoiceId of affectedInvoiceIds) {
    const remaining = await prisma.parcel.count({ where: { invoiceId } });
    if (remaining === 0) {
      await prisma.invoice.delete({ where: { id: invoiceId } });
      deletedInvoiceIds.push(invoiceId);
    }
  }

  res.json({ deletedCount: parcels.length, deletedInvoiceIds });
}
