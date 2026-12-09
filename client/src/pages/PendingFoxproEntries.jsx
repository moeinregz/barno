import { useEffect, useState, useCallback } from "react";
import { ClipboardList, ChevronRight, ChevronLeft, CheckCircle2, Building2, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

export default function PendingFoxproEntries() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/invoices/pending-foxpro", { params: { page, pageSize: 10 } });
      setItems(data.items);
      setTotalPages(data.totalPages);
      setTotal(data.total);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت فهرست.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["invoices", "parcels"], () => load({ silent: true }));

  async function handleDismiss(id) {
    if (!window.confirm("آیا این فاکتور را دقیقاً همین الان توی Visual FoxPro ثبت کردید؟ با تایید، این ردیف موقت از این لیست پاک می‌شود (نسخه‌ی واقعی‌اش بعد از sync خودکار در داشبورد نمایش داده خواهد شد).")) return;
    setBusyId(id);
    try {
      await api.post(`/invoices/${id}/dismiss-pending-foxpro`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "عملیات ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <ClipboardList size={20} />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-navy">در انتظار ثبت در Visual FoxPro</h1>
          <p className="text-sm text-ink-soft mt-1">
            فاکتورهایی که ادمین تایید کرده، ولی هنوز کارمندان آن‌ها را توی نرم‌افزار VFP ثبت نکرده‌اند {total ? `(${total} مورد)` : ""}
          </p>
        </div>
      </div>
      <p className="text-xs text-ink-soft mb-6">
        این فاکتورها هنوز توی داشبورد اصلی/محموله‌ها نمایش داده نمی‌شوند. کارمند اطلاعات هر فاکتور را عیناً توی VFP ثبت می‌کند، بعد دکمه‌ی «ثبت شد در VFP» را می‌زند تا این ردیف موقت پاک شود - نسخه‌ی نهایی خودش با sync خودکار در داشبورد ظاهر خواهد شد.
      </p>

      {loading && <p className="text-ink-soft text-sm">در حال بارگذاری...</p>}
      {error && <p className="text-danger text-sm">{error}</p>}

      {!loading && items.length === 0 && (
        <div className="card p-10 text-center text-ink-soft">
          فاکتوری در انتظار ثبت در VFP وجود ندارد.
        </div>
      )}

      <div className="space-y-4">
        {items.map((inv) => (
          <div key={inv.id} className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-navy tracking-code">{inv.invoiceNumber}</span>
                  <span className="badge bg-accent-soft text-navy">در انتظار ثبت در VFP</span>
                </div>
                <p className="text-sm text-ink-soft flex items-center gap-1.5">
                  <Building2 size={13} /> {inv.partnerCompany?.name || inv.companyName || "—"} · فرستنده: {inv.senderName}
                </p>
                <p className="text-xs text-ink-soft mt-1">تایید‌شده در {formatDate(inv.reviewedAt || inv.registeredAt)}</p>
              </div>
              <div className="text-left">
                <p className="text-xs text-ink-soft">جمع کل صورت‌حساب</p>
                <p className="font-bold text-navy">{formatMoney(inv.totalAmount, inv.parcels?.[0]?.currency)}</p>
                <p className="text-xs text-ink-soft mt-1">{inv.receiverCount} گیرنده · {inv.parcelCount} مرسوله</p>
              </div>
            </div>

            <div className="overflow-x-auto mb-4">
              <table className="w-full text-xs">
                <thead className="text-ink-soft">
                  <tr>
                    <th className="text-right py-1.5 px-2">گیرنده</th>
                    <th className="text-right py-1.5 px-2">شهر</th>
                    <th className="text-right py-1.5 px-2">آدرس</th>
                    <th className="text-right py-1.5 px-2">محتوا</th>
                    <th className="text-right py-1.5 px-2">تعداد</th>
                    <th className="text-right py-1.5 px-2">ارزش کالا</th>
                    <th className="text-right py-1.5 px-2">کرایه</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(inv.parcels || []).map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 px-2">{p.receiverName} <span className="text-ink-soft">({p.receiverPhone || "—"})</span></td>
                      <td className="py-1.5 px-2">{p.receiverCity || "—"}</td>
                      <td className="py-1.5 px-2">{p.receiverAddress || "—"}</td>
                      <td className="py-1.5 px-2">{p.content || "—"}</td>
                      <td className="py-1.5 px-2">{p.goodsQuantity ?? "—"}</td>
                      <td className="py-1.5 px-2">{p.goodsValue != null ? formatMoney(p.goodsValue, p.currency) : "—"}</td>
                      <td className="py-1.5 px-2">{p.freightCost != null ? formatMoney(p.freightCost, p.currency) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/invoices/${inv.id}/print`} className="btn-ghost border border-line">
                <FileText size={15} /> دریافت PDF فاکتور
              </Link>
              {isAdmin ? (
                <button onClick={() => handleDismiss(inv.id)} disabled={busyId === inv.id} className="btn-primary">
                  <CheckCircle2 size={15} /> ثبت شد در VFP - حذف از این لیست
                </button>
              ) : (
                <p className="text-xs text-ink-soft">بعد از ثبت در VFP، برای حذف این ردیف با ادمین هماهنگ کنید.</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button className="btn-ghost border border-line" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronRight size={16} /> قبلی
          </button>
          <span className="text-sm text-ink-soft px-2">صفحه {page} از {totalPages}</span>
          <button className="btn-ghost border border-line" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            بعدی <ChevronLeft size={16} />
          </button>
        </div>
      )}
    </Layout>
  );
}
