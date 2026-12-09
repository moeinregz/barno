import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PackageOpen, Truck, MapPin, FilePlus2, AlertTriangle, Clock, ClipboardList, Phone, Wallet, PlusCircle } from "lucide-react";
import api from "../api/axios";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

// نوار خلاصه‌ی بالای داشبورد کارکنان. ادمین و کارمند دو نمای متفاوت می‌بینند:
//  - ادمین: نمای مدیریتی (وضعیت کل بارها + تاییدها و پرداخت‌ها)
//  - کارمند: نمای عملیاتی («کارهای امروز» و میان‌بر به صفحه‌هایی که با آن‌ها کار می‌کند؛ بدون اطلاعات مالی)
function Card({ to, icon: Icon, label, value, tone = "navy", hint }) {
  const tones = {
    navy: "bg-white text-navy", teal: "bg-teal-soft text-teal", gold: "bg-gold-soft text-gold-dark", danger: "bg-danger-soft text-danger", ok: "bg-success-soft text-success",
  };
  return (
    <Link to={to} title={hint} className={`group flex items-center gap-3 rounded-xl border border-line-strong px-3 py-2 shadow-card transition hover:-translate-y-0.5 hover:shadow-bold-sm ${tones[tone]}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/70"><Icon size={17} /></span>
      <div className="min-w-0 leading-tight">
        <div className="text-xl font-black tabular-nums">{value ?? "…"}</div>
        <div className="truncate text-[11px] font-bold opacity-80">{label}</div>
      </div>
    </Link>
  );
}

export default function StaffOverview({ role }) {
  const [s, setS] = useState(null);
  const load = useCallback(() => { api.get("/overview/staff-summary").then(({ data }) => setS(data)).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(["parcels", "invoices", "fund"], load);

  if (role === "ADMIN") {
    return (
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
        <Card to="/warehouse-stock" icon={PackageOpen} label="در انبار" value={s?.inWarehouse} tone="teal" />
        <Card to="/dashboard" icon={Truck} label="ارسال‌شده (در راه)" value={s?.inTransit} />
        <Card to="/crm" icon={MapPin} label="رسیده، منتظر تحویل" value={s?.arrivedWaiting} tone="gold" />
        <Card to="/dashboard" icon={FilePlus2} label="ثبت‌شده امروز" value={s?.registeredToday} />
        <Card to="/invoices/pending" icon={Clock} label="در انتظار تایید" value={s?.pendingApprovals} tone={s?.pendingApprovals ? "gold" : "navy"} />
        <Card to="/payment-requests" icon={Wallet} label="تایید پرداخت‌ها" value={s?.paymentRequests} tone={s?.paymentRequests ? "gold" : "navy"} />
        <Card to="/crm" icon={AlertTriangle} label="اشکال باز" value={s?.openIssues} tone={s?.openIssues ? "danger" : "ok"} />
      </div>
    );
  }
  return (
    <div className="mb-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-extrabold text-navy">کارهای امروز</span>
        <Link to="/invoices/new" className="btn-accent ms-auto h-8 px-3 text-xs"><PlusCircle size={14} /> ثبت فاکتور جدید</Link>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        <Card to="/invoices/pending" icon={Clock} label="درخواست در انتظار تایید" value={s?.pendingApprovals} tone={s?.pendingApprovals ? "gold" : "navy"} />
        <Card to="/invoices/pending-foxpro" icon={ClipboardList} label="در انتظار ثبت در VFP" value={s?.pendingFoxpro} tone={s?.pendingFoxpro ? "gold" : "navy"} />
        <Card to="/warehouse-stock" icon={PackageOpen} label="در انبار — آماده ارسال" value={s?.inWarehouse} tone="teal" />
        <Card to="/crm" icon={Phone} label="رسیده — نیاز به پیگیری" value={s?.arrivedWaiting} tone="gold" />
        <Card to="/crm" icon={AlertTriangle} label="اشکال باز" value={s?.openIssues} tone={s?.openIssues ? "danger" : "ok"} />
      </div>
    </div>
  );
}
