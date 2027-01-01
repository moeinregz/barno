const { goodsCategories } = require("../services/goodsCategories");
const { returnFields } = require("../utils/returnType");
const { shipmentFilters, receiptRangeFilter } = require("../utils/shipmentFilters");
const pettyCash = require("../services/pettyCash.service");
const proof = require("../services/deliveryProof");
const prisma = require("../config/prisma");
const { generateTrackingCode } = require("../utils/trackingCode");
const { stageLabel, isValidStage, stageCountFor, shouldNotifyStageChange } = require("../utils/stages");
const { isLeftWarehouse, leftWarehouseWhere } = require("../utils/warehouseStatus");
const { upsertReceiverFromShipment } = require("./receiver.controller");
const { buildParcelCreateData } = require("./invoice.controller");
const { stringifyItems, withParsedItems, parseItems } = require("../utils/parcelItems");
const { computeMainPrice, computeParcelTotal } = require("../utils/pricing");
const { normalizeRef } = require("../utils/refs");
const { computeAutoStage, autoStageNote } = require("../utils/autoStage");
const { notifyStageChange, notifyParcelsRegistered } = require("../services/sms.service");
const { havalePatchForExisting } = require("../utils/havale");
const { resolveNearestWarehouse } = require("./warehouse.controller");
const { buildLabel } = require("../utils/label");
const pakshoma = require("../services/pakshoma.service");
const { enrichItemsWithPakshomaCodes } = require("../utils/pakshomaCodes");

const { paymentLabel, usesPayerLabels, showsPakshomaCodes, showsReceiverConfirm } = require("../utils/freightLabels");
const DELIVERY_LABEL = { AT_TERMINAL: "تحویل در باربری", AT_ADDRESS: "تحویل در محل" };

// partnerCompanyId: شرکتِ صاحب فاکتور (برای برچسب نوع کرایه: «شرکت/مشتری» یا «پیش‌کرایه/پس‌کرایه»). اگر پاس داده نشود از parcel.invoice خوانده می‌شود.
function decorateParcel(parcel, partnerCompanyId = parcel.invoice?.partnerCompanyId) {
  const withItems = withParsedItems(parcel);
  const freight = withItems.agreedFreightCost ?? withItems.freightCost ?? 0;
  const insurance = withItems.insuranceCost ?? 0;
  const city = withItems.agreedCityCost ?? withItems.declaredCityCost ?? 0;
  const other = withItems.otherCosts ?? 0;

  return {
    ...withItems,
    stageLabel: stageLabel(withItems.stage, withItems.isReturnLoad),
    stageCount: stageCountFor(withItems.isReturnLoad),
    paymentMethodLabel: paymentLabel(withItems.paymentMethod, partnerCompanyId),
    payerLabels: usesPayerLabels(partnerCompanyId),
    pakshomaCodes: showsPakshomaCodes(partnerCompanyId),
    receiverConfirmShown: showsReceiverConfirm(partnerCompanyId),
    receiverConfirmedIp: undefined,
    ...(showsPakshomaCodes(partnerCompanyId) ? { items: enrichItemsWithPakshomaCodes(withItems.items) } : {}),
    deliveryMethodLabel: DELIVERY_LABEL[withItems.deliveryMethod],
    leftWarehouse: isLeftWarehouse(withItems),
    totalAmount: computeParcelTotal(withItems),
    mainPrice: computeMainPrice(withItems),
  };
}

// Adds one more receiver/parcel to an existing invoice.
async function addParcel(req, res) {
  const invoiceId = Number(req.params.invoiceId);
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId },include:{partnerCompany:{select:{name:true,externalCode:true}}} });
  if (!invoice) return res.status(404).json({ error: "فاکتور پیدا نشد." });

  if(!/^09[0-9]{9}$/.test(req.body.receiverPhone))return res.status(400).json({error:"موبایل ۱۱ رقمی با شروع ۰۹ الزامی است."});
  if (!req.body.receiverName) return res.status(400).json({ error: "نام گیرنده الزامی است." });

  const trackingCode = await generateTrackingCode();
  if ((req.body.isTahvil || req.body.actualDeliveryDate) && !(await proof.policy(prisma,invoice)).allowed.includes("MANUAL"))
    return res.status(409).json({error:"تحویل این شرکت را در CRM یا وضعیت رسیدن به مقصد ثبت کنید."});
  const data = await buildParcelCreateData(req.body, trackingCode, invoice.partnerCompany?.name||invoice.companyName);
  const tariffs=require("../services/tariffs");
  await tariffs.apply(prisma,data,await tariffs.setup(prisma,invoice.partnerCompany||invoice.companyName),req.user.id,{strictMulti:invoice.approvalStatus==="APPROVED"});

  require("../services/manualFields").record({},data);
  let parcel;
  try {
    const accountId = req.body.pettyCashAccountId;
    if (accountId == null) {
      parcel = await prisma.parcel.create({ data: { ...data, invoiceId } });
    } else {
      const expenses = {};
      for (const field of Object.keys(pettyCash.fields)) {
        if (data[field] == null) continue;
        expenses[field] = data[field];
        delete data[field];
      }
      parcel = await prisma.$transaction(async (db) => {
        const created = await db.parcel.create({ data: { ...data, invoiceId } });
        return pettyCash.updateExpenses(db, created.id, expenses, accountId, req.user?.id);
      });
    }
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
  await upsertReceiverFromShipment(parcel);
  if (invoice.approvalStatus === "APPROVED" && !invoice.pendingFoxproEntry) notifyParcelsRegistered(prisma, [parcel]);

  res.status(201).json({ parcel: decorateParcel(parcel, invoice.partnerCompanyId) });
}

