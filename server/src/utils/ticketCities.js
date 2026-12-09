// محدودیت شهر/استان برای کارمندان پشتیبانی: هر کارمند فقط تیکت‌های شهرها یا استان‌های مشخص‌شده را می‌بیند.
//  - ورودیِ «استان X» (با پیشوند «استان ») یعنی همه‌ی شهرهای آن استان؛ ورودیِ «شهر - استان» یا «شهر» یعنی همان شهر.
//  - تیکتی که استانش ثبت نشده، از روی نام شهر (فهرست استان/شهر پاکشوما و انبارها) به استان نسبت داده می‌شود.
//
//  - شهر یک تیکت = Ticket.destinationCity (از شهرِ مرسوله یا نوشته‌ی شرکت). مثل «مشهد - خراسان رضوی» یا فقط «اصفهان».
//  - برای فیلتر در دیتابیس، شهر/استان نرمال‌شده (حروف عربی→فارسی، بدون فاصله) در Ticket.cityKey / provinceKey ذخیره می‌شود.
//  - تطبیق: نام شهر باید یکی باشد؛ اگر هر دو طرف استان داشتند، استان هم باید یکی باشد (مثلاً «حاجی‌آباد - فارس» با
//    «حاجی‌آباد - هرمزگان» یکی نیست). اگر یک طرف استان نداشت، فقط نام شهر مقایسه می‌شود.
//  - کارمندی که شهری برایش مشخص نشده (یا ادمین) همه‌ی تیکت‌ها را می‌بیند.
//  - تیکت بدون شهر: فقط برای کارمندی دیده می‌شود که «تیکت‌های بدون شهر هم دیده شود» (ticketIncludeNoCity) را دارد.

const MAP = { "ي": "ی", "ك": "ک", "ى": "ی", "ة": "ه", "أ": "ا", "إ": "ا", "آ": "ا", "ؤ": "و", "ۀ": "ه", "ـ": "" };
const FA = "۰۱۲۳۴۵۶۷۸۹";
const AR = "٠١٢٣٤٥٦٧٨٩";

function normKey(value) {
  return String(value ?? "")
    .replace(/[يكىةأإآؤۀـ]/g, (c) => MAP[c])
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[\s\u200c\u200f\-_.()]+/g, "")
    .toLowerCase();
}

const PROVINCE_PREFIX = /^\s*استان\s+/;

// ورودیِ محدودیت: «استان فارس» -> { provinceOnly }؛ در غیر این صورت مثل شهر.
function parseScopeEntry(text) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (PROVINCE_PREFIX.test(t)) {
    const provinceKey = normKey(t.replace(PROVINCE_PREFIX, ""));
    return provinceKey ? { cityKey: null, provinceKey, provinceOnly: true } : { cityKey: null, provinceKey: null };
  }
  return cityFieldsFromText(t);
}

// کلید استان -> مجموعه‌ی کلید شهرهای آن (از فهرست پاکشوما + انبارهای تخلیه)
let PROV_CITIES = null;
function provinceMap() {
  if (PROV_CITIES) return PROV_CITIES;
  PROV_CITIES = new Map();
  const add = (prov, city) => {
    const pk = normKey(String(prov ?? "").replace(PROVINCE_PREFIX, ""));
    const ck = normKey(city);
    if (!pk || !ck) return;
    if (!PROV_CITIES.has(pk)) PROV_CITIES.set(pk, new Set());
    PROV_CITIES.get(pk).add(ck);
  };
  try {
    const geo = require("../data/pakshomaGeo.json");
    const names = new Map(geo.provinces.map((p) => [p.id, p.name]));
    for (const c of geo.cities) if (names.has(c.provinceId)) add(names.get(c.provinceId), c.name);
  } catch { /* فایل داده نبود: فقط تطبیق مستقیم استان کار می‌کند */ }
  try {
    for (const w of require("../data/unloadingWarehouseCities.json")) add(w.province, w.city);
  } catch { /* ignore */ }
  return PROV_CITIES;
}
const provinceCityKeys = (pk) => provinceMap().get(pk) || new Set();

// «شهر - استان» -> { city, province }؛ بدون خط تیره فقط شهر.
function splitCity(text) {
  const parts = String(text ?? "").split(/\s*[-–—]\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) return { city: parts.slice(0, -1).join(" "), province: parts[parts.length - 1] };
  return { city: parts[0] || "", province: null };
}

function cityFieldsFromText(text) {
  const { city, province } = splitCity(text);
  const cityKey = normKey(city);
  if (!cityKey) return { cityKey: null, provinceKey: null };
  const provinceKey = province ? normKey(province.replace(/^استان\s+/, "")) : "";
  return { cityKey, provinceKey: provinceKey || null };
}

