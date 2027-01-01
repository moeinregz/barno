const { carrierDirectory, financeCarrierDirectory, unloadingDirectory, warehouseLabel, warehouseKey } = require("../services/partyDirectory.service");
const { withDamageDetails } = require("../services/damageDetails.service");
const prisma = require("../config/prisma");
const { invoiceTotals } = require("../utils/invoiceTotals");

// طلب و بدهی مشتریان (فرستندگان)، باربری‌ها و تخلیه بارها.
//  مشتری:   «پرداختی/سفارش» = جمع فاکتورهای تاییدشده‌ی فرستنده در بازه (خودکار) + سفارش دستی؛
//           «دریافتی» = دریافت‌ها − پرداخت‌ها ؛ طلب بارنو = پرداختی/سفارش − دریافتی (مثبت)، بدهی بارنو = قدر مطلق منفی.
//  باربری/تخلیه بار: «دریافت/سفارش» = بدهی سفارش‌ها (ثبت دستی)، «پرداخت» = پرداخت‌ها − دریافت‌ها ؛
//           مانده بدهی = دریافت/سفارش − پرداخت (مثبت)، مانده طلب = قدر مطلق منفی.
const shipmentLedger=require("../services/shipmentLedger");
const partyFinance=require("../services/partyFinance");
const KINDS = { customers: "CUSTOMER", carriers: "CARRIER", unloadings: "UNLOADING" };
const ENTRY_TYPES = ["ACCRUAL", "RECEIPT", "PAYMENT"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const trim = (v) => String(v ?? "").trim();

function range(q) {
  const from = ISO.test(q.from || "") ? q.from : "0000-01-01";
  const to = ISO.test(q.to || "") ? q.to : "9999-12-31";
  return { from, to };
}

async function ledgerByParty(kind, from, to) {
  const entries = await prisma.baseLedgerEntry.findMany({ where: { kind, entryDate: { gte: from, lte: to } } });
  entries.push(...await shipmentLedger.entries(prisma,kind,from,to));
  const map = new Map();
  for (const e of entries) {
    const m = map.get(e.partyKey) || { accrual: 0, receipt: 0, payment: 0, damage: 0, entries: 0 };
    if(e.entryType==="SHIPMENT"){
      m.accrual+=e.amount;
      for(const k of ["contract","declared","difference","cityClaim"])m[k]=(m[k]||0)+(e[k]||0);
    }
    else if (e.entryType === "ACCRUAL" || e.entryType === "DIRECT_FREIGHT") m.accrual += e.amount;
    else if (e.entryType === "RECEIPT") m.receipt += e.amount;
    else if (e.entryType === "DAMAGE") m.damage += e.amount;
    else if (e.entryType === "PAYMENT") m.payment += e.amount;
    m.partyName = e.partyName;
    m.entries += 1;
    map.set(e.partyKey, m);
  }
  return map;
}

// ---- ساخت ردیف‌ها ----
async function customerRows(from, to) {
  const [customers, ledger] = await Promise.all([
    prisma.baseCustomer.findMany({ orderBy: { code: "asc" } }),
    ledgerByParty("CUSTOMER", from, to),
  ]);
  // سفارش‌های خودکار از فاکتورها: بازه بر اساس تاریخ ثبت فاکتور (به وقت تهران، حدود روز).
  const gteDate = new Date(`${from === "0000-01-01" ? "2000-01-01" : from}T00:00:00+03:30`);
  const lteDate = new Date(`${to === "9999-12-31" ? "2999-12-31" : to}T23:59:59+03:30`);
  const invoices = await prisma.invoice.findMany({
    where: { approvalStatus: "APPROVED", registeredAt: { gte: gteDate, lte: lteDate } },
    select: { senderName: true, parcels: true },
  });
  const auto = new Map();
  for (const inv of invoices) {
    const name = trim(inv.senderName);
    if (!name) continue;
    auto.set(name, (auto.get(name) || 0) + invoiceTotals(inv.parcels).totalAmount);
  }
  const used = new Set();
  const rows = customers.map((c) => {
    used.add(c.name.trim());
    return { key: `c:${c.id}`, code: c.code, name: c.name, orderAuto: auto.get(c.name.trim()) || 0 };
  });
  for (const [name, total] of auto) {
    if (!used.has(name)) rows.push({ key: `n:${name}`, code: "—", name, orderAuto: total });
  }
  return rows.map((r) => {
    const l = ledger.get(r.key) || { accrual: 0, receipt: 0, payment: 0, damage: 0, entries: 0 };
    const accrual = r.orderAuto + l.accrual;
    const settled = l.receipt - l.payment;
    const balance = accrual - settled;
    return { key: r.key, code: r.code, name: r.name, accrual, autoAccrual: r.orderAuto, settled, claim: Math.max(balance, 0), debt: Math.max(-balance, 0), entries: l.entries };
  });
}

async function carrierLikeRows(kind, from, to) {
  const [ledger, cities, accounts] = await Promise.all([
    ledgerByParty(kind, from, to),
    prisma.baseCity.findMany(),
    kind === "CARRIER" ? financeCarrierDirectory(prisma) : unloadingDirectory(prisma),
  ]);
  const cityCode = new Map(cities.map((c) => [c.name.trim(), c.code]));
  const base = kind === "CARRIER"
    ? accounts.map((c) => ({
      key: `k:${c.id}`, code: c.code, name: c.name, cityName: c.cityName,
      cityCode: cityCode.get(c.cityName.trim()) || "—", personName: c.person?.name || null,
    }))
    : accounts.map((u) => ({
      key: warehouseKey(u), code: String(u.id), name: [warehouseLabel(u),u.unloadName,u.defaultCarrier?.name||u.originCarrier].filter(Boolean).join(" · "), unloadName: u.unloadName||u.unloadCarrierName||u.city,
      cityName: warehouseLabel(u), cityCode: cityCode.get(warehouseLabel(u)) || "—", personName: u.person?.name || null,
    }));
  const known = new Set(base.map((row) => row.key));
  for (const [key, entry] of ledger) {
    if (!known.has(key)) base.push({ key, code: "—", name: entry.partyName, cityName: "—", cityCode: "—" });
  }
  return base.map((r) => {
    const l = ledger.get(r.key) || { accrual: 0, receipt: 0, payment: 0, damage: 0, entries: 0 };
    const settled = l.payment - l.receipt;
    const balance = l.accrual - settled - l.damage;
    return { ...r, contract:l.contract,declared:l.declared,difference:l.difference,cityClaim:l.cityClaim,accrual: l.accrual, settled, damage: l.damage, deposits: l.receipt, payments: l.payment, debt: Math.max(balance, 0), claim: Math.max(-balance, 0), entries: l.entries };
  });
}

async function summary(req, res) {
  const kind = KINDS[req.params.kind];
  if (!kind) return res.status(404).json({ error: "نوع حساب نامعتبر است." });
  try {
    const { from, to } = range(req.query);
    let rows = kind === "CUSTOMER" ? await customerRows(from, to) : await carrierLikeRows(kind, from, to);
    if(kind!=="CUSTOMER"&&req.query.group==="person"){
      const {rows:receipts,accounts}=await partyFinance.receipts(prisma,kind,from,to);
      rows=partyFinance.grouped(rows,accounts,receipts);
    }
    const totals = rows.reduce((t, r) => ({
      accrual: t.accrual + r.accrual, settled: t.settled + r.settled, claim: t.claim + r.claim, debt: t.debt + r.debt,
    }), { accrual: 0, settled: 0, claim: 0, debt: 0 });
    res.json({ rows, totals, from, to });
  } catch (err) {
    if (/does not exist|P2021|no such table/i.test(String(err?.message))) {
      return res.status(500).json({ error: "جدول دفتر مالی ساخته نشده؛ روی سرور «npx prisma db push» و «npx prisma generate» بزنید." });
    }
    console.error("finance summary:", err);
    res.status(500).json({ error: "خطای سرور." });
  }
}

async function listEntries(req, res) {
  const kind = KINDS[req.params.kind];
  const partyKey = trim(req.query.partyKey);
  if (!kind || !partyKey) return res.status(400).json({ error: "حساب نامعتبر است." });
  const { from, to } = range(req.query);
  const receiptNo = trim(req.query.receiptNo);
  const entries = await prisma.baseLedgerEntry.findMany({
    where: { kind, partyKey, entryDate: { gte: from, lte: to }, ...(receiptNo ? { receiptNo: { contains: receiptNo } } : {}) },
    orderBy: [{ entryDate: "desc" }, { id: "desc" }],
    take: 500,
  });
  if(kind==="CARRIER"){
    const direct=entries.filter(e=>e.entryType==="DIRECT_FREIGHT"&&e.receiptNo?.startsWith("EXIT:"));
    if(direct.length){
      const ids=direct.map(e=>e.receiptNo.slice(5));
      const rows=await prisma.parcel.findMany({where:{OR:[
        {warehouseExitBatch:{in:ids}},
        {id:{in:ids.filter(x=>/^legacy-\d+$/.test(x)).map(x=>Number(x.slice(7)))}}
      ]},select:{id:true,warehouseExitBatch:true,receiptNumber:true,trackingCode:true}});
      const receipts=new Map();
      for(const row of rows){
        const id="EXIT:"+(row.warehouseExitBatch||"legacy-"+row.id);
        if(!receipts.has(id))receipts.set(id,new Set());
        receipts.get(id).add(row.receiptNumber||row.trackingCode);
      }
      for(const e of direct)e.receiptNo=[...(receipts.get(e.receiptNo)||[])].join("، ");
    }
  }
  // New payment references are reserved idempotency identifiers; display
  // the linked human receipt number in the existing transaction drawer.
  const paymentRows=entries.filter(e=>e.entryType==="PAYMENT"&&partyFinance.isMarker(e.receiptNo));
  if(paymentRows.length){
    const ids=paymentRows.map(e=>Number(e.receiptNo.split(":")[1]));
    const linked=await prisma.parcel.findMany({where:{id:{in:ids}},select:{id:true,receiptNumber:true,trackingCode:true}});
    const byId=new Map(linked.map(p=>[p.id,p]));
    for(const e of paymentRows){
      const p=byId.get(Number(e.receiptNo.split(":")[1]));
      e.paymentReference=e.receiptNo;e.protectedPayment=true;e.receiptNo=p?.receiptNumber||p?.trackingCode||e.trackingCode;
    }
  }
  for(const entry of await shipmentLedger.entries(prisma,kind,from,to,partyKey)){
    if(!receiptNo||entry.receiptNo?.includes(receiptNo))entries.push(entry);
  }
  entries.sort((a,b)=>b.entryDate.localeCompare(a.entryDate));
  res.json({ entries: await withDamageDetails(entries, (entry) =>
    entry.entryType === "DAMAGE" ? Number(/^CRM-DAMAGE:(\d+)$/.exec(entry.receiptNo || "")?.[1]) : null) });
}

async function addEntry(req, res) {
  const kind = KINDS[req.params.kind];
  const b = req.body || {};
  const amount = Number(String(b.amount ?? "").replace(/[,\s]/g, ""));
  if (!kind) return res.status(404).json({ error: "نوع حساب نامعتبر است." });
  if (!trim(b.partyKey) || !trim(b.partyName)) return res.status(400).json({ error: "طرف حساب مشخص نیست." });
  if (!ENTRY_TYPES.includes(b.entryType)) return res.status(400).json({ error: "نوع ثبت نامعتبر است." });
  if(/^FIN-PAY:/i.test(trim(b.receiptNo)))return res.status(400).json({error:"این مرجع فقط برای پرداخت خودکار رسید است."});
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "مبلغ باید عددی بزرگ‌تر از صفر باشد." });
  if (!ISO.test(trim(b.entryDate))) return res.status(400).json({ error: "تاریخ معتبر نیست." });
  const entry = await prisma.baseLedgerEntry.create({
    data: {
      kind, partyKey: trim(b.partyKey).slice(0, 120), partyName: trim(b.partyName).slice(0, 300),
      entryType: b.entryType, amount, entryDate: trim(b.entryDate), note: trim(b.note).slice(0, 2000) || null,
      receiptNo: trim(b.receiptNo).slice(0, 60) || null, trackingCode: trim(b.trackingCode).slice(0, 60) || null,
      createdByUserId: req.user?.id ?? null,
    },
  });
  res.status(201).json({ entry });
}

