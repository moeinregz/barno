// کدهای پاکشوما برای «شهر/استان مقصد» و «گروه کالا»، بر اساس دو فایل مرجعی که خود پاکشوما داده:
//   گروه مناطق جغرافیایی -> data/pakshomaGeo.json   (۳۲ استان / ۱٬۲۸۷ شهر با شناسه)
//   گروه‌بندی محصول     -> data/pakshomaProducts.json (گروه + زیرگروه با کد)
// تطبیق فقط بر اساس «نام» انجام می‌شود (در دیتابیس ما کدی از پاکشوما نیست)، پس هر نتیجه یک
// فیلد match دارد تا طرف مقابل بداند چقدر قابل اتکاست. هیچ‌وقت حدس بی‌پشتوانه نمی‌زنیم:
// اگر مطمئن نباشیم، کدها null و match = "none" یا "ambiguous" است.
const geo = require("../data/pakshomaGeo.json");
const cityOverrides = require("../data/pakshomaCityOverrides.json");
const products = require("../data/pakshomaProducts.json");
const warehouseCities = require("../data/unloadingWarehouseCities.json");
// جدول تطبیق دستی «نام کالا در فاکس‌پرو -> کد زیرگروه پاکشوما»: [{ "name": "...", "subGroupCode": 10402 }]
const productOverrides = require("../data/pakshomaProductOverrides.json");

const CHAR_MAP = { "ي": "ی", "ك": "ک", "ة": "ه", "أ": "ا", "إ": "ا", "آ": "ا", "ؤ": "و", "ۀ": "ه", "ـ": "" };
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

// کلید مقایسه: یکسان‌سازی حروف عربی/فارسی، حذف فاصله/نیم‌فاصله/خط تیره/اعراب و ارقام فارسی -> انگلیسی.
function normKey(value, { stripBandar = false } = {}) {
  let s = String(value ?? "")
    .replace(/[يكةأإآؤۀـ]/g, (c) => CHAR_MAP[c])
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[\s\u200c\u200f\-_.()]+/g, "")
    .toLowerCase();
  if (stripBandar && s.startsWith("بندر")) s = s.slice(4);
  return s;
}
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- شهر / استان
const provinceById = new Map(geo.provinces.map((p) => [p.id, p]));
const cityById = new Map(geo.cities.map((c) => [c.id, c]));
const cityByKey = new Map();
const cityByKeyNoBandar = new Map();
for (const c of geo.cities) {
  const k = normKey(c.name);
  const kb = normKey(c.name, { stripBandar: true });
  if (!cityByKey.has(k)) cityByKey.set(k, []);
  cityByKey.get(k).push(c);
  if (!cityByKeyNoBandar.has(kb)) cityByKeyNoBandar.set(kb, []);
  cityByKeyNoBandar.get(kb).push(c);
}
const overrideByCityKey = new Map(cityOverrides.map((o) => [normKey(o.city), o.cityId]));
// برای اسم‌های تکراری در چند استان: استان شهر را از فهرست انبارهای تخلیه‌ی بارنو (که استان دارد) می‌گیریم.
const provinceByKey = new Map(geo.provinces.map((p) => [normKey(p.name), p]));
const provincesOfWarehouseCity = new Map();
for (const w of warehouseCities) {
  const k = normKey(w.city);
  if (!provincesOfWarehouseCity.has(k)) provincesOfWarehouseCity.set(k, new Set());
  provincesOfWarehouseCity.get(k).add(normKey(w.province));
}

function cityResult(c, match) {
  const p = provinceById.get(c.provinceId);
  return { cityId: c.id, cityName: c.name, provinceId: p ? p.id : c.provinceId, provinceName: p ? p.name : null, match };
}
const NO_CITY = (match) => ({ cityId: null, cityName: null, provinceId: null, provinceName: null, match });

