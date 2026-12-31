const prisma = require("../config/prisma");
const { geocodeText } = require("../services/neshan.service");
const { findNearestWarehouse, haversineKm } = require("../utils/geo");
const { getAutoRouteGate, invalidateAutoRouteGate } = require("../utils/autoRoute");

// اگر نتیجه‌ی geocode آدرس گیرنده بیش از این فاصله (کیلومتر) از مرکز همان
// شهرستانی باشد که کاربر وارد کرده، قابل‌اعتماد نیست (یعنی احتمالاً map.ir
// به یک منطقه‌ی کاملاً نامرتبط اشاره کرده) و باید نادیده گرفته شود.
const MAX_PLAUSIBLE_DISTANCE_FROM_CITY_KM = 80;

// یکسان‌سازی نام شهر برای مقایسه‌ی دقیق - چون map.ir/کاربر ممکن است بین
// «ی»/«ي» عربی-فارسی، نیم‌فاصله، یا فاصله‌ی اضافه تفاوت داشته باشد.
function normalizeCityName(s) {
  return (s || "")
    .replace(/[\u200c\u200f\u200e]/g, " ")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const personName = { defaultCarrier:{select:{name:true}},person: { select: { name: true } } };

async function listWarehouses(req, res) {
  const warehouses = await prisma.unloadingWarehouse.findMany({
    orderBy: [{ province: "asc" }, { city: "asc" }],
    include: personName,
  });
  res.json({ warehouses });
}

async function updateWarehouse(req, res) {
  const id = Number(req.params.id);
  const { address, lat, lng, personId } = req.body;

  const data = {};
  if (personId !== undefined) {
    if (personId === null) {
      data.personId = null;
    } else {
      if (!Number.isInteger(personId) || personId < 1 || personId > 2147483647) {
        return res.status(400).json({ error: "شخص انتخاب‌شده معتبر نیست." });
      }
      const person = await prisma.basePerson.findUnique({ where: { id: personId }, select: { id: true } });
      if (!person) return res.status(400).json({ error: "شخص انتخاب‌شده در اطلاعات پایه وجود ندارد." });
      data.personId = person.id;
    }
  }
  if (address !== undefined) data.address = address;
  // ویرایش دستی مختصات از پنل - اختیاری، معمولاً فقط آدرس دستی اصلاح می‌شود
  // ولی اگر مختصات هم فرستاده شود (مثلاً بعداً یک نقشه‌ی انتخاب نقطه اضافه شد)
  // همینجا پشتیبانی می‌شود.
  if (lat !== undefined) data.lat = lat === null || lat === "" ? null : Number(lat);
  if (lng !== undefined) data.lng = lng === null || lng === "" ? null : Number(lng);
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ error: "هیچ فیلدی برای ویرایش ارسال نشده است." });
  }

  const warehouse = await prisma.unloadingWarehouse.update({ where: { id }, data, include: personName });
  res.json({ warehouse });
}