async function getParcel(req, res) {
  const id = Number(req.params.id);
  const parcel = await prisma.parcel.findUnique({
    where: { id },
    include: { history: { orderBy: { changedAt: "asc" } }, invoice: true },
  });
  if (!parcel) return res.status(404).json({ error: "مرسوله پیدا نشد." });
  if (req.user.role === "COMPANY" && parcel.invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این مرسوله را ندارید." });
  }
  res.json({ parcel: decorateParcel(parcel) });
}

const DATE_FIELDS = ["promisedDeliveryDate", "dispatchDate", "actualDeliveryDate", "arrivedDate"];
const NUMBER_FIELDS = [
  "waitingCost", "ambassadorCost",
  "goodsQuantity", "goodsValue", "freightCost", "insuranceCost", "otherCosts", "declaredCityCost", "agreedFreightCost", "agreedCityCost",
  "extraFreightCost", "outOfCityExtraFreightCost", "vatCost", "loadingCost", "discount", "damageCost",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost",
  "unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra", "postInsuranceCost", "postFreightCost",
];
const EDITABLE_FIELDS = [
  "waitingCost", "ambassadorCost", "waitingNote", "arrivedDate",
  "receiverName", "receiverPhone", "receiverCity", "receiverAddress",
  "content", "goodsQuantity", "goodsValue", "items",
  "paymentMethod", "deliveryMethod", "destinationHub",
  "promisedDeliveryDate", "promisedDeliveryNote", "actualDeliveryDate", "arrivedAtDestination", "isSend", "isTahvil",
  "havaleNumber", "customerCode", "carrierName", "tehranAgentPhone", "receiptNumber", "dispatchDate", "vehiclePlate", "isReturnLoad",
  "currency", "freightCost", "insuranceCost", "insuranceType", "otherCosts", "declaredCityCost",
  "agreedFreightCost", "agreedCityCost", "bijakNumber", "checkinTime", "checkoutTime",
  "extraFreightCost", "outOfCityExtraFreightCost", "vatCost", "loadingCost", "discount", "damageCost",
  "carrierFreightCost", "carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost",
  "goodsPhotoUrl", "carrierReceiptUrl", "deliveryProofPhotoUrl",
  "hasIssue", "issueDescription", "issuePhotoUrl", "notes",
  "receiverTel", "vehicleType", "outOfCity", "settleByUnloader", "receivedFromReceiver", "carrierSettled", "carrierSettleDate", "carrierSettleBy",
  "unloadSettled", "unloadSettleDate", "unloadSettleBy", "unloadPercent", "unloadCarryToSite", "unloadCarryToTrip", "unloadOutOfCityExtra",
  "postInsuranceCost", "postFreightCost",
];

const INSURANCE_RATE = { NORMAL: 1000, GOLDEN: 1500 };