// نام شهر در فاکس‌پرو معمولاً «شهر - استان» است (مثلاً «مشهد - خراسان رضوی»). اگر استانِ بعد از خط تیره
// یکی از استان‌های پاکشوما بود، جدا می‌شود و برای تشخیص دقیق شهر (حتی اسم‌های تکراری) استفاده می‌شود.
function splitCityProvince(raw) {
  const parts = raw.split(/\s*[-–—]\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const province = provinceByKey.get(normKey(parts[parts.length - 1].replace(/^استان\s+/, "")));
  if (!province) return null;
  return { city: parts.slice(0, -1).join(" "), province };
}

// match: exact | normalized | override | via-province | via-warehouse-province | ambiguous | none
function resolveCity(name) {
  const raw = clean(name);
  if (!raw) return null;
  const k = normKey(raw);

  const sp = cityByKey.has(k) ? null : splitCityProvince(raw);
  if (sp) {
    const ck = normKey(sp.city);
    const ovP = overrideByCityKey.get(ck);
    const pool = cityByKey.get(ck) || cityByKeyNoBandar.get(normKey(sp.city, { stripBandar: true })) || [];
    const inProv = pool.filter((c) => c.provinceId === sp.province.id);
    if (inProv.length === 1) return cityResult(inProv[0], "via-province");
    if (ovP && cityById.get(ovP)?.provinceId === sp.province.id) return cityResult(cityById.get(ovP), "override");
    if (inProv.length > 1) return { ...NO_CITY("ambiguous"), candidates: inProv.length };
    // استان تشخیص داده شد ولی شهرش با این املا در آن استان نیست: به روش فقط-نام ادامه می‌دهیم
    return resolveCityByNameOnly(sp.city);
  }
  const whole = resolveCityByNameOnly(raw);
  if (whole.match === "none" && /[-–—]/.test(raw)) {
    // «شهر - چیزِ نامشخص»: بخش بعد از خط تیره استان شناخته‌شده نبود؛ فقط بخش اول را به‌عنوان شهر امتحان می‌کنیم.
    const cityPart = raw.split(/\s*[-–—]\s*/).filter(Boolean).slice(0, -1).join(" ");
    if (cityPart) {
      const r2 = resolveCityByNameOnly(cityPart);
      if (r2.match !== "none") return r2;
    }
  }
  return whole;
}

function resolveCityByNameOnly(raw) {
  const k = normKey(raw);

  const ovId = overrideByCityKey.get(k);
  if (ovId && cityById.has(ovId)) return cityResult(cityById.get(ovId), "override");

  const cands = cityByKey.get(k) || cityByKeyNoBandar.get(normKey(raw, { stripBandar: true }));
  if (!cands) return NO_CITY("none");
  if (cands.length === 1) return cityResult(cands[0], cands[0].name === raw ? "exact" : "normalized");

  const provs = provincesOfWarehouseCity.get(k);
  const narrowed = provs ? cands.filter((c) => provs.has(normKey(provinceById.get(c.provinceId)?.name))) : [];
  if (narrowed.length === 1) return cityResult(narrowed[0], "via-warehouse-province");
  return { ...NO_CITY("ambiguous"), candidates: cands.length };
}

// ---------------------------------------------------------------- گروه کالا
// غلط‌های املایی داخل خود فایل پاکشوما، فقط برای تطبیق یکسان می‌شوند (عنوان خروجی همان عنوان پاکشوماست).
const PRODUCT_TYPOS = [[/لیاسشویی/g, "لباسشویی"], [/فریرز/g, "فریزر"], [/مدیا/g, "میدیا"]];
function productKey(value) {
  let s = String(value ?? "");
  for (const [re, to] of PRODUCT_TYPOS) s = s.replace(re, to);
  return normKey(s);
}

const subGroups = products.filter((p) => p.subGroupCode != null).map((p) => ({ ...p, key: productKey(p.subGroupTitle) }));
const groups = [...new Map(products.map((p) => [p.groupCode, { groupCode: p.groupCode, groupTitle: p.groupTitle, key: productKey(p.groupTitle) }])).values()];
const NO_PRODUCT = { groupCode: null, groupTitle: null, subGroupCode: null, subGroupTitle: null, match: "none" };

// کالاهایی که نامشان برند ندارد (مثل «یخچال کمبی») از روی نام قابل تشخیص نیستند (چند برند عنوان مشابه
// دارند)؛ برایشان در data/pakshomaProductOverrides.json دستی کد می‌گذاریم.
const overrideByName = new Map();
for (const o of productOverrides) {
  const sub = subGroups.find((s) => s.subGroupCode === Number(o.subGroupCode));
  if (!sub) { console.error(`⚠️ pakshomaProductOverrides: کد زیرگروه ${o.subGroupCode} در فایل پاکشوما نیست - نادیده گرفته شد.`); continue; }
  overrideByName.set(productKey(o.name), sub);
}

// برای کمک به پر کردن جدول تطبیق: زیرگروه‌هایی که عنوانشان شامل نام کالا است (فقط پیشنهاد، نه تطبیق خودکار).
function candidateSubGroups(title, limit = 8) {
  const k = productKey(title);
  if (!k) return [];
  return subGroups.filter((s) => s.key.includes(k)).slice(0, limit).map((s) => ({ subGroupCode: s.subGroupCode, subGroupTitle: s.subGroupTitle }));
}

// match: override (جدول تطبیق دستی) | exact (نام کالا = عنوان زیرگروه) | contains (نام کالا شامل کامل عنوان زیرگروه است، مثلاً با ظرفیت/مدل)
//        group (فقط گروه اصلی پیدا شد، زیرگروه نه) | none
function resolveProduct(title) {
  const k = productKey(title);
  if (!k) return null;
  const ov = overrideByName.get(k);
  if (ov) return { groupCode: ov.groupCode, groupTitle: ov.groupTitle, subGroupCode: ov.subGroupCode, subGroupTitle: ov.subGroupTitle, match: "override" };
  const exact = subGroups.find((s) => s.key === k);
  if (exact) return { groupCode: exact.groupCode, groupTitle: exact.groupTitle, subGroupCode: exact.subGroupCode, subGroupTitle: exact.subGroupTitle, match: "exact" };

  const inside = (list) => list.filter((x) => x.key && k.includes(x.key)).sort((a, b) => b.key.length - a.key.length);
  const sub = inside(subGroups)[0];
  if (sub) return { groupCode: sub.groupCode, groupTitle: sub.groupTitle, subGroupCode: sub.subGroupCode, subGroupTitle: sub.subGroupTitle, match: "contains" };

  const grp = inside(groups)[0];
  if (grp) return { groupCode: grp.groupCode, groupTitle: grp.groupTitle, subGroupCode: null, subGroupTitle: null, match: "group" };
  return { ...NO_PRODUCT };
}

// ---------------------------------------------------------------- جستجو بر اساس «کد»
// کد زیرگروه (مثل 10101) زیرمجموعه‌ی کد گروه (مثل 101) است: همیشه ۵ رقم = ۳ رقم گروه + ۲ رقم ترتیب.
// کدی که فقط گروه است (مثل 101 یا گروه‌های بدون زیرگروه مثل 303) گروه اصلی را برمی‌گرداند.
const subByCode = new Map(subGroups.map((s) => [s.subGroupCode, s]));
const groupByCode = new Map(groups.map((g) => [g.groupCode, g]));
function resolveProductByCode(code) {
  const n = Number(String(code ?? "").replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d)).replace(/[^\d]/g, ""));
  if (!Number.isInteger(n) || n <= 0) return null;
  const sub = subByCode.get(n);
  if (sub) return { groupCode: sub.groupCode, groupTitle: sub.groupTitle, subGroupCode: sub.subGroupCode, subGroupTitle: sub.subGroupTitle, match: "code" };
  const grp = groupByCode.get(n);
  if (grp) return { groupCode: grp.groupCode, groupTitle: grp.groupTitle, subGroupCode: null, subGroupTitle: null, match: "group-code" };
  return null;
}

