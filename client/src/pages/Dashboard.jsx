import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Search, Download, PlusCircle, ChevronRight, ChevronLeft } from "lucide-react";
import Layout from "../components/Layout";
import StageBadge from "../components/StageBadge";
import api from "../api/axios";
import { STAGES, formatDate, formatMoney } from "../stages";

export default function Dashboard() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/shipments", {
        params: { search: search || undefined, stage: stage || undefined, page, pageSize: 15 },
      });
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err.response?.data?.error || "خطا در دریافت اطلاعات.");
    } finally {
      setLoading(false);
    }
  }, [search, stage, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get("/shipments/export", {
        params: { search: search || undefined, stage: stage || undefined },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `shipments-${Date.now()}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert("دریافت خروجی اکسل با خطا مواجه شد.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-navy">داشبورد محموله‌ها</h1>
          <p className="text-sm text-ink-soft mt-1">{total} محموله ثبت‌شده</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleExport} disabled={exporting} className="btn-ghost border border-line">
            <Download size={16} /> {exporting ? "در حال آماده‌سازی..." : "خروجی اکسل"}
          </button>
          <Link to="/shipments/new" className="btn-accent">
            <PlusCircle size={16} /> ثبت محموله
          </Link>
        </div>
      </div>

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute top-1/2 -translate-y-1/2 right-3 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجو بر اساس نام، شماره تماس یا کد رهگیری..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>
        <select
          className="input w-auto"
          value={stage}
          onChange={(e) => {
            setPage(1);
            setStage(e.target.value);
          }}
        >
          <option value="">همه مراحل</option>
          {STAGES.map((s) => (
            <option key={s.stage} value={s.stage}>
              {s.stage} - {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-bg text-ink-soft text-xs font-semibold">
              <tr>
                <th className="text-right px-4 py-3">کد رهگیری</th>
                <th className="text-right px-4 py-3">فرستنده</th>
                <th className="text-right px-4 py-3">گیرنده</th>
                <th className="text-right px-4 py-3">تاریخ ثبت</th>
                <th className="text-right px-4 py-3">تاریخ تحویل</th>
                <th className="text-right px-4 py-3">هزینه</th>
                <th className="text-right px-4 py-3">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((s) => (
                <tr key={s.id} className="hover:bg-bg/60 transition-colors">
                  <td className="px-4 py-3">
                    <Link to={`/shipments/${s.id}`} className="tracking-code text-teal font-semibold">
                      {s.trackingCode}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{s.senderName}</td>
                  <td className="px-4 py-3">{s.receiverName}</td>
                  <td className="px-4 py-3 text-ink-soft">{formatDate(s.registeredAt)}</td>
                  <td className="px-4 py-3 text-ink-soft">
                    {formatDate(s.actualDeliveryDate || s.estimatedDeliveryDate)}
                    {!s.actualDeliveryDate && s.estimatedDeliveryDate && (
                      <span className="text-[11px] text-ink-soft/60"> (تخمینی)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatMoney(s.cost, s.currency)}</td>
                  <td className="px-4 py-3">
                    <StageBadge stage={s.stage} />
                  </td>
                </tr>
              ))}

              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-soft">
                    محموله‌ای با این مشخصات پیدا نشد.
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
          <button
            className="btn-ghost border border-line"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronRight size={16} /> قبلی
          </button>
          <span className="text-sm text-ink-soft px-2">
            صفحه {page} از {totalPages}
          </span>
          <button
            className="btn-ghost border border-line"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            بعدی <ChevronLeft size={16} />
          </button>
        </div>
      )}
    </Layout>
  );
}
