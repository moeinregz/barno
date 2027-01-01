const { goodsCategories } = require("../services/goodsCategories");
const { defaultCarrierName } = require("../services/defaultCarrier");
const { returnFields } = require("../utils/returnType");
const { shipmentFilters, receiptRangeFilter } = require("../utils/shipmentFilters");
const { normalizeRef } = require("../utils/refs");
const prisma = require("../config/prisma");
const { generateInvoiceNumber, peekNextInvoiceNumber } = require("../utils/invoiceNumber");
const { generateTrackingCode } = require("../utils/trackingCode");
const { stageLabel, normalizedStage } = require("../utils/stages");
const { stringifyItems, withParsedItems } = require("../utils/parcelItems");
const { computeMainPrice } = require("../utils/pricing");
const tariffs=require("../services/tariffs");
const { invoiceTotals, invoiceAmount } = require("../utils/invoiceTotals");
const { computeAutoStage, autoStageNote } = require("../utils/autoStage");
const { resolveNearestWarehouse } = require("./warehouse.controller");
const { notifyParcelsRegistered } = require("../services/sms.service");
const { shouldAutoRouteFoxpro } = require("../utils/autoRoute");
const { applyHavaleOnCreate } = require("../utils/havale");
const { invoiceSeqOf } = require("../utils/invoiceSeq");
const { backupSqliteDatabase } = require("../utils/dbBackup");
const { usesPayerLabels, showsPakshomaCodes, showsReceiverConfirm } = require("../utils/freightLabels");
const pakshomaSvc = require("../services/pakshoma.service");
const { enrichItemsWithPakshomaCodes } = require("../utils/pakshomaCodes");

const RECEIPT_STATUS_LABEL = { PENDING: "در انتظار صدور", ISSUED: "صادر شده" };
const APPROVAL_STATUS_LABEL = { PENDING: "در انتظار تایید", APPROVED: "تایید شده", REJECTED: "رد شده" };
const PAYMENT_STATUS_LABEL = { UNPAID: "پرداخت‌نشده", PAID: "پرداخت‌شده" };

// نرخ ثابت بیمه (به ازای هر ۱٬۰۰۰٬۰۰۰ ریال ارزش کالا)
const INSURANCE_RATE = { NORMAL: 1000, GOLDEN: 1500 };
const INSURANCE_TYPE_LABEL = { NORMAL: "عادی", GOLDEN: "طلایی" };

function orderStatusFromParcels(parcels) {
  if (parcels.length === 0) return { stage: 0, code: "NONE", label: "بدون مرسوله" };

  const hasIssue = parcels.some((p) => p.hasIssue);
  // مرسوله‌ی برگشتی ۵ مرحله دارد؛ برای وضعیت کلی فاکتور همه را روی مقیاس ۴تایی عادی می‌سنجیم.
  const norm = parcels.map((p) => normalizedStage(p.stage, p.isReturnLoad));
  const minStage = Math.min(...norm);
  const allDelivered = norm.every((s) => s === 4);

  if (allDelivered) return { stage: 4, code: "DELIVERED", label: "تحویل کامل شده" };
  if (hasIssue) return { stage: minStage, code: "ISSUE", label: "دارای کسری/مشکل" };
  if (minStage > 1) return { stage: minStage, code: "IN_PROGRESS", label: "در حال ارسال" };
  return { stage: 1, code: "REGISTERED", label: "ثبت شده" };
}

function decorateInvoice(invoice) {
  const totals = invoiceTotals(invoice.parcels || []);
  const orderStatus = orderStatusFromParcels(invoice.parcels || []);
  const deliveryDates = (invoice.parcels || [])
    .map((p) => p.actualDeliveryDate || p.promisedDeliveryDate)
    .filter(Boolean)
    .sort((a, b) => new Date(b) - new Date(a));

  const payerLabels = usesPayerLabels(invoice.partnerCompanyId);
  // ستون‌های «کد مشتری / کد محصول» فقط برای فاکتورهای شرکت‌های پاکشوما (PAKSHOMA_PARTNER_IDS) نمایش داده می‌شود.
  const pakshomaCodes = showsPakshomaCodes(invoice.partnerCompanyId);
  const receiverConfirmShown = showsReceiverConfirm(invoice.partnerCompanyId);
  return {
    ...invoice,
    payerLabels,
    pakshomaCodes,
    receiverConfirmShown,
    parcels: invoice.parcels ? invoice.parcels.map((p) => ({ ...p, payerLabels, pakshomaCodes, receiverConfirmShown, receiverConfirmedIp: undefined })) : invoice.parcels,
    receiptStatusLabel: RECEIPT_STATUS_LABEL[invoice.receiptStatus] || invoice.receiptStatus,
    approvalStatusLabel: APPROVAL_STATUS_LABEL[invoice.approvalStatus] || invoice.approvalStatus,
    paymentStatusLabel: PAYMENT_STATUS_LABEL[invoice.paymentStatus] || invoice.paymentStatus,
    orderStage: orderStatus.stage,
    orderStatusCode: orderStatus.code,
    orderStatusLabel: orderStatus.label,
    deliveryTime: deliveryDates[0] || null,
    ...totals,
  };
}

// کارمند اجازه‌ی دیدن مبالغ مالی (کرایه/بیمه/جمع‌کل) را ندارد - این تابع
// این فیلدها را از یک فاکتور دکوره‌شده (یا آرایه‌ای از آن‌ها) حذف می‌کند.
// هر جا decorateInvoice برای پاسخ به کارمند استفاده می‌شود، این تابع هم
// باید صدا زده شود.
function redactFinancialsForEmployee(decorated) {
  return {
    ...decorated,
    totalAmount: undefined,
    parcels: (decorated.parcels || []).map((p) => ({
      ...p,
      freightCost: undefined,
      agreedFreightCost: undefined,
      insuranceCost: undefined,
      extraFreightCost: undefined,
      outOfCityExtraFreightCost: undefined,
      vatCost: undefined,
      loadingCost: undefined,
      discount: undefined,
      damageCost: undefined,
      mainPrice: undefined,
      unloadPercent: undefined,
      unloadCarryToSite: undefined,
      unloadCarryToTrip: undefined,
      unloadOutOfCityExtra: undefined,
      postInsuranceCost: undefined,
      postFreightCost: undefined,
    })),
  };
}

const invoicePriceFields = { paymentMethod:true,foxproRowId:true,
  agreedFreightCost: true, freightCost: true, extraFreightCost: true, outOfCityExtraFreightCost: true,
  vatCost: true, loadingCost: true, agreedCityCost: true, declaredCityCost: true,
  insuranceCost: true, discount: true, otherCosts: true, goodsValue: true,
};

const dashboardParcelFields = {
  ...invoicePriceFields, id: true, trackingCode: true, goodsQuantity: true, items: true, currency: true,
  stage: true, isReturnLoad: true, returnKind: true, returnDetail: true, hasIssue: true, actualDeliveryDate: true, promisedDeliveryDate: true,
};

const escapeLike = (value) => value.replace(/[\\%_]/g, "\\$&");