async function updateParcel(req, res) {
  const id = Number(req.params.id);
  const existing = await prisma.parcel.findUnique({ where: { id },include:{invoice:{select:{partnerCompanyId:true,companyName:true,senderName:true,partnerCompany:{select:{name:true}}}}} });
  if (!existing) return res.status(404).json({ error: "مرسوله پیدا نشد." });

  const body = { ...req.body };
  if(body.receiverPhone!==undefined && body.receiverPhone!==existing.receiverPhone && !/^09[0-9]{9}$/.test(body.receiverPhone))return res.status(400).json({error:"فرمت موبایل گیرنده معتبر نیست."});
  if(body.receiverCity!==undefined&&body.receiverCity!==existing.receiverCity){
    const cities=await prisma.baseCity.findMany({select:{name:true,province:true}});
    if(!cities.some(c=>(c.province&&!c.name.includes(" - ")?c.name+" - "+c.province:c.name)===body.receiverCity))return res.status(400).json({error:"شهر مقصد را از فهرست انتخاب کنید."});
  }
  if(existing.postReceivedAt&&body.paymentMethod&&body.paymentMethod!==existing.paymentMethod)return res.status(409).json({error:"این پس‌کرایه قبلاً وصول شده است."});
  // اگر نوع بیمه عوض شده (یا ارزش کالا تغییر کرده) و insuranceCost صریحاً
  // نیامده، دوباره طبق فرمول ثابت محاسبه‌اش می‌کنیم.
  // مرسوله‌ی فاکس‌پرو: مبلغ بیمه از FactorsPool.Bimeh می‌آید و با ویرایش دستی
  // فرم (که نوع بیمه را می‌فرستد) نباید دوباره با فرمول بازنویسی شود.
  if (!existing.foxproRowId && body.insuranceCost === undefined && body.insuranceType) {
    const rate = INSURANCE_RATE[body.insuranceType];
    const goodsValue = Number(body.goodsValue !== undefined ? body.goodsValue : existing.goodsValue) || 0;
    if (rate && goodsValue) {
      body.insuranceCost = Math.round((goodsValue / 1000000) * rate);
    }
  }

  const data = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] === undefined) continue;
    let value = body[field];
    if (value === "") value = null;
    if (value !== null && DATE_FIELDS.includes(field)) value = new Date(value);
    if (value !== null && NUMBER_FIELDS.includes(field)) value = Number(value);
    if (field === "items") value = stringifyItems(value);
    data[field] = value;
  }
  const changedCity=data.receiverCity!==undefined&&data.receiverCity!==existing.receiverCity;
  if(changedCity || (data.destinationHub!==undefined&&data.destinationHub!==existing.destinationHub) || (data.carrierName!==undefined&&data.carrierName!==existing.carrierName)){
    const match=require("../services/warehouseMatch");
    const company=existing.invoice.partnerCompany?.name||existing.invoice.companyName;
    const next={...existing,...data};
    if(changedCity&&(!next.destinationHub||next.destinationHub===existing.destinationHub)){
      const route=await resolveNearestWarehouse({company,city:next.receiverCity,address:next.receiverAddress,method:next.deliveryMethod});
      const w=route?.warehouse;
      data.destinationHub=w?w.province+" - "+w.city:null;
      data.unloadingWarehouseId=w?.id??null;
      if(!existing.isSend&&next.carrierName===existing.carrierName)data.carrierName=w?match.routeCarrier(await match.resolve(prisma,{...next,...data,carrierName:null},company)||{})||null:null;
    }else{
      const w=await match.resolve(prisma,next,company);
      data.unloadingWarehouseId=w?.id??null;
    }
    if(data.unloadingWarehouseId!==existing.unloadingWarehouseId&&data.unloadPercent===undefined)data.unloadPercent=null;
  }
  if(data.receiptNumber && !existing.receiptNumber)data.receiptUserId=req.user.id;
  const quoted=data.carrierName && (data.carrierName!==existing.carrierName || existing.carrierFreightCost==null) && data.carrierFreightCost==null
    ? await require("../services/tariffs").carrier(prisma,{...existing,...data}):null;
  if(req.requirePettyCash&&data.carrierName!==undefined&&data.carrierName!==existing.carrierName&&existing.warehouseExitMode!=="DIRECT"&&quoted==null)data.carrierFreightCost=null;
  Object.assign(data, returnFields(body));
  // همان باگ «صفر/مقدار واقعی با پیش‌کرایه پاک می‌شد» که در
  // normalizeParcelFields (invoice.controller.js) رفع شد، اینجا هم بود:
  // هر ویرایش روی یک مرسوله‌ی پیش‌کرایه (even ویرایشی که ربطی به هزینه‌ها
  // نداشت، مثلاً فقط تغییر مرحله) باعث می‌شد کرایه شهری/توافقی از قبل
  // ثبت‌شده (مثلاً از FoxPro sync) پاک شود. حالا فقط وقتی خودِ درخواست
  // صریحاً مقداری برای این دو فیلد نفرستاده، پیش‌فرض null گذاشته می‌شود.
  if (data.paymentMethod === "PREPAID") {
    if (body.declaredCityCost === undefined) data.declaredCityCost = null;
    if (body.agreedCityCost === undefined) data.agreedCityCost = null;
  }

  // شماره حواله دستی عوض شده؟ اگر شرکت «حواله = کد رهگیری» دارد، کد رهگیری هم همراهش عوض می‌شود.
  if (data.havaleNumber !== undefined) {
    const inv = await prisma.invoice.findUnique({ where: { id: existing.invoiceId }, select: { invoiceNumber: true, partnerCompany: true } });
    const patch = await havalePatchForExisting(inv?.partnerCompany, existing, { havaleNumber: data.havaleNumber, invoiceNumber: inv?.invoiceNumber });
    if (patch.havaleNumber !== undefined) data.havaleNumber = patch.havaleNumber;
    if (patch.trackingCode) data.trackingCode = patch.trackingCode;
  }

  // مرحله به‌صورت پیش‌فرض خودکار است: هر بار مرسوله ویرایش می‌شود، از روی
  // مجموعه‌ی مقادیر فعلی (قبلی + همین ویرایش) دوباره محاسبه می‌شود.
  // اگر ادمین مرحله را دستی گذاشته باشد (stageManual)، ویرایش‌های معمولی
  // آن را تغییر نمی‌دهند؛ فقط وقتی تیک «رسیدن به مقصد» یا «تحویل» عوض شود،
  // یعنی ادمین عمداً وضعیت را عوض کرده، دوباره به حالت خودکار برمی‌گردد.
  require("../services/manualFields").record(existing,data);
  const merged = { ...existing, ...data };
  if(existing.returnWarehouseAt&&(!merged.isReturnLoad||!merged.arrivedAtDestination))return res.status(409).json({error:"ورود برگشتی به انبار قبلاً ثبت شده است."});
  if(merged.isReturnLoad&&!existing.returnWarehouseAt&&!existing.isTahvil&&(merged.isTahvil||merged.actualDeliveryDate))return res.status(409).json({error:"ابتدا ورود بار برگشتی به انبار ثبت شود."});
  let autoStage = existing.stage;
  if (existing.stageManual) {
    const explicitChange =
      Boolean(merged.arrivedAtDestination) !== Boolean(existing.arrivedAtDestination) ||
      Boolean(merged.isTahvil || merged.actualDeliveryDate) !== Boolean(existing.isTahvil || existing.actualDeliveryDate) ||
      Boolean(merged.isReturnLoad) !== Boolean(existing.isReturnLoad);
    if (explicitChange) {
      autoStage = computeAutoStage(merged);
      data.stageManual = false;
    }
  } else {
    autoStage = computeAutoStage(merged);
  }
  if(!existing.isTahvil && (data.isTahvil || (data.actualDeliveryDate && !existing.actualDeliveryDate)) &&
     !(await proof.policy(prisma,existing.invoice)).allowed.includes("MANUAL")) {
    return res.status(409).json({error:"تحویل این شرکت را در CRM یا وضعیت رسیدن به مقصد ثبت کنید."});
  }
  if (autoStage !== existing.stage) {
    data.stage = autoStage;
    data.history = { create: { stage: autoStage, note: autoStageNote(autoStage, merged.isReturnLoad) } };
  }

  const include = { invoice: { select: { partnerCompanyId: true } } };
  let parcel;
  try {
    const paidEdit=Object.keys(pettyCash.fields).some(field=>data[field]!==undefined);
    if(quoted!=null)data.carrierFreightCost=quoted;
    parcel = paidEdit
      ? await prisma.$transaction((db) => pettyCash.updateExpenses(db, id, data, body.pettyCashAccountId, req.user?.id, include, { required: req.requirePettyCash, quoted:quoted!=null }))
      : await prisma.parcel.update({ where: { id }, data, include });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
  await upsertReceiverFromShipment(parcel);

  // پلاک یا تاریخ ارسال عوض شده (یا هنوز ارسال موفقی نداشته)؟ در پس‌زمینه به پاکشوما می‌فرستیم؛
  // نتیجه روی خود مرسوله (pakshomaSentAt / pakshomaError) ذخیره می‌شود و ذخیره‌ی مرسوله را کند/خراب نمی‌کند.
  if (data.vehiclePlate !== undefined || data.dispatchDate !== undefined || parcel.vehiclePlate) {
    pakshoma.syncParcelVehicle(prisma, parcel).catch((err) => console.error("🚚 پاکشوما:", err.message));
  }

  // هر بار مرحله واقعاً عوض شده باشد (نه فقط ذخیره‌ی دوباره‌ی همون مرحله)،
  // طبق پنل SMS برای همون مرحله + همون شرکت (یا پیش‌فرض کلی) پیامک می‌رود.
  if (shouldNotifyStageChange(existing, parcel)) {
    notifyStageChange(prisma, parcel, autoStage).catch((err) => console.error("📱 پیامک مرحله:", err.message));
  }

  res.json({ parcel: decorateParcel(parcel) });
}