async function removeEntry(req, res) {
  try {
    const kind = KINDS[req.params.kind];
    if (!kind) return res.status(404).json({ error: "نوع حساب نامعتبر است." });
    const result = await prisma.baseLedgerEntry.deleteMany({ where: { id: Number(req.params.id), kind, entryType: { in: ENTRY_TYPES }, OR:[{receiptNo:null},{receiptNo:{not:{startsWith:"FIN-PAY:"}}}] } });
    if (!result.count) return res.status(404).json({ error: "تراکنش دستی پیدا نشد. خسارت را از پرونده CRM ویرایش کنید." });
    res.json({ ok: true });
  } catch (err) {
    res.status(err?.code === "P2025" ? 404 : 500).json({ error: "ردیف پیدا نشد." });
  }
}

// فهرست سبک طرف‌حساب‌ها برای انتخابگر (صفحه‌ی «امور مالی»)
async function parties(req, res) {
  const kind = KINDS[req.params.kind];
  if (!kind) return res.status(404).json({ error: "نوع حساب نامعتبر است." });
  const out = [];
  if (kind === "CUSTOMER") {
    for (const c of await prisma.baseCustomer.findMany({ orderBy: { code: "asc" } })) out.push({ key: `c:${c.id}`, code: c.code, name: c.name });
  } else if (kind === "CARRIER") {
    for (const c of await financeCarrierDirectory(prisma)) out.push({ key: `k:${c.id}`, code: c.code, name: c.name });
  } else {
    for (const u of await unloadingDirectory(prisma)) out.push({ key: warehouseKey(u), code: String(u.id), name: [warehouseLabel(u),u.unloadName,u.defaultCarrier?.name||u.originCarrier].filter(Boolean).join(" · ") });
  }
  res.json({ parties: out });
}

