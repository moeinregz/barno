const { isSqlServer } = require("../utils/sqlDialect");
// کاتالوگ محصولات پاکشوما (جدول PakshomaProduct) برای تبدیل «کد محصول» به «نام محصول».
// چون استفاده‌کننده‌ها همگام (sync) هستند، جدول در حافظه نگه داشته می‌شود و حداکثر هر ۶۰ ثانیه از دیتابیس تازه می‌شود
// (و بعد از هر ویرایش جدول در «اطلاعات پایه» فوراً). اگر جدول خالی بود یا هنوز «prisma db push» نشده بود،
// از فایل مرجع data/pakshomaProducts.json استفاده می‌شود؛ جدول خالی هم یک‌بار از همین فایل پر می‌شود.
const prisma = require("../config/prisma");
const fileRows = require("../data/pakshomaProducts.json");

const TTL_MS = 60 * 1000;
const FA = "۰۱۲۳۴۵۶۷۸۹";
const AR = "٠١٢٣٤٥٦٧٨٩";

let byCode = new Map(); // کد (عدد) -> { code, name, groupCode, subGroupCode }
let loadedAt = 0;
let loading = null;
let seeded = false;

const tidy = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function normCode(code) {
  const digits = String(code ?? "").replace(/[۰-۹]/g, (d) => FA.indexOf(d)).replace(/[٠-٩]/g, (d) => AR.indexOf(d)).replace(/[^\d]/g, "");
  const n = Number(digits);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function build(rows) {
  const map = new Map();
  // اول گروه‌ها، بعد زیرگروه‌ها؛ تا اگر کدی هم گروه باشد هم زیرگروه، زیرگروه (اختصاصی‌تر) برنده شود.
  for (const r of rows) {
    if (r.subGroupCode == null && r.groupCode != null && !map.has(Number(r.groupCode))) {
      map.set(Number(r.groupCode), { code: Number(r.groupCode), name: tidy(r.groupTitle), groupCode: Number(r.groupCode), subGroupCode: null });
    }
  }
  for (const r of rows) {
    if (r.groupCode != null && !map.has(Number(r.groupCode))) {
      map.set(Number(r.groupCode), { code: Number(r.groupCode), name: tidy(r.groupTitle), groupCode: Number(r.groupCode), subGroupCode: null });
    }
  }
  for (const r of rows) {
    if (r.subGroupCode != null) {
      map.set(Number(r.subGroupCode), { code: Number(r.subGroupCode), name: tidy(r.subGroupTitle), groupCode: Number(r.groupCode), subGroupCode: Number(r.subGroupCode) });
    }
  }
  return map;
}

// ردیف‌های فایل مرجع: ردیف‌های بدون زیرگروه (subGroupCode null) و ردیف‌های دارای کد غیرعددی نادیده می‌شوند.
const cleanFileRows = () => fileRows.filter((r) => Number.isInteger(Number(r.groupCode))).map((r) => ({
  groupCode: Number(r.groupCode), groupTitle: tidy(r.groupTitle),
  subGroupCode: Number.isInteger(Number(r.subGroupCode)) && r.subGroupCode !== null ? Number(r.subGroupCode) : null,
  subGroupTitle: r.subGroupTitle ? tidy(r.subGroupTitle) : null,
}));

byCode = build(cleanFileRows());

async function seedIfEmpty() {
  if (seeded) return;
  seeded = true;
  try {
    if ((await prisma.pakshomaProduct.count()) > 0) return;
    // کد زیرگروه تکراری در فایل مرجع (مثل 60404) فقط یک‌بار ذخیره می‌شود.
    const seen = new Set();
    const data = cleanFileRows().filter((r) => {
      const k = `${r.groupCode}:${r.subGroupCode}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    await prisma.pakshomaProduct.createMany({ data, ...(isSqlServer() ? {} : {skipDuplicates:true}) });
    console.log(`📦 جدول محصولات پاکشوما با ${data.length} ردیف از فایل مرجع پر شد.`);
  } catch (err) {
    // هنوز prisma db push نشده؛ از فایل مرجع استفاده می‌شود.
    seeded = false;
    console.error("⚠️ جدول PakshomaProduct آماده نیست (آیا prisma db push زده شده؟):", err.message.split("\n").pop());
  }
}

async function refreshProductCatalog() {
  try {
    await seedIfEmpty();
    const rows = await prisma.pakshomaProduct.findMany();
    if (rows.length) byCode = build(rows);
  } catch (err) {
    console.error("⚠️ خواندن جدول محصولات پاکشوما ناموفق بود، از فایل مرجع استفاده می‌شود:", err.message.split("\n").pop());
  }
  loadedAt = Date.now();
}

// هیچ‌وقت reject نمی‌شود.
function ensureProductCatalogFresh() {
  if (Date.now() - loadedAt < TTL_MS) return Promise.resolve();
  if (!loading) loading = refreshProductCatalog().finally(() => { loading = null; });
  return loading;
}

// نام محصول یک کد (زیرگروه یا گروه)؛ اگر کد ناشناخته بود null.
function productNameForCode(code) {
  const n = normCode(code);
  return n ? byCode.get(n)?.name || null : null;
}

// اقلام فاکس‌پرو را با کد محصولشان به نام پاکشوما تبدیل می‌کند: title = نام محصول، تعداد (quantity) همان تعداد فاکس‌پرو.
// نام اصلی فاکس‌پرو در foxproTitle نگه داشته می‌شود. قلم بدون کد، یا با کدِ ناشناخته، دست‌نخورده می‌ماند.
function applyProductNames(items) {
  if (!Array.isArray(items)) return items;
  return items.map((it) => {
    if (!it || it.productCode === undefined || it.productCode === null || it.productCode === "") return it;
    const name = productNameForCode(it.productCode);
    if (!name || name === it.title) return it;
    return { ...it, title: name, foxproTitle: it.foxproTitle ?? it.title };
  });
}

module.exports = { ensureProductCatalogFresh, refreshProductCatalog, productNameForCode, applyProductNames };
