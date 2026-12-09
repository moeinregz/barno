// اسکریپت یک‌بارمصرف: بعد از کم شدن مراحل از ۵ به ۴، مرحله‌ی مرسوله‌هایی که
// قبلاً ثبت شده‌اند (مثلاً مرحله ۵ که حالا «نامشخص» نشان داده می‌شود، یا
// مرحله ۴ که قبلاً یعنی «رسیده به مقصد» بود) را از روی خود فیلدهای مرسوله
// دوباره حساب می‌کند.
//
// اجرا:
//   node src/scripts/recompute-stages.js           # فقط گزارش (چیزی تغییر نمی‌کند)
//   node src/scripts/recompute-stages.js --apply   # اعمال تغییرات
//
// فقط مرسوله‌های دستی (بدون foxproRowId) را اصلاح می‌کند؛ مرسوله‌های فاکس‌پرو
// با عامل sync (--force-reconcile) اصلاح می‌شوند.
// نکته: پیامکی ارسال نمی‌شود و به تاریخچه هم ردیف جدید اضافه نمی‌شود؛ فقط
// stage مرسوله‌ها اصلاح می‌شود. ردیف‌های قدیمی تاریخچه‌ای که مرحله ۵ دارند
// هم به ۴ تبدیل می‌شوند تا «نامشخص» نمایش داده نشوند.

require("dotenv").config();
const prisma = require("../config/prisma");
const { computeAutoStage } = require("../utils/autoStage");

const APPLY = process.argv.includes("--apply");

async function main() {
  const parcels = await prisma.parcel.findMany({
    select: {
      id: true, stage: true, stageManual: true, foxproRowId: true, isSend: true, isTahvil: true,
      receiptNumber: true, dispatchDate: true, arrivedAtDestination: true, actualDeliveryDate: true, isReturnLoad: true,
    },
  });

  const changes = [];
  for (const p of parcels) {
    if (p.stageManual) continue; // مرحله‌ی دستیِ ادمین دست نخورد
    // مرسوله‌های فاکس‌پرو: مرحله از فلگ‌های ذخیره‌شده‌ی FactorsInfo (isSend/
    // arrivedAtDestination/isTahvil) حساب می‌شود، ولی فقط «به جلو» اصلاح می‌شود
    // (هیچ‌وقت عقب نمی‌رود)، چون فلگ‌های رکوردهایی که هنوز دوباره sync نشده‌اند
    // ممکن است قدیمی باشند. برگرداندن به عقب کار عامل sync است.
    const isFoxpro = p.foxproRowId !== null && p.foxproRowId !== undefined;
    let next = computeAutoStage(p);
    if (isFoxpro) next = Math.max(next, p.stage);
    if (next !== p.stage) changes.push({ id: p.id, from: p.stage, to: next });
  }

  const summary = {};
  for (const c of changes) {
    const key = `${c.from} -> ${c.to}`;
    summary[key] = (summary[key] || 0) + 1;
  }
  console.log(`${parcels.length} مرسوله بررسی شد، ${changes.length} مورد نیاز به اصلاح دارد.`);
  Object.entries(summary).forEach(([k, n]) => console.log(`  ${k}: ${n}`));

  const historyWith5 = await prisma.parcelStatusHistory.count({ where: { stage: { gt: 4 }, parcel: { isReturnLoad: false } } });
  console.log(`ردیف تاریخچه با مرحله بیشتر از ۴: ${historyWith5}`);

  if (!APPLY) {
    console.log("\nحالت گزارش بود. برای اعمال: node src/scripts/recompute-stages.js --apply");
    return;
  }

  for (const c of changes) {
    await prisma.parcel.update({ where: { id: c.id }, data: { stage: c.to } });
  }
  if (historyWith5 > 0) {
    await prisma.parcelStatusHistory.updateMany({ where: { stage: { gt: 4 }, parcel: { isReturnLoad: false } }, data: { stage: 4 } });
  }
  console.log(`\n✅ ${changes.length} مرسوله و ${historyWith5} ردیف تاریخچه اصلاح شد.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
