const { goodsCategories } = require("../services/goodsCategories");
const { shipmentFilters } = require("../utils/shipmentFilters");
const pettyCash = require("../services/pettyCash.service");
// صفحه‌ی CRM / ERM (کارمند و ادمین): لیست گیرنده‌ها با فیلتر، جزئیات هر گیرنده و تیک مراحل (ارسال / رسیده / تحویل).
// مرسوله‌های فاکس‌پرو مرحله را از خود فاکس‌پرو می‌گیرند و تیک دستی برایشان قفل است (مگر ادمین عمداً باز کند)؛
// مرسوله‌هایی که از خود سایت ثبت شده‌اند، مرحله را فقط از همین تیک‌ها می‌گیرند.
const prisma = require("../config/prisma");
const { computeAutoStage } = require("../utils/autoStage");
const { stageLabel } = require("../utils/stages");
const { parseItems } = require("../utils/parcelItems");
const proof=require("../services/deliveryProof");
const { uploadDir } = require("./upload.controller");

const { normalizeRef } = require("../utils/refs");
const { notifyStageChange, notifyReceiverStage } = require("../services/sms.service");
const { buildParcelUpdateData } = require("./invoice.controller");

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const trim = (v) => String(v ?? "").trim();
const fail = (res, err) => { if(err.code==="P2025")return res.status(409).json({error:"وضعیت گیرنده تغییر کرده است. دوباره بررسی کنید."}); if(err.status)return res.status(err.status).json({error:err.message}); console.error("crm:", err); res.status(500).json({ error: "خطای سرور در CRM/ERM." }); };

function buildWhere(q,includeAllResponses=false) {
  if (q.recipient !== undefined) {
    const id = Number(q.recipient);
    return { id: Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : 0 };
  }
  return { AND: [
    { invoice: { approvalStatus: "APPROVED" } },
    ...(includeAllResponses?[]:[{ OR: [{ crmResponse: null }, { crmResponse: { not: "NO_ANSWER_2" } }] }]),
    ...shipmentFilters(q),
  ] };
}

// «آدرس دقیق»: اگر در فیلد آدرس بیش از یک آدرس باشد (هر آدرس در یک خط، یا جداشده با | یا ||)، فقط دقیق‌ترین (بلندترین) آدرس نشان داده می‌شود.
function exactAddressOf(addr) {
  const parts = String(addr ?? "").split(/\r?\n|\s*\|{1,2}\s*/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return "";
  return parts.reduce((a, b) => (b.length > a.length ? b : a));
}

const rowOf = (p) => ({
  id: p.id, invoiceId: p.invoiceId, invoiceNumber: p.invoice?.invoiceNumber, sender: p.pickupSender || p.invoice?.senderName || "",
  orderDate: p.invoice?.registeredAt || null, trackingCode: p.trackingCode, receiptNumber: p.receiptNumber || "",
  receiverName: p.receiverName, city: p.receiverCity || "", phone: p.receiverPhone || p.receiverTel || "",
  settleByUnloader:p.settleByUnloader, paymentMethod: p.paymentMethod, isReturnLoad: p.isReturnLoad, returnKind: p.returnKind, returnDetail: p.returnDetail, promisedDeliveryDate: p.promisedDeliveryDate,
  isSend: p.isSend, dispatchDate: p.dispatchDate, arrivedAtDestination: p.arrivedAtDestination, arrivedDate: p.arrivedDate,
  isTahvil: p.isTahvil, actualDeliveryDate: p.actualDeliveryDate, receivedFromReceiver: p.receivedFromReceiver,
  stage: p.stage, stageLabel: stageLabel(p.stage, p.isReturnLoad), fromFoxpro: p.foxproRowId != null, hasIssue: p.hasIssue, crmResponse: p.crmResponse,
  confirmedAt: p.receiverConfirmedAt || null, deniedAt:p.receiverDeniedAt||null,
  destinationHub: p.destinationHub || "", outOfCity: Boolean(p.outOfCity), exactAddress: exactAddressOf(p.receiverAddress),
});

async function list(req, res) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Number(req.query.pageSize) || 50, 200);
    const where = buildWhere(req.query);
    const include = { invoice: { select: { invoiceNumber: true, senderName: true, registeredAt: true } } };
    const orderBy = [{ invoice: { invoiceSeq: "desc" } }, { id: "asc" }];
    const rf = trim(req.query.receiptFrom) === "" ? null : Number(normalizeRef(req.query.receiptFrom) || req.query.receiptFrom);
    const rt = trim(req.query.receiptTo) === "" ? null : Number(normalizeRef(req.query.receiptTo) || req.query.receiptTo);
    let parcels; let total;
    if (rf !== null || rt !== null) {
      // شماره رسید متنی است؛ بازه‌ی عددی در حافظه اعمال می‌شود.
      const all = (await prisma.parcel.findMany({ where, orderBy, include, take: 8000 })).filter((p) => {
        const n = Number(p.receiptNumber);
        return Number.isFinite(n) && (rf === null || n >= rf) && (rt === null || n <= rt);
      });
      total = all.length;
      parcels = all.slice((page - 1) * pageSize, page * pageSize);
    } else {
      [parcels, total] = await Promise.all([
        prisma.parcel.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, include }),
        prisma.parcel.count({ where }),
      ]);
    }
    res.json({ rows: parcels.map(rowOf), total, page, pageSize });
  } catch (err) { fail(res, err); }
}

