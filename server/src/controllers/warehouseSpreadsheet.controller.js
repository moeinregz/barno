const ExcelJS = require("exceljs");
const prisma = require("../config/prisma");
const { normalizeRef, toEnglishDigits } = require("../utils/refs");

const columns = new Map([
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
  ["این مورد توسط تخلیه بار تسویه می شود", "settleByUnloader"],
]);
const costs = new Set(["carrierOtherCosts", "carrierCityCost", "declaredCarrierFreightCost", "declaredCarrierOtherCosts", "declaredCarrierCityCost"]);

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
      } else if (field === "dispatchDate") {
        const date = cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : toEnglishDigits(value).replace(/\//g, "-");
        const parsed = new Date(`${date}T00:00:00Z`);
        if (!/^20\d\d-\d\d-\d\d$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
          return res.status(400).json({ error: "تاریخ ارسال را به‌صورت تاریخ اکسل یا میلادی YYYY-MM-DD وارد کنید." });
        }
        fields[field] = date;
      } else if (field === "settleByUnloader") {
        const flag = toEnglishDigits(value).toLowerCase();
        if (!["بله", "خیر", "1", "0", "true", "false"].includes(flag)) return res.status(400).json({ error: "تسویه توسط تخلیه بار باید بله یا خیر باشد." });
        fields[field] = ["بله", "1", "true"].includes(flag);
      } else fields[field] = value;
    }
    if (!Object.keys(fields).length) return res.status(400).json({ error: "برای این گیرنده هیچ فیلد قابل ویرایشی در اکسل پیدا نشد." });
    res.json({ fields });
  } catch (error) { next(error); }
}

module.exports = { previewWarehouseSpreadsheet };