// یک قلم کالا -> کدهای پاکشوما. اگر قلم productCode معتبر دارد همان اولویت دارد؛ وگرنه از روی نام تطبیق می‌دهد.
// productCode = کد زیرگروه (در نبودش کد گروه)؛ productName = نام کالا.
function resolveItem(item) {
  const name = clean(item?.title ?? item?.name);
  const byCode = item?.productCode != null && item.productCode !== "" ? resolveProductByCode(item.productCode) : null;
  const pak = byCode || (name ? resolveProduct(name) : null);
  const code = pak ? (pak.subGroupCode ?? pak.groupCode ?? null) : null;
  return { pakshoma: pak, productCode: code, productName: name || null };
}

// برای نمایش در جدول گیرنده‌ها: به هر قلم pakshomaCode (کد قابل نمایش) و pakshomaMatch اضافه می‌شود.
function enrichItemsWithPakshomaCodes(items) {
  if (!Array.isArray(items)) return items;
  return items.map((it) => {
    const r = resolveItem(it);
    return { ...it, pakshomaCode: r.productCode, pakshomaGroupCode: r.pakshoma?.groupCode ?? null, pakshomaMatch: r.pakshoma?.match ?? null };
  });
}

// درخت مرجع برای وب‌سرویس: گروه -> زیرگروه‌ها ، و استان -> شهرها
function productTree() {
  return groups.map((g) => ({
    groupCode: g.groupCode, groupTitle: g.groupTitle,
    subGroups: subGroups.filter((s) => s.groupCode === g.groupCode).map((s) => ({ subGroupCode: s.subGroupCode, subGroupTitle: s.subGroupTitle })),
  }));
}
function geoTree() {
  return geo.provinces.map((p) => ({
    provinceId: p.id, provinceName: p.name,
    cities: geo.cities.filter((c) => c.provinceId === p.id).map((c) => ({ cityId: c.id, cityName: c.name })),
  }));
}
function cityByCode(id) {
  const c = cityById.get(Number(id));
  return c ? cityResult(c, "code") : null;
}

module.exports = { resolveCity, resolveProduct, resolveProductByCode, resolveItem, enrichItemsWithPakshomaCodes, productTree, geoTree, cityByCode, candidateSubGroups, normKey };
