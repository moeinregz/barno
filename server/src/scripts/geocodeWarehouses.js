// اسکریپت یک‌بارمصرف: لیست ۴۵۶ شهرستانی که در آن‌ها تخلیه بار داریم
// (server/src/data/unloadingWarehouseCities.json - از فایل اکسل ورودی
// ساخته شده) را می‌خواند، هرکدام را با API جستجوی map.ir به مختصات
// مرکز شهر تبدیل می‌کند، و در جدول UnloadingWarehouse ذخیره/به‌روزرسانی
// می‌کند. بعد از این، هر آدرس از پنل «انبارهای تخلیه بار» قابل ویرایش
// دستی است - این اسکریپت فقط برای پر کردن اولیه یا تازه‌سازی گروهی است.
//
// روش اجرا (روی سرور یا لوکال، جایی که هم اتصال اینترنت هم دسترسی به
// دیتابیس وجود دارد):
//   1) مقدار NESHAN_API_KEY را در فایل server/.env قرار دهید.
//   2) npm run geocode:warehouses
//
// می‌توانید چند بار اجرا کنید - فقط ردیف‌هایی که مختصات ندارند (یا با
// --force اجرا شود) دوباره geocode می‌شوند، پس هزینه‌ی API برای ردیف‌های
// قبلاً موفق دوباره پرداخت نمی‌شود.

require("dotenv").config();
const prisma = require("../config/prisma");
const { geocodeText } = require("../services/neshan.service");
const cities = require("../data/unloadingWarehouseCities.json");

const FORCE = process.argv.includes("--force");
// فاصله بین درخواست‌ها - برای رعایت محدودیت نرخ درخواست نشان. طبق اجرای
// واقعی، ۲۵۰ میلی‌ثانیه برای پلن فعلی خیلی کم بود و تقریباً همه با خطای
// «rate exceeded» مواجه شدند (که حالا سرویس خودش هم چند بار retry می‌کند،
// ولی فاصله‌ی پایه را هم بالاتر بردیم تا از اول کمتر بهش بخوریم).
// می‌توانید با --delay=2000 مقدار دیگری هم بدهید.
const delayArg = process.argv.find((a) => a.startsWith("--delay="));
const DELAY_MS = delayArg ? Number(delayArg.split("=")[1]) : 1500;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log(`شروع geocode برای ${cities.length} شهرستان${FORCE ? " (--force: همه دوباره geocode می‌شوند)" : ""}...`);

  let done = 0;
  let failed = 0;
  let skipped = 0;

  for (const { province, city, isMain } of cities) {
    const existing = await prisma.unloadingWarehouse.findFirst({
      where: { province, city },orderBy:[{active:"desc"},{defaultForCity:"desc"},{id:"asc"}],
    });

    if(existing?.active===false)continue;
    if (existing && existing.lat != null && existing.lng != null && !FORCE) {
      skipped++;
      continue;
    }

    try {
      // چون province/city به‌صورت فیلد جدا هم فرستاده می‌شود، ترتیب متن آدرس
      // اهمیت کمتری دارد، ولی «شهرستان، استان» را برای خوانایی نگه می‌داریم.
      const result = await geocodeText(`${city}، ${province}`, { province, city });
      if (!result) {
        console.warn(`⚠️  نتیجه‌ای برای «${city} (${province})» پیدا نشد.`);
        failed++;
        await prisma.unloadingWarehouse.upsert({
          where: { id: existing?.id ?? -1 },
          update: { isMain },
          create: { province, city, isMain },
        });
        continue;
      }

      await prisma.unloadingWarehouse.upsert({
        where: { id: existing?.id ?? -1 },
        update: {
          isMain,
          lat: result.lat,
          lng: result.lng,
          // اگر قبلاً آدرس دستی وارد شده، دست‌نخورده می‌ماند.
          address: existing?.address || result.address || `${city}، ${province}`,
          geocodedAt: new Date(),
        },
        create: {
          province,
          city,
          isMain,
          lat: result.lat,
          lng: result.lng,
          address: result.address || `${city}، ${province}`,
          geocodedAt: new Date(),
        },
      });
      done++;
      if (done % 20 === 0) console.log(`... ${done} انبار geocode شد`);
    } catch (err) {
      console.error(`❌ خطا برای «${city} (${province})»: ${err.message}`);
      failed++;
    }

    await sleep(DELAY_MS);
  }

  console.log(`\nپایان. موفق: ${done} | ناموفق: ${failed} | رد شده (قبلاً داشت): ${skipped}`);
  if (failed > 0) {
    console.log("برای ردیف‌های ناموفق، از پنل «انبارهای تخلیه بار» می‌توانید دستی آدرس/مختصات بگذارید یا دوباره از دکمه‌ی «geocode مجدد» تلاش کنید.");
  }
}

run()
  .catch((err) => {
    console.error("اجرای اسکریپت با خطا متوقف شد:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
