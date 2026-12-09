// اسکریپت یک‌بارمصرف: قبلاً به‌اشتباه ۱۷۴ «شهر اقماری» هم علاوه بر ۲۸۲ شهر
// اصلی توی جدول UnloadingWarehouse سید شده بود. طبق تأیید شما، فقط همون
// ۲۸۲ شهر اصلی (isMain: true) واقعاً انبار تخلیه بار دارن، پس این اسکریپت
// همه‌ی ردیف‌های isMain=false رو پاک می‌کنه.
//
// اجرا:
//   node src/scripts/removeSatelliteWarehouses.js
//
// (فایل src/data/unloadingWarehouseCities.json هم از قبل فقط به همین ۲۸۲
// تا محدود شده، پس اگه بعداً دوباره npm run geocode:warehouses بزنید،
// شهرهای اقماری دیگه برنمی‌گردن.)

require("dotenv").config();
const prisma = require("../config/prisma");

async function main() {
  const toDelete = await prisma.unloadingWarehouse.findMany({
    where: { isMain: false },
    select: { id: true, province: true, city: true },
  });

  console.log(`${toDelete.length} شهر اقماری برای حذف پیدا شد.`);
  if (toDelete.length === 0) {
    console.log("چیزی برای حذف نیست - همین الان هم فقط شهرهای اصلی موجودن.");
    return;
  }

  const result = await prisma.unloadingWarehouse.deleteMany({ where: { isMain: false } });
  console.log(`✅ ${result.count} ردیف حذف شد.`);

  const remaining = await prisma.unloadingWarehouse.count();
  console.log(`تعداد باقی‌مانده در جدول: ${remaining} (باید ۲۸۲ باشد).`);
}

main()
  .catch((err) => {
    console.error("❌ خطا در حذف شهرهای اقماری:", err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
