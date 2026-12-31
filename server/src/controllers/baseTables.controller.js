const { createHash } = require("node:crypto");
const { officialCarrier } = require("../services/partyDirectory.service");
const prisma = require("../config/prisma");
const catalog=require("../services/catalog");
const { TABLES } = require("../data/baseTables");

const tableOr404 = (req, res) => {
  const t = TABLES[req.params.table];
  if (!t) res.status(404).json({ error: "جدول پیدا نشد." });
  return t;
};

// تبدیل ورودی فرم به مقدار تایپ‌دار؛ خطا => throw {status:400}
function coerce(t, body) {
  const data = {};
  for (const fd of t.fields) {
    if (fd.readOnly || !(fd.key in body)) continue;
    let v = body[fd.key];
    if (typeof v === "string") v = v.trim();
    if (fd.type === "bool") {
      const flags = new Map([[true, true], [false, false], ["1", true], ["0", false], ["بله", true], ["خیر", false]]);
      if (!flags.has(v)) throw Object.assign(new Error(`مقدار «${fd.label}» باید بله یا خیر باشد.`), { status: 400 });
      data[fd.key] = flags.get(v);
      continue;
    }
    const empty = v === "" || v === null || v === undefined;
    if (empty) {
      if (fd.required) throw Object.assign(new Error(`«${fd.label}» الزامی است.`), { status: 400 });
      data[fd.key] = null;
      continue;
    }
    if (fd.type === "int" || fd.type === "float") {
      const n = Number(String(v).replace(/[,،٬\s]/g, ""));
      if (!Number.isFinite(n) || (fd.type === "int" && !Number.isInteger(n))) {
        throw Object.assign(new Error(`«${fd.label}» باید عدد ${fd.type === "int" ? "صحیح " : ""}باشد.`), { status: 400 });
      }
      if (fd.personRef && (n < 1 || n > 2147483647)) {
        throw Object.assign(new Error("شخص انتخاب‌شده معتبر نیست."), { status: 400 });
      }
      if ((fd.min != null && n < fd.min) || (fd.max != null && n > fd.max)) {
        throw Object.assign(new Error(`«${fd.label}» باید بین ${fd.min} و ${fd.max} باشد.`), { status: 400 });
      }
      data[fd.key] = n;
    } else if (fd.type === "date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw Object.assign(new Error(`«${fd.label}» تاریخ معتبر نیست.`), { status: 400 });
      data[fd.key] = String(v);
    } else if (fd.type === "enum") {
      if (!fd.options.some((o) => o.value === v)) throw Object.assign(new Error(`مقدار «${fd.label}» معتبر نیست.`), { status: 400 });
      data[fd.key] = v;
    } else {
      data[fd.key] = fd.key==="routingRules"?String(v):String(v).slice(0, fd.type === "longtext" ? 5000 : 500);
    }
  }
  for (const fd of t.fields) {
    if (fd.required && !("id" in body) && !(fd.key in data)) {
      throw Object.assign(new Error(`«${fd.label}» الزامی است.`), { status: 400 });
    }
  }
  if (t.model === "baseCarrier") {
    if (data.code && !/^\d+$/.test(data.code)) {
      throw Object.assign(new Error("کد باربری باید کد عددی جدول Barbary باشد."), { status: 400 });
    }
    if (data.cityName === null || (!("id" in body) && !("cityName" in data))) data.cityName = "";
  }
  if(data.fromDate&&data.toDate&&data.fromDate>data.toDate)throw Object.assign(new Error("پایان بازه قبل از شروع است."),{status:400});
  if(data.deliveryProofMethods) data.deliveryProofMethods=require("../services/deliveryProof").parseModes(data.deliveryProofMethods).join(",");
  if(data.routingRules){
    try{
      const {routes:rules,excluded}=require("../services/tariffs").parseRouting(data.routingRules);
      if(rules.some(r=>excluded.has(r.id)))throw Error();
      if(!Array.isArray(rules)||rules.some(r=>!r.city.trim()||!Number.isInteger(r.id)||r.id<=0||!["","AT_ADDRESS","AT_TERMINAL"].includes(r.method))||new Set(rules.map(r=>require("../services/tariffs").norm(r.city)+":"+r.method)).size!==rules.length)throw Error();
    }catch{throw Object.assign(new Error("شهر، نوع تحویل و انبار هر مسیر را بدون تکرار مشخص کنید."),{status:400});}
  }
  return data;
}

