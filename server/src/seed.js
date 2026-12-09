require("dotenv").config();
const bcrypt = require("bcryptjs");
const prisma = require("./config/prisma");
const { generateApiKey } = require("./utils/apiKey");
const { generateTrackingCode } = require("./utils/trackingCode");
const { generateTicketCode } = require("./utils/ticketCode");

async function main() {
  const adminUsername = process.env.ADMIN_USERNAME || "admin";
  const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe123!";
  const adminName = process.env.ADMIN_NAME || "مدیر سیستم";

  const existingAdmin = await prisma.user.findUnique({ where: { username: adminUsername } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: adminName,
        username: adminUsername,
        phone: "09120000000",
        password: await bcrypt.hash(adminPassword, 10),
        role: "ADMIN",
      },
    });
    console.log(`✅ ادمین ساخته شد -> نام کاربری: ${adminUsername} | رمز: ${adminPassword}`);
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

  const employeeUsername = "employee";
  const existingEmployee = await prisma.user.findUnique({ where: { username: employeeUsername } });
  if (!existingEmployee) {
    await prisma.user.create({
      data: {
        name: "کارمند نمونه",
        username: employeeUsername,
        phone: "09120000001",
        password: await bcrypt.hash("Employee123!", 10),
        role: "EMPLOYEE",
      },
    });
    console.log(`✅ کاربر کارمند نمونه ساخته شد -> نام کاربری: ${employeeUsername} | رمز: Employee123!`);
  }

  const companyUsername = "company";
  const existingCompanyUser = await prisma.user.findUnique({ where: { username: companyUsername } });
  if (!existingCompanyUser) {
    await prisma.user.create({
      data: {
        name: "کاربر شرکت نمونه باربری",
        username: companyUsername,
        phone: "09120000002",
        password: await bcrypt.hash("Company123!", 10),
        role: "COMPANY",
        partnerCompanyId: partner.id,
      },
    });
    console.log(`✅ کاربر شرکت همکار نمونه ساخته شد -> نام کاربری: ${companyUsername} | رمز: Company123!`);
  }

  const hubCount = await prisma.destinationHub.count();
  if (hubCount === 0) {
    await prisma.destinationHub.createMany({
      data: [
        { city: "مشهد", hubName: "پایانه باربری شرق - مشهد" },
        { city: "شیراز", hubName: "پایانه باربری جنوب - شیراز" },
        { city: "اصفهان", hubName: "پایانه باربری مرکز - اصفهان" },
        { city: "تبریز", hubName: "پایانه باربری شمال‌غرب - تبریز" },
      ],
    });
    console.log("✅ چند مقصد باربری نمونه (پنل مسیریاب) ساخته شد.");
  }

  const invoiceCount = await prisma.invoice.count();
  if (invoiceCount === 0) {
    // Invoice 1: a single receiver, still in the warehouse.
    await createInvoiceWithParcels({
      invoiceNumber: "INV-1001",
      companyName: partner.name,
      partnerCompanyId: partner.id,
      senderName: "علی محمدی",
      senderCity: "تهران",
      parcels: [
        {
          receiverName: "رضا احمدی", receiverPhone: "09150000001", receiverCity: "مشهد",
          destinationHub: "پایانه باربری شرق - مشهد", content: "لوازم برقی",
          goodsQuantity: 3, goodsValue: 4500000, paymentMethod: "PREPAID", stage: 1,
          freightCost: 1200000, insuranceCost: 50000, agreedFreightCost: 1200000,
        },
      ],
    });

    // Invoice 2: the multi-receiver / multi-parcel example this feature was
    // built for - one company invoice, two different receivers, each with
    // their own content, cost, and status.
    await createInvoiceWithParcels({
      invoiceNumber: "INV-1002",
      companyName: partner.name,
      partnerCompanyId: partner.id,
      senderName: "شرکت بازرگانی پارس",
      senderCity: "اصفهان",
      parcels: [
        {
          receiverName: "فروشگاه کوروش", receiverPhone: "09170000002", receiverCity: "شیراز",
          destinationHub: "پایانه باربری جنوب - شیراز", content: "پوشاک",
          goodsQuantity: 12, goodsValue: 9000000, paymentMethod: "POSTPAID", stage: 3,
          carrierName: "باربری ایران‌پیک", tehranAgentPhone: "02100000003", receiptNumber: "R-55210",
          dispatchDate: new Date(), bijakNumber: "BJ-4410",
          freightCost: 3500000, insuranceCost: 120000, declaredCityCost: 250000,
          agreedFreightCost: 3400000, agreedCityCost: 250000,
        },
        {
          receiverName: "سوپرمارکت رفاه", receiverPhone: "09170000003", receiverCity: "شیراز",
          destinationHub: "پایانه باربری جنوب - شیراز", content: "لوازم بهداشتی",
          goodsQuantity: 6, goodsValue: 2200000, paymentMethod: "PREPAID", stage: 2,
          carrierName: "باربری ایران‌پیک", tehranAgentPhone: "02100000003",
          freightCost: 900000, insuranceCost: 40000, agreedFreightCost: 900000,
          hasIssue: true, issueDescription: "یک کارتن در حین بارگیری آسیب دیده است.",
        },
      ],
    });

    // Invoice 3: fully delivered, single receiver.
    await createInvoiceWithParcels({
      invoiceNumber: "INV-1003",
      companyName: partner.name,
      partnerCompanyId: partner.id,
      senderName: "مریم رضایی",
      senderCity: "تبریز",
      parcels: [
        {
          receiverName: "سارا کریمی", receiverPhone: "09140000004", receiverCity: "تهران",
          content: "کتاب", goodsQuantity: 1, goodsValue: 350000, paymentMethod: "PREPAID", stage: 4,
          carrierName: "باربری تیپاکس", tehranAgentPhone: "02100000005", receiptNumber: "R-99120",
          dispatchDate: new Date(), actualDeliveryDate: new Date(), bijakNumber: "BJ-4411",
          freightCost: 850000, agreedFreightCost: 850000,
        },
      ],
    });

    console.log("✅ چند فاکتور نمونه (شامل یک فاکتور با چند گیرنده) ساخته شد.");
  }

  const pendingCount = await prisma.invoice.count({ where: { approvalStatus: "PENDING" } });
  if (pendingCount === 0) {
    await createInvoiceWithParcels({
      invoiceNumber: "INV-1004",
      companyName: partner.name,
      partnerCompanyId: partner.id,
      senderName: "شرکت نمونه باربری",
      senderCity: "تهران",
      approvalStatus: "PENDING",
      parcels: [
        {
          receiverName: "حسین ملکی", receiverPhone: "09190000005", receiverCity: "کرمان",
          content: "لوازم اداری", goodsQuantity: 2, goodsValue: 1500000, paymentMethod: "PREPAID", stage: 1,
          freightCost: 600000,
        },
      ],
    });
    console.log("✅ یک درخواست نمونه در انتظار تایید ساخته شد (INV-1004).");
  }

  const ticketCount = await prisma.ticket.count();
  if (ticketCount === 0) {
    const sampleParcel = await prisma.parcel.findFirst({ where: { invoice: { partnerCompanyId: partner.id } } });
    const ticketCode = await generateTicketCode();

    await prisma.ticket.create({
      data: {
        ticketCode,
        title: "تأخیر در تحویل بار به مشهد",
        priority: "HIGH",
        status: "OPEN",
        partnerCompanyId: partner.id,
        parcelId: sampleParcel?.id || null,
        receiverName: sampleParcel?.receiverName || "رضا احمدی",
        receiverPhone: sampleParcel?.receiverPhone || "09150000001",
        destinationCity: sampleParcel?.receiverCity || "مشهد",
        messages: {
          create: {
            senderType: "COMPANY",
            senderName: partner.name,
            message: "سلام، این محموله طبق موعود تحویل داده نشده، لطفاً پیگیری کنید.",
          },
        },
      },
    });
    console.log("✅ یک تیکت نمونه ساخته شد.");
  }
}

async function createInvoiceWithParcels({ invoiceNumber, companyName, partnerCompanyId, senderName, senderCity, parcels, approvalStatus }) {
  const parcelsData = [];
  for (const p of parcels) {
    const trackingCode = await generateTrackingCode();
    parcelsData.push({
      trackingCode,
      currency: "ریال",
      ...p,
      history: { create: { stage: p.stage, note: "داده نمونه" } },
    });
  }

  return prisma.invoice.create({
    data: {
      invoiceNumber,
      companyName,
      partnerCompanyId,
      senderName,
      senderCity,
      approvalStatus: approvalStatus || "APPROVED",
      parcels: { create: parcelsData },
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
