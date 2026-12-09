// ارقام فارسی/عربی در همه‌ی ورودی‌ها (body و query) به انگلیسی تبدیل می‌شوند تا «۱۲۳» و «123» یک مقدار باشند
// (جستجو، شماره حواله، پلاک، مبلغ، تلفن ...). فیلدهای رمز عبور دست‌نخورده می‌مانند.
const toLatin = (s) =>
  s
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
const HAS = /[۰-۹٠-٩٫٬]/;
const SKIP_KEY = /pass|token|secret/i;

function walk(v, depth = 0) {
  if (depth > 8) return v;
  if (typeof v === "string") return HAS.test(v) ? toLatin(v) : v;
  if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    for (const k of Object.keys(v)) if (!SKIP_KEY.test(k)) v[k] = walk(v[k], depth + 1);
  }
  return v;
}

module.exports = function normalizeDigits(req, _res, next) {
  if (req.body && typeof req.body === "object") req.body = walk(req.body);
  if (req.query && typeof req.query === "object") {
    for (const k of Object.keys(req.query)) if (!SKIP_KEY.test(k)) req.query[k] = walk(req.query[k]);
  }
  next();
};
module.exports.toLatin = toLatin;
