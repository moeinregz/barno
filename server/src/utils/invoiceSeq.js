// کلید عددی مرتب‌سازی فاکتورها (invoiceSeq).
//
// شماره‌ی فاکتورها رشته است («1405-664»)، پس مرتب‌سازی متنی «1405-1000» را قبل از
// «1405-999» می‌گذارد و فاکتورهای هم‌روز (که تاریخشان فقط روز است) ترتیب تصادفی
// دارند. این تابع شماره را به یک عدد تبدیل می‌کند:
//   «1405-664»            → 1405 × ۱۰٬۰۰۰٬۰۰۰ + 664   (سال-شماره‌ی فاکتور فاکس‌پرو)
//   «664»                 → 664
//   «INV-20261004-0003»   → 3                        (آخرین گروه رقم)
// بدون رقم → 0.
const { toEnglishDigits } = require("./refs");

function invoiceSeqOf(invoiceNumber) {
  const groups = toEnglishDigits(invoiceNumber).match(/\d+/g);
  if (!groups) return 0;
  const last = Number(groups[groups.length - 1]);
  if (groups.length >= 2 && /^(13|14)\d{2}$/.test(groups[0])) return Number(groups[0]) * 1e7 + last;
  return last;
}

// فاکتورهای قبلی که هنوز invoiceSeq ندارند را (در پس‌زمینه، دسته‌دسته) پر می‌کند.
async function backfillInvoiceSeq(prisma) {
  let total = 0;
  for (;;) {
    const rows = await prisma.invoice.findMany({ where: { invoiceSeq: null }, select: { id: true, invoiceNumber: true }, take: 500 });
    if (!rows.length) break;
    for (const r of rows) {
      await prisma.invoice.update({ where: { id: r.id }, data: { invoiceSeq: invoiceSeqOf(r.invoiceNumber) } });
    }
    total += rows.length;
  }
  return total;
}

module.exports = { invoiceSeqOf, backfillInvoiceSeq };
