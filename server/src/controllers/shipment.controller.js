const ExcelJS = require("exceljs");
const prisma = require("../config/prisma");
const { generateTrackingCode } = require("../utils/trackingCode");
const { stageLabel, isValidStage } = require("../utils/stages");

function shipmentWhereFromQuery(query) {
  const { search, stage, from, to, partnerCompanyId } = query;
  const where = {};

  if (search) {
    where.OR = [
      { trackingCode: { contains: search } },
      { senderName: { contains: search } },
      { receiverName: { contains: search } },
      { senderPhone: { contains: search } },
      { receiverPhone: { contains: search } },
    ];
  }

  if (stage) where.stage = Number(stage);
  if (partnerCompanyId) where.partnerCompanyId = Number(partnerCompanyId);

  if (from || to) {
    where.registeredAt = {};
    if (from) where.registeredAt.gte = new Date(from);
    if (to) where.registeredAt.lte = new Date(to);
  }

  return where;
}

async function listShipments(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 20, 100);
  const where = shipmentWhereFromQuery(req.query);

  const [items, total] = await Promise.all([
    prisma.shipment.findMany({
      where,
      orderBy: { registeredAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { partnerCompany: { select: { name: true } } },
    }),
    prisma.shipment.count({ where }),
  ]);

  const withLabel = items.map((s) => ({ ...s, stageLabel: stageLabel(s.stage) }));

  res.json({ items: withLabel, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
}

async function getShipment(req, res) {
  const id = Number(req.params.id);
  const shipment = await prisma.shipment.findUnique({
    where: { id },
    include: {
      partnerCompany: { select: { name: true } },
      history: { orderBy: { changedAt: "asc" } },
    },
  });

  if (!shipment) return res.status(404).json({ error: "محموله پیدا نشد." });

  res.json({ shipment: { ...shipment, stageLabel: stageLabel(shipment.stage) } });
}

async function createShipment(req, res) {
  const {
    senderName, senderPhone, senderCity, senderAddress,
    receiverName, receiverPhone, receiverCity, receiverAddress,
    cost, currency, estimatedDeliveryDate, notes,
  } = req.body;

  if (!senderName || !receiverName) {
    return res.status(400).json({ error: "نام فرستنده و گیرنده الزامی است." });
  }

  const trackingCode = await generateTrackingCode();

  const shipment = await prisma.shipment.create({
    data: {
      trackingCode,
      senderName, senderPhone, senderCity, senderAddress,
      receiverName, receiverPhone, receiverCity, receiverAddress,
      cost: cost ? Number(cost) : 0,
      currency: currency || undefined,
      estimatedDeliveryDate: estimatedDeliveryDate ? new Date(estimatedDeliveryDate) : null,
      notes,
      stage: 1,
      createdByUserId: req.user?.id || null,
      history: { create: { stage: 1, note: "ثبت اولیه بار" } },
    },
  });

  res.status(201).json({ shipment });
}

async function updateShipmentStatus(req, res) {
  const id = Number(req.params.id);
  const { stage, note } = req.body;
  const stageNum = Number(stage);

  if (!isValidStage(stageNum)) {
    return res.status(400).json({ error: "مرحله باید عددی بین ۱ تا ۵ باشد." });
  }

  const existing = await prisma.shipment.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "محموله پیدا نشد." });

  const data = { stage: stageNum, history: { create: { stage: stageNum, note } } };
  if (stageNum === 5 && !existing.actualDeliveryDate) {
    data.actualDeliveryDate = new Date();
  }

  const shipment = await prisma.shipment.update({ where: { id }, data });

  res.json({ shipment: { ...shipment, stageLabel: stageLabel(shipment.stage) } });
}

async function exportShipmentsExcel(req, res) {
  const where = shipmentWhereFromQuery(req.query);
  const shipments = await prisma.shipment.findMany({
    where,
    orderBy: { registeredAt: "desc" },
    include: { partnerCompany: { select: { name: true } } },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("محموله‌ها");
  sheet.views = [{ rightToLeft: true }];

  sheet.columns = [
    { header: "کد رهگیری", key: "trackingCode", width: 16 },
    { header: "نام فرستنده", key: "senderName", width: 20 },
    { header: "شماره فرستنده", key: "senderPhone", width: 16 },
    { header: "نام گیرنده", key: "receiverName", width: 20 },
    { header: "شماره گیرنده", key: "receiverPhone", width: 16 },
    { header: "شهر مبدا", key: "senderCity", width: 14 },
    { header: "شهر مقصد", key: "receiverCity", width: 14 },
    { header: "تاریخ ثبت", key: "registeredAt", width: 18 },
    { header: "تاریخ تخمینی تحویل", key: "estimatedDeliveryDate", width: 18 },
    { header: "تاریخ تحویل واقعی", key: "actualDeliveryDate", width: 18 },
    { header: "هزینه", key: "cost", width: 14 },
    { header: "واحد پول", key: "currency", width: 10 },
    { header: "مرحله", key: "stage", width: 10 },
    { header: "وضعیت", key: "stageLabelText", width: 20 },
    { header: "شرکت فرستنده (شریک)", key: "partnerName", width: 20 },
  ];
  sheet.getRow(1).font = { bold: true };

  shipments.forEach((s) => {
    sheet.addRow({
      trackingCode: s.trackingCode,
      senderName: s.senderName,
      senderPhone: s.senderPhone || "",
      receiverName: s.receiverName,
      receiverPhone: s.receiverPhone || "",
      senderCity: s.senderCity || "",
      receiverCity: s.receiverCity || "",
      registeredAt: s.registeredAt.toISOString().slice(0, 10),
      estimatedDeliveryDate: s.estimatedDeliveryDate ? s.estimatedDeliveryDate.toISOString().slice(0, 10) : "",
      actualDeliveryDate: s.actualDeliveryDate ? s.actualDeliveryDate.toISOString().slice(0, 10) : "",
      cost: s.cost,
      currency: s.currency,
      stage: s.stage,
      stageLabelText: stageLabel(s.stage),
      partnerName: s.partnerCompany?.name || "ثبت دستی",
    });
  });

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader("Content-Disposition", `attachment; filename="shipments-${Date.now()}.xlsx"`);

  await workbook.xlsx.write(res);
  res.end();
}

module.exports = {
  listShipments,
  getShipment,
  createShipment,
  updateShipmentStatus,
  exportShipmentsExcel,
};