async function detail(req, res) {
  try {
    const p = await prisma.parcel.findUnique({
      where: { id: Number(req.params.id) },
      include: { invoice: { select: { invoiceNumber: true, senderName: true, senderPhone: true, registeredAt: true, companyName: true, partnerCompanyId: true, partnerCompany: { select: { name: true } } } }, issues: { select: { text: true }, orderBy: { issueDate: "desc" } }, _count: { select: { calls: true, issues: true } } },
    });
    if (!p) return res.status(404).json({ error: "گیرنده پیدا نشد." });
    // توضیحات «اطلاعات پایه»: توضیح فرستنده (مشتریان) و توضیح تخلیه بار (تخلیه بارهای همان شهر مقصد؛ اگر باربری مبدا هم‌نام بود همان‌ها)
    const sName = String(p.pickupSender || p.invoice?.senderName || "").trim();
    const city = String(p.receiverCity || "").trim();
    const [cust, unl, cities, warehouses] = await Promise.all([
      sName ? prisma.baseCustomer.findFirst({ where: { name: sName } }) : null,
      city ? prisma.baseUnloading.findMany({ orderBy: { id: "asc" } }) : [],
      city ? prisma.baseCity.findMany({ select: { name: true, province:true, ambassador: true, ambassadorNote: true } }) : [],
      p.destinationHub || city ? prisma.unloadingWarehouse.findMany({ select: { city: true, province: true, floorPercent: true } }) : [],

    ]);
    const carrier = String(p.carrierName || "").trim();
    const norm = (v) => trim(v).replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ");
    const cityKey = norm(city);
    const sameCity = (rows, key) => {
      const exact = rows.filter((entry) => norm(entry[key]) === cityKey);
      if (exact.length || !cityKey) return exact;
      const short = cityKey.split(" - ")[0];
      const candidates = rows.filter((entry) => norm(entry[key]).split(" - ")[0] === short);
      return new Set(candidates.map((entry) => norm(entry[key]))).size === 1 ? candidates : [];
    };
    const cityUnloadings = sameCity(unl, "destCity");
    const sameCarrier = cityUnloadings.filter((u) => carrier && norm(u.originCarrier) === norm(carrier));
    const unloadings = sameCarrier.length ? sameCarrier : cityUnloadings;
    const defaultUnloadings = cityUnloadings.filter((entry) => entry.defaultForCity);
    const hub = norm(p.destinationHub);
    const warehouseMatches = warehouses.filter((entry) => {
      const area = norm(entry.city);
      const full = [`${area} - ${norm(entry.province)}`, `${norm(entry.province)} - ${area}`];
      return hub ? full.includes(hub) || area === hub : full.includes(cityKey) || area === cityKey;
    });
    const defaultFloor = defaultUnloadings.length === 1 ? defaultUnloadings[0].floorPercent
      : warehouseMatches.length === 1 && warehouseMatches[0].floorPercent != null ? warehouseMatches[0].floorPercent
        : unloadings.length === 1 ? unloadings[0].floorPercent : null;
    const contacts = [...new Set(unloadings.map((u) => [u.tehranOperatorName, u.tehranOperatorMobile || u.tehranOperatorPhone].filter(Boolean).join(" · ")).filter(Boolean))];
    const cityInfo = require("../services/ambassadorFund").cityDefault(cities,city);
    const unloadNote = unloadings.filter((u) => (u.shortDesc || "").trim())
      .map((u) => `${u.unloadName}: ${u.shortDesc.trim()}`).join(" | ");
    res.json({
      parcel: {
        goodsCategories:(await goodsCategories(prisma))(p),
        senderNote: (cust?.notes || "").trim(), unloadNote, receiptNote: p.notes,
        unloadAddress: [...new Set(unloadings.map((u) => trim(u.address)).filter(Boolean))].join(" | "),
        operatorContact: contacts.join(" | ") || p.tehranAgentPhone || "",
        ambassador: p.arrivalAmbassadorName ?? cityInfo?.ambassador, ambassadorNote: p.arrivalAmbassadorNote ?? cityInfo?.ambassadorNote,
        issueDescription: p.issueDescription, issueNotes: p.issues.map((issue) => issue.text).filter(Boolean),
        arrivalShowOutOfCity: cust?.arrivalShowOutOfCity ?? true,
        arrivalShowWaiting: cust?.arrivalShowWaiting ?? true,
        arrivalShowPickupTrip: cust?.arrivalShowPickupTrip ?? false,
        waitingCost: p.waitingCost, waitingNote: p.waitingNote, otherCosts: p.otherCosts,
        deliveryPolicy:await proof.policy(prisma,p.invoice), codeConfirmed:p.deliveryCodeStatus==="CONFIRMED", deliveryProofPhotoUrl: p.deliveryProofPhotoUrl,
        carrierFreightCost: p.carrierFreightCost, carrierOtherCosts: p.carrierOtherCosts,
        declaredCarrierFreightCost: p.declaredCarrierFreightCost, carrierCityCost: p.carrierCityCost,
        freightCost: p.freightCost, unloadCarryToTrip: p.unloadCarryToTrip, unloadOutOfCityExtra: p.unloadOutOfCityExtra,
        unloadPercent: p.unloadPercent, defaultUnloadPercent: defaultFloor, unloadCarryToSite: p.unloadCarryToSite,
        unloadFee: p.unloadPercent == null ? null : Math.round(p.unloadPercent / 100 * (p.freightCost ?? 0)),
        unloadTotal: p.unloadPercent == null && p.unloadCarryToSite == null && p.unloadCarryToTrip == null && p.unloadOutOfCityExtra == null ? null :
          (p.unloadPercent ?? 0) / 100 * (p.freightCost ?? 0) + (p.unloadCarryToSite ?? 0) + (p.unloadCarryToTrip ?? 0) + (p.unloadOutOfCityExtra ?? 0),
        ambassadorCost: p.ambassadorCost,
        ...rowOf(p), items: parseItems(p.items) || [], content: p.content, receiverAddress: p.receiverAddress, outOfCity: p.outOfCity, outOfCityExtraFreightCost: p.outOfCityExtraFreightCost,
        deliveryMethod: p.deliveryMethod, carrierName: p.carrierName, tehranAgentPhone: p.tehranAgentPhone, destinationHub: p.destinationHub,
        bijakNumber: p.bijakNumber, havaleNumber: p.havaleNumber, receiverPhone: p.receiverPhone || "", receiverTel: p.receiverTel || "", goodsQuantity: p.goodsQuantity,
        promisedDeliveryNote: p.promisedDeliveryNote, senderPhone: p.invoice?.senderPhone || "",
        callsCount: p._count.calls, issuesCount: p._count.issues,
      },
    });
  } catch (err) { fail(res, err); }
}

