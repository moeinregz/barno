const ExcelJS = require("exceljs");
const prisma = require("../config/prisma");
const { stageLabel } = require("../utils/stages");
const { isLeftWarehouse } = require("../utils/warehouseStatus");
const { computeMainPrice, computeParcelTotal } = require("../utils/pricing");
const { invoiceWhereFromQuery } = require("./invoice.controller");
const { invoiceTotals, parcelQuantityOf } = require("../utils/invoiceTotals");
const { parseItems } = require("../utils/parcelItems");

// جمع تعداد اقلام یک گیرنده (تعداد محصول)؛ اگر اقلام ثبت نشده بود، «تعداد مرسوله»ی خودش.
const productQtyOf = (p) => {
  const sum = (parseItems(p.items) || []).reduce((t, it) => t + (Number(it?.quantity) || 0), 0);
  return sum > 0 ? sum : parcelQuantityOf(p);
};
const itemsTextOf = (p) => (parseItems(p.items) || []).filter((it) => it?.title).map((it) => `${it.title}${it.quantity ? ` × ${it.quantity}` : ""}`).join("، ");

const { paymentLabel } = require("../utils/freightLabels");
const { jalaliDateText } = require("../utils/jalaliDate");
const DELIVERY_LABEL = { AT_TERMINAL: "تحویل در باربری", AT_ADDRESS: "تحویل در محل" };

// تاریخ‌های اکسل شمسی و عددی‌اند (سال/ماه/روز)، نه میلادی.
function fmtDate(d) {
  return jalaliDateText(d);
}

// Single source of truth for every exportable column: key, Excel header,
// column width, and how to read the value off an (invoice, parcel) pair.
// The frontend's "select columns to export" checklist is generated from
// GET /api/invoices/export/columns, which is built from this same list.
const EXPORT_COLUMNS = [
  { key: "invoiceNumber", header: "شماره فاکتور", width: 16, value: (inv) => inv.invoiceNumber },
  { key: "companyName", header: "نام شرکت", width: 18, value: (inv) => inv.companyName || "" },
  { key: "registeredAt", header: "تاریخ ثبت فاکتور", width: 16, value: (inv) => fmtDate(inv.registeredAt) },
  { key: "receiptStatusLabel", header: "وضعیت رسید", width: 14, value: (inv) => (inv.receiptStatus === "ISSUED" ? "صادر شده" : "در انتظار صدور") },
  { key: "invoiceReceiverCount", header: "تعداد کل گیرنده‌های فاکتور", width: 14, value: (inv) => inv._totals.receiverCount },
  { key: "invoiceParcelCount", header: "جمع مرسوله‌های کل فاکتور", width: 16, value: (inv) => inv._totals.parcelCount },
  { key: "invoiceTotalAmount", header: "جمع مبلغ کل فاکتور", width: 16, value: (inv) => inv._totals.totalAmount },
  { key: "trackingCode", header: "کد رهگیری", width: 16, value: (inv, p) => p.trackingCode },
  { key: "bijakNumber", header: "شماره بیجک", width: 12, value: (inv, p) => p.bijakNumber || "" },
  { key: "havaleNumber", header: "شماره حواله", width: 14, value: (inv, p) => p.havaleNumber || "" },
  { key: "receiverName", header: "نام گیرنده", width: 18, value: (inv, p) => p.receiverName },
  { key: "receiverPhone", header: "شماره گیرنده", width: 14, value: (inv, p) => p.receiverPhone || "" },
  { key: "receiverCity", header: "شهر", width: 12, value: (inv, p) => p.receiverCity || "" },
  { key: "receiverAddress", header: "آدرس گیرنده", width: 24, value: (inv, p) => p.receiverAddress || "" },
  { key: "content", header: "محتوای مرسوله", width: 20, value: (inv, p) => p.content || "" },
  { key: "productCode", header: "کد محصول", width: 20, value: (inv, p) => [...new Set((parseItems(p.items) || []).map((item) => item?.productCode).filter(Boolean))].join("، ") },
  { key: "itemsText", header: "اقلام و تعداد", width: 34, value: (inv, p) => itemsTextOf(p) },
  { key: "productQty", header: "تعداد محصول", width: 11, value: (inv, p) => productQtyOf(p) },
  { key: "goodsQuantity", header: "تعداد مرسوله", width: 10, value: (inv, p) => parcelQuantityOf(p) },
  { key: "goodsValue", header: "مجموع ارزش مرسوله", width: 16, value: (inv, p) => p.goodsValue ?? "" },
  { key: "paymentMethodLabel", header: "شیوه پرداخت", width: 12, value: (inv, p) => paymentLabel(p.paymentMethod, inv.partnerCompanyId) },
  { key: "deliveryMethodLabel", header: "محل تحویل", width: 14, value: (inv, p) => DELIVERY_LABEL[p.deliveryMethod] },
  { key: "destinationHub", header: "مقصد ارسالی به باربری", width: 16, value: (inv, p) => p.destinationHub || "" },
  { key: "promisedDeliveryDate", header: "موعود تحویل", width: 14, value: (inv, p) => fmtDate(p.promisedDeliveryDate) },
  { key: "actualDeliveryDate", header: "تاریخ تحویل واقعی", width: 14, value: (inv, p) => fmtDate(p.actualDeliveryDate) },
  { key: "stageLabelText", header: "وضعیت مرسوله", width: 16, value: (inv, p) => `${p.stage} - ${stageLabel(p.stage, p.isReturnLoad)}` },
  { key: "isReturnLoad", header: "بار برگشتی", width: 10, value: (inv, p) => (p.isReturnLoad ? "بله" : "") },
  { key: "carrierName", header: "نام باربری", width: 16, value: (inv, p) => p.carrierName || "" },
  { key: "tehranAgentPhone", header: "شماره متصدی تهران", width: 16, value: (inv, p) => p.tehranAgentPhone || "" },
  { key: "receiptNumber", header: "شماره رسید", width: 12, value: (inv, p) => p.receiptNumber || "" },
  { key: "dispatchDate", header: "تاریخ ارسال", width: 14, value: (inv, p) => fmtDate(p.dispatchDate) },
  { key: "freightCost", header: "کرایه", width: 12, value: (inv, p) => p.freightCost ?? "" },
  { key: "insuranceCost", header: "بیمه", width: 12, value: (inv, p) => p.insuranceCost ?? "" },
  { key: "otherCosts", header: "سایر هزینه‌ها", width: 12, value: (inv, p) => p.otherCosts ?? "" },
  { key: "declaredCityCost", header: "خرج شهری", width: 12, value: (inv, p) => p.declaredCityCost ?? "" },
  { key: "agreedFreightCost", header: "کرایه توافقی", width: 14, value: (inv, p) => p.agreedFreightCost ?? "" },
  { key: "agreedCityCost", header: "خرج شهری توافقی", width: 16, value: (inv, p) => p.agreedCityCost ?? "" },
  { key: "extraFreightCost", header: "اضافه کرایه", width: 12, value: (inv, p) => p.extraFreightCost ?? "" },
  { key: "outOfCityExtraFreightCost", header: "اضافه کرایه خارج از شهر", width: 18, value: (inv, p) => p.outOfCityExtraFreightCost ?? "" },
  { key: "vatCost", header: "ارزش افزوده", width: 12, value: (inv, p) => p.vatCost ?? "" },
  { key: "loadingCost", header: "کرایه بارگیری", width: 12, value: (inv, p) => p.loadingCost ?? "" },
  { key: "discount", header: "تخفیف", width: 12, value: (inv, p) => p.discount ?? "" },
  { key: "mainPrice", header: "قیمت اصلی", width: 16, value: (inv, p) => computeMainPrice(p) },
  { key: "damageCost", header: "قیمت خسارت", width: 12, value: (inv, p) => p.damageCost ?? "" },
  {
    key: "totalAmount", header: "جمع کل صورت‌حساب", width: 16,
    value: (inv, p) => computeParcelTotal(p),
  },
  { key: "currency", header: "واحد پول", width: 10, value: (inv, p) => p.currency },
  { key: "leftWarehouseText", header: "خارج شده از انبار", width: 14, value: (inv, p) => (isLeftWarehouse(p) ? "بله" : "خیر") },
  { key: "issueText", header: "کسری/مشکل کالا", width: 30, value: (inv, p) => (p.hasIssue ? `دارد: ${p.issueDescription || ""}` : "ندارد") },
  { key: "partnerName", header: "شرکت شریک (API)", width: 18, value: (inv, p) => inv.partnerCompany?.name || "ثبت دستی" },
];