// دفتر حساب: ردیف‌های بدهکار/بستانکار از دید بارنو با مانده‌ی جاری.
//  مشتری: سفارش/فاکتور و پرداخت = بدهکار ؛ دریافت = بستانکار.   باربری/تخلیه بار: سفارش و دریافت = بستانکار ؛ پرداخت = بدهکار.
const SIDE = {
  CUSTOMER: { ACCRUAL: "debit", PAYMENT: "debit", RECEIPT: "credit" },
  CARRIER: { DIRECT_FREIGHT: "credit", ACCRUAL: "credit", RECEIPT: "credit", PAYMENT: "debit", DAMAGE: "debit" },
  UNLOADING: { ACCRUAL: "credit", RECEIPT: "credit", PAYMENT: "debit", DAMAGE: "debit" },
};
const TYPE_TEXT = { DIRECT_FREIGHT: "کرایه دربستی", ACCRUAL: "سفارش", RECEIPT: "دریافت", PAYMENT: "پرداخت", DAMAGE: "خسارت مرسوله" };
const KIND_TEXT = { CUSTOMER: "مشتری", CARRIER: "باربری", UNLOADING: "تخلیه بار" };
const tehranDay = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(d);

async function ledger(req, res) {
  try {
    const q = req.query;
    const { from, to } = range(q);
    const kindParam = KINDS[q.kind] || null; // null = حساب کل (همه‌ی انواع)
    const partyKey = trim(q.partyKey);
    const where = { entryDate: { lte: to }, kind: { not: "RECEIVER" } };
    if (kindParam) where.kind = kindParam;
    if (partyKey) where.partyKey = partyKey;
    const entries = await prisma.baseLedgerEntry.findMany({ where, orderBy: [{ entryDate: "asc" }, { id: "asc" }], take: 20000 });
    const txs = entries.map((e) => ({
      date: e.entryDate, docNo: e.receiptNo || `E${e.id}`, party: e.partyName, kind: KIND_TEXT[e.kind],
      desc: `${TYPE_TEXT[e.entryType]}${e.note ? ` - ${e.note}` : ""}${e.trackingCode ? ` (رهگیری ${e.trackingCode})` : ""}`,
      side: SIDE[e.kind]?.[e.entryType], amount: e.amount, order: e.id,
    }));

    for(const kind of ["CARRIER","UNLOADING"]){
      if(kindParam&&kindParam!==kind)continue;
      for(const entry of await shipmentLedger.entries(prisma,kind,"0000-01-01",to,partyKey)){
        const post=(amount,desc)=>{if(amount)txs.push({date:entry.entryDate,docNo:entry.receiptNo||entry.trackingCode,party:entry.partyName,kind:KIND_TEXT[kind],
          desc:desc+" · "+entry.note,side:amount>0?"credit":"debit",amount:Math.abs(amount),order:0})};
        if(kind==="CARRIER"){
          post(entry.amount+entry.cityClaim,"کرایه و سایر هزینه‌های باربری");
          post(-entry.cityClaim,"طلب خرج شهری");
        }else{
          post(entry.unloading,"هزینه تخلیه");
          post(entry.carry,"حمل تا محل");
        }
      }
    }
    // فاکتورهای مشتریان (سفارش خودکار) = بدهکار
    if (!kindParam || kindParam === "CUSTOMER") {
      let name = null;
      if (partyKey.startsWith("c:")) name = (await prisma.baseCustomer.findUnique({ where: { id: Number(partyKey.slice(2)) } }))?.name;
      else if (partyKey.startsWith("n:")) name = partyKey.slice(2);
      if (!partyKey || name) {
        const invoices = await prisma.invoice.findMany({
          where: { approvalStatus: "APPROVED", registeredAt: { lte: new Date(`${to}T23:59:59+03:30`) }, ...(name ? { senderName: name } : {}) },
          select: { invoiceNumber: true, senderName: true, registeredAt: true, parcels: true },
          take: 20000,
        });
        for (const inv of invoices) {
          const amount = invoiceTotals(inv.parcels).totalAmount;
          if (amount > 0) txs.push({ date: tehranDay(inv.registeredAt), docNo: String(inv.invoiceNumber), party: inv.senderName, kind: "مشتری", desc: "فاکتور حمل", side: "debit", amount, order: 0 });
        }
      }
    }
    txs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));

    let open = 0;
    const inRange = [];
    for (const t of txs) {
      const signed = t.side === "debit" ? t.amount : -t.amount;
      if (t.date < from) open += signed;
      else inRange.push({ ...t, signed });
    }
    let run = open;
    for (const t of inRange) { run += t.signed; t.balance = run; }

    const min = Number(q.minAmount) > 0 ? Number(q.minAmount) : 0;
    const max = Number(q.maxAmount) > 0 ? Number(q.maxAmount) : Infinity;
    const showDebit = q.showDebit !== "0";
    const showCredit = q.showCredit !== "0";
    let rows = inRange.filter((t) => (t.side === "debit" ? showDebit : showCredit) && t.amount >= min && t.amount <= max);
    const sorters = {
      "asc-credit": (a, b) => (a.side === "credit" ? a.amount : 0) - (b.side === "credit" ? b.amount : 0),
      "desc-credit": (a, b) => (b.side === "credit" ? b.amount : 0) - (a.side === "credit" ? a.amount : 0),
      "asc-debit": (a, b) => (a.side === "debit" ? a.amount : 0) - (b.side === "debit" ? b.amount : 0),
      "desc-debit": (a, b) => (b.side === "debit" ? b.amount : 0) - (a.side === "debit" ? a.amount : 0),
    };
    if (sorters[q.order]) rows = [...rows].sort(sorters[q.order]);

    const debit = rows.reduce((s, t) => s + (t.side === "debit" ? t.amount : 0), 0);
    const credit = rows.reduce((s, t) => s + (t.side === "credit" ? t.amount : 0), 0);
    const finalNet = open + debit - credit;
    res.json({
      opening: { debit: Math.max(open, 0), credit: Math.max(-open, 0) },
      rows: rows.slice(0, 5000).map((t) => ({
        date: t.date, docNo: t.docNo, party: t.party, kind: t.kind, desc: t.desc,
        debit: t.side === "debit" ? t.amount : 0, credit: t.side === "credit" ? t.amount : 0, balance: t.balance,
      })),
      truncated: rows.length > 5000,
      totals: { debit, credit },
      final: { debit: Math.max(finalNet, 0), credit: Math.max(-finalNet, 0) },
      from, to,
    });
  } catch (err) {
    console.error("finance ledger:", err);
    res.status(500).json({ error: "خطای سرور (آیا prisma db push و generate زده شده؟)." });
  }
}