// ---- اطلاعات انبار (کشوی صفحه‌ی «رسید خروج از انبار») ----
// بیجک، ساعت ورود/خروج، نوع ماشین و پلاک مشترک کل فاکتورند (با تیک «اعمال روی کل فاکتور»)؛
// باربری، شماره رسید باربری و بدهی‌های باربری مخصوص همین گیرنده‌اند. بدهی‌ها فقط توسط ادمین ثبت می‌شوند.
// قانون: اگر بیجک وارد شده باشد، ساعت ورود و ساعت خروج اجباری است.
const WAREHOUSE_VEHICLES = ["NISSAN", "KHAVAR", "TAK", "TEN_WHEEL", "TRAILER"];
const WAREHOUSE_SHARED = ["bijakNumber", "checkinTime", "checkoutTime", "vehicleType", "vehiclePlate"];
const WAREHOUSE_OWN = ["carrierName", "receiptNumber", "notes", "promisedDeliveryNote"];
const WAREHOUSE_BOOL = ["settleByUnloader"]; // تیکی‌ها
const WAREHOUSE_COSTS = ["carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost"];
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
async function updateWarehouseInfo(req, res) {
  const id = Number(req.params.id);
  const existing = await prisma.parcel.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "مرسوله پیدا نشد." });

  const clean = (v) => { const t = String(v ?? "").trim(); return t === "" ? null : t; };
  const b = req.body || {};
  const shared = {};
  for (const k of WAREHOUSE_SHARED) if (b[k] !== undefined) shared[k] = clean(b[k]);
  const own = {};
  for (const k of WAREHOUSE_OWN) if (b[k] !== undefined) own[k] = k === "promisedDeliveryNote" ? String(b[k] ?? "").trim() : clean(b[k]);
  for (const k of WAREHOUSE_BOOL) if (b[k] !== undefined) own[k] = Boolean(b[k]);
  if (req.user?.role === "ADMIN") {
    for (const k of WAREHOUSE_COSTS) {
      if (b[k] === undefined) continue;
      if (b[k] === null || String(b[k]).trim() === "") { own[k] = null; continue; }
      const n = Number(String(b[k]).replace(/,/g, ""));
      if (!Number.isFinite(n)) return res.status(400).json({ error: "مبلغ هزینه‌ها باید عدد باشد." });
      own[k] = n;
    }
  }

  const final = { ...existing, ...shared };
  // بیجک/ساعت‌ها دیگر از صفحه‌ی انبار ویرایش نمی‌شوند؛ شرط فقط وقتی بررسی می‌شود که همین درخواست آن‌ها را بفرستد.
  const touchesBijak = b.bijakNumber !== undefined || b.checkinTime !== undefined || b.checkoutTime !== undefined;
  if (touchesBijak && final.bijakNumber && (!final.checkinTime || !final.checkoutTime)) {
    return res.status(400).json({ error: "وقتی شماره بیجک وارد شده، ساعت ورود و ساعت خروج اجباری است." });
  }
  for (const k of ["checkinTime", "checkoutTime"]) {
    if (final[k] && !TIME_RE.test(String(final[k]))) return res.status(400).json({ error: "ساعت را به شکل 14:30 وارد کنید." });
  }
  if (shared.vehicleType && !WAREHOUSE_VEHICLES.includes(shared.vehicleType)) return res.status(400).json({ error: "نوع ماشین نامعتبر است." });

  const targets = b.applyToInvoice && Object.keys(shared).length
    ? (await prisma.parcel.findMany({ where: { invoiceId: existing.invoiceId }, select: { id: true } })).map((x) => x.id)
    : [id];
  if (!targets.includes(id)) targets.push(id);

  let mine = null;
  for (const tid of targets) {
    const body = tid === id ? { ...shared, ...own } : { ...shared };
    if (!Object.keys(body).length) continue;
    // همان مسیر ویرایش مرسوله (محاسبه‌ی مرحله، ارسال پلاک به پاکشوما و ...)
    let status = 200; let payload = null;
    const fakeRes = { status(c) { status = c; return fakeRes; }, json(v) { payload = v; return fakeRes; } };
    await updateParcel({ params: { id: String(tid) }, body: { ...body, pettyCashAccountId: b.pettyCashAccountId }, user: req.user, requirePettyCash: true }, fakeRes);
    if (status >= 400) return res.status(status).json(payload || { error: "ذخیره نشد." });
    if (tid === id) mine = payload;
  }
  res.json({ updated: targets.length, parcel: mine?.parcel || null });
}