// دوباره از map.ir برای همین یک شهرستان مختصات/آدرس می‌گیرد - برای وقتی
// که geocode اولیه (اسکریپت bulk) برای این ردیف خاص شکست خورده یا ادمین
// می‌خواهد دوباره تازه‌سازی کند. آدرس/مختصات فعلی (اگر قبلاً دستی اصلاح
// شده) با این کار بازنویسی می‌شود.
async function regeocodeWarehouse(req, res) {
  const id = Number(req.params.id);
  const warehouse = await prisma.unloadingWarehouse.findUnique({ where: { id } });
  if (!warehouse) return res.status(404).json({ error: "این انبار پیدا نشد." });

  let result;
  try {
    result = await geocodeText(`${warehouse.province}، ${warehouse.city}`, { province: warehouse.province, city: warehouse.city });
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
  if (!result) {
    return res.status(404).json({ error: "map.ir هیچ نتیجه‌ای برای این شهرستان برنگرداند." });
  }

  const updated = await prisma.unloadingWarehouse.update({
    where: { id },
    include: personName,
    data: {
      lat: result.lat,
      lng: result.lng,
      address: warehouse.address || result.address || `${warehouse.city}، ${warehouse.province}`,
      geocodedAt: new Date(),
    },
  });
  res.json({ warehouse: updated });
}

// قلب فیچر: آدرس گیرنده (متن آزاد) را به مختصات تبدیل می‌کند و نزدیک‌ترین
// انبار تخلیه بار (از جدول UnloadingWarehouse) را برمی‌گرداند. فرم فاکتور
// این را موقع خروج از فیلد «آدرس گیرنده» صدا می‌زند و مقدار پیشنهادی را
// (فقط اگر کاربر خودش چیزی ننوشته باشد) در فیلد «مقصد ارسالی به باربری» می‌گذارد.
//
// اگر کاربر موقعیت را مستقیم از روی نقشه انتخاب کرده باشد (req.query.lat/lng)،
// آن مختصات دقیق و قطعی است و اصلاً نیازی به geocode کردن متن آدرس نیست -
// این حالت مطمئن‌ترین ورودی ممکن است چون هیچ ابهام متنی در آن نیست.
//
// در غیر این صورت: فقط فرستادن متن آزاد آدرس به map.ir/نشان کافی نیست -
// برای عبارت‌های خیلی رایج (مثل «بلوار امام خمینی») بدون هیچ محدودیتی،
// ممکن است نتیجه‌ی یک استان کاملاً نامرتبط برگردد. برای همین اگر شهر
// گیرنده هم فرستاده شده باشد (req.query.city)، ابتدا آن شهر را در لیست
// شهرستان‌های خودمان (UnloadingWarehouse) پیدا می‌کنیم تا هم استانش و هم
// مختصات مرکزش را به عنوان فیلتر/bias بدهیم، و در پایان نتیجه را با فاصله
// از مرکز همان شهر می‌سنجیم - اگر خیلی دور بود، به‌جای آدرس اشتباه، از
// مرکز شهر (که مطمئن‌تر است) استفاده می‌کنیم.
// هسته‌ی خودِ الگوریتم، جدا از Express req/res، تا هم از روت HTTP (فرم ثبت
// فاکتور، صفحه‌ی مسیریاب) و هم از سرورِ خودمان موقع ساخت خودکار فاکتور
// (buildParcelCreateData) صدا زده شود، بدون اینکه لازم باشد سرور به خودش
// یک درخواست HTTP جداگانه بزند.
// طبق قرارداد فرم‌ها، آدرس با «استان» شروع می‌شود (مثلاً «تهران، ری، خیابان ...»)
// و «شهر مقصد» جدا نوشته می‌شود (مثلاً «ری»). استان را از اولین بخش‌های آدرس
// (جداشده با ، یا , یا - یا خط جدید) پیدا می‌کنیم و فقط اگر اسمش در لیست
// استان‌های انبارها باشد قبول می‌کنیم.
function detectProvinceFromAddress(address, provinces) {
  if (!address) return null;
  const byNorm = new Map(provinces.map((p) => [normalizeCityName(p), p]));
  const segments = address
    .split(/[،,؛;\n\-–—]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 3);
  for (const seg of segments) {
    const cleaned = normalizeCityName(seg.replace(/^استان\s+/u, ""));
    if (byNorm.has(cleaned)) return byNorm.get(cleaned);
  }
  return null;
}

// وقتی آدرس دقیق geocode نشد (یا اصلاً آدرسی نیست) ولی استان مقصد معلوم است،
// به‌جای خالی‌گذاشتن انبار، انبار مرکزی همان استان (انباری که شهرش هم‌نام استان
// است، وگرنه اولین انبار استان) پیشنهاد می‌شود.
function provinceFallbackResult(provinceName, provinceWarehouses) {
  if (!provinceName || !provinceWarehouses.length) return null;
  const capital = provinceWarehouses.find((w) => normalizeCityName(w.city) === normalizeCityName(w.province));
  return {
    warehouse: capital || provinceWarehouses[0],
    distanceKm: null,
    matchedPoint: null,
    usedCityCenterFallback: false,
    matchType: "PROVINCE_FALLBACK",
    matchedProvince: provinceName,
  };
}

async function resolveNearestWarehouse({ address, city, lat, lng, company, method }) {
  if((await prisma.appSettings.findUnique({where:{id:1}}))?.routingEnabled===false)return {warehouse:null,reason:"ROUTING_DISABLED"};
  const queryLat = lat !== undefined && lat !== null ? Number(lat) : null;
  const queryLng = lng !== undefined && lng !== null ? Number(lng) : null;
  const hasDirectPoint =
    queryLat !== null && queryLng !== null && !Number.isNaN(queryLat) && !Number.isNaN(queryLng);

  address = (address || "").trim();
  city = (city || "").trim();

  if (!address && !city && !hasDirectPoint) return { warehouse: null };

  const {companyRoute,exactRoute,routingFor}=require("../services/tariffs");
  const policy=await routingFor(prisma,company);
  const preferred=await companyRoute(prisma,city,method,company,policy);
  if(preferred)return {warehouse:preferred,distanceKm:null,matchType:"COMPANY_RULE"};
  const exact=await exactRoute(prisma,city,method,null,address,policy);
  if(exact)return {warehouse:exact,distanceKm:null,matchType:"EXACT_CITY"};
  const geocoded = await prisma.unloadingWarehouse.findMany({
    where: {active:true, lat: { not: null }, lng: { not: null } },
  });

  const candidates=geocoded.filter(w=>!policy.excluded.has(w.id)).sort((a,b)=>Number(b.defaultForCity)-Number(a.defaultForCity)||a.id-b.id);
  const allWarehouses=candidates.filter((w,i)=>i===candidates.findIndex(x=>x.city===w.city&&x.province===w.province));
  if(!allWarehouses.length)return {warehouse:null,reason:"NO_GEOCODED_WAREHOUSES"};
  // An excluded local warehouse can locate the town, but can never be selected.
  const [town,province]=city.split(/\s*[-–]\s*/);
  const centers=geocoded.filter(w=>policy.excluded.has(w.id)&&town&&normalizeCityName(w.city)===normalizeCityName(town)
    &&(!province||normalizeCityName(w.province)===normalizeCityName(province)));
  const centerFallback=()=>{
    if(centers.length!==1)return null;
    const anchor=centers[0];
    const nearby=findNearestWarehouse(anchor.lat,anchor.lng,allWarehouses);
    return nearby && {...nearby,usedCityCenterFallback:true,matchType:"CITY_CENTER"};
  };
  // مورد مستقیم‌ترین حالت: کاربر خودش روی نقشه کلیک کرده - این مختصات را
  // عیناً برای پیدا کردن نزدیک‌ترین انبار استفاده می‌کنیم، بدون هیچ
  // geocode یا اعتبارسنجی اضافه (چون خودِ کاربر نقطه‌ی دقیق را انتخاب کرده).
  if (hasDirectPoint) {
    const nearest = findNearestWarehouse(queryLat, queryLng, allWarehouses);
    if (!nearest) {
      return { warehouse: null, reason: "NO_GEOCODED_WAREHOUSES" };
    }
    return {
      warehouse: nearest.warehouse,
      distanceKm: Math.round(nearest.distanceKm * 10) / 10,
      matchedPoint: { lat: queryLat, lng: queryLng, address: null },
      usedCityCenterFallback: false,
      matchType: "MAP_PICKED",
    };
  }

  // استان‌های موجود در لیست انبارها، و استان نوشته‌شده اول آدرس (اگر بود).
  const provinces = [...new Set(allWarehouses.map((w) => w.province))];
  const addressProvince = detectProvinceFromAddress(address, provinces);
  const targetCity = city ? normalizeCityName(city) : "";

  // قدم صفر - مهم‌ترین اصلاح: اگر شهر گیرنده دقیقاً یکی از همان شهرستان‌هایی
  // است که بارنو خودش در آن‌ها تخلیه بار دارد (لیست «انبارهای تخلیه بار»)،
  // اصلاً نیازی به geocode کردن آدرس با map.ir نیست - جواب قطعی و درست همان
  // شهرستان است، فارغ از اینکه map.ir برای آن آدرس چه چیز عجیبی برمی‌گرداند.
  // اگر یک اسم شهر در چند استان تکرار شده، استانِ اول آدرس تعیین‌کننده است.
  if (city) {
    const sameCity = allWarehouses.filter((w) => normalizeCityName(w.city) === targetCity);
    const exact = addressProvince ? sameCity.find((w) => w.province === addressProvince) : sameCity[0];
    if (exact) {
      return {
        warehouse: exact,
        distanceKm: 0,
        matchedPoint: { lat: exact.lat, lng: exact.lng, address: `${exact.city}، ${exact.province}` },
        usedCityCenterFallback: false,
        matchType: "EXACT_CITY",
      };
    }
  }

  // اگر در «شهر مقصد» به‌جای شهر، اسم یک استان نوشته شده (مثلاً «تهران») از آن به‌عنوان استان
  // استفاده می‌کنیم؛ استان اول آدرس اولویت دارد.
  const cityAsProvince = city ? provinces.find((p) => normalizeCityName(p) === targetCity) : null;
  const provinceName = addressProvince || cityAsProvince || null;
  const provinceWarehouses = provinceName ? allWarehouses.filter((w) => w.province === provinceName) : [];
  // شهر واقعی فقط وقتی به geocode داده می‌شود که اسم استان نباشد.
  const realCity = city && !(cityAsProvince && !addressProvince) ? city : "";

  if (!address) {
    return centerFallback() || provinceFallbackResult(provinceName, provinceWarehouses) || { warehouse: null, reason: "ADDRESS_NOT_FOUND" };
  }

  // شهر گیرنده دقیقاً در لیست خودمان نبود - برای بایاس/فیلتر یک نقطه‌ی مرجع
  // تقریبی (نزدیک‌ترین تطبیق متنی؛ اول داخل همان استان) پیدا می‌کنیم، فقط برای
  // کمک به map.ir و اعتبارسنجی نتیجه - نه به عنوان جواب نهایی.
  let cityAnchor = null;
  if (realCity) {
    const pool = provinceWarehouses.length ? provinceWarehouses : allWarehouses;
    cityAnchor = pool.find((w) => looselySameCity(normalizeCityName(w.city), targetCitySafe(realCity))) || null;
  }

  let point;
  try {
    point = await geocodeText(address, {
      province: provinceName || cityAnchor?.province,
      city: realCity ? cityAnchor?.city || realCity : undefined,
      near: cityAnchor ? { lat: cityAnchor.lat, lng: cityAnchor.lng } : undefined,
    });
  } catch (err) {
    // موقع صدا زدن از داخل سرور (نه از روت HTTP) نباید کل ساخت فاکتور به
    // خاطر خطای geocode متوقف شود - فقط یعنی این‌بار انبار پیدا نشد.
    return centerFallback() || provinceFallbackResult(provinceName, provinceWarehouses) || { warehouse: null, reason: "GEOCODE_ERROR", error: err.message };
  }

  let usedCityCenterFallback = false;
  if (point && cityAnchor) {
    const distanceFromCity = haversineKm(point.lat, point.lng, cityAnchor.lat, cityAnchor.lng);
    if (distanceFromCity > MAX_PLAUSIBLE_DISTANCE_FROM_CITY_KM) {
      // نتیجه‌ی map.ir به‌وضوح نامرتبط است (مثلاً استانی کاملاً دیگر) -
      // به‌جای آدرس غلط، مرکز همان شهرستانی که کاربر گفته را ملاک قرار می‌دهیم.
      point = { lat: cityAnchor.lat, lng: cityAnchor.lng, address: `${cityAnchor.city}، ${cityAnchor.province} (مرکز شهرستان)` };
      usedCityCenterFallback = true;
    }
  }

  if (!point) {
    // اگر آدرس کامل هیچ نتیجه‌ای نداد ولی خود شهر را (حتی تقریبی) می‌شناسیم، حداقل مرکز شهر را پیشنهاد بده.
    if (cityAnchor) {
      point = { lat: cityAnchor.lat, lng: cityAnchor.lng, address: `${cityAnchor.city}، ${cityAnchor.province} (مرکز شهرستان)` };
      usedCityCenterFallback = true;
    } else {
      return centerFallback() || provinceFallbackResult(provinceName, provinceWarehouses) || { warehouse: null, reason: "ADDRESS_NOT_FOUND" };
    }
  }

  // اگر استان مقصد مشخص است، اول بین انبارهای همان استان می‌گردیم؛ اگر آنجا
  // انباری نبود، بین همه.
  const nearest =
    (provinceWarehouses.length && findNearestWarehouse(point.lat, point.lng, provinceWarehouses)) ||
    findNearestWarehouse(point.lat, point.lng, allWarehouses);
  if (!nearest) {
    return { warehouse: null, reason: "NO_GEOCODED_WAREHOUSES" };
  }

  return {
    warehouse: nearest.warehouse,
    distanceKm: Math.round(nearest.distanceKm * 10) / 10,
    matchedPoint: { lat: point.lat, lng: point.lng, address: point.address },
    usedCityCenterFallback,
    matchedProvince: provinceName,
  };
}

// روتِ نازک HTTP - فقط query را می‌گیرد، به تابع خالص بالا تحویل می‌دهد.
async function findNearestWarehouseRoute(req, res) {
  const id=Number(req.user.role==="COMPANY"?req.user.partnerCompanyId:req.query.companyId);
  const invoiceId=Number(req.query.invoiceId);
  const invoice=req.user.role!=="COMPANY" && Number.isSafeInteger(invoiceId)&&invoiceId>0 ?
    await prisma.invoice.findUnique({where:{id:invoiceId},select:{companyName:true,partnerCompany:{select:{name:true}}}}):null;
  const company=Number.isSafeInteger(id)&&id>0?await prisma.partnerCompany.findUnique({where:{id},select:{name:true}}):null;
  const result = await resolveNearestWarehouse({
    company:invoice?.partnerCompany?.name||invoice?.companyName||company?.name,method:req.query.method,
    address: req.query.address,
    city: req.query.city,
    lat: req.query.lat,
    lng: req.query.lng,
  });
  if (result.reason === "GEOCODE_ERROR") {
    return res.status(502).json({ error: result.error });
  }
  if(result.warehouse){
    const {id,province,city,lat,lng}=result.warehouse;
    result.warehouse={id,province,city,lat,lng};
  }
  res.json(result);
}

// تطبیق تقریبی اسم شهر. اسم‌های کوتاه (مثل «ری») نباید داخل اسم‌های بلندتر
// (مثل «شهریار») پیدا شوند، پس تطبیق «شامل بودن» فقط برای اسم‌های ۴ حرف به بالا
// مجاز است؛ اسم‌های کوتاه‌تر فقط باید دقیقاً برابر باشند.
function looselySameCity(a, b) {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 4) return false;
  return long.includes(short);
}