const fail = (res, err) => {
  if (err?.code === "P2002") return res.status(409).json({ error: "این کد قبلاً ثبت شده است." });
  if (err?.code === "P2003") return res.status(400).json({ error: "شخص انتخاب‌شده در اطلاعات پایه وجود ندارد." });
  if (err?.code === "P2025") return res.status(404).json({ error: "ردیف پیدا نشد." });
  if (err?.status) return res.status(err.status).json({ error: err.message });
  if (/does not exist|P2021|no such table/i.test(String(err?.message))) {
    return res.status(500).json({ error: "جدول در دیتابیس ساخته نشده؛ روی سرور «npx prisma db push» و «npx prisma generate» بزنید." });
  }
  console.error("baseTables:", err);
  return res.status(500).json({ error: "خطای سرور." });
};

// GET /meta — ساختار همه‌ی جدول‌ها + تعداد ردیف هرکدام
async function meta(req, res) {
  try {
    const carriers = await prisma.baseCarrier.findMany({where:officialCarrier, select:{code:true,name:true}, orderBy:{name:"asc"}});
    const options = carriers.map(c => ({value:c.code,label:c.name + " · " + c.code}));
    const out = [];
    for (const [key, t] of Object.entries(TABLES)) {
      if(key==="unloadings") continue;
      let count = null;
      try { count = await prisma[t.model].count(t.where ? { where: t.where } : undefined); } catch { /* جدول هنوز ساخته نشده */ }
      out.push({ key, model:t.model, title: t.title, icon: t.icon, hidden: !!t.hidden, existingRowsOnly: !!t.existingRowsOnly, list: t.list, fields: t.fields.map(f => f.carrierRef ? {...f,type:"enum",options} : f), filters: t.filters || null, count });
    }
    res.json({ tables: out });
  } catch (err) { fail(res, err); }
}

// GET /:table?q=&sender=&destCity=
async function list(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  try {
    const where = { ...t.where };
    const q = String(req.query.q || "").trim();
    if (q) where.OR = t.search.map((k) => ({ [k]: { contains: q } }));
    const and = [];
    for (const flt of t.filters || []) {
      const v = String(req.query[flt.key] || "").trim();
      if (v) and.push({ [flt.key]: { contains: v } });
    }
    if (and.length) where.AND = and;
    let rows = await prisma[t.model].findMany({ where, orderBy: t.orderBy, take: 2000 });
    if (req.params.table === "rates" && rows.length) {
      const {today,active,amount}=require("../services/freightIncreases");
      const day=today();
      const [periods,legacy]=await Promise.all([
        prisma.freightIncrease.findMany({where:{fromDate:{lte:day},toDate:{gte:day}}}),
        prisma.baseCustomer.findMany({where:{freightRise:{gt:0}},select:{name:true,freightRise:true}})
      ]);
      const rises=new Map(legacy.map(c=>[c.name,c.freightRise]));
      for(const period of periods) rises.set(period.sender,period.percent);
      for(const row of rows){
        const percent=rises.get(row.sender);
        if(!percent || !active(row,day))continue;
        row.effective={percent};
        for(const k of ["freight","postFreight","returnFreight"]){
          if(row[k]!=null)row.effective[k]=amount(row[k],percent);
        }
      }
    }
    if (req.params.table === "carriers" && rows.length) {
      const byCode = new Map(rows.map((row) => [row.code, []]));
      const local = await prisma.baseCarrier.findMany({
        where: { OR: rows.map((row) => ({ code: { startsWith: `${row.code}-city-` } })), personId: { not: null } },
        orderBy: { cityName: "asc" },
        select: { code: true, cityName: true, personId: true },
      });
      for (const entry of local) byCode.get(entry.code.split("-city-")[0])?.push(entry);
      rows = rows.map((row) => ({ ...row, cityOperators: byCode.get(row.code) }));
    }
    if (req.params.table === "callReports") rows = await withParcelCalls(rows, q, req.query.result);
    res.json({ rows });
  } catch (err) { fail(res, err); }
}

// تغییر در جدول محصولات پاکشوما باید فوراً در نام‌گذاری اقلام فاکس‌پرو اثر کند.
const afterMutation = (t) => { if (t.model === "pakshomaProduct") require("../utils/productCatalog").refreshProductCatalog().catch(() => {}); };

