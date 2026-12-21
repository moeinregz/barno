require("express-async-errors");
const express = require("express");
const { ensureFreightFlagsFresh } = require("./utils/freightLabels");
const cors = require("cors");
const morgan = require("morgan");
const path = require("path");
const fs = require("fs");

const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const invoiceRoutes = require("./routes/invoice.routes");
const parcelRoutes = require("./routes/parcel.routes");
const partnerRoutes = require("./routes/partner.routes");
const partnerAdminRoutes = require("./routes/partnerAdmin.routes");
const trackRoutes = require("./routes/track.routes");
const uploadRoutes = require("./routes/upload.routes");
const hubRoutes = require("./routes/hub.routes");
const warehouseRoutes = require("./routes/warehouse.routes");
const receiverRoutes = require("./routes/receiver.routes");
const ticketRoutes = require("./routes/ticket.routes");
const fundRoutes = require("./routes/fund.routes");
const leadRoutes = require("./routes/lead.routes");
const notificationRoutes = require("./routes/notification.routes");
const smsRoutes = require("./routes/sms.routes");
const deliveryCodeRoutes = require("./routes/deliveryCode.routes");
const publicDriverRoutes = require("./routes/publicDriver.routes");
const crmRoutes = require("./routes/crm.routes");
const arrivalsRoutes = require("./routes/arrivals.routes");
const staffOverviewRoutes = require("./routes/staffOverview.routes");
const parcelCallsRoutes = require("./routes/parcelCalls.routes");
const publicConfirmRoutes = require("./routes/publicConfirm.routes");
const { ensureProductCatalogFresh } = require("./utils/productCatalog");
const pakshomaTestRoutes = require("./routes/pakshomaTest.routes");
const baseTablesRoutes = require("./routes/baseTables.routes");
const financeRoutes = require("./routes/finance.routes");
const reportsRoutes = require("./routes/reports.routes");
const { realtimeChangeMiddleware } = require("./realtime");
const { hideExpectedCodeFromStaff } = require("./utils/sanitize");

const app = express();
app.set("json replacer", (key,value) => ["exitReportHidden","exitReportData"].includes(key) ? undefined : value);

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim());

app.use(cors({ origin: allowedOrigins }));
// پیش‌فرض express.json فقط ۱۰۰kb است - برخی فاکتورهای فاکسپرو (وقتی یک
// فاکتور تعداد زیادی گیرنده/قلم‌کالا دارد) از این حد رد می‌شوند و با خطای
// «request entity too large» رد می‌شدند. به ۱۰ مگابایت افزایش داده شد.
app.use(express.json({ limit: "10mb" }));
app.use(require("./middleware/normalizeDigits")); // ارقام فارسی/عربی ورودی => انگلیسی
app.use(morgan("dev"));
app.use(hideExpectedCodeFromStaff); // کد مورد انتظار تحویل را از پاسخ‌های کارمندها حذف می‌کند
app.use(realtimeChangeMiddleware); // بعد از هر تغییر موفق، سیگنال بلادرنگ به کلاینت‌ها
app.use("/api", (req, res, next) => Promise.all([ensureFreightFlagsFresh(), ensureProductCatalogFresh()]).then(() => next())); // تیک «شرکت/مشتری» شرکت‌ها (حداکثر هر ۳۰ ثانیه از دیتابیس)

