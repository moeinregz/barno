const prisma = require("../config/prisma");
const { showsPakshomaCodes } = require("../utils/freightLabels");

// داده‌های کمکی فرم «ثبت فاکتور» برای ادمین و کارمند (شرکت‌ها، مشتریان، شهرها، باربری‌ها، کالاها، کاربران).
// جدول‌های «اطلاعات پایه» اگر هنوز ساخته نشده باشند، لیست خالی برمی‌گردد (فرم همچنان کار می‌کند).
const safe = async (fn, fallback = []) => { try { return await fn(); } catch { return fallback; } };

async function invoiceLookups(req, res) {
  const [partners, customers, cities, carriers, goods, usedCarriers, users] = await Promise.all([
    safe(() => prisma.partnerCompany.findMany({ select: { id: true, name: true, contactPhone: true }, orderBy: { name: "asc" } })),
    safe(() => prisma.baseCustomer.findMany({ select: { name: true, mobile: true, phone: true, address: true, defFreight: true, defDelivery: true, defInsurance: true }, orderBy: { name: "asc" } })),
    safe(() => prisma.baseCity.findMany({ select: { name: true }, orderBy: { name: "asc" } })),
    safe(() => prisma.baseCarrier.findMany({ select: { name: true }, orderBy: { name: "asc" } })),
    safe(() => prisma.baseGoods.findMany({ select: { name: true, category: true }, orderBy: { name: "asc" } })),
    safe(() => prisma.parcel.findMany({ where: { carrierName: { not: null } }, distinct: ["carrierName"], select: { carrierName: true }, take: 500 })),
    safe(() => prisma.user.findMany({ where: { role: { in: ["ADMIN", "EMPLOYEE"] }, isActive: true }, select: { id: true, name: true }, orderBy: { id: "asc" } })),
  ]);
  const carrierNames = [...new Set([...carriers.map((c) => c.name), ...usedCarriers.map((c) => c.carrierName)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "fa"));
  res.json({
    partners: partners.map((p) => ({ ...p, pakshoma: showsPakshomaCodes(p.id) })), customers, cities: [...new Set(cities.map((c) => c.name))], carriers: carrierNames, goods, users,
  });
}

module.exports = { invoiceLookups };