const dateOrNull = (iso, fallback) => (ISO.test(iso || "") ? new Date(`${iso}T12:00:00+03:30`) : fallback);

// تیک مراحل. زنجیره‌ای است: تحویل ⇒ رسیده ⇒ ارسال؛ برداشتن یک تیک، تیک‌های بعدی را هم برمی‌دارد.
async function applyFlags(id, b, user) {
  const existing = await prisma.parcel.findUnique({ where: { id }, include: { invoice: { select: { approvalStatus:true, invoiceNumber:true, partnerCompanyId: true, senderName: true, companyName: true, partnerCompany: { select: { name: true } } } } } });
  if (!existing) return { status: 404, body: { error: "گیرنده پیدا نشد." } };
  const fromFoxpro = existing.foxproRowId != null;
  // قفل فاکس‌پرو فقط برای تغییر «ارسال» و «تحویل از گیرنده» است؛ رسیدن به مقصد و تحویل به گیرنده (و تاریخشان) از CRM آزاد است.
  const touchesLocked = b.isSend !== undefined || b.receivedFromReceiver !== undefined;
  if (fromFoxpro && touchesLocked && !(b.allowFoxpro === true && user?.role === "ADMIN")) {
    return { status: 409, body: { code: "FOXPRO_LOCKED", error: "این گیرنده از فاکس‌پرو می‌آید و مرحله‌اش را فاکس‌پرو تعیین می‌کند؛ تیک دستی برایش قفل است (ادمین می‌تواند قفل را باز کند)." } };
  }

  if (b.receivedFromReceiver !== undefined) {
    if (!existing.isReturnLoad || typeof b.receivedFromReceiver !== "boolean") {
      return { status: 400, body: { error: "تحویل از گیرنده مخصوص بار برگشتی است." } };
    }
    const received = b.receivedFromReceiver;
    if(!received&&existing.isSend)return {status:409,body:{error:"ابتدا ارسال بار برگشتی را لغو کنید."}};
    const stage = existing.stage >= 3 || computeAutoStage(existing) >= 3
      ? Math.max(existing.stage, computeAutoStage(existing)) : received ? 2 : 1;
    const data = { receivedFromReceiver: received, stage, stageManual: fromFoxpro || existing.stageManual };
    if (stage !== existing.stage) data.history = { create: { stage, note: received ? "تحویل بار از گیرنده در CRM ثبت شد" : "تیک تحویل بار از گیرنده برداشته شد" } };
    const parcel = await prisma.parcel.update({ where: { id }, data });
    return { status: 200, body: { row: rowOf(parcel) } };
  }

  if (b.isTahvil!==undefined && typeof b.isTahvil!=="boolean")return {status:400,body:{error:"وضعیت تحویل معتبر نیست."}};
  let isSend = b.isSend !== undefined ? Boolean(b.isSend) : existing.isSend;
  let arrived = b.arrivedAtDestination !== undefined ? Boolean(b.arrivedAtDestination) : existing.arrivedAtDestination;
  let delivered = b.isTahvil !== undefined ? Boolean(b.isTahvil) : existing.isTahvil;
  // برداشتن یک تیک، تیک‌های بعدی را هم برمی‌دارد؛ گذاشتن یک تیک، تیک‌های قبلی را هم می‌گذارد.
  if (b.isSend === false) { arrived = false; delivered = false; }
  if (b.arrivedAtDestination === false) delivered = false;
  if (delivered) { arrived = true; isSend = true; }
  else if (arrived) isSend = true;

  const now = new Date();
  if(isSend&&!existing.isSend&&existing.stage<3&&existing.isReturnLoad&&!existing.receivedFromReceiver)
    return {status:409,body:{error:"ابتدا تحویل بار برگشتی از گیرنده را ثبت کنید."}};
  const data = { isSend, arrivedAtDestination: arrived, isTahvil: delivered };
  data.dispatchDate = isSend ? dateOrNull(b.dispatchDate, existing.dispatchDate || now) : null;
  data.arrivedDate = arrived ? dateOrNull(b.arrivedDate, existing.arrivedDate || now) : null;
  data.actualDeliveryDate = delivered ? dateOrNull(b.actualDeliveryDate, existing.actualDeliveryDate || now) : null;

  let proofLabel="";
  if (delivered && !existing.isTahvil) {
    if (existing.invoice.approvalStatus!=="APPROVED")return {status:409,body:{error:"فاکتور تأیید نشده است."}};
    if (b.actualDeliveryDate!=null && (!ISO.test(b.actualDeliveryDate)||!Number.isFinite(Date.parse(b.actualDeliveryDate))||new Date(b.actualDeliveryDate).toISOString().slice(0,10)!==b.actualDeliveryDate))
      return {status:400,body:{error:"تاریخ تحویل معتبر نیست."}};
    Object.assign(data,await proof.validateProof(prisma,existing,b,user,uploadDir));
    proofLabel=data.deliveryProofPhotoUrl?"رسید تحویل":b.proofMethod==="CODE"?"کد تحویل":"تأیید کارمند";
  }

  const stage = computeAutoStage({ ...existing, ...data });
  data.stage = stage;
  data.stageManual = fromFoxpro; // مرسوله‌ی فاکس‌پرو با باز کردن قفل: همگام‌سازی بعدی مرحله را برنگرداند
  if (stage !== existing.stage) data.history = { create: { stage, note: `${proofLabel||"تیک مراحل"} در CRM/ERM توسط ${user?.name || "کاربر"}` } };

  const parcel = await prisma.parcel.update({ where: { id, updatedAt:existing.updatedAt, isTahvil:existing.isTahvil, ...(proofLabel?{receiverPhone:existing.receiverPhone}:{}) }, data, include: { invoice: { select: { partnerCompanyId: true, invoiceNumber: true, senderName: true, senderPhone: true } } } });
  let sms;
  if (stage !== existing.stage && b.sendSms !== false) {
    const sending=notifyStageChange(prisma, parcel, stage, { manual: true }).catch((err) => console.error("📱 پیامک مرحله (CRM):", err.message));
    if(b.reportSms===true)sms=await sending;
  }
  return { status: 200, body: { sms,row: rowOf({ ...parcel, invoice: { ...parcel.invoice, registeredAt: undefined } }) } };
}