async function deleteParcel(req, res) {
  const id = Number(req.params.id);
  const count = await prisma.parcel.count({ where: { invoiceId: (await prisma.parcel.findUnique({ where: { id } }))?.invoiceId } });
  if (count <= 1) {
    return res.status(400).json({ error: "حداقل یک مرسوله باید در فاکتور باقی بماند." });
  }
  await prisma.parcel.delete({ where: { id } });
  res.json({ ok: true });
}

// تغییر دستی مرحله توسط ادمین (وقتی سیستم خودکار مرحله را عوض نکرده).
// body: { stage: 1..4 (برای بار برگشتی 1..5), note?, sendSms? }  یا  { auto: true } برای بازگشت به
// محاسبه‌ی خودکار. مرحله‌ی دستی "چسبنده" است (stageManual) تا ویرایش بعدی یا
// sync فاکسپرو آن را برنگرداند.
async function updateParcelStatus(req, res) {
  const id = Number(req.params.id);
  const { stage, note, auto, sendSms } = req.body;

  const existing = await prisma.parcel.findUnique({
    where: { id },
    include: { invoice: { select: { senderName: true, companyName: true, partnerCompanyId: true, partnerCompany: { select: { name: true } } } } },
  });
  if (!existing) return res.status(404).json({ error: "مرسوله پیدا نشد." });

  let stageNum;
  let data;

  if (auto === true) {
    stageNum = computeAutoStage(existing);
    data = {
      stage: stageNum,
      stageManual: false,
      history: { create: { stage: stageNum, note: note || "بازگشت به محاسبه‌ی خودکار مرحله" } },
    };
  } else {
    stageNum = Number(stage);
    if (!isValidStage(stageNum, existing.isReturnLoad)) {
      return res.status(400).json({ error: `مرحله باید عددی بین ۱ تا ${stageCountFor(existing.isReturnLoad)} باشد.` });
    }
    data = {
      stage: stageNum,
      stageManual: true,
      history: { create: { stage: stageNum, note: note || "تغییر دستی مرحله توسط ادمین" } },
    };
    // فلگ‌ها و تاریخ‌های وابسته را هم هم‌خوان می‌کنیم تا با مرحله‌ی انتخاب‌شده
    // تناقض نداشته باشند (مثلاً مرحله ۳ یعنی ارسال‌شده + رسیده، ولی تحویل‌نشده).
    // بار برگشتی ۵ مرحله دارد: ۳ = ارسال، ۴ = رسید به مقصد، ۵ = تحویل (عادی: ۲، ۳، ۴).
    const sentAt = existing.isReturnLoad ? 3 : 2;
    const arrivedAt = sentAt + 1;
    const doneAt = sentAt + 2;
    if(existing.isReturnLoad){
      if(existing.returnWarehouseAt&&stageNum<4)return res.status(409).json({error:"ورود به انبار قبلاً ثبت شده است."});
      data.receivedFromReceiver=stageNum>=2;
    }
    data.isSend = stageNum >= sentAt;
    data.arrivedAtDestination = stageNum >= arrivedAt;
    data.isTahvil = stageNum >= doneAt;
    if (stageNum === doneAt) {
      if (!existing.actualDeliveryDate) data.actualDeliveryDate = new Date();
    } else {
      data.actualDeliveryDate = null;
    }
    if (stageNum < sentAt) data.dispatchDate = null;
  }

  if(existing.isReturnLoad&&stageNum===5&&!existing.returnWarehouseAt&&!existing.isTahvil)return res.status(409).json({error:"ابتدا ورود برگشتی به انبار ثبت شود."});
  if (stageNum === stageCountFor(existing.isReturnLoad) && !existing.isTahvil && !(await proof.policy(prisma,existing.invoice)).allowed.includes("MANUAL")) {
    return res.status(400).json({ error: "تحویل این شرکت را در CRM یا وضعیت رسیدن به مقصد ثبت کنید." });
  }

  const parcel = await prisma.parcel.update({
    where: { id },
    data,
    include: { invoice: { select: { partnerCompanyId: true } } },
  });

  // فقط وقتی مرحله واقعاً عوض شده و ادمین پیامک را خاموش نکرده، طبق پنل SMS
  // برای همون مرحله + همون شرکت پیامک می‌رود.
  if (stageNum !== existing.stage && sendSms !== false) {
    // تغییر دستی توسط ادمین عمدی است (و تیک «ارسال پیامک» دارد)، پس شرط «فاکتور قدیمی
    // فاکس‌پرو» برایش اعمال نمی‌شود؛ فقط کلید اصلی پنل SMS و قالب مرحله حکم می‌کند.
    notifyStageChange(prisma, parcel, stageNum, { manual: true }).catch((err) => console.error("📱 پیامک مرحله:", err.message));
  }

  res.json({ parcel: decorateParcel(parcel) });
}

// Powers "مشاهده رسید" per receiver - a standalone printable receipt for
// just this one parcel (used by the receipt print page).
async function getParcelReceipt(req, res) {
  const id = Number(req.params.id);
  const parcel = await prisma.parcel.findUnique({
    where: { id },
    include: { invoice: true },
  });
  if (!parcel) return res.status(404).json({ error: "مرسوله پیدا نشد." });
  if (req.user.role === "COMPANY" && parcel.invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این رسید را ندارید." });
  }

  // شرکت طرف قرارداد فقط یک‌بار اجازه‌ی مشاهده/چاپ رسید را دارد.
  if (req.user.role === "COMPANY") {
    if (parcel.receiptViewedByCompanyAt) {
      return res.status(403).json({
        error: "شما قبلاً یک‌بار این رسید را مشاهده و چاپ کرده‌اید. برای دریافت مجدد با ادمین تماس بگیرید.",
      });
    }
    await prisma.parcel.update({ where: { id }, data: { receiptViewedByCompanyAt: new Date() } });
  }

  const categories = await goodsCategories(prisma);
  res.json({ parcel: {...decorateParcel(parcel),goodsCategories:categories(parcel)} });
}

