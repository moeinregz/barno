// لایه‌ی ارتباط با API نقشه نشان (Neshan Maps Platform) برای:
//  1) geocodeText   - تبدیل متن آدرس/نام شهر به مختصات (lat, lng) - از سرویس
//     اختصاصی «Geocoding Plus» نشان استفاده می‌کند که برخلاف Search عمومی
//     map.ir، به‌طور رسمی province/city را به عنوان فیلتر ساختاریافته قبول
//     می‌کند (نه فقط bias) - دقیقاً چیزی که برای این فیچر لازم بود.
//  2) reverseGeocode - تبدیل مختصات به آدرس متنی - فقط برای نمایش/دیباگ.
//
// این فایل جایگزین mapir.service.js است و همان امضای توابع را دارد
// (geocodeText(text, options) و reverseGeocode(lat, lng))، پس بقیه‌ی کد
// (از جمله منطق EXACT_CITY و اعتبارسنجی فاصله در warehouse.controller.js)
// بدون تغییر کار می‌کند.
//
// دو نکته که از اجرای واقعی روی سرور فهمیدیم و این نسخه برایشان مقاوم شده:
//  1) اگر province/city فرستاده‌شده دقیقاً با نامی که در دیتابیس داخلی نشان
//     ثبت شده یکی نباشد (مثلاً فاصله/نیم‌فاصله یا اسم قدیمی)، نشان به‌جای
//     JSON یک متن ساده‌ی «City not found» برمی‌گرداند. این حالت را حالا
//     تشخیص می‌دهیم و به‌صورت خودکار همان درخواست را بدون فیلتر province/city
//     دوباره امتحان می‌کنیم (فقط با bias مکانی در صورت وجود).
//  2) پلن فعلی حساب نشان محدودیت نرخ درخواست دارد (خطای «API Key rate
//     exceeded»، HTTP 482). به‌جای شکست فوری، حالا با backoff چند بار دوباره
//     تلاش می‌کنیم (RATE_LIMIT_RETRY_DELAYS_MS) که برای اکثر پلن‌ها کافی است.

const https = require("https");

const NESHAN_HOST = "api.neshan.org";
// فاصله‌های تلاش مجدد وقتی به rate-limit می‌خوریم. اگر با پلن شما هنوز کم
// است، این آرایه را طولانی‌تر/عدد‌هایش را بزرگ‌تر کنید.
const RATE_LIMIT_RETRY_DELAYS_MS = [3000, 8000, 20000, 40000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getApiKey() {
  const key = process.env.NESHAN_API_KEY;
  if (!key) {
    throw new Error(
      "متغیر محیطی NESHAN_API_KEY تنظیم نشده است. کلید API نقشه نشان را از platform.neshan.org بگیرید و در فایل .env سرور قرار دهید."
    );
  }
  return key;
}

function isRateLimitError(err) {
  return /rate exceeded|rate limit|too many requests/i.test(err?.message || "");
}

function isCityNotFoundError(err) {
  return /city not found/i.test(err?.message || "");
}

function httpsGetJsonOnce(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: NESHAN_HOST,
      path,
      method: "GET",
      headers: { "Api-Key": getApiKey() },
      timeout: 15000,
    };

    const req = https.request(options, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        let json;
        try {
          json = body ? JSON.parse(body) : {};
        } catch {
          // نشان برای بعضی خطاها (مثل «City not found») به‌جای JSON، متن
          // ساده برمی‌گرداند - همان متن را در پیام خطا نگه می‌داریم تا
          // isCityNotFoundError/isRateLimitError بتوانند تشخیصش بدهند.
          return reject(new Error(body.trim() || `پاسخ غیرمنتظره از نشان (JSON نیست) برای ${path}`));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const msg = json?.message || json?.error || body.slice(0, 300);
          return reject(new Error(msg || `خطای نشان (HTTP ${res.statusCode}) برای ${path}`));
        }
        resolve(json);
      });
    });

    req.on("timeout", () => req.destroy(new Error(`درخواست به نشان بیش از حد طول کشید: ${path}`)));
    req.on("error", (err) => reject(new Error(`خطای اتصال به نشان: ${err.message}`)));
    req.end();
  });
}

