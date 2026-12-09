// گیرنده‌هایی که در فاکس‌پرو فقط در FactorsRiz / FactorsPool / FactorsInfo هستند و ردیف FactorsGir
// ندارند («orphan») شناسه‌ی FactorsGir.ID ندارند. برای اینکه مثل بقیه با foxproRowId قابل
// ویرایش/حذف باشند، سرور برایشان یک شناسه‌ی مصنوعی از این عدد به بالا می‌دهد (Int 32 بیتی؛
// شناسه‌های واقعی FactorsGir خیلی کوچک‌ترند). وقتی بعداً ردیف FactorsGir همان رسید ساخته شد،
// همان مرسوله با شناسه‌ی واقعی «تصاحب» می‌شود (نگاه کنید به partnerMerge.service.js).
const ORPHAN_ROW_ID_BASE = 1_500_000_000;

const isOrphanRowId = (id) => Number.isInteger(Number(id)) && Number(id) >= ORPHAN_ROW_ID_BASE;

// n شناسه‌ی مصنوعی پشت‌سرهم و آزاد.
async function nextOrphanRowIds(prisma, n) {
  if (!n) return [];
  const agg = await prisma.parcel.aggregate({ _max: { foxproRowId: true }, where: { foxproRowId: { gte: ORPHAN_ROW_ID_BASE } } });
  const start = (agg?._max?.foxproRowId ?? ORPHAN_ROW_ID_BASE - 1) + 1;
  return Array.from({ length: n }, (_, i) => start + i);
}

module.exports = { ORPHAN_ROW_ID_BASE, isOrphanRowId, nextOrphanRowIds };