// «گزارشات تماس»: علاوه بر ردیف‌های دستی، تماس‌هایی که کارمندان در CRM/ERM روی هر گیرنده ثبت می‌کنند هم نمایش داده می‌شود
// (فقط‌خواندنی؛ ویرایش از خود CRM/ERM).
async function withParcelCalls(manualRows, q, result) {
  const where = {};
  if (["ANSWERED", "NO_ANSWER", "NO_ANSWER_2", "NOT_RECEIVED", "WRONG_NUMBER"].includes(result)) where.result = result;
  if (q) where.OR = [{ text: { contains: q } }, { caller: { contains: q } }, { parcel: { receiverName: { contains: q } } }, { parcel: { trackingCode: { contains: q } } }, { parcel: { receiverPhone: { contains: q } } }];
  const calls = await prisma.parcelCall.findMany({ where, orderBy: { callDate: "desc" }, take: 2000, include: { parcel: { select: { receiverName: true, receiverPhone: true, trackingCode: true } } } });
  const iso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(d);
  const derived = calls.map((c) => ({
    id: `call-${c.id}`, readOnly: true, callDate: iso(c.callDate), result: c.result, receiverName: c.parcel?.receiverName || "",
    phone: c.parcel?.receiverPhone || "", trackingCode: c.parcel?.trackingCode || "", caller: c.caller || "", note: c.text || "",
  }));
  return [...derived, ...manualRows].sort((a, b) => String(b.callDate || "").localeCompare(String(a.callDate || "")));
}

// ---------- ورود / خروج اکسل ----------
const ExcelJS = require("exceljs");
const { Readable } = require("stream");

const FA = "۰۱۲۳۴۵۶۷۸۹"; const AR = "٠١٢٣٤٥٦٧٨٩";
const enDigits = (v) => String(v ?? "").replace(/[۰-۹]/g, (d) => FA.indexOf(d)).replace(/[٠-٩]/g, (d) => AR.indexOf(d));
const normHead = (v) => enDigits(v).replace(/[‌‏‎]/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\*/g, "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();

function jalaliToIso(jy, jm, jd) {
  jy += 1595;
  let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097); days %= 146097;
  if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const m = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0; while (gm < 13 && gd > m[gm]) gd -= m[gm++];
  return `${gy}-${String(gm).padStart(2, "0")}-${String(gd).padStart(2, "0")}`;
}

// مقدار یک سلول اکسل -> رشته (یا null)
function cellText(cell) {
  let v = cell?.value;
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(v);
  if (typeof v === "object") {
    if (v.richText) v = v.richText.map((r) => r.text).join("");
    else if (v.result !== undefined) v = v.result;
    else if (v.text !== undefined) v = v.text;
    else v = String(v);
  }
  if (v instanceof Date) return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(v);
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  const t = String(v).trim();
  return t === "" ? null : t;
}