function invoiceSearch(search) {
  const query = normalizeRef(search).replace(/[–—−]/g, "-").replace(/\s+/g, " ").trim();
  if (!query) return null;
  const code = query.replace(/\s*([-/.])\s*/g, "$1");
  if (/^CRG(?:-[A-Z0-9]*)?$/i.test(code)) {
    const tracking = code.toUpperCase();
    return { parcels: { some: { trackingCode: /^CRG-[A-Z0-9]{8}$/.test(tracking)
      ? tracking : { startsWith: tracking } } } };
  }
  if (/^INV-[A-Z0-9-]*$/i.test(code)) return { invoiceNumber: { startsWith: code.toUpperCase() } };
  if (/^[0-9][0-9./-]*$/.test(code)) {
    const startsWith = escapeLike(code);
    const parcelRefs = ["trackingCode", "havaleNumber", "receiptNumber", "bijakNumber", "receiverPhone", "receiverTel"];
    const seq = /^\d{1,9}$/.test(code) ? Number(code) : null;
    return { OR: [
      { invoiceNumber: { startsWith } },
      ...(seq === null ? [] : [{ invoiceSeq: seq }]),
      { parcels: { some: { OR: parcelRefs.map((field) => ({ [field]: { startsWith } })) } } },
    ] };
  }
  const tokens = query.replace(/\u200c/g, " ").split(/\s+/).filter(Boolean);
  const textMatch = (field) => ({ AND: tokens.map((token) => {
    const fa = token.replace(/[يى]/g, "ی").replace(/ك/g, "ک");
    const variants = [...new Set([fa, fa.replace(/ی/g, "ي").replace(/ک/g, "ك")])];
    return { OR: variants.map((variant) => ({ [field]: { contains: escapeLike(variant) } })) };
  }) });
  return { OR: [
    textMatch("companyName"), textMatch("senderName"),
    { parcels: { some: textMatch("receiverName") } },
    { invoiceNumber: { contains: escapeLike(query) } },
    { parcels: { some: { trackingCode: { contains: escapeLike(query) } } } },
  ] };
}

async function invoiceWhereFromQuery(query, reqUser) {
  const { search, receiptStatus, from, to, partnerCompanyId, stage, approvalStatus, paymentStatus } = query;
  const where = { AND: [] };

  if (reqUser?.role === "COMPANY") {
    where.AND.push({ partnerCompanyId: reqUser.partnerCompanyId });
  } else if (partnerCompanyId) {
    where.AND.push({ partnerCompanyId: Number(partnerCompanyId) });
  }

  // By default, everyone's normal views (dashboard, tracking, exports) only
  // show APPROVED invoices که در انتظار ثبت در VFP هم نمانده باشند. یک
  // درخواست صریح (صف تایید ادمین یا صف در انتظار VFP) این فیلتر پیش‌فرض را
  // کنار می‌زند.
  if (approvalStatus) {
    where.AND.push({ approvalStatus });
  } else {
    where.AND.push({ approvalStatus: "APPROVED", pendingFoxproEntry: false });
  }

  const match = invoiceSearch(search);
  if (match) where.AND.push(match);

  if (receiptStatus) where.AND.push({ receiptStatus });
  if (paymentStatus) where.AND.push({ paymentStatus });
  if (stage) where.AND.push({ parcels: { some: { stage: Number(stage) } } });

  // Optional explicit selection - used by the dashboard's "select rows to
  // export" checkboxes so the Excel export can be limited to exactly the
  // invoices the user ticked, instead of everything matching the filters.
  if (query.ids) {
    const idList = String(query.ids)
      .split(",")
      .map((v) => Number(v))
      .filter((v) => Number.isInteger(v) && v > 0);
    if (idList.length) where.AND.push({ id: { in: idList } });
  }

  if (from || to) {
    const registeredAt = {};
    if (from) registeredAt.gte = new Date(/^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00+03:30` : from);
    if (to) registeredAt.lte = new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999+03:30` : to);
    where.AND.push({ registeredAt });
  }

  const parcelFilters = [...shipmentFilters({ ...query, search: "", from: "", to: "" }), ...await receiptRangeFilter(prisma, query)];
  if (parcelFilters.length) where.AND.push({ parcels: { some: { AND: parcelFilters } } });
  return where.AND.length ? where : {};
}

async function listInvoices(req, res) {
  const page = Math.max(Math.trunc(Number(req.query.page)) || 1, 1);
  const pageSize = Math.min(100, Math.max(Math.trunc(Number(req.query.pageSize)) || 20, 1));
  const compact = req.query.compact === "1";
  const where = await invoiceWhereFromQuery(req.query, req.user);

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      // فاکتورهای یک روز تاریخ یکسان دارند؛ پس بعد از تاریخ، «عدد» شماره‌ی فاکتور
      // (۶۶۴ بالاتر از ۶۶۲) و در نهایت شناسه تعیین‌کننده است.
      orderBy: [{ registeredAt: "desc" }, { invoiceSeq: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { parcels: compact ? { select: dashboardParcelFields } : true, partnerCompany: { select: { name: true } } },
    }),
    prisma.invoice.count({ where }),
  ]);

  res.json({
    items: items.map((inv) => {
      const decorated = decorateInvoice(inv);
      const result = req.user.role === "EMPLOYEE" ? redactFinancialsForEmployee(decorated) : decorated;
      if (!compact) return result;
      const { parcels, ...invoice } = result;
      return { ...invoice, currency: parcels?.[0]?.currency };
    }),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

async function getInvoice(req, res) {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: {
      partnerCompany: { select: { name: true } },
      parcels: {
        orderBy: { id: "asc" },
        include: { history: { orderBy: { changedAt: "asc" } } },
      },
    },
  });

  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });

  if (req.user.role === "COMPANY" && invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این فاکتور را ندارید." });
  }
  if (invoice.approvalStatus !== "APPROVED" && req.user.role === "EMPLOYEE") {
    return res.status(403).json({ error: "این درخواست هنوز توسط ادمین بررسی نشده است." });
  }

  const decorated = decorateInvoice(invoice);
  decorated.parcels = invoice.parcels.map((p) => {
    const withItems = withParsedItems({ ...p, stageLabel: stageLabel(p.stage, p.isReturnLoad) });
    return {
      ...withItems,
      mainPrice: computeMainPrice(withItems),
      payerLabels: decorated.payerLabels,
      // ستون‌های «کد مشتری / کد محصول» (تنظیم شرکت) - این map جدید باید پرچم را نگه دارد.
      pakshomaCodes: decorated.pakshomaCodes,
      ...(decorated.pakshomaCodes ? { items: enrichItemsWithPakshomaCodes(withItems.items) } : {}),
    };
  });

  const finalDecorated = req.user.role === "EMPLOYEE" ? redactFinancialsForEmployee(decorated) : decorated;
  const categories = await goodsCategories(prisma);
  for (const parcel of finalDecorated.parcels) parcel.goodsCategories = categories(parcel);
  res.json({ invoice: finalDecorated });
}

function validateInvoiceEntryItems(p) {
  if (p.foxproRowId!=null || !Array.isArray(p.items)) return;
  if (!p.items.length || p.items.some(it=>!it||!String(it.title||"").trim()||!Number.isSafeInteger(Number(it.quantity))||Number(it.quantity)<1))
    throw httpError(400,"نام و تعداد تمام اقلام کالا را مشخص کنید یا ردیف اضافی را حذف کنید.");
}
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// شماره رهگیری هر قلم کالا خودکار است: اگر خالی باشد، کد رهگیری خودِ مرسوله (که سیستم می‌سازد) در آن گذاشته می‌شود.
function fillItemTrackingNos(data, code) {
  if (!data.items || !code) return;
  try {
    const arr = typeof data.items === "string" ? JSON.parse(data.items) : data.items;
    if (!Array.isArray(arr)) return;
    data.items = JSON.stringify(arr.map((it) => (it && !String(it.trackingNo || "").trim() ? { ...it, trackingNo: code } : it)));
  } catch { /* items خراب را دست نمی‌زنیم */ }
}

