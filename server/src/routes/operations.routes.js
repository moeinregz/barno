const { goodsCategories } = require("../services/goodsCategories");
const { registerDriver, syncDirectFreight } = require("../services/directFreight");
const { usesPayerLabels } = require("../utils/freightLabels");
const { buildLabel } = require("../utils/label");
const { claimLabels } = require("../controllers/labels.controller");
const { emitTopics } = require("../realtime");
const { randomUUID } = require("node:crypto");
const router = require("express").Router();
const prisma = require("../config/prisma");
const { verifyToken, requireRole } = require("../middleware/auth");
const { parseItems } = require("../utils/parcelItems");
const { computeAutoStage } = require("../utils/autoStage");
const { stageLabel } = require("../utils/stages");
const { post } = require("../services/pettyCash.service");

const staff = requireRole("ADMIN", "EMPLOYEE");
const admin = requireRole("ADMIN");
const warehouse = requireRole("ADMIN", "EMPLOYEE", "WAREHOUSE");
const readyInvoice = { approvalStatus: "APPROVED", pendingFoxproEntry: false };
const run = (handler) => async (req, res) => {
  try { await handler(req, res); }
  catch (err) {
    if (!err.status) console.error("operations:", err);
    res.status(err.status || 500).json({ error: err.status ? err.message : "عملیات انجام نشد." });
  }
};
const problem = (message) => Object.assign(new Error(message), { status: 400 });

router.use(verifyToken);
router.get("/issues", staff, run(async (req, res) => {
  const page = Math.max(1, Math.trunc(Number(req.query.page) || 1));
  const q = String(req.query.q || "").trim();
  const where = {
    AND: [
      { OR: [
        { crmResponse: "NO_ANSWER_2" },
        { issueResolved: false, OR: [{ hasIssue: true }, { issues: { some: {} } }, { damageAmount: { gt: 0 } }, { damageCost: { gt: 0 } }] },
      ] },
      ...(q ? [{ OR: [
        { receiverName: { contains: q } }, { receiverPhone: { contains: q } },
        { trackingCode: { contains: q } }, { invoice: { invoiceNumber: { contains: q } } },
      ] }] : []),
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.parcel.findMany({
      where, skip: (page - 1) * 30, take: 30, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      include: { invoice: { select: { invoiceNumber: true, senderName: true, registeredAt: true } }, issues: { orderBy: { issueDate: "desc" } }, calls: { orderBy: { callDate: "desc" } } },
    }),
    prisma.parcel.count({ where }),
  ]);
  res.json({ rows: rows.map((row) => ({
    ...row, items: parseItems(row.items) || [], stageLabel: stageLabel(row.stage, row.isReturnLoad),
    causes: parseItems(row.issueCauses) || [], blames: parseItems(row.issueBlames) || [],
  })), total });
}));

router.put(["/parcels/:id/warehouse-issue","/parcels/:id/arrival-issue"], staff, run(async (req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<1)throw problem("گیرنده معتبر نیست.");
  const field=req.path.endsWith("/arrival-issue")?"arrivalIssue":"warehouseIssue";
  const resolved=req.body?.resolved===true;
  const p=await prisma.parcel.findFirst({where:{id,invoice:readyInvoice}});
  if(!p)throw problem("گیرنده پیدا نشد.");
  if(resolved&&!p.notes?.trim())throw problem("ابتدا توضیحات رسید را بنویسید و ذخیره کنید.");
  const changed=await prisma.parcel.updateMany({where:{id,updatedAt:p.updatedAt},data:{[field]:!resolved}});
  if(!changed.count)throw problem("اطلاعات تغییر کرده است. صفحه را تازه کنید.");
  emitTopics(["parcels"]);
  res.json({[field]:!resolved});
}));

