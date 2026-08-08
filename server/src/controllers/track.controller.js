const prisma = require("../config/prisma");
const { stageLabel, STAGE_COUNT } = require("../utils/stages");

// Public endpoint - anyone with the tracking code can check status.
// Deliberately leaves out cost and full addresses for privacy; add fields
// here if your business wants customers to see more.
async function trackShipment(req, res) {
  const code = req.params.code.trim().toUpperCase();

  const shipment = await prisma.shipment.findUnique({
    where: { trackingCode: code },
    include: { history: { orderBy: { changedAt: "asc" } } },
  });

  if (!shipment) {
    return res.status(404).json({ error: "کد رهگیری یافت نشد. لطفاً کد را بررسی کنید." });
  }

  res.json({
    trackingCode: shipment.trackingCode,
    senderName: shipment.senderName,
    senderCity: shipment.senderCity,
    receiverName: shipment.receiverName,
    receiverCity: shipment.receiverCity,
    registeredAt: shipment.registeredAt,
    estimatedDeliveryDate: shipment.estimatedDeliveryDate,
    actualDeliveryDate: shipment.actualDeliveryDate,
    stage: shipment.stage,
    stageLabel: stageLabel(shipment.stage),
    stageCount: STAGE_COUNT,
    history: shipment.history.map((h) => ({
      stage: h.stage,
      stageLabel: stageLabel(h.stage),
      note: h.note,
      changedAt: h.changedAt,
    })),
  });
}

module.exports = { trackShipment };
