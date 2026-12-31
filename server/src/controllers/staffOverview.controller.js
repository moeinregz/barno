const { goodsCategories } = require("../services/goodsCategories");
const { shipmentFilters, receiptRangeFilter } = require("../utils/shipmentFilters");
// انبار (موجودی فعلی) و خلاصه‌ی داشبورد کارکنان.
// «در انبار» یعنی: فاکتور تاییدشده و در VFP ثبت‌شده، و مرسوله هنوز ارسال نشده:
//   عادی: مرحله ۱ ؛ بار برگشتی: مرحله ۱ یا ۲ (بار تحویل گرفته شد) ؛ و isSend=false و تاریخ ارسال (dispatchDate) خالی.
// به‌محض ارسال (isSend / مرحله‌ی ارسال / تاریخ ارسال)، مرسوله خودکار از انبار حذف می‌شود.
const prisma = require("../config/prisma");
const { stageLabel } = require("../utils/stages");

const IN_WAREHOUSE = {
 invoice:{approvalStatus:"APPROVED",pendingFoxproEntry:false},
 OR:[{isReturnLoad:false,stage:1,isSend:false,dispatchDate:null},{isReturnLoad:true,stage:4,returnWarehouseAt:{not:null},returnSentAt:null,isTahvil:false}]
};

function parseItems(raw) {
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}

async function warehouseStock(req, res) {
  const search = String(req.query.search || "").trim();
  // صفحه‌ی انبار: همه‌ی گیرنده‌ها (حتی ارسال‌شده) برای ثبت و تغییر اطلاعات؛ جدیدترین‌ها اول.
  const where = { invoice: { approvalStatus: "APPROVED", pendingFoxproEntry: false } };
  if (req.query.warehouseIssues === "1") where.warehouseIssue = true;
  if (req.query.partnerCompanyId) where.invoice = { ...where.invoice, partnerCompanyId: Number(req.query.partnerCompanyId) };
  if (search) {
    where.AND = [{
      OR: [
        { receiverName: { contains: search } }, { receiverCity: { contains: search } }, { carrierName: { contains: search } }, { receiverPhone: { contains: search } }, { trackingCode: { contains: search } },
        { havaleNumber: { contains: search } }, { bijakNumber: { contains: search } }, { content: { contains: search } }, { items: { contains: search } },
        { invoice: { invoiceNumber: { contains: search } } }, { invoice: { senderName: { contains: search } } },
      ],
    }];
  }
  where.AND = [{OR:[{isReturnLoad:false},{isReturnLoad:true,returnWarehouseAt:{not:null}}]},...(where.AND || []), ...shipmentFilters({ ...req.query, search: "" }), ...await receiptRangeFilter(prisma, req.query)];
  const rows = await prisma.parcel.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3000,
    include: { invoice: { select: { id: true, invoiceNumber: true, senderName: true, companyName: true, partnerCompanyId: true, registeredAt: true } } },
  });
  const now = Date.now();
  const parcels = rows.map((p) => {
    const since = p.invoice?.registeredAt || p.createdAt;
    return {
      returnWarehouseAt:p.returnWarehouseAt,returnSentAt:p.returnSentAt,returnDriver:p.returnDriver,warehouseIssue: p.warehouseIssue, id: p.id, invoiceId: p.invoiceId, invoiceNumber: p.invoice?.invoiceNumber, senderName: p.pickupSender || p.invoice?.senderName, companyName: p.invoice?.companyName,
      trackingCode: p.trackingCode, havaleNumber: p.havaleNumber, bijakNumber: p.bijakNumber,
      receiverName: p.receiverName, receiverPhone: p.receiverPhone, receiverCity: p.receiverCity, destinationHub: p.destinationHub,
      items: parseItems(p.items), content: p.content, goodsQuantity: p.goodsQuantity, goodsValue: p.goodsValue,
      paymentMethod: p.paymentMethod, deliveryMethod: p.deliveryMethod, isReturnLoad: p.isReturnLoad, returnKind: p.returnKind, returnDetail: p.returnDetail, stage: p.stage, hasIssue: p.hasIssue && !p.issueResolved,
      // فیلدهای کشوی انبار (کلیک روی گیرنده)
      invoice: { invoiceNumber: p.invoice?.invoiceNumber }, stageLabel: stageLabel(p.stage, p.isReturnLoad), foxproRowId: p.foxproRowId,
      warehouseExitMode:p.warehouseExitMode, carrierName: p.carrierName, receiptNumber: p.receiptNumber, notes: p.notes, settleByUnloader: p.settleByUnloader, promisedDeliveryDate: p.promisedDeliveryDate, promisedDeliveryNote: p.promisedDeliveryNote,
      carrierReceiptUrl: p.carrierReceiptUrl, deliveryProofPhotoUrl: p.deliveryProofPhotoUrl,
      isSend: p.isSend, dispatchDate: p.dispatchDate, arrivedAtDestination: p.arrivedAtDestination, arrivedDate: p.arrivedDate,
      isTahvil: p.isTahvil, actualDeliveryDate: p.actualDeliveryDate,
      checkinTime: p.checkinTime, checkoutTime: p.checkoutTime, vehicleType: p.vehicleType, vehiclePlate: p.vehiclePlate,
      carrierFreightCost: p.carrierFreightCost, carrierOtherCosts: p.carrierOtherCosts, carrierCityCost: p.carrierCityCost,
      declaredCarrierFreightCost: p.declaredCarrierFreightCost, declaredCarrierOtherCosts: p.declaredCarrierOtherCosts, declaredCarrierCityCost: p.declaredCarrierCityCost,
      since, daysInWarehouse: Math.max(0, Math.floor((now - new Date(since).getTime()) / 86400000)),
    };
  });
  const byCity = {};
  let totalQty = 0, totalValue = 0;
  for (const p of parcels) {
    const city = p.receiverCity || "بدون شهر";
    byCity[city] = (byCity[city] || 0) + 1;
    totalQty += Number(p.goodsQuantity) || 0;
    totalValue += Number(p.goodsValue) || 0;
  }
  const categories = await goodsCategories(prisma);
  for (const parcel of parcels) parcel.goodsCategories = categories(parcel);
  res.json({
    parcels, truncated: rows.length >= 3000,
    summary: { receivers: parcels.length, totalQty, totalValue, byCity: Object.entries(byCity).sort((a, b) => b[1] - a[1]).map(([city, count]) => ({ city, count })) },
  });
}

