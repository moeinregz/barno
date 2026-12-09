import { useEffect, useState, useMemo } from "react";
import { Handshake, Search, ChevronRight, ChevronLeft, Pencil, Check, X as XIcon } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const STATUS_LABEL = { NEW: "جدید", CONTACTED: "در حال پیگیری", CLOSED: "بسته‌شده" };
const STATUS_CLASS = {
  NEW: "bg-accent-soft text-navy",
  CONTACTED: "bg-[#eaf3fb] text-[#2c5490]",
  CLOSED: "bg-bg text-ink-soft",
};
const PAGE_SIZE = 10;

// درخواست‌های همکاری که از فرم صفحه‌ی اصلی سایت (barnoexpress.ir) ثبت
// می‌شوند - قبلاً این فرم هیچ‌جا ذخیره نمی‌شد، فقط سمت مرورگر کاربر یک پیام
// موفقیت نشان می‌داد. حالا با /api/leads ذخیره می‌شود و اینجا قابل مشاهده و
// پیگیری است.
export default function LeadsAdmin() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingId, setSavingId] = useState(null);

  async function load({ silent } = {}) {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get("/leads");
      setLeads(data.leads);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت درخواست‌ها.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["leads"], () => load({ silent: true }));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((l) => [l.companyName, l.phone].some((f) => f.toLowerCase().includes(q)));
  }, [leads, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const paged = useMemo(() => filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE), [filtered, pageSafe]);

  async function changeStatus(id, status) {
    setSavingId(id);
    try {
      const { data } = await api.patch(`/leads/${id}`, { status });
      setLeads((list) => list.map((l) => (l.id === id ? data.lead : l)));
    } catch {
      setError("به‌روزرسانی وضعیت با خطا مواجه شد.");
    } finally {
      setSavingId(null);
    }
  }

  function startEditNote(lead) {
    setEditingNoteId(lead.id);
    setNoteDraft(lead.adminNote || "");
  }

  async function saveNote(id) {
    setSavingId(id);
    try {
      const { data } = await api.patch(`/leads/${id}`, { adminNote: noteDraft });
      setLeads((list) => list.map((l) => (l.id === id ? data.lead : l)));
      setEditingNoteId(null);
    } catch {
      setError("ذخیره‌ی یادداشت با خطا مواجه شد.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Layout>
      <div className="flex items-center gap-2.5 mb-1">
        <Handshake className="text-navy" size={22} />
        <h1 className="text-xl font-black text-navy">درخواست‌های همکاری</h1>
      </div>
      <p className="text-sm text-ink-soft mb-5">
        درخواست‌هایی که از فرم «ثبت درخواست همکاری» در صفحه‌ی اصلی سایت ثبت می‌شوند.
      </p>

      {error && <p className="text-danger text-sm mb-4">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative max-w-sm flex-1 min-w-[220px]">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجو: نام شرکت یا شماره تماس..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span className="text-xs text-ink-soft whitespace-nowrap">
          {filtered.length} درخواست{search ? " (فیلترشده)" : ""} از {leads.length}
        </span>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-modern">
            <thead>
              <tr>
                <th className="text-right px-4 py-3">تاریخ</th>
                <th className="text-right px-4 py-3">نام شرکت</th>
                <th className="text-right px-4 py-3">شماره تماس</th>
                <th className="text-right px-4 py-3">مشکل شما</th>
                <th className="text-right px-4 py-3">محموله شما</th>
                <th className="text-right px-4 py-3">وضعیت</th>
                <th className="text-right px-4 py-3">یادداشت داخلی</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((l) => (
                <tr key={l.id} className={l.status === "NEW" ? "row-alert" : ""}>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-soft">{formatDate(l.createdAt)}</td>
                  <td className="px-4 py-3 font-semibold whitespace-nowrap">{l.companyName}</td>
                  <td className="px-4 py-3 whitespace-nowrap" dir="ltr">
                    <a href={`tel:${l.phone}`} className="hover:text-navy">{l.phone}</a>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-soft">{l.origin || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-soft">{l.destination || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <select
                      value={l.status}
                      disabled={savingId === l.id}
                      onChange={(e) => changeStatus(l.id, e.target.value)}
                      className={`text-xs font-bold rounded-lg px-2.5 py-1.5 border-0 outline-none ${STATUS_CLASS[l.status]}`}
                    >
                      {Object.entries(STATUS_LABEL).map(([v, label]) => (
                        <option key={v} value={v}>{label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 min-w-[220px]">
                    {editingNoteId === l.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          autoFocus
                          className="input text-xs flex-1"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && saveNote(l.id)}
                        />
                        <button onClick={() => saveNote(l.id)} className="text-success shrink-0"><Check size={16} /></button>
                        <button onClick={() => setEditingNoteId(null)} className="text-ink-soft shrink-0"><XIcon size={16} /></button>
                      </div>
                    ) : (
                      <button onClick={() => startEditNote(l)} className="flex items-center gap-1.5 text-ink-soft hover:text-navy text-xs text-right">
                        <Pencil size={13} className="shrink-0" />
                        {l.adminNote || "افزودن یادداشت..."}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && paged.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-ink-soft">
                    {search ? "درخواستی با این مشخصات پیدا نشد." : "هنوز هیچ درخواست همکاری‌ای ثبت نشده است."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <p className="text-center text-ink-soft py-6 text-sm">در حال بارگذاری...</p>}

        {!loading && filtered.length > 0 && totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 py-4 border-t border-line">
            <button className="btn-ghost border border-line" disabled={pageSafe <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronRight size={16} /> قبلی
            </button>
            <span className="text-sm text-ink-soft px-2">صفحه {pageSafe} از {totalPages}</span>
            <button className="btn-ghost border border-line" disabled={pageSafe >= totalPages} onClick={() => setPage((p) => p + 1)}>
              بعدی <ChevronLeft size={16} />
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