function targetCitySafe(city) {
  return normalizeCityName(city);
}

// جستجوی آزاد یک آدرس/مکان برای نمایش روی نقشه‌ی انتخاب موقعیت
// (AddressMapPicker) توی فرم فاکتور - وقتی کاربر بجای کلیک روی نقشه،
// اسم آدرس/محل رو تایپ می‌کنه. برخلاف findNearestWarehouseRoute، اینجا
// فیلتر province/city نداریم چون قرار نیست بین شهرهای شناخته‌شده‌ی
// انبارها انتخاب کنیم - فقط می‌خواهیم مکانی که کاربر تایپ کرده رو پیدا
// و روی نقشه نشون بدیم؛ انتخاب نهایی هنوز با خود کاربر (کلیک روی نقشه)
// یا با همین نتیجه (اگر تأیید کند) خواهد بود.
async function geocodeSearch(req, res) {
  const text = (req.query.text || "").trim();
  if (text.length < 2) return res.json({ point: null });

  let point;
  try {
    point = await geocodeText(text);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }

  if (!point) return res.json({ point: null });
  res.json({ point: { lat: point.lat, lng: point.lng, address: point.address } });
}

// نام باربری پیش‌فرض (برای رسید خروج از انبار) - وقتی یک مرسوله بدون نام
// باربری ساخته می‌شود همین مقدار جایگزینش می‌شود (نگاه کنید به
// buildParcelCreateData در invoice.controller.js).
async function getDefaultCarrierName(req, res) {
  const settings = await prisma.appSettings.findUnique({ where: { id: 1 } });
  res.json({ defaultCarrierName: settings?.defaultCarrierName || "" });
}