async function sendDeliveryOtp(req,res){
  try{
    const p=await prisma.parcel.findUnique({where:{id:Number(req.params.id)},include:{invoice:{include:{partnerCompany:{select:{name:true}}}}}});
    if(!p||p.isTahvil||p.invoice.approvalStatus!=="APPROVED")return res.status(409).json({error:"ارسال کد برای این مرسوله امکان‌پذیر نیست."});
    const policy=await proof.policy(prisma,p.invoice);
    if(policy.pakshoma||!policy.allowed.includes("CODE"))return res.status(400).json({error:"روش پیامکی برای این شرکت فعال نیست."});
    if(process.env.SMS_ENABLED!=="true")return res.status(503).json({error:"ارسال پیامک غیرفعال است."});
    await proof.issue(prisma,p,require("../services/sms.service").sendSms);
    res.json({sent:true});
  }catch(e){fail(res,e)}
}

async function setFlags(req, res) {
  try {
    const r = await applyFlags(Number(req.params.id), req.body || {}, req.user);
    res.status(r.status).json(r.body);
  } catch (err) { fail(res, err); }
}


// ویرایش اطلاعات ورودی هر گیرنده از کشوی CRM (فقط فیلدهای غیرمالی؛ هزینه‌ها از صفحه‌ی مالی).
const INFO_FIELDS = [
  "receiverAddress", "paymentMethod", "deliveryMethod",
  "outOfCity", "outOfCityExtraFreightCost", "carrierName", "bijakNumber", "receiptNumber",
];
async function setInfo(req, res) {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.parcel.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "گیرنده پیدا نشد." });
    const b = req.body || {};
    const input = {};
    for (const k of INFO_FIELDS) if (b[k] !== undefined) input[k] = typeof b[k] === "string" ? b[k].trim() : b[k];
    if (input.paymentMethod !== undefined && !["PREPAID", "POSTPAID"].includes(input.paymentMethod)) return res.status(400).json({ error: "نوع کرایه نامعتبر است." });
    if (input.deliveryMethod !== undefined && !["AT_TERMINAL", "AT_ADDRESS"].includes(input.deliveryMethod)) return res.status(400).json({ error: "محل تحویل نامعتبر است." });
    // اگر نوع کرایه عوض نشده، نفرستیمش تا کرایه‌ی شهری (پس‌کرایه) به‌خاطر منطق پیش‌کرایه پاک نشود.
    if(existing.postReceivedAt && input.paymentMethod && input.paymentMethod!==existing.paymentMethod)return res.status(409).json({error:"این پس‌کرایه قبلاً وصول شده است."});
    if (input.paymentMethod === existing.paymentMethod) delete input.paymentMethod;
    if (existing.foxproRowId != null) input.foxproRowId = existing.foxproRowId; // بیمه‌ی فاکس‌پرو دوباره محاسبه نشود
    const data = await buildParcelUpdateData(input, existing);
    if(data.receiptNumber&&!existing.receiptNumber)data.receiptUserId=req.user.id;
    delete data.foxproRowId;
    require("../services/manualFields").record(existing,data);
    if (b.waitingCost !== undefined) {
      const raw = String(b.waitingCost ?? "").trim().replace(/,/g, "");
      const cost = Number(raw);
      if (raw && (!Number.isFinite(cost) || cost < 0)) return res.status(400).json({ error: "هزینه معطلی باید عددی نامنفی باشد." });
      data.waitingCost = raw ? cost : null;
    }
    if (b.waitingNote !== undefined) data.waitingNote = trim(b.waitingNote) || null;
    if (!Object.keys(data).length) return res.json({ ok: true, unchanged: true });
    if (Object.keys(pettyCash.fields).some((field) => data[field] !== undefined)) {
      await prisma.$transaction((db) => pettyCash.updateExpenses(db, id, data, b.pettyCashAccountId, req.user?.id));
    } else {
      await prisma.parcel.update({ where: { id }, data });
    }
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    fail(res, err);
  }
}