const DEFAULT_EXPORT_KEYS = EXPORT_COLUMNS.map((c) => c.key);

// ستون‌هایی که شرکت همکار (COMPANY) در خروجی اکسل نمی‌بیند؛ فقط ادمین/کارمند.
const STAFF_ONLY_KEYS = new Set(["bijakNumber", "tehranAgentPhone", "carrierName", "destinationHub", "dispatchDate", "actualDeliveryDate"]);
const columnsFor = (user) => (user?.role === "COMPANY" ? EXPORT_COLUMNS.filter((c) => !STAFF_ONLY_KEYS.has(c.key)) : EXPORT_COLUMNS);

function listExportColumns(req, res) {
  res.json({ columns: columnsFor(req.user).map(({ key, header }) => ({ key, header })) });
}

async function exportInvoicesExcel(req, res) {
  const where = await invoiceWhereFromQuery(req.query, req.user);
  const invoices = await prisma.invoice.findMany({
    where,
    orderBy: { registeredAt: "desc" },
    include: { parcels: true, partnerCompany: { select: { name: true } } },
  });

  const allowed = columnsFor(req.user);
  const requestedKeys = req.query.columns ? req.query.columns.split(",").filter(Boolean) : DEFAULT_EXPORT_KEYS;
  const columns = allowed.filter((c) => requestedKeys.includes(c.key));
  const activeColumns = columns.length ? columns : allowed;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("محموله‌ها");
  sheet.views = [{ rightToLeft: true }];
  sheet.columns = activeColumns.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  sheet.getRow(1).font = { bold: true };

  invoices.forEach((inv) => {
    inv._totals = invoiceTotals(inv.parcels);
    inv.parcels.forEach((p, idx) => {
      const rowData = {};
      activeColumns.forEach((c) => {
        rowData[c.key] = c.value(inv, p);
      });
      const row = sheet.addRow(rowData);

      if (p.hasIssue) {
        row.eachCell((cell) => {
          cell.font = { color: { argb: "FFB00020" } };
        });
      }
    });
  });

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader("Content-Disposition", `attachment; filename="invoices-${Date.now()}.xlsx"`);

  await workbook.xlsx.write(res);
  res.end();
}

module.exports = { exportInvoicesExcel, listExportColumns };