router.put("/parcels/:id/response", staff, run(async (req, res) => {
  const status = req.body?.status || null;
  if (status !== null && !["NO_ANSWER", "NO_ANSWER_2"].includes(status)) throw problem("وضعیت تماس نامعتبر است.");
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw problem("گیرنده معتبر نیست.");
  const found = await prisma.parcel.updateMany({ where: { id }, data: { crmResponse: status } });
  if (!found.count) return res.status(404).json({ error: "گیرنده پیدا نشد." });
  res.json({ status });
}));

router.get("/warehouse-carriers", warehouse, run(async (req, res) => {
  const { officialCarrier } = require("../services/partyDirectory.service");
  const rows = await prisma.baseCarrier.findMany({ where: officialCarrier, select: { name: true }, orderBy: { name: "asc" } });
  res.json({ carriers: [...new Set(rows.map((row) => row.name))] });
}));

router.put("/warehouse-exits/:id/carrier", warehouse, run(async (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.carrier || "").trim();
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !name) throw problem("گیرنده و باربری را انتخاب کنید.");
  const { officialCarrier } = require("../services/partyDirectory.service");
  const carrier = await prisma.baseCarrier.findFirst({ where: { ...officialCarrier, name }, select: { name: true } });
  if (!carrier) throw problem("باربری در اطلاعات پایه پیدا نشد.");
  const parcel=await prisma.parcel.findUnique({where:{id},include:{invoice:{select:{companyName:true,partnerCompany:{select:{name:true}}}}}});
  if(!parcel)throw problem("گیرنده پیدا نشد.");
  const next={...parcel,carrierName:name};
  const w=await require("../services/warehouseMatch").resolve(prisma,next,parcel.invoice.partnerCompany?.name||parcel.invoice.companyName);
  const cost=parcel.carrierFreightCost==null||parcel.carrierName!==name?await require("../services/tariffs").carrier(prisma,next):parcel.carrierFreightCost;
  const changed = await prisma.parcel.updateMany({
    where: { id,updatedAt:parcel.updatedAt, warehouseExitAt: null, isSend: false, dispatchDate: null, invoice: readyInvoice,
      AND: [
        { OR: [{ warehouseExitDriver: null }, { warehouseExitDriver: "" }] },
        { OR: [{ warehouseExitMode: null }, { warehouseExitMode: "" }] },
        {isReturnLoad:false,stage:1},
      ],
    },
    data: { carrierName: carrier.name,carrierFreightCost:cost,unloadingWarehouseId:w?.id??null,...(w&&w.id!==parcel.unloadingWarehouseId?{unloadPercent:null,destinationHub:w.province+" - "+w.city}:{}) },
  });
  if (!changed.count) throw problem("باربری فقط پیش از ثبت خروج قابل تغییر است.");
  res.json({ carrierName: carrier.name });
}));

router.post("/warehouse-exits/:id/item-correction", warehouse, run(async (req, res) => {
  const id = Number(req.params.id);
  const description = String(req.body?.description || "").trim();
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !description || description.length > 2000) throw problem("گیرنده و شرح اصلاح را مشخص کنید.");
  const parcel = await prisma.parcel.findFirst({ where: { id, invoice: readyInvoice }, select: { invoiceId: true, receiverName: true, trackingCode: true } });
  if (!parcel) return res.status(404).json({ error: "گیرنده پیدا نشد." });
  const result=await prisma.$transaction(async db=>{
    const title="اصلاح کالای گیرنده "+id;
    const prior=await db.teamTask.findFirst({where:{title,toTeam:"REGISTRATION",status:{not:"CLOSED"}}});
    if(prior)return {taskId:prior.id,duplicate:true};
    const task=await db.teamTask.create({data:{title,description:parcel.receiverName+" · "+parcel.trackingCode+"\n"+description,
      trackingCode:parcel.trackingCode,senderId:req.user.id,senderName:req.user.name||req.user.username||"انبار",
      fromTeam:"WAREHOUSE",toTeam:"REGISTRATION",nextAlarm:new Date(),repeatMinutes:5}});
    const members=await db.taskMember.findMany({where:{team:"REGISTRATION"}});
    if(members.length)await db.notification.createMany({data:members.map(m=>({userId:m.userId,title,body:parcel.receiverName+" · "+parcel.trackingCode,link:"/invoices/"+parcel.invoiceId}))});
    return {taskId:task.id};
  },{isolationLevel:"Serializable"});
  emitTopics(["tasks","notifications"]);
  res.status(201).json(result);
}));