async function createInvoiceInternal({ body, partnerCompanyId, approvalStatus, createdByUserId, pendingFoxproEntry }) {
  const { invoiceNumber, companyName, senderName, senderPhone, senderCity, senderAddress, notes, parcels } = body;

  if (!Array.isArray(parcels) || parcels.length === 0) {
    throw httpError(400, "حداقل یک گیرنده/مرسوله باید ثبت شود.");
  }
  for (const p of parcels) {
    if(!/^09[0-9]{9}$/.test(p.receiverPhone))throw httpError(400,"موبایل گیرنده باید ۱۱ رقم و با ۰۹ شروع شود.");
    if (!p.receiverName) throw httpError(400, "نام گیرنده برای همه مرسوله‌ها الزامی است.");
    if(approvalStatus==="APPROVED")validateInvoiceEntryItems(p);
  }

  let resolvedCompanyName = companyName;
  let partner = null;
  if (partnerCompanyId) {
    partner = await prisma.partnerCompany.findUnique({ where: { id: Number(partnerCompanyId) } });
    if (!partner) throw httpError(400, "شرکت انتخاب‌شده پیدا نشد.");
    resolvedCompanyName = companyName || partner.name;
  }

  // نام فرستنده اختیاری است؛ خالی باشد نام شرکت (یا «—») ثبت می‌شود.
  const finalSenderName = String(senderName || "").trim() || resolvedCompanyName || "—";

  const finalInvoiceNumber = invoiceNumber?.trim() || (await generateInvoiceNumber());
  const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: finalInvoiceNumber } });
  if (existing) throw httpError(409, "این شماره فاکتور قبلاً استفاده شده است.");

  if (parcels.some(p=>p.foxproRowId==null && (p.isTahvil || p.actualDeliveryDate))) {
    const policy=await require("../services/deliveryProof").policy(prisma,{partnerCompany:partner,partnerCompanyId:partner?.id,companyName:resolvedCompanyName,senderName:finalSenderName});
    if(!policy.allowed.includes("MANUAL"))throw httpError(409,"تحویل این شرکت را در CRM یا وضعیت رسیدن به مقصد ثبت کنید.");
  }
  const terms=await tariffs.setup(prisma,partner||resolvedCompanyName);
  const parcelsData = [];
  const takenCodes = new Set(); // کدهای رهگیری انتخاب‌شده در همین فاکتور (قبل از ذخیره)
  for (const p of parcels) {
    const trackingCode = await generateTrackingCode();
    const defaults=tariffs.invoiceDefaults(terms.customer);
    const input=p.foxproRowId!=null?p:{...p,paymentMethod:p.paymentMethod||defaults.paymentMethod,deliveryMethod:p.deliveryMethod||defaults.deliveryMethod,
      insuranceType:p.insuranceType||defaults.insuranceType,pickupSender:p.pickupSender??partner?.name};
    const data = await buildParcelCreateData(input, trackingCode,partner?.name||resolvedCompanyName);
    await tariffs.apply(prisma,data,terms,createdByUserId,{strictMulti:approvalStatus==="APPROVED"});
    // شماره حواله (و در صورت تنظیم شرکت، کد رهگیری = شماره حواله)
    await applyHavaleOnCreate(data, partner, finalInvoiceNumber, takenCodes);
    fillItemTrackingNos(data, data.trackingCode);
    parcelsData.push(data);
  }

  return prisma.invoice.create({
    data: {
      ...await pickup(body),
      invoiceNumber: finalInvoiceNumber,
      invoiceSeq: invoiceSeqOf(finalInvoiceNumber),
      companyName: resolvedCompanyName,
      partnerCompanyId: partnerCompanyId ? Number(partnerCompanyId) : null,
      approvalStatus,
      pendingFoxproEntry: Boolean(pendingFoxproEntry),
      senderName: finalSenderName, senderPhone, senderCity, senderAddress,
      notes,
      createdByUserId: createdByUserId || null,
      parcels: { create: parcelsData },
    },
    include: { parcels: true },
  });
}

// ADMIN's manual form - a chosen partnerCompanyId is required so the
// invoice can also be seen from that company's own account, and it's
// auto-approved since the admin is the one entering it.
const FINANCIAL_FIELDS = [
  "freightCost", "agreedFreightCost", "insuranceCost", "extraFreightCost", "outOfCityExtraFreightCost", "vatCost", "loadingCost",
  "discount", "damageCost", "otherCosts", "declaredCityCost", "agreedCityCost",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost",
  "unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra", "postInsuranceCost", "postFreightCost",
];

async function pickup(body) {
  if (!body.pickup) return {};
  const {driver,site,plate,contractId}=body.pickup;
  const clean=v=>String(v||"").trim().slice(0,191)||null;
  const data={pickupDriver:clean(driver),pickupSite:clean(site),pickupPlate:clean(plate),pickupContractId:null};
  if (contractId) {
    const id=Number(contractId);
    const contract=Number.isSafeInteger(id) && await prisma.pickupContract.findUnique({where:{id}});
    if (!contract || contract.driver!==data.pickupDriver) throw httpError(400,"راننده با قرارداد همخوانی ندارد.");
    data.pickupContractId=id;
  }
  return data;
}
function validateEntryItems(parcels){
  for(const p of Array.isArray(parcels)?parcels:[]){
    if(p.foxproRowId!=null||!Array.isArray(p.items))continue;
    if(p.items.some(it=>it&&String(it.title||"").trim()&&(!Number.isSafeInteger(Number(it.quantity))||Number(it.quantity)<=0)))
      throw httpError(400,"تعداد تمام اقلام کالا باید عدد صحیح مثبت باشد.");
  }
}
async function createInvoice(req, res) {
  validateEntryItems(req.body.parcels);
  const { partnerCompanyId } = req.body;
  let body = req.body;
  // کارمند مبالغ مالی را نمی‌بیند و نمی‌تواند وارد کند (مثل ساختار فعلیِ redactFinancialsForEmployee)؛ فقط ادمین.
  if (req.user?.role === "EMPLOYEE" && Array.isArray(body.parcels)) {
    body = { ...body, parcels: body.parcels.map((p) => { const q = { ...p }; for (const f of FINANCIAL_FIELDS) delete q[f]; return q; }) };
  }
  const invoice = await createInvoiceInternal({
    body,
    partnerCompanyId,
    approvalStatus: "APPROVED",
    createdByUserId: req.user?.id,
  });
  notifyParcelsRegistered(prisma, invoice.parcels);
  res.status(201).json({ invoice: decorateInvoice(invoice) });
}

// A COMPANY user submitting their own invoice from inside their account -
// always scoped to their own company, always starts PENDING.
async function createOwnInvoice(req, res) {
  // ثبت‌کننده (شرکت طرف قرارداد) اجازه‌ی تعیین کرایه را ندارد - کرایه فقط
  // موقع تایید توسط ادمین مشخص می‌شود.
  const body = { ...req.body };
  delete body.pickup;
  if (Array.isArray(body.parcels)) {
    body.parcels = body.parcels.map((p) => {
      const rest={...p}; for(const k of FINANCIAL_FIELDS) delete rest[k]; delete rest.postCollector;
      return rest;
    });
  }
  const invoice = await createInvoiceInternal({
    body,
    partnerCompanyId: req.user.partnerCompanyId,
    approvalStatus: "PENDING",
    createdByUserId: req.user.id,
    pendingFoxproEntry: true,
  });
  res.status(201).json({ invoice: decorateInvoice(invoice) });
}

async function updateInvoice(req, res) {
  const id = Number(req.params.id);
  const { invoiceNumber, companyName, partnerCompanyId, senderName, senderPhone, senderCity, senderAddress, notes, receiptStatus } = req.body;

  const data = {};
  if (invoiceNumber !== undefined) {
    data.invoiceNumber = invoiceNumber;
    data.invoiceSeq = invoiceSeqOf(invoiceNumber);
  }
  if (companyName !== undefined) data.companyName = companyName;
  if (senderName !== undefined) data.senderName = senderName;
  if (senderPhone !== undefined) data.senderPhone = senderPhone;
  if (senderCity !== undefined) data.senderCity = senderCity;
  if (senderAddress !== undefined) data.senderAddress = senderAddress;
  if (notes !== undefined) data.notes = notes;
  if (receiptStatus !== undefined) data.receiptStatus = receiptStatus;

  if (partnerCompanyId !== undefined) {
    if (partnerCompanyId === null || partnerCompanyId === "") {
      data.partnerCompanyId = null;
    } else {
      const partner = await prisma.partnerCompany.findUnique({ where: { id: Number(partnerCompanyId) } });
      if (!partner) return res.status(400).json({ error: "شرکت انتخاب‌شده پیدا نشد." });
      data.partnerCompanyId = partner.id;
      if (companyName === undefined) data.companyName = partner.name;
    }
  }

  const invoice = await prisma.invoice.update({
    where: { id },
    data,
    include: { parcels: true },
  });

  res.json({ invoice: decorateInvoice(invoice) });
}


