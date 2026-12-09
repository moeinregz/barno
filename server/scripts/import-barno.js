#!/usr/bin/env node
// ریختن اطلاعات دیتابیس فاکس‌پرو/SQL Server (<PAKSHOMA_USER>_1405) روی تب‌های سایت.
//
// اجرا (روی سرور، داخل پوشه‌ی server):
//   node scripts/import-barno.js /مسیر/barno-import.json              ← همه‌ی بخش‌ها
//   node scripts/import-barno.js barno-import.json --only=cities,goods,customers
//   node scripts/import-barno.js barno-import.json --replace         ← «کرایه‌ها» را پاک و دوباره می‌ریزد
//   node scripts/import-barno.js barno-import.json --dry             ← فقط شمارش، چیزی نمی‌نویسد
//
// بخش‌ها: cities goods customers carriers unloadings rates ledger calls issues profiles
// اجرای دوباره بی‌خطر است (تکراری نمی‌سازد). ردیف‌هایی که خودتان در پنل ثبت کرده‌اید پاک نمی‌شود،
// مگر «کرایه‌ها» با --replace.
const fs = require("fs");
const path = require("path");
const prisma = require("../src/config/prisma");

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--")) || path.join(__dirname, "..", "data", "barno-import.json");
const REPLACE = args.includes("--replace");
const DRY = args.includes("--dry");
const onlyArg = args.find((a) => a.startsWith("--only="));
const ONLY = onlyArg ? new Set(onlyArg.slice(7).split(",").map((s) => s.trim())) : null;
const want = (name) => !ONLY || ONLY.has(name);
const IMPORT_CALLER = "فاکس‌پرو";

const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };
const log = (...a) => console.log(...a);