router.put("/warehouse-exits/:id/receive",warehouse,run(async(req,res)=>{
 const id=Number(req.params.id),driver=String(req.body?.driver||"").trim(),mode=req.body?.mode;
 if(!Number.isSafeInteger(id)||!driver||driver.length>191||!["DIRECT","CARRIER"].includes(mode))throw problem("راننده و مسیر را مشخص کنید.");
 await prisma.$transaction(async db=>{
   const now=new Date();
   const result=await db.parcel.updateMany({where:{id,invoice:readyInvoice,isReturnLoad:true,arrivedAtDestination:true,stage:4,isTahvil:false,returnWarehouseAt:null},
     data:{returnWarehouseAt:now,returnDriver:driver,returnMode:mode}});
   if(!result.count)throw problem("بار برگشتی در انتظار ورود به انبار نیست.");
   await db.parcelStatusHistory.create({data:{parcelId:id,stage:4,note:"تحویل از باربری به انبار توسط "+driver}});
   if(mode==="DIRECT")await registerDriver(db,driver);
 });
 emitTopics(["parcels","invoices"]);
 res.json({ok:true});
}));

router.post("/warehouse-exit-labels", warehouse, run(async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 ||
      ids.some((id) => !Number.isSafeInteger(id) || id < 1 || id > 2147483647)) throw problem("گیرنده‌های چاپ را مشخص کنید.");
  const rows = await prisma.parcel.findMany({ where: { id: { in: [...new Set(ids)] }, invoice: readyInvoice }, include: { invoice: true } });
  if (rows.some(p => !exitReports.canPrintPending(p))) throw problem("برای چاپ، کرایه هر قلم را در گزارش خروج ثبت کنید.");
  const categories = await goodsCategories(prisma);
  const { allowed, blocked } = await claimLabels(rows.map((row) => row.id), req.user);
  const ok = new Set(allowed);
  const labels = rows.filter(row => ok.has(row.id)).map(row => {
    const label = buildLabel(row);
    return { id:row.id, payerLabels:usesPayerLabels(row.invoice.partnerCompanyId),
      ...label, goodsCategories:categories(label.goods) };
  });
  res.json({ labels, blocked });
}));