// ---- ویرایش فاکتور موجود از صفحه‌ی «ثبت فاکتور» (ادمین/کارمند) ----
// فقط فیلدهای غیرمالی؛ هزینه‌ها از بخش «مالی» ثبت می‌شوند.
const ENTRY_PARCEL_FIELDS = [ "postCollector", "pickupSender",
  "receiverName", "receiverPhone", "receiverTel", "receiverCity", "receiverAddress", "destinationHub", "customerCode",
  "paymentMethod", "deliveryMethod", "insuranceType", "isReturnLoad", "returnKind", "returnDetail", "receivedFromReceiver", "outOfCity", "promisedDeliveryDate", "promisedDeliveryNote",
  "items", "content", "goodsQuantity", "goodsValue", "carrierName", "bijakNumber", "vehicleType", "vehiclePlate", "checkinTime", "checkoutTime", "notes", "carrierReceiptUrl",
  // هزینه‌ها (فقط ادمین؛ برای کارمند در pick حذف می‌شود)
  "freightCost", "extraFreightCost", "discount", "vatCost", "insuranceCost", "outOfCityExtraFreightCost", "loadingCost", "declaredCityCost",
];

async function nextInvoiceNumber(req, res) {
  res.json({ invoiceNumber: await peekNextInvoiceNumber() });
}

async function searchInvoiceNumbers(req, res) {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json({ items: [] });
  const rows = await prisma.invoice.findMany({
    where: { invoiceNumber: { contains: q } },
    orderBy: [{ invoiceSeq: "desc" }, { id: "desc" }],
    take: 12,
    select: { id: true, invoiceNumber: true, senderName: true, companyName: true, _count: { select: { parcels: true } } },
  });
  res.json({ items: rows.map((r) => ({ id: r.id, invoiceNumber: r.invoiceNumber, senderName: r.senderName, companyName: r.companyName, receivers: r._count.parcels })) });
}

async function updateInvoiceEntry(req, res) {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({ where: { id }, include: { parcels: true, partnerCompany: true } });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });

  const { invoiceNumber, partnerCompanyId, senderName, senderPhone, senderCity, senderAddress, notes, parcels } = req.body;
  if (!Array.isArray(parcels) || !parcels.length) return res.status(400).json({ error: "حداقل یک گیرنده باید باقی بماند." });
  if(parcels.some(p=>!/^09[0-9]{9}$/.test(p.receiverPhone)))return res.status(400).json({error:"موبایل هر گیرنده باید ۱۱ رقم و با ۰۹ شروع شود."});
  if (parcels.some((p) => !p.receiverName || !String(p.receiverName).trim())) return res.status(400).json({ error: "نام گیرنده برای همه‌ی ردیف‌ها الزامی است." });

  validateEntryItems(parcels.map(p=>({...p,foxproRowId:invoice.parcels.find(x=>x.id===Number(p.id))?.foxproRowId})));
  const head = { senderPhone, senderCity, senderAddress, notes };
  if (senderName !== undefined) head.senderName = String(senderName || "").trim() || invoice.senderName || invoice.companyName || "—";
  if (invoiceNumber && invoiceNumber.trim() && invoiceNumber.trim() !== invoice.invoiceNumber) {
    const dup = await prisma.invoice.findUnique({ where: { invoiceNumber: invoiceNumber.trim() } });
    if (dup) return res.status(409).json({ error: "این شماره فاکتور قبلاً استفاده شده است." });
    head.invoiceNumber = invoiceNumber.trim();
    head.invoiceSeq = invoiceSeqOf(invoiceNumber.trim());
  }
  let partner = invoice.partnerCompany;
  if (partnerCompanyId !== undefined && String(partnerCompanyId) !== String(invoice.partnerCompanyId || "")) {
    if (partnerCompanyId === "" || partnerCompanyId === null) { head.partnerCompanyId = null; partner = null; }
    else {
      partner = await prisma.partnerCompany.findUnique({ where: { id: Number(partnerCompanyId) } });
      if (!partner) return res.status(400).json({ error: "شرکت انتخاب‌شده پیدا نشد." });
      head.partnerCompanyId = partner.id; head.companyName = partner.name;
    }
  }

  Object.assign(head,await pickup(req.body));
  const isAdminUser = req.user?.role === "ADMIN";
  const pick = (p) => { const o = {}; for (const k of ENTRY_PARCEL_FIELDS) { if (!isAdminUser && FINANCIAL_FIELDS.includes(k)) continue; if (p[k] !== undefined) o[k] = p[k]; } return o; };
  const entryPricing=require("../services/invoiceEntryPricing");
  const companyChanged=Number(partner?.id||0)!==Number(invoice.partnerCompanyId||0);
  const currentTerms=await tariffs.setup(prisma,partner||head.companyName||invoice.companyName);
  const priorTerms=companyChanged?await tariffs.setup(prisma,invoice.partnerCompany||invoice.companyName):currentTerms;
  const entryQuotes=new Map();
  for(const p of parcels){
    if(invoice.approvalStatus==="APPROVED")validateInvoiceEntryItems(p);
    if(!p.id)continue;
    const existing=invoice.parcels.find(x=>x.id===Number(p.id));
    if(!existing)throw httpError(400,"گیرنده متعلق به این فاکتور نیست.");
    const input=pick(p),force=isAdminUser&&p.repriceTariff===true;
    const result=entryPricing.edit(existing,input,currentTerms,{priorConfig:priorTerms,companyChanged,force,invoice});
    if(result.error)throw httpError(400,result.error);
    if(result.locked&&existing.foxproRowId==null)
      throw httpError(409,"رسید تسویه یا وصول شده است؛ تغییر اقلام و مبالغ نیازمند اصلاح حسابداری است.");
    entryQuotes.set(existing.id,result);
  }
  const keptIds = new Set();
  const warnings = [];
  const takenCodes = new Set();
  const created = [];

  for (const p of parcels) {
    const existing = p.id ? invoice.parcels.find((x) => x.id === Number(p.id)) : null;
    if (existing) {
      keptIds.add(existing.id);
      const input = pick(p);
      if(existing.postReceivedAt){
        delete input.postCollector;
        if(input.paymentMethod&&input.paymentMethod!==existing.paymentMethod) throw httpError(409,"روش پرداخت این بار پس از وصول قابل تغییر نیست.");
      }
      // مرسوله‌ی فاکس‌پرو: مبلغ بیمه از فاکس‌پرو می‌آید و با فرمول بازنویسی نمی‌شود.
      if (existing.foxproRowId != null) input.foxproRowId = existing.foxproRowId;
      const data = await buildParcelUpdateData(input, existing);
      delete data.foxproRowId;
      if((input.receiverCity!==undefined&&input.receiverCity!==existing.receiverCity)||(input.destinationHub!==undefined&&input.destinationHub!==existing.destinationHub)||(input.carrierName!==undefined&&input.carrierName!==existing.carrierName)){
        const match=require("../services/warehouseMatch");
        const w=await match.resolve(prisma,{...existing,...data,unloadingWarehouseId:p.unloadingWarehouseId},partner?.name||invoice.companyName);
        data.unloadingWarehouseId=w?.id??null;
        if(!w)data.destinationHub=null;
        if(data.unloadingWarehouseId!==existing.unloadingWarehouseId)data.unloadPercent=null;
      }
      fillItemTrackingNos(data, data.trackingCode || existing.trackingCode);
      // بیمه‌ی ثبت‌شده (مثلاً دستی از بخش مالی) فقط وقتی دوباره محاسبه شود که ارزش کالا یا نوع بیمه واقعاً عوض شده باشد.
      if (input.insuranceCost === undefined && data.insuranceCost !== undefined && Number(data.goodsValue ?? existing.goodsValue ?? 0) === Number(existing.goodsValue ?? 0)
        && (data.insuranceType ?? existing.insuranceType) === existing.insuranceType) delete data.insuranceCost;
      const calculated=entryQuotes.get(existing.id);
      if(calculated?.locked){
        // Never overwrite FoxPro or settled costs merely because an item title/quantity changed.
        for(const k of entryPricing.AUTO_FIELDS)if(input[k]===undefined||Number(input[k]??0)===Number(existing[k]??0))delete data[k];
      }else if(calculated?.patch)Object.assign(data,calculated.patch);
      if(calculated?.review&&!warnings.includes(calculated.review))warnings.push(calculated.review);
      require("../services/manualFields").record(existing,data);
      await prisma.parcel.update({ where: { id: existing.id,updatedAt:existing.updatedAt }, data });
    } else {
      const trackingCode = await generateTrackingCode();
      const data = await buildParcelCreateData({...pick(p),unloadingWarehouseId:p.unloadingWarehouseId}, trackingCode,partner?.name||invoice.companyName);
      await tariffs.apply(prisma,data,currentTerms,req.user.id,{strictMulti:invoice.approvalStatus==="APPROVED"});
      await applyHavaleOnCreate(data, partner, head.invoiceNumber || invoice.invoiceNumber, takenCodes);
      fillItemTrackingNos(data, data.trackingCode);
      require("../services/manualFields").record({},data);
      created.push(await prisma.parcel.create({ data: { ...data, invoiceId: id } }));
    }
  }

  // حذف گیرنده‌هایی که از لیست برداشته شده‌اند (فقط ادمین؛ مرسوله‌ی فاکس‌پرو حذف نمی‌شود چون دوباره همگام می‌شود)
  const removed = invoice.parcels.filter((x) => !keptIds.has(x.id)&&Array.isArray(req.body.removedParcelIds)&&req.body.removedParcelIds.includes(x.id));
  for (const r of removed) {
    if (req.user?.role !== "ADMIN") { warnings.push(`حذف گیرنده «${r.receiverName}» فقط توسط ادمین ممکن است.`); continue; }
    if (r.foxproRowId != null) { warnings.push(`گیرنده «${r.receiverName}» از فاکس‌پرو آمده و حذف نشد.`); continue; }
    await prisma.parcel.delete({ where: { id: r.id } });
  }

  await prisma.invoice.update({ where: { id }, data: head });
  if (created.length && invoice.approvalStatus === "APPROVED" && !invoice.pendingFoxproEntry) notifyParcelsRegistered(prisma, created);

  const fresh = await prisma.invoice.findUnique({ where: { id }, include: { parcels: true } });
  res.json({ invoice: decorateInvoice(fresh), warnings });
}