async function listCarrierNames(req, res) {
  const rows = await prisma.parcel.findMany({
    where: { carrierName: { not: null } },
    select: { carrierName: true },
    distinct: ["carrierName"],
    orderBy: { carrierName: "asc" },
  });
  res.json({ carriers: rows.map((r) => r.carrierName) });
}

// Flat cross-invoice parcel list, used by the warehouse-exit receipt page
// (which needs to sort/filter parcels regardless of which invoice they
// belong to) and any future per-parcel reporting.
const warehouseExitRecorded = {
  OR: [
    { warehouseExitAt: { not: null } },
    { warehouseExitDriver: { not: "" } },
    { warehouseExitMode: { not: "" } },
  ],
};

async function listParcels(req, res, exitFilter = req.query.warehouseExit) {
  const { search, city, carrierName, leftWarehouse, sort, noHub, returnLoad, havale, paymentMethod, deliveryMethod } = req.query;
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 20, 200);
  const where = { AND: [] };

  if (req.user.role === "COMPANY") {
    where.AND.push({ invoice: { partnerCompanyId: req.user.partnerCompanyId } });
  }

  if (req.user.role !== "COMPANY" && exitFilter === "pending") {
    const normal={isReturnLoad:false,stage:1,isSend:false,dispatchDate:null,arrivedAtDestination:false,warehouseExitAt:null,
      AND:[{OR:[{warehouseExitDriver:null},{warehouseExitDriver:""}]},{OR:[{warehouseExitMode:null},{warehouseExitMode:""}]}]};
    const back={isReturnLoad:true,stage:4,arrivedAtDestination:true,returnSentAt:null};
    const choices={normal:[normal],incoming:[{...back,returnWarehouseAt:null}],stored:[{...back,returnWarehouseAt:{not:null}}]};
    where.AND.push({invoice:{approvalStatus:"APPROVED",pendingFoxproEntry:false},isTahvil:false,OR:Object.hasOwn(choices,req.query.leg)?choices[req.query.leg]:[normal,back]});
  } else if(req.user.role!=="COMPANY"&&exitFilter==="registered"&&req.query.leg==="returns"){
    where.AND.push({isReturnLoad:true,returnWarehouseAt:{not:null},invoice:{approvalStatus:"APPROVED",pendingFoxproEntry:false}});
    if(search)where.AND.push({OR:["returnDriver","returnSenderDriver","receiverName","trackingCode"].map(field=>({[field]:{contains:search}}))});
    const [items,total]=await Promise.all([
      prisma.parcel.findMany({where,select:{id:true,receiverName:true,trackingCode:true,returnDriver:true,returnMode:true,returnWarehouseAt:true,returnSenderDriver:true,returnSenderMode:true,returnSentAt:true,isTahvil:true,pickupSender:true,invoice:{select:{senderName:true}}},
        orderBy:[{returnWarehouseAt:"desc"},{id:"desc"}],skip:(page-1)*pageSize,take:pageSize}),
      prisma.parcel.count({where})
    ]);
    return res.json({items,total,page,pageSize,totalPages:Math.ceil(total/pageSize)});
  } else if (req.user.role !== "COMPANY" && exitFilter === "registered") {
    if(req.query.driver)where.AND.push({warehouseExitDriver:String(req.query.driver)});
    if(["DIRECT","CARRIER"].includes(req.query.mode))where.AND.push({warehouseExitMode:req.query.mode});
    where.AND.push(warehouseExitRecorded, {exitReportHidden:false});
  }
  if (search) {
    where.AND.push({
      OR: [
        ...(req.user.role !== "COMPANY" && exitFilter === "registered" ? [{ warehouseExitDriver: { contains: search } }] : []),
        { trackingCode: { contains: search } },
        { receiverName: { contains: search } },
        { receiverPhone: { contains: search } },
        { receiverCity: { contains: search } },
        { bijakNumber: { contains: search } },
        // شماره حواله / شماره رسید (ارقام فارسی هم قبول می‌شود)
        { havaleNumber: { contains: normalizeRef(search) || search } },
        { receiptNumber: { contains: normalizeRef(search) || search } },
        { invoice: { invoiceNumber: { contains: search } } },
      ],
    });
  }
  // فیلترهای جدا: شماره حواله، نوع کرایه، نحوه‌ی تحویل
  if (havale) where.AND.push({ havaleNumber: { contains: normalizeRef(havale) || String(havale) } });
  if (paymentMethod === "PREPAID" || paymentMethod === "POSTPAID") where.AND.push({ paymentMethod });
  if (deliveryMethod === "AT_TERMINAL" || deliveryMethod === "AT_ADDRESS") where.AND.push({ deliveryMethod });
  if (carrierName) where.AND.push({ carrierName: { contains: carrierName } });
  if (city) {
    where.AND.push({
      OR: [
        { receiverCity: { contains: city } },
        { destinationHub: { contains: city } },
      ],
    });
  }
  if (leftWarehouse === "true" || leftWarehouse === "false") {
    where.AND.push(leftWarehouseWhere(leftWarehouse));
  }
  // فقط بارهای برگشتی (returnLoad=true) یا فقط غیربرگشتی‌ها (returnLoad=false)
  if (returnLoad === "true") where.AND.push({ isReturnLoad: true });
  else if (returnLoad === "false") where.AND.push({ isReturnLoad: false });
  // فقط مرسوله‌هایی که هنوز «انبار تخلیه بار» برایشان انتخاب نشده
  if (noHub === "true") {
    where.AND.push({ OR: [{ destinationHub: null }, { destinationHub: "" }] });
  }

  // مرتب‌سازی سمت سرور (چون لیست صفحه‌بندی دارد). تاریخ ارسال به‌صورت نزولی:
  // اول جدیدترین‌ها، و مرسوله‌های بدون تاریخ ارسال آخر لیست.
  // هم‌روزها: به ترتیب عدد شماره‌ی فاکتور؛ و گیرنده‌های یک فاکتور به ترتیب ثبت.
  let orderBy = [{ createdAt: "desc" }, { invoice: { invoiceSeq: "desc" } }, { id: "asc" }];
  if (sort === "dispatchDate") orderBy = [{ dispatchDate: "desc" }, { id: "desc" }];
  else if (sort === "warehouseExitAt" && exitFilter === "registered") orderBy = [{ warehouseExitAt: "desc" }, { id: "desc" }];
  else if (sort === "senderName") orderBy = [{ invoice: { senderName: "asc" } }, { id: "desc" }];

  where.AND.push(...shipmentFilters({ ...req.query, search: "", city: "", havale: "" }), ...await receiptRangeFilter(prisma, req.query));
  const finalWhere = where.AND.length ? where : {};
  if (exitFilter === "registered" && req.user.role !== "COMPANY" && req.query.grouped === "1") {
    const isDated = { warehouseExitAt: { not: null } };
    const [dated, undated] = await Promise.all([
      prisma.parcel.groupBy({
        by: ["warehouseExitBatch", "warehouseExitAt", "warehouseExitDriver", "warehouseExitMode"],
        where: { AND: [finalWhere, isDated] },
        orderBy: [{ warehouseExitAt: "desc" }, { warehouseExitBatch: "desc" }, { warehouseExitDriver: "asc" }, { warehouseExitMode: "asc" }],
      }),
      prisma.parcel.findMany({ where: { AND: [finalWhere, { warehouseExitAt: null }] }, select: { id: true }, orderBy: { id: "desc" } }),
    ]);
    const groups = [...dated, ...undated];
    const [metrics,drivers]=await Promise.all([
      prisma.parcel.findMany({where:finalWhere,select:{carrierName:true,goodsQuantity:true,receiverCity:true,arrivedAtDestination:true,isTahvil:true,warehouseExitMode:true}}),
      prisma.parcel.findMany({where:{exitReportHidden:false,warehouseExitDriver:{not:null}},distinct:["warehouseExitDriver"],select:{warehouseExitDriver:true},orderBy:{warehouseExitDriver:"asc"}})
    ]);
    const carriers=new Map();
    for(const p of metrics){
      if(!p.carrierName||p.warehouseExitMode==="DIRECT")continue;
      const row=carriers.get(p.carrierName)||{name:p.carrierName,count:0,arrived:0};
      row.count++;if(p.arrivedAtDestination||p.isTahvil)row.arrived++;
      carriers.set(p.carrierName,row);
    }
    const stats={drivers:drivers.map(d=>d.warehouseExitDriver).filter(Boolean),cities:new Set(metrics.map(m=>m.receiverCity).filter(Boolean)).size,
      qty:metrics.reduce((sum,m)=>sum+(m.goodsQuantity??1),0),direct:dated.filter(g=>g.warehouseExitMode==="DIRECT").length+
      (undated.length?await prisma.parcel.count({where:{AND:[finalWhere,{warehouseExitAt:null,warehouseExitMode:"DIRECT"}]}}):0),carriers:[...carriers.values()]};
    const visible = groups.slice((page - 1) * pageSize, page * pageSize);
    const groupFilter = ({ id, warehouseExitBatch, warehouseExitAt, warehouseExitDriver, warehouseExitMode }) =>
      id ? { id } : warehouseExitBatch ? { warehouseExitBatch } : { warehouseExitBatch: null, warehouseExitAt, warehouseExitDriver, warehouseExitMode };
    const rows = visible.length ? await prisma.parcel.findMany({
      where: { exitReportHidden:false, OR: visible.map(groupFilter) }, orderBy: { id: "asc" },
      include: { invoice: { select: { invoiceNumber: true, senderName: true } } },
    }) : [];
    const keyOf = (item) => item.warehouseExitBatch || (item.warehouseExitAt
      ? JSON.stringify([item.warehouseExitAt, item.warehouseExitDriver, item.warehouseExitMode]) : String(item.id));
    const byGroup = new Map(visible.map((group) => [keyOf(group), []]));
    for (const row of rows) byGroup.get(keyOf(row))?.push(row);
    const receipts = [...byGroup].filter(([, items]) => items.length).map(([id, items]) => {
      const first = items[0];
      return {
        id, driver: first.warehouseExitDriver, mode: first.warehouseExitMode, date: first.warehouseExitAt,
        items: items.map((item) => ({
          id: item.id, invoiceNumber: item.invoice?.invoiceNumber, sender: item.pickupSender || item.invoice?.senderName,
          receiver: item.receiverName, city: item.receiverCity, tracking: item.trackingCode, carrier: item.carrierName,
          content: parseItems(item.items)?.map((entry) => entry.title).filter(Boolean).join("، ") || item.content,
        })),
      };
    });
    return res.json({ stats, receipts, total: groups.length, page, pageSize, totalPages: Math.ceil(groups.length / pageSize) });
  }
  const [parcels, total] = await Promise.all([
    prisma.parcel.findMany({
      where: finalWhere,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { invoice: { select: { id: true, invoiceNumber: true, companyName: true, senderName: true, partnerCompanyId: true, registeredAt: true } } },
    }),
    prisma.parcel.count({ where: finalWhere }),
  ]);

  const { canPrintPending } = require("../services/exitReports");
  const categories = await goodsCategories(prisma);
  res.json({
    items: parcels.map((p) => req.user.role === "WAREHOUSE" ? {
      goodsCategories:categories(p),
      isReturnLoad:p.isReturnLoad,returnWarehouseAt:p.returnWarehouseAt,returnDriver:p.returnDriver,carrierReceiptUrl:p.carrierReceiptUrl,
      canPrintExit: canPrintPending(p),
      id: p.id, receiverName: p.receiverName, receiverCity: p.receiverCity, receiverAddress: p.receiverAddress,
      trackingCode: p.trackingCode, carrierName: p.carrierName, destinationHub: p.destinationHub,
      warehouseExitAt: p.warehouseExitAt, warehouseExitDriver: p.warehouseExitDriver, warehouseExitMode: p.warehouseExitMode,
      createdAt: p.createdAt, content: p.content,
      items: (parseItems(p.items) || []).map(({title, quantity}) => ({ title, quantity })),
      invoice: { senderName: p.pickupSender || p.invoice.senderName, registeredAt: p.invoice.registeredAt },
    } : {...decorateParcel(p), goodsCategories:categories(p),
      ...(exitFilter === "pending" ? {canPrintExit:canPrintPending(p)} : {})}),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

// «اطلاعات حمل» / برچسب بیجک یک مرسوله (JSON) - همان فیلدهای چاپ بیجک.
async function getParcelLabel(req, res) {
  const parcel = await prisma.parcel.findUnique({ where: { id: Number(req.params.id) }, include: { invoice: true } });
  if (!parcel) return res.status(404).json({ error: "مرسوله پیدا نشد." });
  if (req.user.role === "COMPANY" && parcel.invoice.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "این مرسوله مربوط به شرکت شما نیست." });
  }
  // چاپ برچسب هر گیرنده برای غیرادمین فقط یک‌بار؛ ادمین هر چند بار.
  const { claimLabels } = require("./labels.controller");
  const { blocked } = await claimLabels([parcel.id], req.user);
  if (blocked.length) return res.status(403).json({ error: "برچسب این گیرنده قبلاً چاپ شده و فقط ادمین می‌تواند دوباره چاپ کند." });
  res.json({ label: buildLabel(parcel, parcel.invoice) });
}

