const ExcelJS = require("exceljs");
const { jalaliToIso } = require("../utils/jalaliDate");
const { officialCarrier } = require("../services/partyDirectory.service");
const prisma = require("../config/prisma");
const { normalizeRef, toEnglishDigits } = require("../utils/refs");

const columns = new Map([
  ["کد باربری", "carrierCode"],
  ["نام باربری", "carrierName"],
  ["شماره رسید باربری", "receiptNumber"],
  ["توضیحات رسید", "notes"],
  ["توضیحات", "notes"],
  ["توضیحات موعود", "promisedDeliveryNote"],
  ["سایر هزینه ها", "carrierOtherCosts"],
  ["خرج شهری", "carrierCityCost"],
  ["کرایه اعلامی باربری", "declaredCarrierFreightCost"],
  ["سایر هزینه های اعلامی", "declaredCarrierOtherCosts"],
  ["خرج شهری اعلامی", "declaredCarrierCityCost"],
  ["تاریخ ارسال", "dispatchDate"],
  ["ارسال شده به مقصد", "dispatchDate"],
  ["تاریخ ارسال به مقصد", "dispatchDate"],
  ["تاریخ به مقصد رسیده", "arrivedDate"],
  ["تاریخ رسیدن به مقصد", "arrivedDate"],
  ["این مورد توسط تخلیه بار تسویه می شود", "settleByUnloader"],
]);
const costs = new Set(["carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost"]);

const persianDate = new Intl.DateTimeFormat("en-US-u-ca-persian", {
  timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric",
});