// حذف کامل یک فاکتور (و همه‌ی مرسوله‌ها/تاریخچه‌ی وضعیت‌ها/تیکت‌های
// متصل به آن‌ها که به‌خاطر onDelete: Cascade در schema.prisma خودکار پاک
// می‌شوند) - فقط ادمین اصلی. عمل غیرقابل بازگشت است.
async function deleteInvoice(req, res) {
  const id = Number(req.params.id);

  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });

  await prisma.invoice.delete({ where: { id } });
  res.json({ success: true });
}

async function listPendingInvoices(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 10, 100);

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where: { approvalStatus: "PENDING" },
      orderBy: { registeredAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { parcels: true, partnerCompany: { select: { name: true } } },
    }),
    prisma.invoice.count({ where: { approvalStatus: "PENDING" } }),
  ]);

  res.json({
    items: items.map((inv) => {
      const decorated = decorateInvoice(inv);
      return req.user.role === "EMPLOYEE" ? redactFinancialsForEmployee(decorated) : decorated;
    }),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

// فاکتورهایی که شرکت اعلام کرده پول را واریز کرده ولی ادمین هنوز نهایی
// (تایید) نکرده - صف کاری «تایید پرداخت».
async function listPaymentRequests(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 10, 100);
  const where = { paymentStatus: "UNPAID", paymentRequestedAt: { not: null } };

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { paymentRequestedAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { parcels: true, partnerCompany: { select: { name: true } } },
    }),
    prisma.invoice.count({ where }),
  ]);

  res.json({
    items: items.map(decorateInvoice),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

// فاکتورهایی که ادمین تایید کرده ولی هنوز توسط کارمندان توی Visual FoxPro
// ثبت نشده‌اند - صف کاری «باید توی VFP وارد بشه».
async function listPendingFoxproInvoices(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 10, 100);
  const where = { approvalStatus: "APPROVED", pendingFoxproEntry: true };

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { registeredAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { parcels: true, partnerCompany: { select: { name: true } } },
    }),
    prisma.invoice.count({ where }),
  ]);

  res.json({
    items: items.map(decorateInvoice),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

// وقتی کارمند فاکتور را دستی توی Visual FoxPro ثبت کرد، این رکورد موقت
// (که فقط برای یادآوری/چک‌لیست بود) حذف می‌شود - نسخه‌ی واقعی و نهایی از
// طریق foxpro-sync-agent با شماره‌ی خودِ VFP دوباره ساخته می‌شود.
async function dismissPendingFoxproEntry(req, res) {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });
  if (!invoice.pendingFoxproEntry) {
    return res.status(400).json({ error: "این فاکتور در صف انتظار VFP نیست." });
  }
  await prisma.invoice.delete({ where: { id } });
  res.json({ success: true });
}

// تایید گروهی چند فاکتور در انتظار تایید (یا همه‌شان، وقتی allPending
// ارسال شود) - برای دکمه‌ی «تایید همه» / «تایید انتخاب‌شده‌ها».
async function approveInvoicesBulk(req, res) {
  const { ids, allPending } = req.body;

  const where = allPending
    ? { approvalStatus: "PENDING" }
    : {
        approvalStatus: "PENDING",
        id: { in: Array.isArray(ids) ? ids.map(Number).filter((v) => Number.isInteger(v) && v > 0) : [] },
      };

  if (!allPending && where.id.in.length === 0) {
    return res.status(400).json({ error: "حداقل یک فاکتور باید انتخاب شود." });
  }

  // پیش از تایید، مرسوله‌های همین فاکتورها را نگه می‌داریم تا بعد از تایید
  // به گیرنده‌ها پیامک «ثبت فاکتور» برود.
  const toApprove = await prisma.invoice.findMany({ where, select: { parcels: true } });

  const result = await prisma.invoice.updateMany({
    where,
    data: { approvalStatus: "APPROVED", rejectionReason: null, reviewedByUserId: req.user.id, reviewedAt: new Date() },
  });

  notifyParcelsRegistered(prisma, toApprove.flatMap((i) => i.parcels));

  res.json({ updatedCount: result.count });
}

async function approveInvoice(req, res) {
  const id = Number(req.params.id);
  // ادمین موقع تایید، کرایه‌ی هر مرسوله را اینجا تعیین می‌کند:
  // { parcelFreightCosts: { [parcelId]: مبلغ } }
  const { parcelFreightCosts } = req.body;

  if (parcelFreightCosts && typeof parcelFreightCosts === "object") {
    const updates = Object.entries(parcelFreightCosts)
      .filter(([, v]) => v !== undefined && v !== null && v !== "" && !Number.isNaN(Number(v)))
      .map(([parcelId, freightCost]) =>
        prisma.parcel.update({ where: { id: Number(parcelId) }, data: { freightCost: Number(freightCost) } })
      );
    if (updates.length) await prisma.$transaction(updates);
  }

  const before = await prisma.invoice.findUnique({ where: { id }, select: { approvalStatus: true } });

  const invoice = await prisma.invoice.update({
    where: { id },
    data: { approvalStatus: "APPROVED", rejectionReason: null, reviewedByUserId: req.user.id, reviewedAt: new Date() },
    include: { parcels: true },
  });

  // فقط اگر واقعاً از «در انتظار/رد شده» به «تایید شده» رفته باشد (نه تایید مجدد)
  if (before && before.approvalStatus !== "APPROVED") notifyParcelsRegistered(prisma, invoice.parcels);

  res.json({ invoice: decorateInvoice(invoice) });
}