const arrivalStaffFields = new Set(["outOfCity", "outOfCityExtraFreightCost", "waitingCost", "waitingNote"]);
const arrivalExpenseFields = [
  ...arrivalStaffFields, "otherCosts", "carrierOtherCosts", "declaredCarrierFreightCost",
  "carrierCityCost", "unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "ambassadorCost",
];

async function setArrivalExpense(req, res) {
  try {
    const id = Number(req.params.id);
    const body = req.body || {};
    const fields = arrivalExpenseFields.filter((key) => body[key] !== undefined);
    if (!Number.isSafeInteger(id) || id < 1 || !fields.length || fields.some((key) => {
      const value = body[key];
      if (key === "outOfCity") return typeof value !== "boolean";
      if (key === "waitingNote") return value !== null && (typeof value !== "string" || value.length > 5000);
      return value !== null && (key === "unloadPercent"
        ? !Number.isFinite(value) || value < 0 || value > 100
        : !Number.isSafeInteger(value) || value < 0);
    })) return res.status(400).json({ error: "مبلغ را به ریال و درصد را بین صفر و صد وارد کنید." });

    if (req.user.role !== "ADMIN" && fields.some((key) => !arrivalStaffFields.has(key))) {
      return res.status(403).json({ error: "ویرایش این هزینه‌ها فقط برای مدیر امکان‌پذیر است." });
    }
    const data = Object.fromEntries(fields.map((key) => [key, key === "waitingNote" ? trim(body[key]) || null : body[key]]));
    const parcel = await prisma.$transaction((db) => pettyCash.updateExpenses(
      db, id, data, body.pettyCashAccountId, req.user.id, undefined, { required: true, trackUnloadFee: true },
    ));
    res.json({
      ...Object.fromEntries(arrivalExpenseFields.map((key) => [key, parcel[key]])),
      unloadFee: parcel.unloadPercent == null ? null : Math.round(parcel.unloadPercent / 100 * (parcel.freightCost ?? 0)),
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    fail(res, err);
  }
}

async function ambassadors(req, res) {
  try {
    const id = Number(req.query.parcelId);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
      return res.status(400).json({ error: "گیرنده معتبر نیست." });
    const parcel = await prisma.parcel.findUnique({ where: { id }, select: { receiverCity: true } });
    if (!parcel?.receiverCity?.trim()) return res.json({ rows: [] });
    const history = await prisma.parcel.findMany({
      where: { receiverCity: parcel.receiverCity, arrivalAmbassadorName: { not: null } },
      select: { arrivalAmbassadorName: true }, distinct: ["arrivalAmbassadorName"],
    });
    const city=require("../services/ambassadorFund").cityDefault(await prisma.baseCity.findMany(),parcel.receiverCity);
    const assigned=city?.ambassadorsJson?JSON.parse(city.ambassadorsJson):[];
    if(city?.ambassador)assigned.unshift({name:city.ambassador,notes:city.ambassadorNote});
    const names = history.map(p => p.arrivalAmbassadorName.trim()).filter(Boolean);
    const rows = names.length ? await prisma.basePerson.findMany({ where: { role: "سفیر", name: { in: names } },
      select: { id: true, name: true, notes: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }) : [];
    assigned.forEach((a,i)=>{if(!rows.some(r=>r.name===a.name))rows.push({...a,id:-1-i})});
    res.json({ rows });
  } catch (error) { fail(res, error); }
}

async function saveArrivalNotes(req, res) {
  try {
    const id = Number(req.params.id);
    const keys = ["ambassador", "ambassadorNote"];
    const body = req.body || {};
    const values = Object.fromEntries(keys.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !Object.keys(values).length ||
      Object.entries(values).some(([key, value]) => typeof value !== "string" || value.length > (key === "ambassador" ? 191 : 5000))) {
      return res.status(400).json({ error: "نام یا توضیحات نامعتبر است." });
    }
    const data = {};
    if ("ambassador" in values) data.arrivalAmbassadorName = values.ambassador.trim();
    if ("ambassadorNote" in values) data.arrivalAmbassadorNote = values.ambassadorNote.trim();
    for (let attempt = 0; ; attempt += 1) {
      try {
        await prisma.$transaction(async (db) => {
          await db.parcel.update({ where: { id }, data });
          if (data.arrivalAmbassadorName) {
            const name = data.arrivalAmbassadorName;
            const notes = data.arrivalAmbassadorNote || null;
            const existing = await db.basePerson.findFirst({ where: { name, role: "سفیر" }, orderBy: { id: "asc" } });
            if (existing) await db.basePerson.update({ where: { id: existing.id }, data: { notes } });
            else await db.basePerson.create({ data: { name, role: "سفیر", notes } });
          }
        }, { isolationLevel: "Serializable" });
        break;
      } catch (error) {
        if (error.code !== "P2034" || attempt >= 2) throw error;
      }
    }
    res.json(values);
  } catch (error) {
    if (error.code === "P2025") return res.status(404).json({ error: "گیرنده پیدا نشد." });
    return fail(res, error);
  }
}

const RESEND_REASON = {
  INVALID_PHONE: "شماره‌ی موبایل گیرنده معتبر نیست؛ ابتدا شماره را اصلاح کنید.",
  GATE: "پیامک این فاکتور (قدیمی/خارج از تاریخ شروع) ارسال نمی‌شود.",
  SAME_AS_SENDER: "شماره‌ی گیرنده با شماره‌ی فرستنده یا شرکت یکی است.",
  NO_TEMPLATE: "برای مرحله‌ی فعلی متن فعالی در «پنل SMS» نیست.",
  ENV_DISABLED: "ارسال پیامک در سرور خاموش است (SMS_ENABLED).",
  NO_API_KEY: "کلید ایران‌پیامک در سرور تنظیم نشده است.",
  PANEL_DISABLED: "کلید اصلی پیامک در «پنل SMS» خاموش است.",
  NO_PHONE: "شماره‌ی گیرنده خالی است.",
  API_ERROR: "ایران‌پیامک خطا داد.",
};

// ارسال مجدد پیامک «مرحله‌ی فعلی» برای همین گیرنده (وقتی پیامک نرفته یا به دستش نرسیده). شرط «فاکتور قدیمی» اعمال نمی‌شود.
async function resendSms(req, res) {
  try {
    const parcel = await prisma.parcel.findUnique({ where: { id: Number(req.params.id) }, include: { invoice: { select: { partnerCompanyId: true, senderName: true, senderPhone: true } } } });
    if (!parcel) return res.status(404).json({ error: "گیرنده پیدا نشد." });
    const r = await notifyReceiverStage(prisma, parcel, parcel.stage, { manual: true });
    if (r?.sent) {
      await prisma.parcelStatusHistory.create({ data: { parcelId: parcel.id, stage: parcel.stage, note: `ارسال مجدد پیامک مرحله توسط ${req.user?.name || "کاربر"}` } }).catch(() => {});
      return res.json({ sent: true, message: r.message });
    }
    res.json({ sent: false, reason: r?.reason || "UNKNOWN", error: RESEND_REASON[r?.reason] || "پیامک ارسال نشد.", detail: r?.detail || null });
  } catch (err) { fail(res, err); }
}

module.exports = { sendDeliveryOtp, ambassadors, list, detail, setFlags, setInfo, setArrivalExpense, saveArrivalNotes, resendSms, applyFlags, buildWhere, rowOf };
