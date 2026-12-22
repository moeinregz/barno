import { useEffect, useState, useCallback } from "react";
import { Wallet, Check, FileText, Building2 } from "lucide-react";
import {AccountLayout as Layout} from "../components/Accounts";
import api from "../api/axios";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

export default function PaymentRequests() {
  const [items, setItems] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [invRes, depRes] = await Promise.all([
        api.get("/invoices/payment-requests", { params: { pageSize: 50 } }),
        api.get("/fund/deposit-requests"),
      ]);
      setItems(invRes.data.items);
      setDeposits(depRes.data.items || []);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت درخواست‌های پرداخت.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["invoices", "fund"], () => load({ silent: true }));

  async function handleConfirm(id) {
    setBusyId(id);
    try {
      await api.post("/invoices/pay", { ids: [id] });
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تایید پرداخت ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveDeposit(id) {
    setBusyId(`dep-${id}`);
    try {
      await api.post(`/fund/deposit-requests/${id}/approve`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تایید واریز ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectDeposit(id) {
    if (!window.confirm("این درخواست واریز رد شود؟")) return;
    setBusyId(`dep-${id}`);
    try {
      await api.post(`/fund/deposit-requests/${id}/reject`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "رد کردن ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-soft text-teal">
          <Wallet size={20} />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-navy">تایید پرداخت‌ها</h1>
          <p className="text-sm text-ink-soft mt-1">
            شرکت‌هایی که اعلام کرده‌اند پول فاکتور را واریز کرده‌اند - تایید نهایی با شماست {items.length ? `(${items.length} مورد)` : ""}
          </p>
        </div>
      </div>

      {loading && <p className="text-ink-soft text-sm">در حال بارگذاری...</p>}
      {error && <p className="text-danger text-sm">{error}</p>}

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div>
          <h2 className="text-sm font-bold text-ink-soft mb-2">فاکتورهای در انتظار تایید پرداخت</h2>
          {!loading && items.length === 0 && (
            <div className="card p-10 text-center text-ink-soft">درخواست پرداخت در انتظاری وجود ندارد.</div>
          )}
          <div className="space-y-3">
            {items.map((inv) => (
              <div key={inv.id} className="card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText size={15} className="text-teal" />
                    <span className="font-bold text-navy tracking-code">{inv.invoiceNumber}</span>
                  </div>
                  <p className="text-xs text-ink-soft mt-1 flex items-center gap-1.5">
                    <Building2 size={13} /> {inv.partnerCompany?.name || inv.companyName || "—"} · درخواست در {formatDate(inv.paymentRequestedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-navy">{formatMoney(inv.totalAmount, inv.parcels?.[0]?.currency)}</span>
                  <button onClick={() => handleConfirm(inv.id)} disabled={busyId === inv.id} className="btn-primary text-xs">
                    <Check size={15} /> تایید پرداخت
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-bold text-ink-soft mb-2">درخواست‌های واریز به صندوق</h2>
          {!loading && deposits.length === 0 && (
            <div className="card p-10 text-center text-ink-soft">درخواست واریز در انتظاری وجود ندارد.</div>
          )}
          <div className="space-y-3">
            {deposits.map((tx) => (
              <div key={tx.id} className="card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 size={15} className="text-teal" />
                    <span className="font-bold text-navy">{tx.partnerCompany?.name || "—"}</span>
                  </div>
                  <p className="text-xs text-ink-soft mt-1">
                    {tx.note ? `${tx.note} · ` : ""}ثبت‌شده در {formatDate(tx.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-navy">{formatMoney(tx.amount)}</span>
                  <button
                    onClick={() => handleApproveDeposit(tx.id)}
                    disabled={busyId === `dep-${tx.id}`}
                    className="btn-primary text-xs"
                  >
                    <Check size={15} /> تایید
                  </button>
                  <button
                    onClick={() => handleRejectDeposit(tx.id)}
                    disabled={busyId === `dep-${tx.id}`}
                    className="btn-secondary text-xs"
                  >
                    رد
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