async function rejectInvoice(req, res) {
  const id = Number(req.params.id);
  const { reason } = req.body;
  const invoice = await prisma.invoice.update({
    where: { id },
    data: { approvalStatus: "REJECTED", rejectionReason: reason || null, reviewedByUserId: req.user.id, reviewedAt: new Date() },
    include: { parcels: true },
  });
  res.json({ invoice: decorateInvoice(invoice) });
}

// علامت‌گذاری گروهی چند فاکتور به‌عنوان «پرداخت‌شده» - استفاده‌شده از تیک‌های
// جدول داشبورد (همان تیک‌هایی که برای خروجی اکسل هم استفاده می‌شوند).
async function markInvoicesPaid(req, res) {
  const { ids } = req.body;
  const idList = Array.isArray(ids) ? ids.map(Number).filter((v) => Number.isInteger(v) && v > 0) : [];
  if (idList.length === 0) {
    return res.status(400).json({ error: "حداقل یک فاکتور باید انتخاب شود." });
  }

  // قبلاً اینجا فقط updateMany می‌زد و هیچ تراکنشی توی صندوق مالی ثبت
  // نمی‌شد - یعنی فاکتوری که از همین‌جا (تیک داشبورد) «پرداخت‌شده» می‌شد،
  // توی صندوق مالی شرکتش هیچ اثری نداشت و ناهماهنگ بود. حالا برای هر
  // فاکتور، هم‌زمان با تغییر وضعیت، یک تراکنش SETTLEMENT هم توی صندوق
  // همان شرکت ثبت می‌شود - دقیقاً هماهنگ با چیزی که تسویه‌ی خودکار صندوق
  // مالی (fund.controller.js) هم انجام می‌دهد.
  const invoices = await prisma.invoice.findMany({
    where: { id: { in: idList }, paymentStatus: "UNPAID" },
    include: { parcels: true },
  });

  let updatedCount = 0;
  for (const invoice of invoices) {
    const { totalAmount } = invoiceTotals(invoice.parcels || []);
    const ops = [
      prisma.invoice.update({
        where: { id: invoice.id },
        data: { paymentStatus: "PAID", paidAt: new Date(), paidByUserId: req.user.id, paymentRequestedAt: null },
      }),
    ];
    // فقط وقتی این فاکتور واقعاً به یک شرکت طرف قرارداد وصل است (partnerCompanyId
    // می‌تواند خالی باشد - مثلاً فاکتورهای کاملاً دستی) تراکنش صندوق ثبت می‌شود.
    if (invoice.partnerCompanyId) {
      ops.push(
        prisma.fundTransaction.create({
          data: {
            partnerCompanyId: invoice.partnerCompanyId,
            type: "SETTLEMENT",
            amount: -totalAmount,
            invoiceId: invoice.id,
            note: `پرداخت فاکتور ${invoice.invoiceNumber} (تایید از داشبورد محموله‌ها)`,
            createdByUserId: req.user.id,
            status: "APPROVED",
          },
        })
      );
    }
    await prisma.$transaction(ops);
    updatedCount += 1;
  }

  res.json({ updatedCount });
}

// شرکت طرف قرارداد اعلام می‌کند که پول فاکتور را واریز کرده - این فقط یک
// درخواست/اعلام است؛ تایید نهایی و ثبت واقعی پرداخت هنوز با دکمه‌ی
// «پرداخت» ادمین (markInvoicesPaid) انجام می‌شود.
async function requestInvoicePayment(req, res) {
  const id = Number(req.params.id);
  const invoice = await prisma.invoice.findUnique({ where: { id } });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });
  if (invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این فاکتور را ندارید." });
  }
  if (invoice.paymentStatus === "PAID") {
    return res.status(400).json({ error: "این فاکتور قبلاً پرداخت‌شده ثبت شده است." });
  }
  const updated = await prisma.invoice.update({
    where: { id },
    data: { paymentRequestedAt: new Date() },
    include: { parcels: true },
  });
  res.json({ invoice: decorateInvoice(updated) });
}

// خلاصه‌ی آماری برای نمایش بالای صفحه‌ی داشبورد: مجموع بدهی (فاکتورهای
// پرداخت‌نشده)، مجموع پرداخت‌شده و تعداد هرکدام. فقط فاکتورهای تایید‌شده
// در نظر گرفته می‌شوند (همان چیزی که در جدول اصلی دیده می‌شود).
async function getInvoiceSummary(req, res) {
  const where = await invoiceWhereFromQuery(req.query, req.user);

  const invoices = await prisma.invoice.findMany({
    where,
    select: { paymentStatus: true, parcels: { select: invoicePriceFields } },
  });

  let unpaidTotal = 0;
  let unpaidCount = 0;
  let paidTotal = 0;
  let paidCount = 0;

  for (const invoice of invoices) {
    const totalAmount = invoiceAmount(invoice.parcels);
    if (invoice.paymentStatus === "PAID") {
      paidTotal += totalAmount;
      paidCount += 1;
    } else {
      unpaidTotal += totalAmount;
      unpaidCount += 1;
    }
  }

  res.json({
    invoiceCount: invoices.length,
    unpaidTotal,
    unpaidCount,
    paidTotal,
    paidCount,
    grandTotal: unpaidTotal + paidTotal,
  });
}

const DATE_FIELDS = ["promisedDeliveryDate", "dispatchDate", "actualDeliveryDate"];
const NUMBER_FIELDS = [
  "goodsQuantity", "goodsValue", "freightCost", "insuranceCost", "otherCosts", "declaredCityCost", "agreedFreightCost", "agreedCityCost",
  "extraFreightCost", "outOfCityExtraFreightCost", "vatCost", "loadingCost", "discount", "damageCost",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost",
];