// پر کردن خودکار «انبار تخلیه بار» برای مرسوله‌هایی که هنوز خالی است (جدیدترین‌ها
// اول). هر بار حداکثر limit مرسوله (پیش‌فرض ۱۰۰) تا سهمیه‌ی map.ir یک‌جا مصرف نشود.
async function autoFillWarehouses(req, res) {
  const limit = Math.min(Number(req.body?.limit) || 100, 300);
  const emptyHub = [{ destinationHub: null }, { destinationHub: "" }];
  const hasPlace = [{ receiverCity: { not: null } }, { receiverAddress: { not: null } }];
  const where = { AND: [{ OR: emptyHub }, { OR: hasPlace }, { invoice: { approvalStatus: "APPROVED" } }] };

  const parcels = await prisma.parcel.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, receiverAddress: true, receiverCity: true, deliveryMethod:true, invoice:{select:{companyName:true,partnerCompany:{select:{name:true}}}} },
  });

  let filled = 0;
  let failed = 0;
  for (const p of parcels) {
    try {
      const result = await resolveNearestWarehouse({ address: p.receiverAddress, city: p.receiverCity,method:p.deliveryMethod,company:p.invoice.partnerCompany?.name||p.invoice.companyName });
      if (result.warehouse) {
        await prisma.parcel.update({ where: { id: p.id }, data: { unloadingWarehouseId:result.warehouse.id,destinationHub: `${result.warehouse.province} - ${result.warehouse.city}` } });
        filled += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  const remaining = await prisma.parcel.count({ where });
  res.json({ checked: parcels.length, filled, failed, remaining });
}

// ارسال (یا ارسال مجدد) دستی پلاک این مرسوله به پاکشوما - فقط ادمین.
//   POST /api/parcels/:id/pakshoma-send
async function sendParcelToPakshoma(req, res) {
  const id = Number(req.params.id);
  const parcel = await prisma.parcel.findUnique({ where: { id }, include: { invoice: { select: { partnerCompanyId: true } } } });
  if (!parcel) return res.status(404).json({ error: "مرسوله پیدا نشد." });
  if (!pakshoma.isConfigured()) return res.status(400).json({ error: "ارسال به پاکشوما فعال نیست؛ متغیرهای PAKSHOMA_* در .env تنظیم نشده‌اند." });
  if (!pakshoma.isPakshomaPartner(parcel.invoice?.partnerCompanyId)) return res.status(400).json({ error: "این مرسوله مربوط به شرکتی نیست که ارسال پلاک برایش فعال است (PAKSHOMA_PARTNER_IDS)." });
  if (!parcel.vehiclePlate || !parcel.dispatchDate) return res.status(400).json({ error: "برای ارسال، هم «پلاک ماشین» و هم «تاریخ ارسال» باید پر باشد." });

  const result = await pakshoma.syncParcelVehicle(prisma, parcel, { force: true });
  const fresh = await prisma.parcel.findUnique({ where: { id }, include: { invoice: true } });
  const status = result.status === "failed" ? 502 : 200;
  res.status(status).json({ result, parcel: decorateParcel(fresh), ...(result.error ? { error: result.error } : {}) });
}

module.exports = {
  sendParcelToPakshoma,
  autoFillWarehouses,
  getParcelLabel,
  addParcel, getParcel, updateParcel, updateWarehouseInfo, deleteParcel, updateParcelStatus,
  getParcelReceipt, listCarrierNames, listParcels, decorateParcel,
};