// مثل httpsGetJsonOnce ولی وقتی خطای rate-limit بگیرد، با backoff چند بار
// دوباره تلاش می‌کند قبل از اینکه نهایتاً شکست را بالا بفرستد.
async function httpsGetJson(path) {
  let lastErr;
  for (let attempt = 0; attempt <= RATE_LIMIT_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await httpsGetJsonOnce(path);
    } catch (err) {
      lastErr = err;
      if (!isRateLimitError(err) || attempt === RATE_LIMIT_RETRY_DELAYS_MS.length) {
        throw err;
      }
      await sleep(RATE_LIMIT_RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastErr;
}

// چند شکل شناخته‌شده/محتمل پاسخ Geocoding Plus را امتحان می‌کند تا
// {lat, lng, address} اولین نتیجه را دربیاورد. برمی‌گرداند null اگر هیچ
// نتیجه‌ای پیدا نشد.
function extractFirstResult(json) {
  // شکل واقعی Geocoding Plus (تأیید شده با پاسخ واقعی سرور):
  // { items: [ { location: { latitude, longitude }, province, city, neighbourhood, unMatchedTerm } ] }
  if (Array.isArray(json?.items) && json.items.length) {
    const item = json.items[0];
    const loc = item?.location;

    if (loc && typeof loc.latitude === "number" && typeof loc.longitude === "number") {
      const address = [item.province, item.city, item.neighbourhood].filter(Boolean).join("، ") || null;
      return { lat: loc.latitude, lng: loc.longitude, address, raw: item };
    }

    // حالت پشتیبان: اگر یک نسخه‌ی دیگر از حساب/API با کلید x/y پاسخ داد.
    if (loc && typeof loc.y === "number" && typeof loc.x === "number") {
      return {
        lat: loc.y,
        lng: loc.x,
        address: item.address || item.region || item.title || null,
        raw: item,
      };
    }
  }

  if (json?.location && typeof json.location.latitude === "number" && typeof json.location.longitude === "number") {
    const address = [json.province, json.city, json.neighbourhood].filter(Boolean).join("، ") || json.address || null;
    return { lat: json.location.latitude, lng: json.location.longitude, address, raw: json };
  }

  if (json?.location && typeof json.location.y === "number" && typeof json.location.x === "number") {
    return { lat: json.location.y, lng: json.location.x, address: json.address || null, raw: json };
  }

  const lat = json?.lat ?? json?.latitude;
  const lng = json?.lng ?? json?.longitude;
  if (typeof lat === "number" && typeof lng === "number") {
    return { lat, lng, address: json.address || json.formattedAddress || null, raw: json };
  }

  return null;
}

async function requestGeocode(text, { province, city, near } = {}) {
  const body = { address: text };
  if (province) body.province = province;
  if (city) body.city = city;
  if (near && typeof near.lat === "number" && typeof near.lng === "number") {
    body.location = { latitude: near.lat, longitude: near.lng };
  }
  const path = `/geocoding/v1/plus?json=${encodeURIComponent(JSON.stringify(body))}`;
  const json = await httpsGetJson(path);
  return extractFirstResult(json);
}

// لایه‌ی سوم/آخر: سرویس Search عمومی نشان (v1/search) - این یک دیتابیس
// جدا از Geocoding Plus دارد (بیشتر POI-محور) و برای شهرهای کوچک/کمتر
// شناخته‌شده که Geocoding Plus برایشان «items: []» خالی برمی‌گرداند، اغلب
// همچنان جواب می‌دهد. پاسخش شکل دیگری دارد: items[].location = {x: lng, y: lat}.
async function searchFallback(text, near) {
  const params = new URLSearchParams({ term: text });
  if (near && typeof near.lat === "number" && typeof near.lng === "number") {
    params.set("lat", String(near.lat));
    params.set("lng", String(near.lng));
  }
  let json;
  try {
    json = await httpsGetJson(`/v1/search?${params.toString()}`);
  } catch {
    return null;
  }
  const item = Array.isArray(json?.items) && json.items[0];
  if (!item) return null;
  const loc = item.location;
  if (loc && typeof loc.y === "number" && typeof loc.x === "number") {
    return {
      lat: loc.y,
      lng: loc.x,
      address: item.address || item.region || item.title || null,
      raw: item,
    };
  }
  return null;
}

// text: متنی که می‌خواهیم مکانش را پیدا کنیم (آدرس کامل گیرنده یا "شهر، استان").
//
// options.province / options.city: در صورت وجود، مستقیماً به عنوان فیلد
//   ساختاریافته‌ی province/city به Geocoding Plus نشان فرستاده می‌شود.
// options.near: { lat, lng } - نقطه‌ی مرکز جستجو (bias).
async function geocodeText(text, options = {}) {
  if (!text || !text.trim()) return null;
  const trimmed = text.trim();
  const hasFilter = Boolean(options.province || options.city);

  try {
    const result = await requestGeocode(trimmed, options);
    if (result) return result;
  } catch (err) {
    // اگر province/city داده‌شده با نام داخلی نشان مطابقت نداشت، به‌جای
    // شکست کامل، بدون فیلتر دوباره امتحان می‌کنیم.
    if (!hasFilter || !isCityNotFoundError(err)) throw err;
  }

  let fallbackResult = null;
  if (hasFilter) {
    // تلاش دوم: بدون فیلتر province/city، فقط با bias مکانی (در صورت وجود).
    fallbackResult = await requestGeocode(trimmed, { near: options.near });
    if (fallbackResult) return fallbackResult;
  }

  // تلاش سوم/آخر: سرویس Search نشان (دیتابیس جدا) - برای شهرهای کوچکی که
  // Geocoding Plus اصلاً نمی‌شناسدشان.
  return searchFallback(trimmed, options.near);
}

async function reverseGeocode(lat, lng) {
  const json = await httpsGetJson(`/v5/reverse?lat=${lat}&lng=${lng}`);
  const address =
    json?.formattedAddress ||
    [json?.state, json?.city, json?.district, json?.routeName].filter(Boolean).join("، ") ||
    null;
  return { address, raw: json };
}

module.exports = { geocodeText, reverseGeocode };
