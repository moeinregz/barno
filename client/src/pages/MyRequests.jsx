import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Clock, XCircle, FileText, Wallet, CheckCircle2 } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const STATUS_BADGE = {
  PENDING: "bg-accent-soft text-navy",
  REJECTED: "bg-danger/10 text-danger",
};

const PAYMENT_BADGE = {
  UNPAID: "bg-danger/10 text-danger",
  PAID: "bg-success/10 text-success",
};

export default function MyRequests() {
  const [items, setItems] = useState([]);
  const [paymentPendingItems, setPaymentPendingItems] = useState([]);
  const [depositPendingItems, setDepositPendingItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("PENDING");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get("/invoices", { params: { approvalStatus: filter, pageSize: 50 } });
      setItems(data.items);
      // تب «در انتظار تایید» دو ستونه است: سمت چپ همین فاکتورهای در انتظار
      // تایید ثبت، سمت راست پرداخت‌ها/واریزی‌های در انتظار تایید ادمین -
      // پس فقط برای همین حالت این دو تا را هم می‌گیریم. (فرم ثبت درخواست
      // واریز جدید در «صندوق مالی» است، نه اینجا.)
      if (filter === "PENDING") {
        const [approvedRes, depositsRes] = await Promise.all([
          api.get("/invoices", { params: { approvalStatus: "APPROVED", paymentStatus: "UNPAID", pageSize: 50 } }),
          api.get("/fund/deposit-requests/mine"),
        ]);
        setPaymentPendingItems((approvedRes.data.items || []).filter((inv) => inv.paymentRequestedAt));
        setDepositPendingItems(depositsRes.data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["invoices", "parcels", "fund"], () => load({ silent: true }));

  async function handleRequestPayment(id) {
    setBusyId(id);
    try {
      await api.post(`/invoices/${id}/request-payment`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "ثبت درخواست پرداخت ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <Clock size={20} />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-navy">درخواست‌های من</h1>
          <p className="text-sm text-ink-soft mt-1">وضعیت فاکتورهایی که ثبت کرده‌اید</p>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setFilter("PENDING")}
          className={`btn-ghost border ${filter === "PENDING" ? "border-teal text-teal" : "border-line"}`}
        >
          در انتظار تایید
        </button>
        <button
          onClick={() => setFilter("APPROVED")}
          className={`btn-ghost border ${filter === "APPROVED" ? "border-teal text-teal" : "border-line"}`}
        >
          تایید‌شده / پرداخت
        </button>
        <button
          onClick={() => setFilter("REJECTED")}
          className={`btn-ghost border ${filter === "REJECTED" ? "border-danger text-danger" : "border-line"}`}
        >
          رد شده
        </button>
      </div>

      {loading && <p className="text-ink-soft text-sm">در حال بارگذاری...</p>}

      <div className={filter === "PENDING" ? "grid md:grid-cols-2 gap-6 items-start" : ""}>
        <div>
          {filter === "PENDING" && (
            <h2 className="text-sm font-bold text-ink-soft mb-2">فاکتورهای در انتظار تایید ثبت</h2>
          )}
          {!loading && items.length === 0 && (
            <div className="card p-10 text-center text-ink-soft">
              {filter === "PENDING" && "درخواست در انتظاری ندارید."}
              {filter === "REJECTED" && "درخواست رد‌شده‌ای ندارید."}
              {filter === "APPROVED" && "فاکتور تایید‌شده‌ای ندارید."}
            </div>
          )}
          <div className="space-y-3">
            {items.map((inv) => (
              <div key={inv.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <FileText size={15} className="text-teal" />
                      <span className="font-bold text-navy tracking-code">{inv.invoiceNumber}</span>
                      {inv.approvalStatus !== "APPROVED" && (
                        <span className={`badge ${STATUS_BADGE[inv.approvalStatus] || ""}`}>{inv.approvalStatusLabel}</span>
                      )}
                      {inv.approvalStatus === "APPROVED" && (
                        <span className={`badge ${PAYMENT_BADGE[inv.paymentStatus] || PAYMENT_BADGE.UNPAID}`}>
                          {inv.paymentStatusLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-soft">
                      {inv.receiverCount} گیرنده · {inv.parcelCount} مرسوله · ثبت‌شده در {formatDate(inv.registeredAt)}
                    </p>
                    {inv.approvalStatus === "REJECTED" && inv.rejectionReason && (
                      <p className="text-sm text-danger mt-2 flex items-start gap-1.5">
                        <XCircle size={14} className="shrink-0 mt-0.5" /> دلیل رد: {inv.rejectionReason}
                      </p>
                    )}
                  </div>
                  <div className="text-left">
                    <p className="font-bold text-navy mb-2">{formatMoney(inv.totalAmount, inv.parcels?.[0]?.currency)}</p>
                    {inv.approvalStatus === "APPROVED" && inv.paymentStatus === "UNPAID" && (
                      inv.paymentRequestedAt ? (
                        <span className="flex items-center gap-1.5 text-xs text-teal">
                          <CheckCircle2 size={13} /> درخواست پرداخت ارسال شد
                        </span>
                      ) : (
                        <button onClick={() => handleRequestPayment(inv.id)} disabled={busyId === inv.id} className="btn-primary text-xs">
                          <Wallet size={14} /> درخواست پرداخت
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {filter === "PENDING" && (
          <div>
            <h2 className="text-sm font-bold text-ink-soft mb-2">پرداخت‌ها / واریزی‌های در انتظار تایید</h2>
            {paymentPendingItems.length === 0 && depositPendingItems.length === 0 && (
              <div className="card p-6 text-center text-ink-soft text-sm">چیزی در انتظار تایید نیست.</div>
            )}

            <div className="space-y-3">
              {paymentPendingItems.map((inv) => (
                <div key={`pay-${inv.id}`} className="card p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy">فاکتور {inv.invoiceNumber}</p>
                    <p className="text-xs text-ink-soft mt-0.5">درخواست پرداخت در {formatDate(inv.paymentRequestedAt)}</p>
                  </div>
                  <span className="font-bold text-navy text-sm">{formatMoney(inv.totalAmount, inv.parcels?.[0]?.currency)}</span>
                </div>
              ))}
              {depositPendingItems.map((tx) => (
                <div key={`dep-${tx.id}`} className="card p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-navy">درخواست واریز به صندوق</p>
                    <p className="text-xs text-ink-soft mt-0.5">
                      {tx.note ? `${tx.note} · ` : ""}ثبت‌شده در {formatDate(tx.createdAt)}
                    </p>
                  </div>
                  <span className="font-bold text-navy text-sm">{formatMoney(tx.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-ink-soft mt-6">
        درخواست جدید دارید؟ از منو <Link to="/invoices/new" className="text-teal font-semibold">«ثبت درخواست بار جدید»</Link> را بزنید.
      </p>
    </Layout>
  );
}