async function main() {
  if (!fs.existsSync(file)) { console.error(`فایل پیدا نشد: ${file}`); process.exit(1); }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  log(`فایل: ${file}${DRY ? "  (حالت آزمایشی - چیزی نوشته نمی‌شود)" : ""}`);
  log("تعداد ردیف‌ها:", Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])));
  if (DRY) return;

  // ---- شهرها
  if (want("cities")) {
    let n = 0;
    for (const c of data.cities) {
      await prisma.baseCity.upsert({ where: { code: c.code }, create: c, update: { name: c.name, kind: c.kind, maxDays: c.maxDays } });
      n++;
    }
    log(`✔ شهرها: ${n}`);
  }
  // ---- کالاها
  if (want("goods")) {
    let n = 0;
    for (const g of data.goods) { await prisma.baseGoods.upsert({ where: { code: g.code }, create: g, update: { name: g.name } }); n++; }
    log(`✔ کالاها: ${n}`);
  }
  // ---- مشتریان
  if (want("customers")) {
    let n = 0;
    for (const c of data.customers) { await prisma.baseCustomer.upsert({ where: { code: c.code }, create: c, update: c }); n++; }
    log(`✔ مشتریان: ${n}`);
  }
  // ---- باربری‌ها (هر ردیف = یک باربری در یک شهر؛ کد = «کد باربری-کد شهر»)
  let carrierId = null;
  const loadCarriers = async () => { carrierId = new Map((await prisma.baseCarrier.findMany({ select: { id: true, code: true } })).map((c) => [c.code, c.id])); };
  if (want("carriers")) {
    await loadCarriers();
    const fresh = data.carriers.filter((c) => !carrierId.has(c.code));
    for (const part of chunk(fresh, 1000)) await prisma.baseCarrier.createMany({ data: part, skipDuplicates: true });
    await loadCarriers();
    log(`✔ باربری‌ها: ${fresh.length} جدید (از ${data.carriers.length})`);
  }
  // ---- تخلیه بارها
  let unloadId = null;
  const triple = (u) => `${u.originCarrier}|${u.destCity}|${u.unloadName}`;
  if (want("unloadings") || want("ledger")) {
    const existing = await prisma.baseUnloading.findMany({ select: { id: true, originCarrier: true, destCity: true, unloadName: true } });
    const have = new Map(existing.map((u) => [triple(u), u.id]));
    unloadId = new Map();
    let created = 0;
    for (const u of data.unloadings) {
      const { key, ...row } = u;
      let id = have.get(triple(row));
      if (!id && want("unloadings")) { id = (await prisma.baseUnloading.create({ data: row })).id; have.set(triple(row), id); created++; }
      if (id) unloadId.set(key, id);
    }
    if (want("unloadings")) log(`✔ تخلیه بارها: ${created} جدید (از ${data.unloadings.length})`);
  }
  // ---- کرایه‌ها (قیمت‌های هر مشتری/شهر/کالا)
  if (want("rates")) {
    const count = await prisma.baseFreightRate.count();
    if (count > 0 && !REPLACE) log(`⏭ کرایه‌ها: جدول ${count} ردیف دارد؛ برای جایگزینی کامل با --replace اجرا کنید.`);
    else {
      if (count > 0) await prisma.baseFreightRate.deleteMany({});
      let n = 0;
      for (const part of chunk(data.rates, 2000)) {
        await prisma.baseFreightRate.createMany({
          data: part.map(([fromDate, toDate, sender, destCity, goodsName, freight, postFreight]) => ({ fromDate, toDate, sender, destCity, goodsName, freight, postFreight })),
        });
        n += part.length;
        process.stdout.write(`\r… کرایه‌ها ${n}/${data.rates.length}`);
      }
      log(`\n✔ کرایه‌ها: ${n}`);
    }
  }
  // ---- طلب و بدهی (دفتر مالی): فقط ردیف‌های باربری و تخلیه. سفارش‌های مشتریان از خودِ فاکتورها محاسبه می‌شود.
  if (want("ledger")) {
    if (!carrierId) await loadCarriers();
    const del = await prisma.baseLedgerEntry.deleteMany({ where: { createdByUserId: null } });
    const rows = [];
    let lost = 0;
    for (const e of data.ledger) {
      const id = e.kind === "CARRIER" ? carrierId.get(e.pair) : unloadId?.get(e.pair);
      if (!id) { lost++; continue; }
      rows.push({
        kind: e.kind, partyKey: `${e.kind === "CARRIER" ? "k" : "u"}:${id}`, partyName: e.partyName.slice(0, 300), entryType: e.entryType,
        amount: e.amount, entryDate: e.entryDate, note: e.note ? e.note.slice(0, 2000) : null,
        receiptNo: e.receiptNo ? e.receiptNo.slice(0, 60) : null, trackingCode: e.trackingCode ? e.trackingCode.slice(0, 60) : null, createdByUserId: null,
      });
    }
    for (const part of chunk(rows, 2000)) await prisma.baseLedgerEntry.createMany({ data: part });
    log(`✔ دفتر طلب/بدهی: ${rows.length} ردیف (${del.count} ردیف واردشده‌ی قبلی جایگزین شد${lost ? `، ${lost} ردیف بدون طرف‌حساب رد شد` : ""})`);
  }
  // ---- تماس‌ها و اشکالات روی مرسوله‌ها (با شماره فاکتور + شماره رسید به مرسوله وصل می‌شود)
  const parcelIndex = async (items) => {
    const receipts = [...new Set(items.map((x) => x.receipt).filter(Boolean))];
    const map = new Map();
    for (const part of chunk(receipts, 1000)) {
      const ps = await prisma.parcel.findMany({ where: { receiptNumber: { in: part } }, select: { id: true, receiptNumber: true, invoice: { select: { invoiceNumber: true } } } });
      for (const p of ps) map.set(`${p.invoice?.invoiceNumber}|${p.receiptNumber}`, p.id);
    }
    return map;
  };
  if (want("calls")) {
    const map = await parcelIndex(data.calls);
    await prisma.parcelCall.deleteMany({ where: { caller: IMPORT_CALLER } });
    const rows = [];
    for (const c of data.calls) {
      const pid = map.get(`${c.invoice}|${c.receipt}`);
      if (!pid) continue;
      rows.push({ parcelId: pid, callDate: new Date(`${c.date || "2026-03-21"}T${c.time && /^\d{1,2}:\d{2}$/.test(c.time) ? c.time.padStart(5, "0") : "00:00"}:00+03:30`), callTime: c.time || null, caller: IMPORT_CALLER, party: "RECEIVER", result: c.result, text: c.text || null });
    }
    for (const part of chunk(rows, 2000)) await prisma.parcelCall.createMany({ data: part });
    log(`✔ تماس‌ها: ${rows.length} از ${data.calls.length} (بقیه گیرنده‌شان هنوز در سایت نیست؛ بعد از همگام‌سازی فاکتورها دوباره اجرا کنید: --only=calls)`);
  }
  if (want("issues")) {
    const map = await parcelIndex(data.issues);
    let n = 0;
    for (const i of data.issues) {
      const pid = map.get(`${i.invoice}|${i.receipt}`);
      if (!pid) continue;
      const exists = await prisma.parcelIssue.findFirst({ where: { parcelId: pid, text: i.text } });
      if (exists) continue;
      await prisma.parcelIssue.create({ data: { parcelId: pid, text: i.text, issueDate: new Date(`${i.date || "2026-03-21"}T00:00:00+03:30`) } });
      await prisma.parcel.update({ where: { id: pid }, data: { hasIssue: true } });
      n++;
    }
    log(`✔ اشکالات: ${n}`);
  }
  // ---- دفترچه‌ی گیرنده‌ها (برای پر شدن خودکار موقع ثبت فاکتور)
  if (want("profiles")) {
    let n = 0;
    for (const part of chunk(data.receiverProfiles, 1000)) {
      const r = await prisma.receiverProfile.createMany({ data: part, skipDuplicates: true });
      n += r.count;
    }
    log(`✔ دفترچه‌ی گیرنده‌ها: ${n} جدید`);
  }
  log("تمام شد.");
}

main().catch((e) => { console.error("خطا:", e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
