// لایه‌ی بلادرنگ (Socket.IO) - سایت بدون رفرش، همه‌چیز (تیکت، فاکتور، صندوق...)
// خودش به‌روز می‌شود.
//
// طراحی عمداً ساده و امن است: سرور هیچ داده‌ای از طریق سوکت نمی‌فرستد، فقط
// یک «سیگنال تغییر» با اسم موضوع (topic) پخش می‌کند. کلاینت‌ها بعد از
// دریافت سیگنال، داده‌ی خودشان را از همان API‌های معمولی (که دسترسی هر
// نقش را کنترل می‌کنند) دوباره می‌گیرند. بنابراین اطلاعات هیچ شرکتی به
// شرکت دیگر نشت نمی‌کند.
//
// هر درخواست تغییر‌دهنده (POST/PUT/PATCH/DELETE) که موفق باشد - از جمله
// درخواست‌های عامل sync فاکس‌پرو - خودکار یک سیگنال می‌فرستد؛ نیازی نیست
// هر controller جداگانه چیزی صدا بزند.

const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

let io = null;

function initRealtime(httpServer, allowedOrigins) {
  io = new Server(httpServer, {
    path: "/socket.io",
    serveClient: false,
    // احراز هویت با JWT داخل خود اتصال است (نه کوکی)، پس برای جلوگیری از قطع شدن
    // اتصال به‌خاطر تفاوت www / بدون www در آدرس سایت، همه‌ی originها پذیرفته می‌شوند.
    cors: { origin: true },
  });

  // فقط کاربران واردشده (JWT معتبر) وصل می‌شوند.
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("NO_TOKEN"));
      socket.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch (err) {
      next(new Error("BAD_TOKEN"));
    }
  });

  io.on("connection", (socket) => {
    const u = socket.user || {};
    socket.join(`user:${u.id}`);
    if (u.role === "ADMIN" || u.role === "EMPLOYEE") socket.join("staff");
    if (u.role === "COMPANY" && u.partnerCompanyId) socket.join(`company:${u.partnerCompanyId}`);
  });

  return io;
}

// آدرس API -> موضوع‌هایی که باید تازه شوند. موضوع‌های مرتبط (فاکتور، مرسوله،
// صندوق) عمداً با هم پخش می‌شوند چون تغییر یکی روی نمایش بقیه اثر دارد.
function topicsForPath(path) {
  const parts = path.replace(/^\/api\//, "").split("/");
  const seg = parts[0];
  switch (seg) {
    case "invoices":
    case "parcels":
    case "partner": // عامل sync فاکس‌پرو / API شرکت‌ها
    case "receivers":
      return ["invoices", "parcels", "fund", "deliveryCodes", ...(seg === "parcels" ? ["pettyCash"] : [])];
    case "delivery-codes":
    case "public": // ثبت کد تحویل از صفحه‌ی عمومی راننده -> پنل ادمین/کارمند فوری تازه شود
      return ["deliveryCodes", "parcels"];
    case "operations":
      return parts[1] === "petty-cash" ? ["pettyCash"] : ["parcels", "invoices"];
    case "crm":
      return ["parcels", "pettyCash"];
    case "parcel-calls":
      return ["parcels", "fund", "finance"];
    case "fund":
      return ["fund", "invoices"];
    case "tickets":
      return ["tickets", "notifications"];
    case "notifications":
      return ["notifications"];
    case "users":
      return ["users"];
    case "admin":
      return ["partners", "users"];
    case "leads":
      return ["leads"];
    case "sms":
      return ["sms"];
    case "warehouses":
    case "hubs":
      return ["warehouses", "parcels"];
    default:
      return []; // auth, uploads, track و ... تغییری در داده‌ی نمایشی ایجاد نمی‌کنند
  }
}

function emitTopics(topics) {
  if (!io || !topics?.length) return;
  io.emit("data:changed", { topics, at: Date.now() });
}

function emitToStaff(event, payload) {
  if (io) io.to("staff").emit(event, payload);
}

function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

// میدل‌ویر: بعد از هر درخواست تغییر‌دهنده‌ی موفق، سیگنال پخش می‌کند.
function realtimeChangeMiddleware(req, res, next) {
  const method = req.method;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const topics = topicsForPath(req.originalUrl.split("?")[0]);
    if (topics.length) emitTopics(topics);
  });
  next();
}

module.exports = { initRealtime, emitTopics, emitToStaff, emitToUser, realtimeChangeMiddleware, topicsForPath };
