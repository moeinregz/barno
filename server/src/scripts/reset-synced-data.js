// پاک‌کردن فاکتورها تا از فاکس‌پرو دوباره کامل sync شوند. برگشت‌ناپذیر است؛ قبلش حتماً از دیتابیس بکاپ بگیرید.
//
// بدون --yes فقط «گزارش» می‌دهد (چه چیزی پاک می‌شود) و چیزی را پاک نمی‌کند:
//   node src/scripts/reset-synced-data.js                      گزارش همه‌ی فاکتورها
//   node src/scripts/reset-synced-data.js --only-synced        گزارش فقط فاکتورهای شرکت‌های عامل sync (externalCode دارند)
//   node src/scripts/reset-synced-data.js --yes                پاک‌کردن همه‌ی فاکتورها
//   node src/scripts/reset-synced-data.js --only-synced --yes  پاک‌کردن فقط فاکتورهای آمده از فاکس‌پرو
// (از پوشه‌ی server اجرا کنید؛ قبلش agent و ترجیحاً سرور Express را متوقف کنید.)
//
// دست‌نخورده می‌ماند: کاربرها، شرکت‌های طرف قرارداد و apiKey آن‌ها، انبارهای تخلیه، تنظیمات پیامک،
// واریزی‌های صندوق مالی (DEPOSIT).
// پاک می‌شود: فاکتورها + مرسوله‌های داخلشان (Cascade) + تسویه‌های (SETTLEMENT) مربوط.
// با پاک‌شدن فاکتور این اطلاعات که فقط روی سایت ثبت شده‌اند هم از بین می‌رود و از فاکس‌پرو برنمی‌گردد:
//   وضعیت پرداخت/تسویه، رسیدهای صادرشده، فاکتورهای ثبت‌شده از خود سایت (منتظر ورود در VFP)،
//   پلاک ماشین، باربری، شماره نماینده‌ی تهران، خرج شهری توافقی، کدهای تحویل و هرچه دستی ویرایش شده.
require("dotenv").config();
const prisma = require("../config/prisma");

const YES = process.argv.includes("--yes");
const ONLY_SYNCED = process.argv.includes("--only-synced");
const syncedWhere = { partnerCompany: { externalCode: { not: null } } };
const invoiceWhere = ONLY_SYNCED ? syncedWhere : {};

async function main() {
  const [total, fromAgent, pending, paid, issued, parcels, withPlate, withCarrier, settlements] = await Promise.all([
    prisma.invoice.count({ where: invoiceWhere }),
    prisma.invoice.count({ where: { ...invoiceWhere, ...syncedWhere } }),
    prisma.invoice.count({ where: { ...invoiceWhere, pendingFoxproEntry: true } }),
    prisma.invoice.count({ where: { ...invoiceWhere, paymentStatus: "PAID" } }),
    prisma.invoice.count({ where: { ...invoiceWhere, receiptStatus: "ISSUED" } }),
    prisma.parcel.count({ where: { invoice: invoiceWhere } }),
    prisma.parcel.count({ where: { invoice: invoiceWhere, vehiclePlate: { not: null } } }),
    prisma.parcel.count({ where: { invoice: invoiceWhere, carrierName: { not: null } } }),
    prisma.fundTransaction.count({ where: { type: "SETTLEMENT", ...(ONLY_SYNCED ? { invoice: syncedWhere } : {}) } }),
  ]);
  const manual = total - fromAgent;

  console.log(`\nحالت: ${ONLY_SYNCED ? "فقط فاکتورهای آمده از فاکس‌پرو" : "همه‌ی فاکتورها"}`);
  console.log(`فاکتورهایی که پاک می‌شوند: ${total}   (آمده از فاکس‌پرو: ${fromAgent} | ثبت‌شده از خود سایت/دستی: ${manual})`);
  console.log(`  مرسوله‌ها: ${parcels}`);
  console.log(`  پرداخت‌شده (PAID): ${paid}   |   رسید صادرشده: ${issued}   |   منتظر ورود در VFP: ${pending}`);
  console.log(`  مرسوله با پلاک ماشین: ${withPlate}   |   با نام باربری: ${withCarrier}`);
  console.log(`  تسویه‌های صندوق مالی (SETTLEMENT): ${settlements}`);

  if (!YES) {
    console.log("\nچیزی پاک نشد. اگر مطمئنید و بکاپ گرفته‌اید، همین دستور را با --yes اجرا کنید.");
    if (manual > 0 && !ONLY_SYNCED) console.log(`⚠️  ${manual} فاکتور دستی/سایتی دارید که در فاکس‌پرو نیست و برنمی‌گردد؛ اگر نمی‌خواهید پاک شوند --only-synced بزنید.`);
    return;
  }

  const s = await prisma.fundTransaction.deleteMany({ where: { type: "SETTLEMENT", ...(ONLY_SYNCED ? { invoice: syncedWhere } : {}) } });
  console.log(`\nتسویه‌های پاک‌شده: ${s.count}`);
  const i = await prisma.invoice.deleteMany({ where: invoiceWhere });
  console.log(`فاکتورهای پاک‌شده (با مرسوله‌هایشان): ${i.count}`);
  console.log("\nحالا روی کامپیوتر agent:");
  console.log("  1) Task را متوقف کنید:  Stop-ScheduledTask -TaskName BarnoSyncAgent");
  console.log("  2) فایل‌های state.json و synced-rows.json و orphan-rows.json را پاک کنید (companies-cache.json بماند).");
  console.log("  3) اجرا کنید:  node index.js --backfill --all   (همه را بی‌پیامک دوباره می‌فرستد)");
  console.log("  4) بعد Task را Start کنید:  Start-ScheduledTask -TaskName BarnoSyncAgent");
}

main()
  .catch((err) => {
    console.error("خطا:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
