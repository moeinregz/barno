// محدودکننده‌ی ساده‌ی درخواست (در حافظه، به‌ازای هر کلید) برای وب‌سرویس‌های شرکت‌ها.
// پیش‌فرض: ۱۲۰ درخواست در دقیقه به‌ازای هر شرکت. بیشتر از آن 429 با Retry-After.
function rateLimit({ windowMs = 60_000, max = 120, keyFn } = {}) {
  const hits = new Map(); // key -> { count, resetAt }
  // پاک‌سازی دوره‌ای تا حافظه بزرگ نشود
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref?.();
  void timer;

  return function rateLimitMiddleware(req, res, next) {
    const key = String(keyFn ? keyFn(req) : req.ip);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(max - entry.count, 0)));
    if (entry.count > max) {
      const retry = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retry));
      return res.status(429).json({ error: "تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.", retryAfterSeconds: retry });
    }
    next();
  };
}

// آی‌پی واقعی کاربر پشت پروکسی (Apache/cPanel). پروکسی IP کاربر را «به انتهای» X-Forwarded-For اضافه می‌کند؛ پس آخرین
// مقدار قابل‌اعتماد است و مقدارهای ابتدایی را کاربر می‌تواند جعل کند. بدون هدر از req.ip استفاده می‌شود.
function clientIpKey(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : req.ip;
}

module.exports = { rateLimit, clientIpKey };