async function staffSummary(req, res) {
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  const approved = { approvalStatus: "APPROVED", pendingFoxproEntry: false };
  const sent = { invoice: approved, isSend: true, OR: [{ isReturnLoad: false, stage: 2 }, { isReturnLoad: true, stage: 3 }] };
  const arrived = { invoice: approved, OR: [{ isReturnLoad: false, stage: 3 }, { isReturnLoad: true, stage: 4 }] };
  const [inWarehouse, inTransit, arrivedWaiting, registeredToday, pendingApprovals, pendingFoxpro, paymentRequests, openIssues] = await Promise.all([
    prisma.parcel.count({ where: IN_WAREHOUSE }),
    prisma.parcel.count({ where: sent }),
    prisma.parcel.count({ where: arrived }),
    prisma.parcel.count({ where: { createdAt: { gte: sod }, invoice: approved } }),
    prisma.invoice.count({ where: { approvalStatus: "PENDING" } }),
    prisma.invoice.count({ where: { approvalStatus: "APPROVED", pendingFoxproEntry: true } }),
    req.user?.role === "ADMIN" ? prisma.invoice.count({ where: { paymentStatus: "UNPAID", paymentRequestedAt: { not: null } } }) : Promise.resolve(null),
    prisma.parcel.count({ where: { issues: { some: {} }, issueResolved: false } }),
  ]);
  res.json({ inWarehouse, inTransit, arrivedWaiting, registeredToday, pendingApprovals, pendingFoxpro, paymentRequests, openIssues });
}

module.exports = { warehouseStock, staffSummary, IN_WAREHOUSE };
