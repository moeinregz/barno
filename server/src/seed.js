require("dotenv").config();
const bcrypt = require("bcryptjs");
const prisma = require("./config/prisma");
const { generateApiKey } = require("./utils/apiKey");
const { generateTrackingCode } = require("./utils/trackingCode");

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@example.com";
  const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  const adminName = process.env.ADMIN_NAME || "مدیر سیستم";

  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: adminName,
        email: adminEmail,
        password: await bcrypt.hash(adminPassword, 10),
        role: "ADMIN",
      },
    });
    console.log(`✅ ادمین ساخته شد -> ایمیل: ${adminEmail} | رمز: ${adminPassword}`);
  } else {
    console.log("ℹ️  ادمین از قبل وجود دارد، رد شد.");
  }

  let partner = await prisma.partnerCompany.findFirst({ where: { name: "شرکت نمونه باربری" } });
  if (!partner) {
    partner = await prisma.partnerCompany.create({
      data: { name: "شرکت نمونه باربری", apiKey: generateApiKey(), contactPhone: "021-00000000" },
    });
    console.log(`✅ شرکت شریک نمونه ساخته شد -> API Key: ${partner.apiKey}`);
  }

  const shipmentCount = await prisma.shipment.count();
  if (shipmentCount === 0) {
    const samples = [
      { senderName: "علی محمدی", receiverName: "رضا احمدی", senderCity: "تهران", receiverCity: "مشهد", cost: 1200000, stage: 1 },
      { senderName: "شرکت بازرگانی پارس", receiverName: "فروشگاه کوروش", senderCity: "اصفهان", receiverCity: "شیراز", cost: 3500000, stage: 3 },
      { senderName: "مریم رضایی", receiverName: "سارا کریمی", senderCity: "تبریز", receiverCity: "تهران", cost: 850000, stage: 5 },
    ];

    for (const s of samples) {
      const trackingCode = await generateTrackingCode();
      await prisma.shipment.create({
        data: {
          ...s,
          trackingCode,
          currency: "تومان",
          partnerCompanyId: partner.id,
          history: { create: { stage: s.stage, note: "داده نمونه" } },
        },
      });
    }
    console.log("✅ چند محموله نمونه ساخته شد.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