async function buildParcelCreateData(p, trackingCode,company) {
  const data = { trackingCode };
  Object.assign(data, normalizeParcelFields(p));
  // foxproRowId فیلد معمولی مرسوله نیست (توی normalizeParcelFields لیست
  // نشده چون نباید توسط کاربر/فرم دستی قابل تغییر باشد) - فقط وقتی از
  // عامل sync می‌آید ست می‌شود، برای تشخیص بعدی ویرایش/حذف در VFP.
  if (p.foxproRowId !== undefined && p.foxproRowId !== null) {
    data.foxproRowId = Number(p.foxproRowId);
  }

  // انبار تخلیه بار: اگر خودِ درخواست مقداری برایش نفرستاده (نه از فرم
  // دستی، نه از FoxPro)، همین الان - موقع ثبت فاکتور، فارغ از این‌که از
  // کجا آمده - از روی آدرس/شهر گیرنده خودکار پیدا و پر می‌شود (همان
  // موتور مسیریاب که صفحه‌ی «مسیریاب» و فرم ثبت فاکتور استفاده می‌کنند).
  // فاکتورهای فاکس‌پرو فقط اگر تاریخ ثبتشان از «تاریخ شروع مسیریاب» (تنظیم‌شده
  // در صفحه‌ی انبارها) به بعد باشد مسیریاب می‌خورند؛ فاکتورهای دستی همیشه.
  const isFoxproCreate = data.foxproRowId !== undefined && data.foxproRowId !== null;
  const routeAllowed = !isFoxproCreate || (await shouldAutoRouteFoxpro(p.createdAt));
  if (routeAllowed && !data.destinationHub && (data.receiverAddress || data.receiverCity)) {
    try {
      const result = await resolveNearestWarehouse({
        company,method:data.deliveryMethod||"AT_TERMINAL",address: data.receiverAddress,
        city: data.receiverCity,
      });
      if (result.warehouse) {
        data.unloadingWarehouseId=result.warehouse.id;
        data.destinationHub = `${result.warehouse.province} - ${result.warehouse.city}`;
      }
    } catch (err) {
      // خطای geocode نباید جلوی ثبت خودِ فاکتور را بگیرد.
    }
  }

  if(data.destinationHub){
    const match=require("../services/warehouseMatch");
    const w=await match.resolve(prisma,{...data,unloadingWarehouseId:data.unloadingWarehouseId||p.unloadingWarehouseId},company);
    if(w){
      data.unloadingWarehouseId=w.id;
      data.unloadingOperatorPersonId = w.personId ?? null;
      if (!data.carrierName) {
        data.carrierName = match.routeCarrier(w) || null;
        if (w.defaultCarrier?.name) {
          // Snapshot the existing explicit city-specific account, if uniquely configured.
          const cityAccount = w.defaultCarrierCode ? await require("../services/partyDirectory.service").exactCityCarrier(prisma, w.defaultCarrierCode, w) : null;
          data.assignedCarrierId = cityAccount?.id ?? w.defaultCarrier.id;
          data.assignedCarrierCode = cityAccount?.code ?? w.defaultCarrierCode;
        }
      }
    }else if(!isFoxproCreate){
      data.destinationHub=null;
      data.unloadingWarehouseId=null;
    }
  }
  if (!data.carrierName && data.destinationHub) {
    const name = await defaultCarrierName(prisma, data);
    if (name) data.carrierName = name;
  }

  // مرحله دیگر دستی انتخاب نمی‌شود - همیشه خودکار از روی داده‌های همین
  // مرسوله محاسبه می‌شود (مثلاً وقتی sync یک مرسوله را با شماره رسید/تاریخ
  // ارسال از قبل پر شده می‌سازد، همان لحظه در مرحله درست هم ثبت می‌شود).
  if(data.isReturnLoad && data.foxproRowId==null)Object.assign(data,{receivedFromReceiver:false,isSend:false,dispatchDate:null,arrivedAtDestination:false,arrivedDate:null,isTahvil:false,actualDeliveryDate:null});
  const stage = computeAutoStage(data);
  data.stage = stage;
  data.history = { create: { stage, note: stage === 1 ? "ثبت اولیه مرسوله" : autoStageNote(stage, data.isReturnLoad) } };
  return data;
}

// همان منطق نگاشت/نرمال‌سازی فیلدهای buildParcelCreateData، ولی بدون
// trackingCode/stage/history - برای آپدیت یک مرسوله‌ی از قبل موجود
// (مثلاً وقتی همان گیرنده توی VFP ویرایش شده - نگاه کنید به
// syncShipmentUpdates در partner.controller.js).
// existing: رکورد فعلی مرسوله از دیتابیس (برای محاسبه‌ی مرحله‌ی خودکار
// لازم است - چون این آپدیت ممکن است فقط یکی از فیلدهای مؤثر روی مرحله را
// عوض کند، نه همه را؛ باید با مقدارهای فعلی merge شود). اگر داده نشود
// (برای سازگاری با کدهای قدیمی)، مرحله دوباره محاسبه نمی‌شود.
async function buildParcelUpdateData(p, existing) {
  const data = normalizeParcelFields(p);
  if (existing) {
    // بک‌فیل انبار تخلیه بار / نام باربری پیش‌فرض: رکوردهایی که قبل از
    // اضافه‌شدن این دو قابلیت sync شده بودند، هنوز خالی‌اند. هر بار (مثلاً
    // با reconcile-force) دوباره sync می‌شوند، همین‌جا هم پر می‌شوند - نه
    // فقط موقع ساختِ اولیه.
    const merged = { ...existing, ...data };
    const isFoxproUpdate = existing.foxproRowId !== undefined && existing.foxproRowId !== null;
    const routeAllowed = !isFoxproUpdate || (await shouldAutoRouteFoxpro(existing.createdAt));
    if (routeAllowed && !merged.destinationHub && (merged.receiverAddress || merged.receiverCity)) {
      try {
        const result = await resolveNearestWarehouse({
          company:existing.invoice?.companyName||(existing.invoiceId?(await prisma.invoice.findUnique({where:{id:existing.invoiceId},select:{companyName:true}}))?.companyName:undefined),method:merged.deliveryMethod, address: merged.receiverAddress,
          city: merged.receiverCity,
        });
        if (result.warehouse) {
          data.unloadingWarehouseId=result.warehouse.id;
          data.destinationHub = `${result.warehouse.province} - ${result.warehouse.city}`;
          merged.unloadingWarehouseId=result.warehouse.id;
          merged.destinationHub = data.destinationHub;
        }
      } catch (err) {
        // خطای geocode نباید جلوی خودِ آپدیت را بگیرد.
      }
    }
    // اگر ادمین مرحله را دستی گذاشته باشد، sync آن را برنمی‌گرداند.
    if (!existing.stageManual) {
      const stage = computeAutoStage(merged);
      if (stage !== existing.stage) {
        data.stage = stage;
        data.history = { create: { stage, note: autoStageNote(stage, merged.isReturnLoad) } };
      }
    }
  }
  return data;
}

// فیلدهای فرم کامل ثبت فاکتور (کارمند/ادمین)
const EXTRA_BOOL_FIELDS = ["outOfCity", "receivedFromReceiver", "carrierSettled", "unloadSettled"];
const EXTRA_NUMBER_FIELDS = ["unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra", "postInsuranceCost", "postFreightCost"];
const EXTRA_FORM_FIELDS = [
  "receiverTel", "vehicleType", "carrierSettleDate", "carrierSettleBy", "unloadSettleDate", "unloadSettleBy",
  ...EXTRA_BOOL_FIELDS, ...EXTRA_NUMBER_FIELDS,
];