function groupedSummary(req,res){
  const {from,to}=req.query;
  if((from&&!partyFinance.dateOk(from))||(to&&!partyFinance.dateOk(to))||(from&&to&&from>to))
    return res.status(400).json({error:"بازه تاریخ نامعتبر است."});
  req.query.group="person";return summary(req,res);
}
const receiptKind=req=>["carriers","unloadings"].includes(req.params.kind)?KINDS[req.params.kind]:null;
const failParty=(res,e)=>res.status(e.status||(["P2034","P2025"].includes(e.code)?409:500)).json({error:e.status?e.message:["P2034","P2025"].includes(e.code)?"اطلاعات تغییر کرده؛ دوباره بارگذاری کنید.":"خطا در عملیات مالی."});
async function receiptRows(req,res){
 const kind=receiptKind(req);if(!kind)return res.status(404).json({error:"نوع حساب نامعتبر است."});
 try{
  const {from,to}=range(req.query);
  if((req.query.from&&!partyFinance.dateOk(req.query.from))||(req.query.to&&!partyFinance.dateOk(req.query.to))||from>to)
    return res.status(400).json({error:"بازه تاریخ نامعتبر است."});
  const {rows}=await partyFinance.receipts(prisma,kind,from,to,trim(req.query.groupKey||req.query.partyKey),trim(req.query.receiptNo));
  res.json({rows,from,to});
 }catch(e){failParty(res,e);}
}
async function receiptPayment(req,res){
 const kind=receiptKind(req),id=Number(req.params.id),b=req.body||{};
 if(!kind||!Number.isSafeInteger(id)||id<1||!trim(b.partyKey)||(!b.version&&!b.revision))
   return res.status(400).json({error:"حساب یا رسید نامعتبر است."});
 try{res.json(await partyFinance.pay(prisma,kind,id,b,req.user.id));}catch(e){failParty(res,e);}
}
async function receiptEdit(req,res){
 const kind=receiptKind(req),id=Number(req.params.id),b=req.body||{};
 if(!kind||!Number.isSafeInteger(id)||id<1||!trim(b.partyKey)||(!b.version&&!b.revision))
   return res.status(400).json({error:"حساب یا رسید نامعتبر است."});
 try{res.json(await partyFinance.editDamage(prisma,kind,id,b,req.user.id));}catch(e){failParty(res,e);}
}
module.exports = { summary, groupedSummary, receiptRows, receiptPayment, receiptEdit, listEntries, addEntry, removeEntry, parties, ledger };
