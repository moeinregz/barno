import Layout from "./Layout";

// قالب مشترک صفحه‌های «گزارشات»: سربرگ رنگی + کارت فیلتر.
export default function ReportShell({ icon: Icon, title, subtitle, tone = "from-[#0E2138] via-[#1D3A61] to-[#2C5490]", children }) {
  return (
    <Layout wide>
      <div className={`print:hidden relative mb-5 overflow-hidden rounded-xl2 bg-gradient-to-l ${tone} p-5 text-white shadow-bold-sm sm:p-6`}>
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><Icon size={24} /></div>
          <div>
            <h1 className="text-2xl font-extrabold">{title}</h1>
            {subtitle && <p className="text-sm opacity-85">{subtitle}</p>}
          </div>
        </div>
      </div>
      {children}
    </Layout>
  );
}

export const fmt = (n) => Number(n || 0).toLocaleString("en-US");
export const PAYMENT_TEXT = { PREPAID: "پیش‌کرایه", POSTPAID: "پس‌کرایه" };
export const STATUS_TEXT = { NOT_SENT: "ارسال نشده", SENT: "ارسال شده", ARRIVED: "به مقصد رسیده" };
export const STATUS_STYLE = { NOT_SENT: "bg-danger-soft text-danger", SENT: "bg-gold-soft text-gold-dark", ARRIVED: "bg-success-soft text-success" };

export function defaultYearRange(todayJalali, jalaliToIso, jalaliMonthLength) {
  const jy = todayJalali().jy;
  return { from: jalaliToIso(jy, 1, 1), to: jalaliToIso(jy, 12, jalaliMonthLength(jy, 12)) };
}
