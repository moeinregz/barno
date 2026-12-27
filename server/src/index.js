require("dotenv").config();
// Boot only once the additive MySQL changes are available to the generated client.
require("../scripts/catalog-upgrade")().then(start).catch(error=>{
  console.error("Catalog initialization failed",error.message);
  process.exit(1);
});

function start(){
const http = require("http");
const app = require("./app");
const prisma = require("./config/prisma");
const { initRealtime, emitTopics, emitToUser } = require("./realtime");
const { backfillInvoiceSeq } = require("./utils/invoiceSeq");
const { backfillTicketCityKeys } = require("./utils/ticketCities");
const { runDueSchedule } = require("./services/pakshomaLoadSync.service");
const { retryUnsent } = require("./services/deliveryCode.service");

const { processDueParcelReminders } = require("./services/parcelReminders.service");

const PORT = process.env.PORT || 4000;

// به‌جای app.listen مستقیم، یک http server می‌سازیم تا Socket.IO هم روی همان
// پورت/پروسه سوار شود (سایت بلادرنگ، بدون رفرش).
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map((o) => o.trim());
initRealtime(server, allowedOrigins);

server.listen(PORT, () => {
  console.log(`✅ Cargo tracking API running on http://localhost:${PORT}`);
  // یک‌بار و در پس‌زمینه: کلید عددی مرتب‌سازی را برای فاکتورهای قبلی پر می‌کند.
  backfillInvoiceSeq(prisma)
    .then((n) => n && console.log(`🔢 کلید مرتب‌سازی ${n} فاکتور قبلی پر شد.`))
    .catch((err) => console.error("خطا در پر کردن کلید مرتب‌سازی فاکتورها:", err.message));
  // یک‌بار و در پس‌زمینه: شهر/استانِ نرمال‌شده‌ی تیکت‌های قبلی (برای فیلتر تیکت‌ها بر اساس شهرِ کارمند).
  backfillTicketCityKeys(prisma)
    .then((n) => n && console.log(`🏙️  شهرِ ${n} تیکت قبلی برای فیلتر پر شد.`))
    .catch((err) => console.error("خطا در پر کردن شهرِ تیکت‌ها:", err.message));
});

// هر ۳۰ ثانیه یادآوری‌های تیکتِ سررسیدشده را به نوتیف داخل پنل تبدیل می‌کند.
async function processDueTicketReminders() {
  try {
    const due = await prisma.ticketReminder.findMany({
      where: { sent: false, remindAt: { lte: new Date() } },
      include: { ticket: { select: { ticketCode: true, title: true,status:true } } },
      take: 100,
    });
    for (const r of due) {
      const closed=["CLOSED","PENDING_CLOSE"].includes(r.ticket.status);
      const note=await prisma.$transaction(async tx=>{
        const claim=await tx.ticketReminder.updateMany({where:{id:r.id,sent:false,remindAt:r.remindAt},
          data:closed||!r.repeatMinutes?{sent:true}:{remindAt:new Date(Date.now()+r.repeatMinutes*60000)}});
        if (!claim.count||closed) return null;
        return tx.notification.create({data:{userId:r.userId,title:"یادآوری تیکت "+r.ticket.ticketCode,body:r.ticket.title,link:"/tickets/"+r.ticketId}});
      });
      if(note)emitToUser(r.userId,"notification:new",{...note,kind:"PARCEL_REMINDER"});
    }
    if (due.length) emitTopics(["notifications"]);
  } catch (err) {
    console.error("خطا در پردازش یادآوری تیکت:", err.message);
  }
}
setInterval(processDueTicketReminders, 30 * 1000);
setInterval(() => {
  processDueParcelReminders().catch((error) => console.error("یادآوری گیرندگان:", error.message));
}, 30 * 1000).unref();

// هر ۵ دقیقه کدهای تحویلی که هنوز به پاکشوما نرسیده‌اند (قطعی شبکه یا تنظیم‌نشده بودن) خودکار دوباره فرستاده می‌شوند.
async function retryUnsentDeliveryCodes() {
  try {
    const r = await retryUnsent();
    if (r?.tried) {
      console.log(`🔑 ارسال خودکار کد تحویل به پاکشوما: ${r.tried} مورد (${r.confirmed} تایید، ${r.rejected} رد، ${r.stillPending} بدون پاسخ)`);
      emitTopics(["deliveryCodes", "parcels"]);
    }
  } catch (err) {
    console.error("خطا در ارسال خودکار کد تحویل:", err.message);
  }
}
setInterval(retryUnsentDeliveryCodes, 5 * 60 * 1000);


// زمان اجرای بعدی و قفل در MySQL ذخیره می‌شوند تا بین پردازه‌های هاست مشترک باشند.
setInterval(() => {
  runDueSchedule().catch((error) => console.error("Pakshoma load schedule:", error.message));
}, 30 * 1000).unref();

const {alarms}=require("./services/work");
let checkingAlarms=false;
setInterval(async()=>{
  if(checkingAlarms)return;
  checkingAlarms=true;
  try {await alarms(prisma);} catch(error){console.error("work reminders",error.message);}
  finally{checkingAlarms=false;}
},30000).unref();

}