function readDate(cell) {
  const raw = cell.value?.result ?? cell.value;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  const parts = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(toEnglishDigits(cell.text).trim());
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  if (year < 1300 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const isJalali = year < 1700;
  const iso = isJalali ? jalaliToIso(year, month, day) : `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  if (isJalali) {
    const actual = Object.fromEntries(persianDate.formatToParts(parsed).map((part) => [part.type, Number(part.value)]));
    if (actual.year !== year || actual.month !== month || actual.day !== day) return null;
  }
  return iso;
}

function header(text) {
  return text.replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\s\u200c]+/g, " ").trim()
    .replace(/\s*\(ریال\)$/, "");
}

async function previewWarehouseSpreadsheet(req, res, next) {
  try {
    const id = Number(req.params.id);
    const bulk = !req.params.id;
    if ((!bulk && (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)) || !req.file) {
      return res.status(400).json({ error: "گیرنده و فایل اکسل را مشخص کنید." });
    }
    const parcel = bulk ? null : await prisma.parcel.findFirst({
      where: { id, invoice: { approvalStatus: "APPROVED", pendingFoxproEntry: false } },
      select: { trackingCode: true, havaleNumber: true },
    });
    if (!bulk && !parcel) return res.status(404).json({ error: "گیرنده پیدا نشد." });

    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(req.file.buffer); }
    catch { return res.status(400).json({ error: "فایل اکسل معتبر با پسوند xlsx انتخاب کنید." }); }

    const sheet = workbook.worksheets[0];
    const headings = new Map();
    const mapped = new Set();
    let conflict;
    sheet?.getRow(1).eachCell((cell, index) => {
      const title = header(cell.text);
      const key = ["کد رهگیری", "رهگیری"].includes(title) ? "tracking" : columns.get(title);
      if (key && mapped.has(key)) conflict = title;
      mapped.add(key);
      headings.set(title, index);
    });
    if (conflict) return res.status(400).json({ error: `ستون تکراری «${conflict}» را اصلاح کنید.` });
    const tracking = headings.get("کد رهگیری") || headings.get("رهگیری");
    if (bulk) return await previewBulk(sheet, headings, tracking, req.user.role === "ADMIN", res);
    const havale = headings.get("شماره حواله") || headings.get("حواله");
    if (!tracking && !havale) return res.status(400).json({ error: "اکسل باید ستون کد رهگیری یا شماره حواله داشته باشد." });
    const readRef = (row, column) => column ? normalizeRef(row.getCell(column).text) : null;
    const matches = [];
    sheet.eachRow((row, index) => {
      if (index === 1) return;
      const trackingCode = readRef(row, tracking);
      const havaleNumber = readRef(row, havale);
      const matchesTracking = trackingCode && trackingCode === normalizeRef(parcel.trackingCode);
      const matchesHavale = havaleNumber && havaleNumber === normalizeRef(parcel.havaleNumber);
      if (trackingCode ? matchesTracking && (!havaleNumber || matchesHavale) : matchesHavale) matches.push(row);
    });
    if (matches.length !== 1) return res.status(400).json({
      error: matches.length ? "برای این گیرنده چند ردیف در اکسل پیدا شد." : "هیچ ردیف منطبقی برای این گیرنده پیدا نشد.",
    });
    const [row] = matches;
    if (!readRef(row, tracking) && await prisma.parcel.count({
      where: { havaleNumber: parcel.havaleNumber, invoice: { approvalStatus: "APPROVED", pendingFoxproEntry: false } },
    }) !== 1) {
      return res.status(400).json({ error: "شماره حواله مشترک است. کد رهگیری را در همین ردیف اکسل وارد کنید." });
    }
    const carriers = await carrierMap();
    try { res.json({ fields: readFields(row, headings, carriers, req.user.role === "ADMIN") }); }
    catch (error) { res.status(400).json({ error: error.message }); }
  } catch (error) { next(error); }
}

async function carrierMap() {
  const rows = await prisma.baseCarrier.findMany({ where: officialCarrier, select: { code: true, name: true } });
  return new Map(rows.map(c => [normalizeRef(c.code), c.name]));
}

function readFields(row, headings, carriers, admin) {
  const fields = {};
  for (const [title, index] of headings) {
    const field = columns.get(title);
    if (!field) continue;
    const cell = row.getCell(index);
    const value = cell.text.trim();
    if (!value) continue;
    if (costs.has(field)) {
      if (!admin) throw new Error("ثبت هزینه فقط برای مدیر مجاز است.");
      const amount = toEnglishDigits(value).replace(/[,،٬\s]/g, "");
      if (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount))) throw new Error(`«${title}» باید مبلغ صحیح به ریال باشد.`);
      fields[field] = amount;
    } else if (field === "dispatchDate" || field === "arrivedDate") {
      const date = readDate(cell);
      if (!date) throw new Error(`«${title}» باید تاریخ معتبر شمسی، میلادی یا تاریخ اکسل باشد.`);
      fields[field] = date;
    } else if (field === "carrierCode") {
      fields.carrierCode = normalizeRef(value);
    } else if (field === "receiptNumber") {
      const original = cell.value?.result ?? cell.value;
      if (typeof original === "number" && (!Number.isSafeInteger(original) || original >= 1e15)) {
        throw new Error("ستون شماره رسید باربری را در اکسل به صورت متن ذخیره کنید.");
      }
      fields.receiptNumber = normalizeRef(value);
    } else if (field === "settleByUnloader") {
      const flag = toEnglishDigits(value).toLowerCase();
      if (!["بله", "خیر", "1", "0", "true", "false"].includes(flag)) throw new Error("تسویه توسط تخلیه بار باید بله یا خیر باشد.");
      fields[field] = ["بله", "1", "true"].includes(flag);
    } else fields[field] = value;
  }
  if (fields.carrierCode) {
    const name = carriers.get(fields.carrierCode);
    if (!name) throw new Error("کد باربری در اطلاعات پایه پیدا نشد.");
    fields.carrierName = name;
    delete fields.carrierCode;
  }
  if (!Object.keys(fields).length) throw new Error("ستون قابل ویرایش یا مقدار جدیدی پیدا نشد.");
  if (fields.arrivedDate && fields.dispatchDate && fields.arrivedDate < fields.dispatchDate)
    throw new Error("تاریخ رسیدن قبل از ارسال است.");
  return fields;
}

async function previewBulk(sheet, headings, tracking, admin, res) {
  if (!tracking) return res.status(400).json({ error: "ستون کد رهگیری در سطر اول لازم است." });
  const seen = new Set(), duplicates = new Set(), entries = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const cell = row.getCell(tracking);
    const code = normalizeRef(cell.text);
    const raw = cell.value?.result ?? cell.value;
    if (seen.has(code)) duplicates.add(code);
    seen.add(code);
    entries.push({ row, index, code, unsafe: typeof raw === "number" && (!Number.isSafeInteger(raw) || raw >= 1e15) });
  });
  const carriers = await carrierMap();
  const byCode = new Map(), codes = [...seen].filter(Boolean);
  for (let i = 0; i < codes.length; i += 500) {
    const parcels = await prisma.parcel.findMany({
      where: { trackingCode: { in: codes.slice(i, i + 500) }, invoice: { approvalStatus: "APPROVED", pendingFoxproEntry: false } },
      select: { id: true, trackingCode: true, receiverName: true, carrierOtherCosts: true, carrierCityCost: true, declaredCarrierFreightCost:true,declaredCarrierOtherCosts:true,declaredCarrierCityCost:true,
        dispatchDate: true, arrivedDate: true, isSend: true, foxproRowId: true },
    });
    for (const p of parcels) byCode.set(p.trackingCode, p);
  }
  const rows = entries.map(({ row, index, code, unsafe }) => {
    const p = byCode.get(code);
    const result = { index, code, name: p?.receiverName };
    try {
      if (!code) throw new Error("کد رهگیری خالی است.");
      if (unsafe) throw new Error("کد رهگیری را به صورت متن ذخیره کنید.");
      if (duplicates.has(code)) throw new Error("کد تکراری در فایل");
      if (!p) throw new Error("گیرنده پیدا نشد.");
      const fields = readFields(row, headings, carriers, admin);
      const send = p.dispatchDate?.toISOString().slice(0, 10);
      const arrival = p.arrivedDate?.toISOString().slice(0, 10);
      if (fields.dispatchDate && p.isSend && fields.dispatchDate === send) delete fields.dispatchDate;
      if (fields.dispatchDate && p.foxproRowId != null) throw new Error("ارسال فاکس‌پرو قفل است. از فرم گیرنده اقدام کنید.");
      if (fields.arrivedDate && !fields.dispatchDate && !p.isSend) throw new Error("تاریخ ارسال لازم است.");
      if ((fields.arrivedDate || fields.dispatchDate) && (fields.arrivedDate || arrival) < (fields.dispatchDate || send))
        throw new Error("تاریخ رسیدن قبل از ارسال است.");
      if (!Object.keys(fields).length) throw new Error("بدون تغییر");
      result.id = p.id;
      result.fields = fields;
      result.before = admin ? Object.fromEntries([...costs].map(k=>[k,p[k]])) : {};
    } catch (error) { result.error = error.message; }
    return result;
  });
  res.json({ rows });
}

module.exports = { previewWarehouseSpreadsheet };