async function setDefaultCarrierName(req, res) {
  const defaultCarrierName = (req.body.defaultCarrierName || "").trim();
  const settings = await prisma.appSettings.upsert({
    where: { id: 1 },
    update: { defaultCarrierName },
    create: { id: 1, defaultCarrierName },
  });
  res.json({ settings });
}

// کنترل مسیریاب خودکار فاکتورهای VisualFox/FoxPro (روشن/خاموش + تاریخ شروع).
async function getFoxproAutoRoute(req, res) {
  res.json(await getAutoRouteGate());
}

async function setFoxproAutoRoute(req, res) {
  const data = {};
  if (req.body.enabled !== undefined) data.foxproAutoRouteEnabled = Boolean(req.body.enabled);
  if (req.body.from !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.from)) || Number.isNaN(Date.parse(req.body.from))) {
      return res.status(400).json({ error: "تاریخ شروع نامعتبر است." });
    }
    data.foxproAutoRouteFrom = String(req.body.from);
  }
  await prisma.appSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  invalidateAutoRouteGate();
  res.json(await getAutoRouteGate());
}

module.exports = {
  getFoxproAutoRoute,
  setFoxproAutoRoute,
  listWarehouses,
  getDefaultCarrierName,
  setDefaultCarrierName,
  updateWarehouse,
  regeocodeWarehouse,
  findNearestWarehouseRoute,
  geocodeSearch,
  resolveNearestWarehouse,
};
