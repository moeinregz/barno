import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Clock, Check, X, FileText, Building2, ChevronRight, ChevronLeft, CheckCheck } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDate, formatMoney } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

export default function PendingApprovals() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const isEmployee = user?.role === "EMPLOYEE";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [reason, setReason] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/invoices/pending", { params: { page, pageSize: 10 } });
      setItems(data.items);
      setTotalPages(data.totalPages);
      setTotal(data.total);
      if (!silent) setSelectedIds(new Set());
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت درخواست‌ها.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["invoices", "parcels"], () => load({ silent: true }));

  function toggleRow(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelectedIds((prev) => {
      const allSelected = items.every((inv) => prev.has(inv.id));
      if (allSelected) return new Set();
      return new Set(items.map((inv) => inv.id));
    });
  }

  async function handleApprove(inv) {
    setBusyId(inv.id);
    try {
      await api.post(`/invoices/${inv.id}/approve`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تایید فاکتور ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveSelected() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`آیا از تایید ${selectedIds.size} فاکتور انتخاب‌شده مطمئن هستید؟`)) return;
    setBulkBusy(true);
    try {
      await api.post("/invoices/pending/approve", { ids: Array.from(selectedIds) });
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تایید گروهی ناموفق بود.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleApproveAll() {
    if (!window.confirm(`آیا از تایید همه‌ی ${total} فاکتور در انتظار تایید مطمئن هستید؟`)) return;
    setBulkBusy(true);
    try {
      await api.post("/invoices/pending/approve", { allPending: true });
      setPage(1);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "تایید همه ناموفق بود.");
    } finally {
      setBulkBusy(false);
    }
  }

  function openReject(id) {
    setRejectingId(id);
    setReason("");
  }

  async function submitReject(id) {
    setBusyId(id);
    try {
      await api.post(`/invoices/${id}/reject`, { reason });
      setRejectingId(null);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "رد کردن فاکتور ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <Clock size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-navy">درخواست‌های در انتظار تایید</h1>
            <p className="text-sm text-ink-soft mt-1">
              فاکتورهایی که شرکت‌های همکار خودشان ثبت کرده‌اند و هنوز تایید نشده‌اند {total ? `(${total} مورد)` : ""}
            </p>
          </div>
        </div>

        {!loading && items.length > 0 && (
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-2">
              {selectedIds.size > 0 && (
                <button onClick={handleApproveSelected} disabled={bulkBusy} className="btn-ghost border border-line">
                  <Check size={15} /> تایید انتخاب‌شده‌ها ({selectedIds.size})
                </button>
              )}
              <button onClick={handleApproveAll} disabled={bulkBusy} className="btn-primary">
                <CheckCheck size={16} /> تایید همه ({total})
              </button>
            </div>
            <p className="text-xs text-ink-soft">
              فاکتورهایی که کرایه‌شان از قبل ثبت شده (مثلاً از طریق سینک خودکار) با این دکمه‌ها هم قابل تاییدند؛ برای بقیه از دکمه‌ی تایید داخل هر کارت استفاده کنید.
            </p>
          </div>
        )}
      </div>

      {loading && <p className="text-ink-soft text-sm">در حال بارگذاری...</p>}
      {error && <p className="text-danger text-sm">{error}</p>}

      {!loading && items.length === 0 && (
        <div className="card p-10 text-center text-ink-soft">
          درخواست جدیدی برای تایید وجود ندارد.
        </div>
      )}

      {!loading && items.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-ink-soft mb-3 cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={items.length > 0 && items.every((inv) => selectedIds.has(inv.id))}
            onChange={toggleAllOnPage}
          />
          انتخاب همه‌ی این صفحه
        </label>
      )}

      <div className="space-y-4">
        {items.map((inv) => (
          <div key={inv.id} className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1.5"
                  checked={selectedIds.has(inv.id)}
                  onChange={() => toggleRow(inv.id)}
                />
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <FileText size={16} className="text-teal" />
                    <span className="font-bold text-navy tracking-code">{inv.invoiceNumber}</span>
                    <span className="badge bg-accent-soft text-navy">در انتظار تایید</span>
                  </div>
                  <p className="text-sm text-ink-soft flex items-center gap-1.5">
                    <Building2 size={13} /> {inv.partnerCompany?.name || inv.companyName || "—"} · فرستنده: {inv.senderName}
                  </p>
                  <p className="text-xs text-ink-soft mt-1">ثبت‌شده در {formatDate(inv.registeredAt)}</p>
                </div>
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
                    <th className="text-right py-1.5 px-2">محتوا</th>
                    <th className="text-right py-1.5 px-2">تعداد</th>
                    <th className="text-right py-1.5 px-2">شهر</th>
                    {!isEmployee && <th className="text-right py-1.5 px-2">کرایه</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {(inv.parcels || []).map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 px-2">{p.receiverName}</td>
                      <td className="py-1.5 px-2">{p.content || "—"}</td>
                      <td className="py-1.5 px-2">{p.goodsQuantity ?? "—"}</td>
                      <td className="py-1.5 px-2">{p.receiverCity || "—"}</td>
                      {!isEmployee && (
                        <td className="py-1.5 px-2">{p.freightCost != null ? formatMoney(p.freightCost, p.currency) : "—"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {rejectingId === inv.id ? (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="label">دلیل رد کردن (اختیاری - برای شرکت نمایش داده می‌شود)</label>
                  <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
                </div>
                <button onClick={() => setRejectingId(null)} className="btn-ghost border border-line">انصراف</button>
                <button onClick={() => submitReject(inv.id)} disabled={busyId === inv.id} className="btn-primary bg-danger hover:brightness-90">
                  تایید رد کردن
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={() => handleApprove(inv)} disabled={busyId === inv.id} className="btn-primary">
                  <Check size={15} /> تایید و نمایش در سیستم
                </button>
                <button onClick={() => openReject(inv.id)} disabled={busyId === inv.id} className="btn-ghost border border-line text-danger">
                  <X size={15} /> رد کردن
                </button>
                <Link to={`/invoices/${inv.id}`} className="btn-ghost border border-line mr-auto">
                  مشاهده کامل
                </Link>
              </div>
            )}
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
