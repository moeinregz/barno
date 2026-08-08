const prisma = require("../config/prisma");
const { generateTrackingCode } = require("../utils/trackingCode");

// Called by partner sender-companies (e.g. your Visual FoxPro bridge) to
// automatically register a shipment. Authenticated by req.partnerCompany,
// set in middleware/apiKeyAuth.js.
async function createPartnerShipment(req, res) {
  const {
    senderName, senderPhone, senderCity, senderAddress,
    receiverName, receiverPhone, receiverCity, receiverAddress,
    cost, currency, estimatedDeliveryDate, notes,
  } = req.body;

  if (!senderName || !receiverName) {
    return res.status(400).json({ error: "senderName و receiverName الزامی هستند." });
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
      partnerCompanyId: req.partnerCompany.id,
      history: { create: { stage: 1, note: `ثبت خودکار توسط ${req.partnerCompany.name}` } },
    },
  });

  res.status(201).json({
    trackingCode: shipment.trackingCode,
    id: shipment.id,
    message: "محموله با موفقیت ثبت شد.",
  });
}

module.exports = { createPartnerShipment };
