const { customAlphabet } = require("nanoid");
const prisma = require("../config/prisma");

// No 0/O/1/I to avoid confusion when a customer reads the code aloud on the phone.
const nanoid = customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 8);

async function generateTrackingCode() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `CRG-${nanoid()}`;
    const existing = await prisma.shipment.findUnique({ where: { trackingCode: code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique tracking code, please retry.");
}

module.exports = { generateTrackingCode };