// ورودی کاربر/دیتابیس (آرایه یا JSON) -> آرایه‌ی تمیز و یکتای رشته‌ها
function cleanCityList(input, max = 300) {
  let arr = input;
  if (typeof arr === "string") {
    try { arr = JSON.parse(arr); } catch { arr = arr.split(/[\n,،]+/); }
  }
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    const text = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 120) continue;
    const { cityKey, provinceKey, provinceOnly } = parseScopeEntry(text);
    if (!cityKey && !provinceOnly) continue;
    const id = `${cityKey || ""}|${provinceKey || ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

// ردیف User -> null (بدون محدودیت) یا { cities: [{cityKey, provinceKey}], includeNoCity }
function ticketScopeOf(user) {
  if (!user || user.role === "ADMIN" || user.role === "COMPANY") return null;
  const cities = cleanCityList(user.ticketCities).map(parseScopeEntry).filter((c) => c.cityKey || c.provinceOnly);
  if (!cities.length) return null;
  return { cities, includeNoCity: Boolean(user.ticketIncludeNoCity) };
}

// شرط Prisma برای Ticket (null = بدون محدودیت)
function ticketScopeWhere(scope) {
  if (!scope) return null;
  const or = [];
  const knownProvinces = [...provinceMap().keys()];
  for (const a of scope.cities) {
    if (a.provinceOnly) {
      or.push({ provinceKey: a.provinceKey });
      // تیکتی که استانش ثبت نشده (یا با املای ناشناخته ثبت شده) از روی نام شهر به استان نسبت داده می‌شود
      const keys = [...provinceCityKeys(a.provinceKey)];
      if (keys.length) {
        or.push({ provinceKey: null, cityKey: { in: keys } });
        or.push({ provinceKey: { notIn: knownProvinces }, cityKey: { in: keys } });
      }
    } else {
      or.push({
        cityKey: a.cityKey,
        ...(a.provinceKey ? { OR: [{ provinceKey: null }, { provinceKey: a.provinceKey }] } : {}),
      });
    }
  }
  if (scope.includeNoCity) or.push({ cityKey: null });
  return { OR: or };
}

function ticketMatchesScope(ticket, scope) {
  if (!scope) return true;
  let { cityKey, provinceKey } = ticket;
  if (!cityKey && ticket.destinationCity) ({ cityKey, provinceKey } = cityFieldsFromText(ticket.destinationCity));
  if (!cityKey) return scope.includeNoCity;
  const known = provinceMap();
  return scope.cities.some((a) => {
    if (a.provinceOnly) {
      if (provinceKey && provinceKey === a.provinceKey) return true;
      if (provinceKey && known.has(provinceKey)) return false; // استانِ دیگرِ شناخته‌شده
      return provinceCityKeys(a.provinceKey).has(cityKey);
    }
    return a.cityKey === cityKey && (!a.provinceKey || !provinceKey || a.provinceKey === provinceKey);
  });
}

// ادمین‌ها + کارمندانِ فعالی که این تیکت را می‌توانند ببینند (برای پیامک و هشدار آنی تیکت جدید)
async function eligibleStaffForTicket(prisma, ticket) {
  const staff = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "EMPLOYEE"] }, isActive: true },
    select: { id: true, phone: true, role: true, ticketCities: true, ticketIncludeNoCity: true },
  });
  return staff.filter((u) => u.role === "ADMIN" || ticketMatchesScope(ticket, ticketScopeOf(u)));
}

// یک‌بار موقع بالا آمدن سرور: تیکت‌های قدیمیِ دارای شهر که هنوز کلید ندارند پر می‌شوند.
async function backfillTicketCityKeys(prisma) {
  let total = 0;
  let cursor = 0;
  for (;;) {
    const rows = await prisma.ticket.findMany({
      where: { id: { gt: cursor }, cityKey: null, destinationCity: { not: null } },
      select: { id: true, destinationCity: true },
      orderBy: { id: "asc" },
      take: 500,
    });
    if (!rows.length) break;
    for (const r of rows) {
      cursor = r.id;
      const f = cityFieldsFromText(r.destinationCity);
      if (!f.cityKey) continue; // شهرِ بی‌معنی (فقط علامت) - برای همیشه بدون کلید می‌ماند
      await prisma.ticket.update({ where: { id: r.id }, data: f });
      total++;
    }
  }
  return total;
}

module.exports = {
  normKey, cityFieldsFromText, parseScopeEntry, cleanCityList, ticketScopeOf, ticketScopeWhere,
  ticketMatchesScope, eligibleStaffForTicket, backfillTicketCityKeys,
};