function normalizeParcelFields(p) {
  const data = {};

  const fields = [
    "pickupSender", "receiverName", "receiverPhone", "receiverCity", "receiverAddress",
    "content", "goodsQuantity", "goodsValue", "items",
    "paymentMethod", "deliveryMethod", "destinationHub",
    "promisedDeliveryDate", "promisedDeliveryNote", "actualDeliveryDate", "arrivedAtDestination", "isSend", "isTahvil",
    "havaleNumber", "customerCode", "carrierName", "tehranAgentPhone", "receiptNumber", "dispatchDate", "vehiclePlate",
    "currency", "freightCost", "insuranceCost", "insuranceType", "otherCosts", "declaredCityCost",
    "agreedFreightCost", "agreedCityCost", "bijakNumber", "checkinTime", "checkoutTime",
    "extraFreightCost", "outOfCityExtraFreightCost", "vatCost", "loadingCost", "discount", "damageCost",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost",
    "goodsPhotoUrl", "carrierReceiptUrl", "deliveryProofPhotoUrl",
    "hasIssue", "issueDescription", "issuePhotoUrl", "notes", "isReturnLoad",
    ...EXTRA_FORM_FIELDS,
  ];

  // اگر لیست اقلام (items) داده شده ولی content/goodsQuantity صریحاً
  // فرستاده نشده (مثلاً وقتی درخواست مستقیم از عامل همگام‌سازی یا API
  // بیرونی می‌آید، نه از فرم فرانت‌اند که خودش این خلاصه را می‌سازد)،
  // این دو فیلد را همینجا از روی items خودکار می‌سازیم.
  if (Array.isArray(p.items) && p.items.length) {
    const validItems = p.items.filter((it) => it && it.title && String(it.title).trim());
    if (p.content === undefined) {
      p.content = validItems.map((it) => String(it.title).trim()).join("، ");
    }
    if (p.goodsQuantity === undefined || p.foxproRowId==null) {
      const totalQty = validItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
      p.goodsQuantity = totalQty || undefined;
    }
    if (p.goodsValue === undefined) {
      // هر قلم حالا خودش «ارزش کل» همان قلم را دارد (نه ارزش واحد)، پس
      // مجموع کالای مرسوله فقط جمع ساده‌ی ارزش اقلام است، بدون ضرب در تعداد.
      const totalValue = validItems.reduce((sum, it) => sum + (Number(it.goodsValue) || 0), 0);
      p.goodsValue = totalValue;
    }
  }

  // بیمه دیگر دستی وارد نمی‌شود: ثبت‌کننده فقط نوع بیمه (عادی/طلایی) را
  // انتخاب می‌کند و مبلغش همینجا طبق فرمول ثابت محاسبه می‌شود:
  // (ارزش کالا ÷ ۱٬۰۰۰٬۰۰۰) × نرخ - نرخ عادی=۱۰۰۰، طلایی=۱۵۰۰
  // مرسوله‌های فاکس‌پرو (foxproRowId دارند) مبلغ بیمه را مستقیم از
  // FactorsPool.Bimeh می‌گیرند؛ برایشان هیچ‌وقت فرمول اجرا نمی‌شود.
  const fromFoxpro = p.foxproRowId !== undefined && p.foxproRowId !== null;
  if (!fromFoxpro && p.insuranceCost === undefined && p.insuranceType) {
    const rate = INSURANCE_RATE[p.insuranceType];
    const goodsValue = Number(p.goodsValue) || 0;
    if (rate && goodsValue) {
      p.insuranceCost = Math.round((goodsValue / 1000000) * rate);
    }
  }

  // کرایه دیگر توسط ثبت‌کننده وارد نمی‌شود؛ فقط ادمین موقع تایید فاکتور
  // آن را تعیین می‌کند - جلوگیری از ارسالش در createOwnInvoice انجام
  // می‌شود (قبل از رسیدن به این تابع)، نه اینجا.

  for (const field of fields) {
    if (p[field] === undefined) continue;
    let value = p[field];
    if (value === "") value = null;
    if (value !== null && DATE_FIELDS.includes(field)) value = new Date(value);
    if (value !== null && NUMBER_FIELDS.includes(field)) value = Number(value);
    if (field === "items") value = stringifyItems(value);
    if (field === "isReturnLoad" || EXTRA_BOOL_FIELDS.includes(field)) value = Boolean(value); // ستون Boolean نباید null شود
    if (value !== null && EXTRA_NUMBER_FIELDS.includes(field)) value = Number(value);
    data[field] = value;
  }

  // نکته‌ی مهم (باگ رفع‌شده): قبلاً اینجا، هر وقت paymentMethod نهایی
  // "PREPAID" می‌شد، declaredCityCost/agreedCityCost را بدون قید‌وشرط
  // null می‌کرد - حتی اگر همین درخواست یک مقدار واقعی برای همین دو فیلد
  // فرستاده بود (این دقیقاً چیزی است که موقع sync از FoxPro اتفاق
  // می‌افتاد: agent مقدار واقعی HzShahri را از FactorsPool می‌خواند و
  // می‌فرستاد، اما چون TypeKerayeh آن رسید «پیش‌کرایه» بود، همین‌جا محو
  // می‌شد - باعث می‌شد «کرایه شهری» همیشه برای مرسوله‌های پیش‌کرایه خالی
  // دیده شود، even وقتی FoxPro مقدار درستی داشت).
  // رفتار درست: این دو فیلد را فقط وقتی خودِ درخواست صریحاً مقداری برای
  // آن‌ها نفرستاده پیش‌فرض null بگذار (مثلاً فرم دستی ثبت فاکتور که وقتی
  // پیش‌کرایه انتخاب می‌شود این فیلدها را اصلاً نمایش/ارسال نمی‌کند) -
  // اگر مقدار واقعی فرستاده شده (چه از عامل sync، چه از هر منبع دیگر)
  // آن را دست‌نخورده نگه دار.
  if (data.paymentMethod === "PREPAID") {
    if (p.declaredCityCost === undefined) data.declaredCityCost = null;
    if (p.agreedCityCost === undefined) data.agreedCityCost = null;
  }

  if(p.postCollector!==undefined)data.postCollector=["OFFICE","CARRIER"].includes(p.postCollector)?p.postCollector:null;
  Object.assign(data, returnFields(p));
  return data;
}

// ---------------------------------------------------------------------
// حذف یک‌بارهٔ همه‌ی فاکتورها (فقط ادمین، از داخل پنل)
// ---------------------------------------------------------------------
// می‌ماند: کاربران، شرکت‌ها، انبارها، SMS، تیکت‌ها (فقط لینکشان به مرسوله
// برداشته می‌شود)، تراکنش‌های صندوق (فقط لینکشان به فاکتور) و دفترچه‌ی گیرنده‌ها.
async function getDeleteAllInvoicesSummary(req, res) {
  const [invoices, pending, parcels, history, ticketsLinked, settlementsLinked] = await Promise.all([
    prisma.invoice.count(),
    prisma.invoice.count({ where: { approvalStatus: "PENDING" } }),
    prisma.parcel.count(),
    prisma.parcelStatusHistory.count(),
    prisma.ticket.count({ where: { parcelId: { not: null } } }),
    prisma.fundTransaction.count({ where: { invoiceId: { not: null } } }),
  ]);
  res.json({
    invoices, pending, parcels, history, ticketsLinked, settlementsLinked,
    autoBackup: (process.env.DATABASE_URL || "").startsWith("file:"),
  });
}

async function deleteAllInvoices(req, res) {
  const { confirm, allowNoBackup } = req.body || {};
  if (confirm !== "DELETE") {
    return res.status(400).json({ error: "برای حذف باید عبارت DELETE را دقیقاً تایپ کنید." });
  }

  // اول نسخه‌ی پشتیبان از فایل دیتابیس (فقط SQLite). با MySQL اپ نمی‌تواند خودش
  // پشتیبان بسازد (پشتیبان از cPanel → Backup یا phpMyAdmin → Export)، پس آن
  // حالت بدون این الزام ادامه می‌دهد.
  const isSqlite = (process.env.DATABASE_URL || "").startsWith("file:");
  let backupFile = null;
  try {
    if (isSqlite) backupFile = await backupSqliteDatabase("backup-before-delete-invoices");
  } catch (err) {
    console.error("خطا در پشتیبان‌گیری:", err.message);
  }
  if (isSqlite && !backupFile && !allowNoBackup) {
    return res.status(409).json({
      code: "NO_BACKUP",
      error: "نسخه‌ی پشتیبان خودکار از دیتابیس ساخته نشد. اگر خودتان پشتیبان گرفته‌اید، می‌توانید بدون پشتیبان ادامه دهید.",
    });
  }

  const [invoices, parcels, history] = await Promise.all([
    prisma.invoice.count(),
    prisma.parcel.count(),
    prisma.parcelStatusHistory.count(),
  ]);

  await prisma.$transaction([
    prisma.ticket.updateMany({ where: { parcelId: { not: null } }, data: { parcelId: null } }),
    prisma.fundTransaction.updateMany({ where: { invoiceId: { not: null } }, data: { invoiceId: null } }),
    prisma.parcelStatusHistory.deleteMany({}),
    prisma.parcel.deleteMany({}),
    prisma.invoice.deleteMany({}),
  ]);

  console.log(`🗑️ حذف همه‌ی فاکتورها توسط کاربر ${req.user.id}: ${invoices} فاکتور، ${parcels} مرسوله`);
  res.json({ deleted: { invoices, parcels, history }, backupFile });
}

module.exports = {
  createInvoiceInternal,
  getDeleteAllInvoicesSummary,
  deleteAllInvoices,
  listInvoices,
  getInvoice,
  createInvoice,
  createOwnInvoice,
  updateInvoice,
  updateInvoiceEntry,
  searchInvoiceNumbers,
  nextInvoiceNumber,
  deleteInvoice,
  listPendingInvoices,
  listPendingFoxproInvoices,
  listPaymentRequests,
  dismissPendingFoxproEntry,
  approveInvoice,
  rejectInvoice,
  approveInvoicesBulk,
  markInvoicesPaid,
  requestInvoicePayment,
  getInvoiceSummary,
  buildParcelCreateData,
  buildParcelUpdateData,
  invoiceWhereFromQuery,
  decorateInvoice,
};
