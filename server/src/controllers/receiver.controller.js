const prisma = require("../config/prisma");
const { lookupCallerIdentity } = require("../services/callerIdentity");

async function callerName(req, res) {
  res.set("Cache-Control", "private, no-store");
  try {
    const result = await lookupCallerIdentity(prisma, req.user, req.body?.phone);
    if (result.status !== 200) return res.status(result.status).json({ error: "شما اجازه دسترسی به این بخش را ندارید." });
    res.json(result.body);
  } catch {
    // Do not print the caller number or Prisma bind parameters to logs.
    console.error("Caller identity lookup failed");
    res.status(500).json({ error: "خطا در شناسایی گیرنده." });
  }
}

// Powers the "search receiver, click it, auto-fill carrier" feature on the
// shipment form.
// پیدا کردن گیرنده‌ی قبلی از روی شماره‌ی موبایل (برای پر شدن خودکار نام در فرم ثبت فاکتور).
async function lookupByPhone(req, res) {
  const raw = String(req.query.phone || "").replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0)).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, "");
  if (raw.length < 10) return res.json({ receiver: null });
  const tail = raw.slice(-10); // 9123456789 (با/بدون صفر یا 98 اول)
  const variants = [...new Set([raw, `0${tail}`, tail, `98${tail}`])];
  const parcel = await prisma.parcel.findFirst({
    where: { receiverPhone: { in: variants } },
    orderBy: { id: "desc" },
    select: { receiverName: true, receiverCity: true, receiverAddress: true, customerCode: true },
  });
  if (parcel?.receiverName) return res.json({ receiver: { name: parcel.receiverName, city: parcel.receiverCity, address: parcel.receiverAddress, customerCode: parcel.customerCode } });
  const profile = await prisma.receiverProfile.findFirst({ where: { phone: { in: variants } }, orderBy: { updatedAt: "desc" } });
  res.json({ receiver: profile ? { name: profile.name, city: profile.city, address: profile.address } : null });
}

async function searchReceivers(req, res) {
  const q = (req.query.q || "").trim();
  if (q.length < 2) return res.json({ receivers: [] });

  const receivers = await prisma.receiverProfile.findMany({
    where: {
      OR: [
        { name: { contains: q } },
        { phone: { contains: q } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });

  res.json({ receivers });
}

// Called after a shipment is created/updated so the next shipment to the
// same receiver can auto-fill their info + carrier. Matches by phone when
// available (more reliable than name), otherwise falls back to name.
async function upsertReceiverFromShipment(shipment) {
  if (!shipment.receiverName) return;

  const carrierFields = shipment.carrierName
    ? { lastCarrierName: shipment.carrierName, lastTehranAgentPhone: shipment.tehranAgentPhone || null }
    : {};

  const data = {
    name: shipment.receiverName,
    city: shipment.receiverCity || null,
    address: shipment.receiverAddress || null,
    ...carrierFields,
  };

  if (shipment.receiverPhone) {
    await prisma.receiverProfile.upsert({
      where: { phone: shipment.receiverPhone },
      update: data,
      create: { ...data, phone: shipment.receiverPhone },
    });
    return;
  }

  const existing = await prisma.receiverProfile.findFirst({
    // هم‌نام بودن کافی نیست: همان نام در شهر/استان دیگر یک گیرنده‌ی دیگر است.
    where: { name: shipment.receiverName, phone: null, city: shipment.receiverCity || null },
  });
  if (existing) {
    await prisma.receiverProfile.update({ where: { id: existing.id }, data });
  } else {
    await prisma.receiverProfile.create({ data });
  }
}

// Admin can pin a permanent default carrier for a receiver (separate from
// "whatever carrier was used last time").
async function setDefaultCarrier(req, res) {
  const id = Number(req.params.id);
  const { defaultCarrierName, defaultTehranAgentPhone } = req.body;

  const receiver = await prisma.receiverProfile.update({
    where: { id },
    data: { defaultCarrierName: defaultCarrierName || null, defaultTehranAgentPhone: defaultTehranAgentPhone || null },
  });

  res.json({ receiver });
}

module.exports = { callerName, lookupByPhone, searchReceivers, upsertReceiverFromShipment, setDefaultCarrier };