// Uploaded photos/receipts/PDFs (goods photos, carrier receipts, delivery proof).
const uploadsStaticPath = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, "..", "uploads");
app.use("/uploads", express.static(uploadsStaticPath));

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/accounting",require("./routes/accounting.routes"));
app.use("/api/work", require("./routes/work.routes"));
app.use("/api/tasks", require("./routes/teamTasks.routes"));
app.use("/api/operations", require("./routes/operations.routes"));
app.use("/api/crm", crmRoutes); // صفحه‌ی CRM / ERM
app.use("/api/arrivals", arrivalsRoutes); // وضعیت رسیدن محموله به مقصد
app.use("/api/overview", staffOverviewRoutes); // انبار (موجودی) و خلاصه‌ی داشبورد کارکنان
app.use("/api/parcel-calls", parcelCallsRoutes); // تماس‌ها و اشکال‌های هر گیرنده (CRM/ERM)
app.use("/api/parcels", parcelRoutes);
app.use("/api/partner", partnerRoutes); // external companies (API key)
app.use("/api/admin/partners", partnerAdminRoutes); // admin manages partner companies
app.use("/api/track", trackRoutes); // public tracking by code
app.use("/api/uploads", uploadRoutes); // photo/receipt/PDF uploads
app.use("/api/hubs", hubRoutes); // destination hub route-planner mapping
app.use("/api/warehouses", warehouseRoutes); // انبارهای تخلیه بار - نزدیک‌ترین‌یابی بر اساس آدرس گیرنده
app.use("/api/receivers", receiverRoutes); // receiver search/autocomplete
app.use("/api/tickets", ticketRoutes); // admin/employee ticket management
app.use("/api/fund", fundRoutes); // صندوق مالی - واریزی شرکت‌ها و تسویه خودکار فاکتورها
app.use("/api/leads", leadRoutes); // درخواست‌های همکاری از فرم صفحه‌ی اصلی سایت
app.use("/api/notifications", notificationRoutes); // زنگوله‌ی نوتیف داخل پنل (یادآوری تیکت و...)
app.use("/api/public/confirm", publicConfirmRoutes); // تایید دریافت بار توسط گیرنده (لینک امضادار پیامک)
app.use("/api/public/driver", publicDriverRoutes); // صفحه‌ی عمومی راننده: ثبت کد تحویل بدون ورود (رمز اختیاری)
app.use("/api/delivery-codes", deliveryCodeRoutes); // ثبت کد تحویل توسط تحویل‌دهنده؛ تایید خودکار با وب‌سرویس پاکشوما
app.use("/api/admin/reports", reportsRoutes); // گزارشات: امور مشتریان / صورت‌حساب / ویژه (فقط ادمین)
app.use("/api/admin/finance", financeRoutes); // طلب و بدهی مشتریان/باربری‌ها/تخلیه بارها (فقط ادمین)
app.use("/api/admin/base-tables", baseTablesRoutes); // اطلاعات پایه: شهرها، کالاها، ... (فقط ادمین)
app.use("/api/admin/pakshoma-test", pakshomaTestRoutes); // تست دستی SOAP پاکشوما (فقط ادمین)
app.use("/api/sms", smsRoutes); // پنل مدیریت متن پیامک هر مرحله (کلی/مخصوص هر شرکت)

// --- Serve the built React app from this same Node process ---
// Optional: only kicks in if a built frontend is found. Two layouts are
// supported so the same code works both on cPanel-style hosts (server/ and
// client/ as sibling folders) and on single-folder PaaS deploys like Liara
// (where the built frontend is copied into server/public before zipping
// just the server/ folder):
//   1. <project root>/client/dist   (sibling-folder layout, e.g. cPanel)
//   2. <server>/public              (single-folder layout, e.g. Liara)
const clientDistCandidates = [
  path.join(__dirname, "..", "..", "client", "dist"),
  path.join(__dirname, "..", "public"),
];
const clientDistPath = clientDistCandidates.find((p) => fs.existsSync(p));
if (clientDistPath) {
  const publicPage = /^\/(?:track|(?:services|blog)(?:\/[a-z0-9-]+)?)\/?$/;
  app.get(publicPage, (req, res, next) => {
    const route = req.path.replace(/\/$/, "");
    const file = path.join(clientDistPath, route.slice(1), "index.html");
    if (route === "/track" && Object.hasOwn(req.query, "code")) res.set("X-Robots-Tag", "noindex, follow");
    res.sendFile(file, (err) => {
      if (!err) return;
      if (err.status === 404) return next();
      next(err);
    });
  });
  app.use(express.static(clientDistPath, { redirect: false }));
  // The protected app still uses React Router. Public URLs with unknown slugs
  // return an actual 404, and a missing asset never returns the homepage.
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads")) return next();
    res.set("X-Robots-Tag", "noindex, follow");
    if (req.path.startsWith("/assets/") || path.extname(req.path)) return res.sendStatus(404);
    if (/^\/(?:services|blog)\/.+|^\/404\/?$/.test(req.path)) res.status(404);
    res.sendFile(path.join(clientDistPath, "index.html"));
  });
}

// Central error handler - keeps error shape consistent across the API.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || "خطای داخلی سرور." });
});

module.exports = app;
