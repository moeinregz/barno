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
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !req.file) {
      return res.status(400).json({ error: "گیرنده و فایل اکسل را مشخص کنید." });
    }
    const parcel = await prisma.parcel.findFirst({
      where: { id, invoice: { approvalStatus: "APPROVED", pendingFoxproEntry: false } },
      select: { trackingCode: true, havaleNumber: true },
    });
    if (!parcel) return res.status(404).json({ error: "گیرنده پیدا نشد." });

    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(req.file.buffer); }
    catch { return res.status(400).json({ error: "فایل اکسل معتبر با پسوند xlsx انتخاب کنید." }); }

    const sheet = workbook.worksheets[0];
    const headings = new Map();
    sheet?.getRow(1).eachCell((cell, index) => headings.set(header(cell.text), index));
    const tracking = headings.get("کد رهگیری") || headings.get("رهگیری");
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
    const fields = {};
    for (const [title, index] of headings) {
      const field = columns.get(title);
      if (!field || (costs.has(field) && req.user.role !== "ADMIN")) continue;
      const cell = row.getCell(index);
      const value = cell.text.trim();
      if (!value) continue;
      if (costs.has(field)) {
        const amount = toEnglishDigits(value).replace(/[,،٬\s]/g, "");
        if (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount))) return res.status(400).json({ error: `«${title}» باید مبلغ صحیح به ریال باشد.` });
        fields[field] = amount;
      } else if (field === "dispatchDate" || field === "arrivedDate") {
        const date = readDate(cell);
        if (!date) return res.status(400).json({ error: `«${title}» باید تاریخ معتبر شمسی، میلادی یا تاریخ اکسل باشد.` });
        fields[field] = date;
      } else if (field === "carrierCode") {
        fields.carrierCode = normalizeRef(value);
      } else if (field === "receiptNumber") {
        const original = cell.value?.result ?? cell.value;
        if (typeof original === "number" && !Number.isSafeInteger(original)) {
          return res.status(400).json({ error: "ستون شماره رسید باربری را در اکسل به صورت متن ذخیره کنید." });
        }
        fields.receiptNumber = normalizeRef(value);
      } else if (field === "settleByUnloader") {
        const flag = toEnglishDigits(value).toLowerCase();
        if (!["بله", "خیر", "1", "0", "true", "false"].includes(flag)) return res.status(400).json({ error: "تسویه توسط تخلیه بار باید بله یا خیر باشد." });
        fields[field] = ["بله", "1", "true"].includes(flag);
      } else fields[field] = value;
    }
    if (fields.carrierCode) {
      const carrier = await prisma.baseCarrier.findFirst({ where: { ...officialCarrier, code: fields.carrierCode }, select: { name: true } });
      if (!carrier) return res.status(400).json({ error: `باربری با کد ${fields.carrierCode} در اطلاعات پایه پیدا نشد.` });
      fields.carrierName = carrier.name;
      delete fields.carrierCode;
    }
    if (fields.dispatchDate && fields.arrivedDate && fields.arrivedDate < fields.dispatchDate) {
      return res.status(400).json({ error: "تاریخ رسیدن به مقصد نمی‌تواند قبل از تاریخ ارسال باشد." });
    }
    if (!Object.keys(fields).length) return res.status(400).json({ error: "برای این گیرنده هیچ فیلد قابل ویرایشی در اکسل پیدا نشد." });
    res.json({ fields });
  } catch (error) { next(error); }
}

module.exports = { previewWarehouseSpreadsheet };
