const prisma = require("../config/prisma");
const { toEnglishDigits } = require("./refs");

// شماره‌ی بعدیِ فاکتور، به‌همان روند قبلی: آخرین فاکتورِ «سال-شماره» (مثلاً 1405-901) پیدا می‌شود
// و شماره‌ی بعدی همان سال ساخته می‌شود (1405-902). اگر هیچ فاکتوری با این قالب نبود،
// قالب قدیمی INV-YYYYMMDD-#### استفاده می‌شود.
const SEQ_RE = /^(\d{4})-(\d+)$/;

async function lastSequential() {
  const rows = await prisma.invoice.findMany({
    where: { invoiceNumber: { contains: "-" }, invoiceSeq: { not: null } },
    orderBy: [{ invoiceSeq: "desc" }, { id: "desc" }],
    select: { invoiceNumber: true },
    take: 50,
  });
  for (const r of rows) {
    const m = SEQ_RE.exec(toEnglishDigits(r.invoiceNumber).trim());
    if (m) return { year: m[1], n: Number(m[2]), width: m[2].length };
  }
  return null;
}

// فقط پیش‌نمایش (چیزی ذخیره نمی‌شود) - همان شماره‌ای که ثبت بعدی می‌گیرد.
async function peekNextInvoiceNumber() {
  const last = await lastSequential();
  if (last) {
    for (let i = 1; i <= 50; i++) {
      const candidate = `${last.year}-${String(last.n + i).padStart(last.width, "0")}`;
      const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: candidate } });
      if (!existing) return candidate;
    }
  }
  return legacyNumber();
}

async function legacyNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  for (let attempt = 0; attempt < 5; attempt++) {
    const countToday = await prisma.invoice.count({ where: { invoiceNumber: { startsWith: `INV-${datePart}-` } } });
    const candidate = `INV-${datePart}-${String(countToday + 1 + attempt).padStart(4, "0")}`;
    const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: candidate } });
    if (!existing) return candidate;
  }
  throw new Error("Could not generate a unique invoice number, please retry.");
}

async function generateInvoiceNumber() {
  return peekNextInvoiceNumber();
}

module.exports = { generateInvoiceNumber, peekNextInvoiceNumber };
