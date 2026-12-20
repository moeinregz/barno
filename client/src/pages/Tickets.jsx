import { useEffect, useState, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, Ticket as TicketIcon, ChevronRight, ChevronLeft, FileText, PlusCircle } from "lucide-react";
import Layout from "../components/Layout";
import NewTicketModal from "../components/NewTicketModal";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { formatDateTime } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import {
  TICKET_STATUSES, TICKET_PRIORITIES,
  ticketPriorityLabel, ticketStatusLabel, priorityBadgeClass, statusBadgeClass,
} from "../ticketConstants";

export default function Tickets() {
  const { user } = useAuth();
  const isCompany = user?.role === "COMPANY";
  const [searchParams, setSearchParams] = useSearchParams();
  const origin = searchParams.get("origin") === "sender" ? "sender" : undefined;
  const urgent = origin && searchParams.get("followup") === "urgent";
  const parcelId = searchParams.get("parcelId") || undefined;

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNewTicket, setShowNewTicket] = useState(searchParams.get("new") === "1");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/tickets", {
        params: { origin, followup: urgent ? "urgent" : undefined, parcelId, search: search || undefined, status: status || undefined, priority: priority || undefined, page, pageSize: 20 },
      });
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت تیکت‌ها.");
    } finally {
      setLoading(false);
    }
  }, [urgent, origin, parcelId, search, status, priority, page]);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["tickets"], () => load({ silent: true }));

  function resetPage(setter) {
    return (value) => {
      setPage(1);
      setter(value);
    };
  }

  return (
    <Layout>
      <div className="flex items-start justify-between gap-3 mb-6">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
            <TicketIcon size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-navy">{isCompany ? "تیکت‌های من" : urgent ? "پیگیری‌های بسیار مهم" : origin ? "تیکت‌های فرستندگان" : "تیکت‌های پشتیبانی"}</h1>
            <p className="text-sm text-ink-soft mt-1">
              {total} تیکت {isCompany ? "ثبت‌شده" : "ثبت‌شده از شرکت‌های طرف قرارداد"}
            </p>
          </div>
        </div>
        <button onClick={() => setShowNewTicket(true)} className="btn-accent shrink-0">
          <PlusCircle size={16} /> ثبت تیکت جدید
        </button>
      </div>

      {urgent && <p className="mb-2 text-sm text-danger">تیکت‌های فرستندگان با اولویت بالا · باز یا در حال بررسی</p>}
      {origin && <Link className="mb-3 inline-block text-sm text-teal" to="/tickets" onClick={()=>{setPage(1); setStatus(""); setPriority(""); setSearch("");}}>نمایش همهٔ تیکت‌ها</Link>}
      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 right-3 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجو: کد تیکت، عنوان، نام یا شماره گیرنده..."
            value={search}
            onChange={(e) => resetPage(setSearch)(e.target.value)}
          />
        </div>
        <select className="input w-auto" value={status} onChange={(e) => resetPage(setStatus)(e.target.value)}>
          <option value="">همه وضعیت‌ها</option>
          {TICKET_STATUSES.filter(s => !urgent || ["OPEN","IN_PROGRESS"].includes(s.value)).map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <select className="input w-auto" disabled={!!urgent} value={urgent ? "HIGH" : priority} onChange={(e) => resetPage(setPriority)(e.target.value)}>
          <option value="">همه اولویت‌ها</option>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-modern">
            <thead>
              <tr>
                <th className="text-right px-4 py-3">کد تیکت</th>
                {!isCompany && <th className="text-right px-4 py-3">شرکت</th>}
                <th className="text-right px-4 py-3">عنوان</th>
                <th className="text-right px-4 py-3">اولویت</th>
                <th className="text-right px-4 py-3">نام گیرنده</th>
                <th className="text-right px-4 py-3">شماره تماس</th>
                <th className="text-right px-4 py-3">شهر مقصد</th>
                <th className="text-right px-4 py-3">فاکتور</th>
                <th className="text-right px-4 py-3">وضعیت</th>
                <th className="text-right px-4 py-3">تاریخ</th>
                <th className="text-right px-4 py-3">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 tracking-code text-teal font-semibold whitespace-nowrap">{t.ticketCode}</td>
                  {!isCompany && (
                    <td className="px-4 py-3" title={t.partnerCompany?.name}>
                      {t.partnerCompany?.name || "—"}
                    </td>
                  )}
                  <td className="px-4 py-3" title={t.title}>{t.title}</td>
                  <td className="px-4 py-3">
                    <span className={`badge ${priorityBadgeClass(t.priority)}`}>{ticketPriorityLabel(t.priority)}</span>
                  </td>
                  <td className="px-4 py-3">{t.receiverName || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{t.receiverPhone || "—"}</td>
                  <td className="px-4 py-3">{t.destinationCity || "—"}</td>
                  <td className="px-4 py-3">
                    {t.parcel ? (
                      <Link to={`/invoices/${t.parcel.invoice.id}`} className="inline-flex items-center gap-1 text-teal font-semibold">
                        <FileText size={13} /> {t.parcel.invoice.invoiceNumber}
                      </Link>
                    ) : (
                      <span className="text-ink-soft">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${statusBadgeClass(t.status)}`}>{ticketStatusLabel(t.status)}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-soft">{formatDateTime(t.createdAt)}</td>
                  <td className="px-4 py-3">
                    <Link to={`/tickets/${t.id}`} className="btn-ghost border border-line text-xs">
                      مشاهده و پاسخ
                    </Link>
                  </td>
                </tr>
              ))}

              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={isCompany ? 10 : 11} className="px-4 py-10 text-center text-ink-soft">
                    تیکتی با این مشخصات پیدا نشد.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {loading && <p className="text-center text-ink-soft py-6 text-sm">در حال بارگذاری...</p>}
        {error && <p className="text-center text-danger py-6 text-sm">{error}</p>}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-4">
          <button className="btn-ghost border border-line" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ChevronRight size={16} /> قبلی
          </button>
          <span className="text-sm text-ink-soft px-2">صفحه {page} از {totalPages}</span>
          <button className="btn-ghost border border-line" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            بعدی <ChevronLeft size={16} />
          </button>
        </div>
      )}

      {showNewTicket && (
        <NewTicketModal
          onClose={() => {
            setShowNewTicket(false);
            searchParams.delete("new");
            setSearchParams(searchParams, { replace: true });
          }}
          onCreated={() => {
            setShowNewTicket(false);
            searchParams.delete("new");
            setSearchParams(searchParams, { replace: true });
            load();
          }}
        />
      )}
    </Layout>
  );
}