router.post("/warehouse-exits", warehouse, run(async (req, res) => {
  const { mode, ids } = req.body || {};
  const driver = String(req.body?.driver || "").trim();
  if (!driver || driver.length > 191 || !["CARRIER", "DIRECT"].includes(mode) || !Array.isArray(ids) || !ids.length || ids.length > 200 ||
      ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw problem("نام ماشین یا راننده، نوع مسیر و گیرنده‌ها را مشخص کنید.");
  const parcelIds = [...new Set(ids)].sort((a, b) => a - b);
  const now = new Date();
  const warehouseExitBatch = randomUUID();
  await prisma.$transaction(async (db) => {
    for (const id of parcelIds) {
      await db.$queryRaw`SELECT id FROM Parcel WHERE id = ${id} FOR UPDATE`;
      const parcel = await db.parcel.findUnique({ where: { id }, include: { invoice: { select: { approvalStatus: true, pendingFoxproEntry: true } } } });
      if(parcel?.isReturnLoad){
        if(!parcel.returnWarehouseAt||parcel.stage!==4||parcel.isTahvil||parcel.invoice.approvalStatus!=="APPROVED"||parcel.invoice.pendingFoxproEntry||parcel.returnSentAt)
          throw problem("خروج برگشتی فقط پس از ورود به انبار و پیش از تحویل به فرستنده ممکن است.");
        await db.parcel.update({where:{id},data:{returnSentAt:now,returnSenderDriver:driver,returnSenderMode:mode,history:{create:{stage:4,note:"ارسال از انبار به فرستنده توسط "+driver}}}});
        continue;
      }
      if (!parcel || parcel.warehouseExitAt || parcel.isSend || parcel.dispatchDate || parcel.arrivedAtDestination || parcel.isTahvil ||
        (!parcel.isReturnLoad && parcel.stage !== 1) || (parcel.isReturnLoad && parcel.stage > 2) || parcel.invoice.approvalStatus !== "APPROVED" || parcel.invoice.pendingFoxproEntry) {
        throw problem("یکی از گیرنده‌های انتخاب‌شده در انبار خودمان نیست. فهرست را تازه کنید.");
      }
      if (mode === "DIRECT" && parcel.foxproRowId != null && req.user.role !== "ADMIN") {
        throw problem("ارسال مستقیم مرسولهٔ فاکس‌پرو باید توسط مدیر ثبت شود.");
      }
      const data = { warehouseExitAt: now, warehouseExitBatch, warehouseExitDriver: driver, warehouseExitMode: mode };
      if (mode === "DIRECT") {
        data.isSend = true;
        data.dispatchDate = now;
        data.stage = computeAutoStage({ ...parcel, ...data });
        data.stageManual = parcel.foxproRowId != null;
        data.history = { create: { stage: data.stage, note: `ارسال مستقیم از انبار با ${driver}` } };
      }
      await db.parcel.update({ where: { id }, data });
    }
    if (mode === "DIRECT") await registerDriver(db, driver);
  }, { isolationLevel:"Serializable", timeout: 30000 });
  res.json({ count: parcelIds.length });
}));

const exitReports = require("../services/exitReports");
router.get("/exit-reports/:id", warehouse, run(async (req,res) => {
  const rows = await exitReports.group(prisma, Number(req.params.id));
  const defaults = await exitReports.defaults(prisma, rows);
  const categories = await goodsCategories(prisma);
  res.json({ rows:rows.map(p => ({id:p.id,...defaults[p.id],...exitReports.unpack(p),goodsCategories:categories(p)})) });
}));
router.put("/exit-reports/:id", warehouse, run(async (req,res) => {
  const categories = await goodsCategories(prisma);
  const print = req.body.print === true;
  const result = await prisma.$transaction(async db => {
    const rows = await exitReports.group(db, Number(req.params.id));
    if (rows.some(p => p.invoice.approvalStatus !== "APPROVED" || p.invoice.pendingFoxproEntry))
      throw problem("وضعیت تأیید فاکتور را بررسی کنید.");
    if (print && rows[0]?.warehouseExitMode !== "DIRECT") throw problem("رسید بدون قیمت مخصوص بار دربستی است.");
    const updates = exitReports.prepare(rows,req.body,print);
    await syncDirectFreight(db, rows[0], updates[0].report, req.user.id);
    for (const u of updates) await db.parcel.update({where:{id:u.id},data:{...u.data,...(print&&!rows.find(r=>r.id===u.id)?.receiptNumber?{receiptUserId:req.user.id}:{})}});
    return { rows:updates.map(u => ({id:u.id,...u.report})), receipts:print ? rows.map(exitReports.receipt) : [] };
  }, { isolationLevel:"Serializable", timeout:30000 });
  for (const row of [...result.rows,...result.receipts]) row.goodsCategories=categories(row);
  emitTopics(["parcels","invoices"]);
  res.json(result);
}));
router.delete("/exit-reports/:id", admin, run(async (req,res) => {
  await prisma.$transaction(async db => {
    const rows = await exitReports.group(db, Number(req.params.id));
    await db.parcel.updateMany({where:{id:{in:rows.map(p=>p.id)}},data:{exitReportHidden:true}});
  }, {isolationLevel:"Serializable"});
  emitTopics(["parcels"]);
  res.json({ok:true});
}));

router.get("/petty-cash", staff, run(async (req, res) => {
  const rows = await prisma.pettyCashAccount.findMany({ orderBy: [{ name: "asc" }, { id: "asc" }] });
  res.json({ rows });
}));
router.post("/petty-cash", admin, run(async (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name || name.length > 191) throw problem("نام مسئول تنخواه را وارد کنید.");
  res.status(201).json({ account: await prisma.pettyCashAccount.create({ data: { name } }) });
}));
router.delete("/petty-cash/:id", admin, run(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw problem("تنخواه معتبر نیست.");
  try {
    const deleted = await prisma.pettyCashAccount.deleteMany({
      where: { id, balance: 0, entries: { none: {} } },
    });
    if (deleted.count) return res.json({ ok: true });
    const account = await prisma.pettyCashAccount.findUnique({ where: { id }, select: { id: true } });
    if (!account) return res.status(404).json({ error: "تنخواه پیدا نشد." });
  } catch (error) {
    if (error.code !== "P2003") throw error;
  }
  res.status(409).json({ error: "تنخواه دارای موجودی یا سابقهٔ تراکنش قابل حذف نیست." });
}));
router.get("/petty-cash/:id/entries", admin, run(async (req, res) => {
  const accountId = Number(req.params.id);
  const page = Math.max(1, Math.trunc(Number(req.query.page) || 1));
  if (!Number.isSafeInteger(accountId) || accountId < 1) throw problem("تنخواه معتبر نیست.");
  const where = { accountId };
  const [rows, total] = await Promise.all([
    prisma.pettyCashEntry.findMany({ where, orderBy: { id: "desc" }, take: 50, skip: (page - 1) * 50 }),
    prisma.pettyCashEntry.count({ where }),
  ]);
  res.json({ rows, total });
}));
router.post("/petty-cash/:id/entries", admin, run(async (req, res) => {
  const { type, requestKey } = req.body || {};
  const amount = Number(req.body?.amount);
  const title = String(req.body?.title || "").trim();
  const location = String(req.body?.location || "").trim();
  const accountId = Number(req.params.id);
  if (!Number.isSafeInteger(accountId) || accountId < 1 || !Number.isSafeInteger(amount) || amount <= 0 ||
      !title || title.length > 191 || location.length > 191 || !["DEPOSIT", "EXPENSE"].includes(type)) throw problem("عنوان، نوع و مبلغ صحیح به ریال را وارد کنید.");
  if (typeof requestKey !== "string" || !/^[a-f0-9-]{36}$/.test(requestKey)) throw problem("شناسهٔ ثبت تراکنش معتبر نیست.");
  const signedAmount = type === "DEPOSIT" ? amount : -amount;
  const previous = async () => {
    const entry = await prisma.pettyCashEntry.findUnique({ where: { requestKey } });
    if (entry && (entry.accountId !== accountId || Number(entry.amount) !== signedAmount || entry.title !== title || (entry.location || "") !== location)) {
      throw problem("شناسهٔ تراکنش قبلاً برای ثبت دیگری استفاده شده است.");
    }
    return entry;
  };
  const existing = await previous();
  if (existing) return res.json({ entry: existing });
  try {
    const entry = await prisma.$transaction((db) => post(db, accountId, signedAmount, {
      title, location: location || null, requestKey, createdByUserId: req.user.id,
    }));
    res.status(201).json({ entry });
  } catch (error) {
    // A concurrent retry may have committed while this request was waiting to update the balance.
    if (error.code !== "P2002" && !error.status) throw error;
    const entry = await previous();
    if (!entry) throw error;
    res.json({ entry });
  }
}));

module.exports = router;