function fixValue(fd, raw) {
  if (raw === null) return null;
  if (fd.type === "int" || fd.type === "float") return enDigits(raw);
  if (fd.type === "date") {
    const t = enDigits(raw).trim().replace(/\//g, "-");
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    if (!m) return t;
    const y = Number(m[1]);
    return y < 1700 ? jalaliToIso(y, Number(m[2]), Number(m[3])) : `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  if (fd.type === "enum") {
    const n = normHead(raw);
    const o = fd.options.find((x) => normHead(x.value) === n || normHead(x.label) === n);
    return o ? o.value : raw;
  }
  return fd.unique ? enDigits(raw) : raw;
}

const importKeyOf = (t) => t.importKey || t.fields.filter((f) => f.unique).map((f) => f.key).slice(0, 1);

async function sendWorkbook(res, filename, wb) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  await wb.xlsx.write(res);
  res.end();
}

function buildWorkbook(t, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("داده‌ها", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  ws.columns = t.fields.map((f) => ({ header: f.required ? `${f.label} *` : f.label, key: f.key, width: Math.max(14, Math.min(40, f.label.length + 6)) }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF7" } };
  for (const r of rows) {
    const row = {};
    for (const f of t.fields) {
      let v = r[f.key];
      if (f.type === "bool") v = v ? "بله" : "خیر";
      if (f.type === "enum") v = f.options.find((o) => o.value === v)?.label ?? v;
      row[f.key] = v ?? "";
    }
    ws.addRow(row);
  }
  const help = wb.addWorksheet("راهنما", { views: [{ rightToLeft: true }] });
  help.columns = [{ width: 34 }, { width: 80 }];
  help.addRow(["ستون", "توضیح"]).font = { bold: true };
  for (const f of t.fields) {
    const notes = [f.required ? "الزامی" : "اختیاری"];
    if (f.type === "int" || f.type === "float") notes.push("عدد");
    if (f.type === "date") notes.push("تاریخ شمسی (۱۴۰۵/۸/۱) یا میلادی (2026-10-23)");
    if (f.type === "enum") notes.push(`یکی از: ${f.options.map((o) => o.label).join("، ")}`);
    if (f.unique) notes.push("یکتا (اگر قبلاً باشد، همان ردیف به‌روز می‌شود)");
    help.addRow([f.label, notes.join(" — ")]);
  }
  const key = importKeyOf(t);
  if (key.length) help.addRow(["", `ردیفی که «${key.map((k) => t.fields.find((f) => f.key === k)?.label || k).join(" + ")}» یکسان داشته باشد به‌روز می‌شود؛ بقیه ردیف‌ها اضافه می‌شوند. خانه‌ی خالی، مقدار قبلی را پاک نمی‌کند.`]);
  return wb;
}

// GET /:table/template  یا  /:table/export
async function template(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  try { await sendWorkbook(res, `قالب-${t.title}.xlsx`, buildWorkbook(t, [])); } catch (err) { fail(res, err); }
}
async function exportRows(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  try {
    const rows = await prisma[t.model].findMany({ where: t.where, orderBy: t.orderBy, take: 20000 });
    await sendWorkbook(res, `${t.title}.xlsx`, buildWorkbook(t, rows));
  } catch (err) { fail(res, err); }
}

const normalizePersonName = (name) => name.replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[‌\s]+/g, " ").trim();

const cityPart = (name) => normalizePersonName(name).replace(/[\s‌]/g, "").replace(/آ/g, "ا");
const cityAliases = new Map([
  ["بوئینزهرا|قزوین", "بویینزهرا|قزوین"],
  ["رومشکان|لرستان", "رومشگان|لرستان"],
  ["شاهینشهرومیمه|اصفهان", "شاهینشهر|اصفهان"],
  ["قیروکارزین|فارس", "قیرکارزین|فارس"],
  ["نورابادممسنی|فارس", "نوراباد|فارس"],
]);
function cityKey(city, province) {
  const provinceKey = cityPart(province);
  const key = `${cityPart(city)}|${provinceKey === "کهگیلویهبویراحمد" ? "کهگیلویهوبویراحمد" : provinceKey}`;
  return cityAliases.get(key) || key;
}

async function assignWarehousePeople(db, cityPeople) {
  const warehouses = await db.unloadingWarehouse.findMany({ select: { id: true, city: true, province: true, personId: true } });
  const people = await db.basePerson.findMany({ where: { OR: [{ role: null }, { role: { not: "متصدی تخلیه بار" } }] }, select: { id: true, name: true } });
  const idsByName = new Map();
  for (const person of people) {
    const name = normalizePersonName(person.name);
    idsByName.set(name, idsByName.has(name) ? null : person.id);
  }
  const result = { assigned: 0, alreadyAssigned: 0, ambiguous: 0, unmatched: 0, needsReview: [] };
  for (const warehouse of warehouses) {
    const names = cityPeople.get(cityKey(warehouse.city, warehouse.province));
    if (warehouse.personId !== null) { result.alreadyAssigned += 1; continue; }
    if (!names?.size) { result.unmatched += 1; continue; }
    const [name] = names;
    const personId = names.size === 1 ? idsByName.get(name) : null;
    if (!personId) {
      result.ambiguous += 1;
      result.needsReview.push(`${warehouse.city} - ${warehouse.province}`);
      continue;
    }
    const changed = await db.unloadingWarehouse.updateMany({
      where: { id: warehouse.id, personId: null }, data: { personId },
    });
    result.assigned += changed.count;
    result.alreadyAssigned += 1 - changed.count;
  }
  return result;
}

const carrierCode = (value) => enDigits(value).replace(/\s/g, "");

async function assignCarrierPeople(db, sheetRows) {
  const [carriers, people] = await Promise.all([
    db.baseCarrier.findMany({ where: officialCarrier, select: { id: true, code: true, name: true, personId: true } }),
    db.basePerson.findMany({ where: { OR: [{ role: null }, { role: { not: "متصدی تخلیه بار" } }] }, select: { id: true, name: true } }),
  ]);
  const idsByName = new Map();
  for (const person of people) {
    const key = normalizePersonName(person.name);
    idsByName.set(key, idsByName.has(key) ? null : person.id);
  }
  const carriersByCode = new Map(carriers.map((carrier) => [carrierCode(carrier.code), carrier]));
  const matches = new Map();
  const result = { assigned: 0, alreadyAssigned: 0, ambiguous: 0, unmatched: 0, errors: [] };
  const report = (rows, message) => {
    for (const row of rows) {
      if (result.errors.length >= 50) break;
      result.errors.push({ row: row.number, message });
    }
  };

  for (const row of sheetRows) {
    const carrier = carriersByCode.get(row.carrierCode);
    if (!carrier) {
      result.unmatched += 1;
      report([row], row.carrierCode ? `کد باربری ${row.carrierCode} در فهرست باربری‌ها پیدا نشد.` : "کد باربری خالی است.");
      continue;
    }
    if (!row.city) {
      result.unmatched += 1;
      report([row], "نام شهر خالی است.");
      continue;
    }
    const [city, province = ""] = row.city.split(/\s*[-–—]\s*/, 2);
    const cityHash = createHash("sha256").update(cityKey(city, province)).digest("hex").slice(0, 24);
    const code = `${carrier.code}-city-${cityHash}`;
    if (!matches.has(code)) matches.set(code, { carrier, city: row.city, rows: [] });
    matches.get(code).rows.push(row);
  }

  const existing = new Map((await db.baseCarrier.findMany({
    where: { code: { in: [...matches.keys()] } },
    select: { id: true, code: true, personId: true },
  })).map((entry) => [entry.code, entry]));
  for (const [code, { carrier, city, rows }] of matches) {
    const names = new Set(rows.map((row) => row.person));
    const id = names.size === 1 ? idsByName.get(rows[0].person) : null;
    const local = existing.get(code);
    if (!id || (local?.personId != null && local.personId !== id)) {
      result.ambiguous += rows.length;
      report(rows, !id ? `متصدی کد ${carrier.code} در «${city}» یکتا نیست.` : `برای کد ${carrier.code} در «${city}» قبلاً شخص دیگری ثبت شده است.`);
      continue;
    }
    if (local?.personId === id) { result.alreadyAssigned += 1; continue; }
    if (local) {
      const changed = await db.baseCarrier.updateMany({ where: { id: local.id, personId: null }, data: { personId: id } });
      result.assigned += changed.count;
    } else {
      await db.baseCarrier.create({ data: { code, name: carrier.name, cityName: city, personId: id } });
      result.assigned += 1;
    }
  }
  return result;
}

const contactFields = {
  cardNumber: "شماره کارت", sheba: "شماره شبا",
};

function operatorPhone(value) {
  const clean = enDigits(value).replace(/[\s()–—-]/g, "");
  const local = clean.replace(/^(?:\+98|0098|98)(?=\d{10}$)/, "");
  const phone = /^[1-9]\d{9}$/.test(local) ? `0${local}` : local;
  return /^0[1-9]\d{9}$/.test(phone) ? phone : null;
}

function operatorContacts(row, columns, warnings, firstPhoneOnly) {
  const read = (column) => column ? cellText(row.getCell(column)) : null;
  const warn = (message) => { if (warnings.length < 50) warnings.push({ row: row.number, message }); };
  const phones = new Set();
  for (const column of columns.phones) {
    for (const raw of String(read(column) || "").split(/[,،;/\n]+/).filter((value) => value.trim())) {
      const phone = operatorPhone(raw);
      if (phone) {
        phones.add(phone);
        if (firstPhoneOnly) break;
      } else warn("فرمت یکی از شماره‌های تماس قابل ثبت نیست.");
    }
    if (firstPhoneOnly && phones.size) break;
  }

  const rawCard = read(columns.card);
  const card = enDigits(rawCard).replace(/[\s–—-]/g, "");
  // Excel numeric cells can lose precision before import. The workbook stores cards as text.
  const cardValue = columns.card ? row.getCell(columns.card).value : null;
  const numericCard = typeof cardValue === "number" || typeof cardValue?.result === "number";
  const cardNumber = !numericCard && /^\d{16}$/.test(card) ? card : null;
  if (rawCard && !cardNumber) warn("شماره کارت باید به‌صورت متن ۱۶ رقمی ذخیره شده باشد.");

  const rawSheba = read(columns.sheba);
  const iban = enDigits(rawSheba).toUpperCase().replace(/[\s–—-]/g, "").replace(/^IR/, "");
  const sheba = /^\d{24}$/.test(iban) ? `IR${iban}` : null;
  if (rawSheba && !sheba) warn("فرمت شماره شبا قابل ثبت نیست.");
  return { phones, cardNumber, sheba };
}

function operatorWorkbookColumns(titles, operatorColumn) {
  const columns = { phones: [], card: 0, sheba: 0 };
  for (const [column, title] of titles) {
    if (column <= operatorColumn) continue;
    if (title.includes("متصدی")) break;
    if (title.startsWith("شماره تماس")) columns.phones.push(column);
    if (/^(شماره|شمارت) کارت/.test(title)) columns.card = column;
    if (title === "شماره شبا") columns.sheba = column;
  }
  return columns;
}

function recordOperator(names, row, operatorColumn, columns, role, warnings, firstPhoneOnly = false) {
  const name = cellText(row.getCell(operatorColumn));
  const key = name && normalizePersonName(name);
  if (!key || /^[-–—]+$/.test(key) || ["متصدی تهران", "نام متصدی تهران", "نام متصدی تخلیه بار"].includes(normHead(name))) return null;
  if (!names.has(key)) {
    names.set(key, { name, row: row.number, role, phones: new Set(), details: { cardNumber: new Set(), sheba: new Set() } });
  }
  const record = names.get(key);
  if (record.role !== role) {
    record.ambiguousRole = true;
    return key;
  }
  const { phones, ...details } = operatorContacts(row, columns, warnings, firstPhoneOnly);
  for (const phone of phones) record.phones.add(phone);
  for (const [field, value] of Object.entries(details)) if (value) record.details[field].add(value);
  return key;
}

function mergeOperatorPhones(record, person, changes, report) {
  if (!record.phones.size) return;
  const savedMobile = String(person?.mobile || "").trim();
  const savedPhones = String(person?.phone || "").split(/[,،;/\n]+/).map((value) => value.trim()).filter(Boolean);
  const known = new Set([savedMobile, ...savedPhones].filter(Boolean).map((value) => operatorPhone(value) || value));
  const incoming = [...record.phones].filter((value) => !known.has(value));
  if (!savedMobile) {
    const mobile = incoming.find((value) => value.startsWith("09"));
    if (mobile) changes.mobile = mobile;
  }
  const additional = incoming.filter((value) => value !== changes.mobile);
  if (!additional.length) return;
  const phone = [...savedPhones, ...additional].join("، ");
  if (phone.length <= 191) changes.phone = phone;
  else report(record.row, "تعداد شماره‌ها از ظرفیت فیلد تلفن بیشتر است.");
}

async function importOperatorNames(names, cityPeople, carrierRows, warnings) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (db) => {
        const people = await db.basePerson.findMany({
          select: { id: true, name: true, role: true, mobile: true, phone: true, cardNumber: true, sheba: true },
        });
        const existing = new Map();
        for (const person of people) {
          const key = normalizePersonName(person.name);
          existing.set(key, existing.has(key) ? null : person);
        }
        const newPeople = [];
        const errors = [...warnings];
        let peopleUpdated = 0;
        let peopleBlocked = 0;
        const report = (row, message) => { if (errors.length < 50) errors.push({ row, message }); };
        for (const [key, record] of names) {
          const changes = {};
          const person = existing.get(key);
          if (record.ambiguousRole || (person?.role && /^متصدی (تهران|تخلیه بار)$/.test(person.role) && person.role !== record.role)) {
            peopleBlocked += 1;
            report(record.row, "نام مشترک بین متصدی تهران و تخلیه بار است و نیاز به بررسی دارد.");
            continue;
          }
          if (existing.has(key) && !person) {
            peopleBlocked += 1;
            report(record.row, "چند شخص با این نام ثبت شده‌اند.");
            continue;
          }
          mergeOperatorPhones(record, person, changes, report);
          for (const [field, label] of Object.entries(contactFields)) {
            const values = record.details[field];
            if (values.size > 1) {
              report(record.row, `برای «${label}» چند مقدار وجود دارد.`);
              continue;
            }
            const [value] = values;
            if (!value) continue;
            if (!String(person?.[field] ?? "").trim()) changes[field] = value;
            else {
              const saved = enDigits(person[field]).toUpperCase().replace(/[\s–—-]/g, "");
              if (saved !== value) report(record.row, `«${label}» با مقدار ثبت‌شده تفاوت دارد.`);
            }
          }
          if (!person) newPeople.push({ name: record.name, role: record.role, ...changes });
          else if (Object.keys(changes).length) {
            await db.basePerson.update({ where: { id: person.id }, data: changes });
            peopleUpdated += 1;
          }
        }
        if (newPeople.length) await db.basePerson.createMany({ data: newPeople });
        const warehouses = cityPeople ? await assignWarehousePeople(db, cityPeople) : undefined;
        const carriers = carrierRows ? await assignCarrierPeople(db, carrierRows) : undefined;
        return {
          created: newPeople.length,
          updated: peopleUpdated,
          skipped: peopleBlocked,
          unchanged: names.size - newPeople.length - peopleUpdated - peopleBlocked,
          errors: [...errors, ...(carriers?.errors || [])].slice(0, 50), warehouses, carriers,
        };
      }, { isolationLevel: "Serializable", timeout: 30000 });
    } catch (err) {
      if (err?.code !== "P2034" || attempt >= 2) throw err;
    }
  }
}

// POST /:table/import  (multipart: file)
async function importExcel(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  if (t.existingRowsOnly) return res.status(405).json({ error: "در این جدول فقط ویرایش ردیف‌های موجود مجاز است." });
  if (!req.file) return res.status(400).json({ error: "فایل اکسل را انتخاب کنید." });
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.read(Readable.from(req.file.buffer));
    if (t.model === "basePerson") {
      const names = new Map();
      const headers = new Set(["متصدی تهران", "نام متصدی تهران"]);
      const cityPeople = new Map();
      const assignWarehouses = req.query?.assignWarehouses === "1";
      const assignCarriers = req.query?.assignCarriers === "1";
      const carrierRows = [];
      const warnings = [];
      let foundColumn = false;
      let foundCity = false;
      let foundCarrierCode = false;
      for (const sheet of wb.worksheets) {
        let operatorColumn = 0;
        let unloadOperatorColumn = 0;
        let operatorColumns, unloadOperatorColumns;
        let cityColumn = 0;
        let carrierCodeColumn = 0;
        sheet.eachRow((row) => {
          if (!operatorColumn && !unloadOperatorColumn) {
            const titles = new Map();
            row.eachCell((cell, column) => {
              const title = normHead(cellText(cell));
              titles.set(column, title);
              if (!assignCarriers && !assignWarehouses && ["متصدی تخلیه بار", "نام متصدی تخلیه بار"].includes(title)) {
                unloadOperatorColumn = column;
                foundColumn = true;
              }
              if (title === "نام شهر") cityColumn = column;
              if (title === "کد باربری") carrierCodeColumn = column;
              if (headers.has(title)) {
                operatorColumn = column;
                foundColumn = true;
              }
            });
            if (operatorColumn) operatorColumns = operatorWorkbookColumns(titles, operatorColumn);
            if (unloadOperatorColumn) unloadOperatorColumns = operatorWorkbookColumns(titles, unloadOperatorColumn);
            foundCity ||= Boolean(operatorColumn && cityColumn);
            foundCarrierCode ||= Boolean(operatorColumn && carrierCodeColumn && cityColumn);
            return;
          }
          if (unloadOperatorColumn) recordOperator(names, row, unloadOperatorColumn, unloadOperatorColumns, "متصدی تخلیه بار", warnings);
          if (assignCarriers && (!carrierCodeColumn || !cityColumn)) return;
          const key = operatorColumn ? recordOperator(names, row, operatorColumn, operatorColumns, "متصدی تهران", warnings, assignCarriers) : null;
          if (!key) return;
          if (assignCarriers) {
            carrierRows.push({
              number: row.number, person: key, carrierCode: carrierCode(cellText(row.getCell(carrierCodeColumn))),
              city: cellText(row.getCell(cityColumn)) || "",
            });
          }
          if (assignWarehouses && cityColumn) {
            const cityAndProvince = cellText(row.getCell(cityColumn));
            const parts = cityAndProvince?.replace(/^دهدشت\s+(کهگ[یي]لو[یي]ه)/, "دهدشت - $1").split(/\s*[-–—]\s*/);
            if (parts?.length !== 2 || parts.some((part) => !part)) return;
            const keyForCity = cityKey(...parts);
            if (!cityPeople.has(keyForCity)) cityPeople.set(keyForCity, new Set());
            cityPeople.get(keyForCity).add(key);
          }
        });
      }
      if (assignCarriers && !foundCarrierCode) return res.status(400).json({ error: "ستون‌های کد باربری، نام شهر و متصدی تهران در یک برگه پیدا نشدند." });
      if (assignWarehouses && !foundCity) return res.status(400).json({ error: "ستون‌های نام شهر و متصدی تهران در یک برگه پیدا نشدند." });
      if (foundColumn) return res.json(await importOperatorNames(names, assignWarehouses ? cityPeople : null, assignCarriers ? carrierRows : null, warnings));
    }
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) return res.status(400).json({ error: "فایل خالی است یا ردیف داده ندارد." });

    // نگاشت ستون‌ها: عنوان ستون = «برچسب فارسی» یا «کلید انگلیسی» فیلد
    const byName = new Map();
    for (const f of t.fields) { byName.set(normHead(f.label), f); byName.set(normHead(f.key), f); }
    const colMap = {};
    ws.getRow(1).eachCell((cell, col) => { const f = byName.get(normHead(cellText(cell))); if (f) colMap[col] = f; });
    if (!Object.keys(colMap).length) return res.status(400).json({ error: "عنوان ستون‌ها شناخته نشد. از «دانلود قالب» استفاده کنید." });
    const missingReq = t.fields.filter((f) => f.required && !Object.values(colMap).includes(f)).map((f) => f.label);
    if (missingReq.length) return res.status(400).json({ error: `ستون‌های الزامی در فایل نیست: ${missingReq.join("، ")}` });

    const keys = importKeyOf(t);
    const out = { created: 0, updated: 0, skipped: 0, errors: [] };
    const last = Math.min(ws.rowCount, 5001);
    for (let r = 2; r <= last; r += 1) {
      const row = ws.getRow(r);
      const obj = {};
      for (const [col, f] of Object.entries(colMap)) {
        const v = fixValue(f, cellText(row.getCell(Number(col))));
        if (v !== null) obj[f.key] = v;
      }
      if (!Object.keys(obj).length) { out.skipped += 1; continue; }
      try {
        let existing = null;
        if (keys.length && keys.every((k) => k in obj || !t.fields.find((f) => f.key === k)?.required)) {
          const w = {};
          for (const k of keys) w[k] = k in obj ? coerce(t, { ...obj, id: 1 })[k] : null;
          existing = await prisma[t.model].findFirst({ where: w });
        }
        if (existing) {
          await saveBaseRow(t, coerce(t, { ...obj, id: 1 }), existing.id);
          out.updated += 1;
        } else {
          await saveBaseRow(t, coerce(t, obj));
          out.created += 1;
        }
      } catch (err) {
        if (out.errors.length < 50) out.errors.push({ row: r, message: err?.code === "P2002" ? "کد تکراری" : err?.message || "خطا" });
        out.skipped += 1;
      }
    }
    afterMutation(t);
    res.json(out);
  } catch (err) { fail(res, err); }
}

async function saveBaseRow(t, data, id, auto=false) {
  if(catalog.models.includes(t.model))return catalog.save(prisma,t.model,data,id,auto);
  if (data.defaultCarrierCode && !await prisma.baseCarrier.findFirst({
    where:{...officialCarrier,code:data.defaultCarrierCode},select:{id:true}
  })) throw Object.assign(new Error("باربری پیش‌فرض در فهرست باربری‌ها نیست."),{status:400});
  const write = (db) => id == null ? db[t.model].create({ data }) : db[t.model].update({ where: { id }, data });
  if(t.model==="unloadingWarehouse"){
    if(data.active===false)data.defaultForCity=false;
    return prisma.$transaction(async db=>{
      const row=await write(db);
      if(row.defaultForCity)await db.unloadingWarehouse.updateMany({where:{province:row.province,city:row.city,id:{not:row.id},defaultForCity:true},data:{defaultForCity:false}});
      return row;
    },{isolationLevel:"Serializable"});
  }
  if (t.model !== "baseUnloading") return write(prisma);
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(async (db) => {
        const row = await write(db);
        if (row.defaultForCity) {
          await db.baseUnloading.updateMany({
            where: { id: { not: row.id }, destCity: row.destCity, defaultForCity: true },
            data: { defaultForCity: false },
          });
        }
        return row;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error.code !== "P2034" || attempt >= 2) throw error;
    }
  }
}

async function create(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  if (t.existingRowsOnly && t.model!=="unloadingWarehouse") return res.sendStatus(405);
  try {
    const auto=catalog.models.includes(t.model);
    const row=await saveBaseRow(t,coerce(t,auto?{...req.body,code:"0"}:req.body||{}),null,auto);
    afterMutation(t);
    res.status(201).json({ row });
  } catch (err) { fail(res, err); }
}

async function update(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  try {
    const data = coerce(t, { ...(req.body || {}), id: 1 });
    if(catalog.models.includes(t.model))delete data.code;
    if(t.model==="unloadingWarehouse"){delete data.city;delete data.province;}
    const row = await saveBaseRow(t, data, Number(req.params.id));
    afterMutation(t);
    res.json({ row });
  } catch (err) { fail(res, err); }
}

async function remove(req, res) {
  const t = tableOr404(req, res); if (!t) return;
  if (t.existingRowsOnly) return res.status(405).json({ error: "در این جدول فقط ویرایش ردیف‌های موجود مجاز است." });
  try {
    await prisma[t.model].delete({ where: { id: Number(req.params.id) } });
    afterMutation(t);
    res.json({ ok: true });
  } catch (err) { fail(res, err); }
}

async function personOptions(req, res) {
  try {
    const rows = await prisma.basePerson.findMany({ select: { id: true, name: true, mobile: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
    res.json({ rows });
  } catch (err) { fail(res, err); }
}

module.exports = { meta, personOptions, list, create, update, remove, template, exportRows, importExcel };
