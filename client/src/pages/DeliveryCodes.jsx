import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Search, RotateCcw, ShieldCheck, Send, AlertTriangle } from "lucide-react";
import api from "../api/axios";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { useLiveRefresh } from "../hooks/useLiveRefresh";
import { formatDateTime } from "../stages";

// کد تحویل: تحویل‌دهنده کد گرفته‌شده از گیرنده را با شماره حواله ثبت می‌کند، همان لحظه به وب‌سرویس پاکشوما
// فرستاده می‌شود و پاسخ «درست/نادرست» خودکار این‌جا نشان داده می‌شود (تایید دستیِ شرکت وجود ندارد).
const STATUS_META = {
  NONE: { label: "ثبت نشده", cls: "bg-line text-ink-soft" },
  SUBMITTED: { label: "منتظر پاسخ پاکشوما", cls: "bg-gold-soft text-navy border border-gold" },
  CONFIRMED: { label: "تایید شد", cls: "bg-success/10 text-success" },
  REJECTED: { label: "رد شد (کد اشتباه)", cls: "bg-danger/10 text-danger" },
};

function StatusBadge({ status }) {
  const m = STATUS_META[status] || STATUS_META.NONE;
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${m.cls}`}>{m.label}</span>;
}

// ──────────────────────────────────────────────────────────────────────────
// ثبت کد توسط ادمین/کارمند: شماره حواله را می‌زند، گیرنده را می‌بیند و کد را وارد می‌کند.
// ──────────────────────────────────────────────────────────────────────────
function SubmitCard({ onSubmitted }) {
  const [ref, setRef] = useState("");
  const [matches, setMatches] = useState(null); // null = هنوز جستجو نشده
  const [chosen, setChosen] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }

  async function search(e) {
    e?.preventDefault();
    if (!ref.trim()) return;
    setBusy(true);
    setMsg(null);
    setChosen(null);
    setCode("");
    try {
      const { data } = await api.get("/delivery-codes/lookup", { params: { ref } });
      setMatches(data.items);
      if (data.items.length === 1) setChosen(data.items[0]);
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.error || "جستجو ناموفق بود." });
    } finally {
      setBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (!chosen || !code.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await api.post("/delivery-codes/submit", { parcelId: chosen.id, code });
      const st = data.item.deliveryCodeStatus;
      if (st === "CONFIRMED") setMsg({ ok: true, text: "کد تحویل تایید شد." });
      else if (st === "REJECTED") setMsg({ ok: false, text: `کد اشتباه است (${data.item.attemptsLeft} بار دیگر می‌توانید ثبت کنید).` });
      else setMsg({ ok: false, text: "کد ثبت شد ولی هنوز پاسخ پاکشوما نرسیده؛ بعداً «ارسال مجدد» بزنید." });
      setMatches(null);
      setChosen(null);
      setCode("");
      setRef("");
      onSubmitted?.();
    } catch (err) {
      setMsg({ ok: false, text: err.response?.data?.error || "ثبت ناموفق بود." });
    } finally {
      setBusy(false);
    }
  }

  const locked = chosen && (chosen.deliveryCodeStatus === "CONFIRMED" || chosen.attemptsLeft <= 0);

  return (
    <div className="card p-5 mb-6 border-2 border-accent">
      <h2 className="font-extrabold text-navy text-lg flex items-center gap-2 mb-1">
        <KeyRound size={20} /> ثبت کد تحویل
      </h2>
      <p className="text-xs text-ink-soft mb-4">شماره حواله را بزنید، گیرنده را ببینید و کدی را که از او گرفتید وارد کنید؛ کد همان لحظه برای تایید به پاکشوما فرستاده می‌شود.</p>

      <form onSubmit={search} className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[220px]">
          <label className="label">شماره حواله (یا کد رهگیری / شماره رسید)</label>
          <input className="input text-lg" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="مثلاً 123456" autoFocus />
        </div>
        <button type="submit" disabled={busy || !ref.trim()} className="btn-primary min-h-[48px] disabled:opacity-40">
          <Search size={16} /> جستجو
        </button>
      </form>

      {matches && matches.length === 0 && (
        <p className="mt-3 text-sm text-danger">مرسوله‌ای با این شماره پیدا نشد (یا کد تحویل برای شرکتش فعال نیست).</p>
      )}

      {matches && matches.length > 1 && !chosen && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-bold text-navy">چند مرسوله با این شماره هست؛ گیرنده‌ی درست را انتخاب کنید:</p>
          {matches.map((m) => (
            <button key={m.id} type="button" onClick={() => setChosen(m)} className="w-full text-right rounded-xl border-2 border-line hover:border-navy px-4 py-3">
              <span className="font-bold text-navy">{m.receiverName}</span>
              <span className="text-xs text-ink-soft mr-2">{m.receiverCity || ""} · فاکتور {m.invoiceNumber}</span>
            </button>
          ))}
        </div>
      )}

      {chosen && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="rounded-xl bg-bg px-4 py-3 text-sm">
            <p className="font-extrabold text-navy text-base">{chosen.receiverName}</p>
            <p className="text-ink-soft mt-1">
              {chosen.companyName} · {chosen.receiverCity || "—"} · حواله {chosen.havaleNumber || chosen.receiptNumber || chosen.trackingCode}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={chosen.deliveryCodeStatus} />
              {chosen.deliveryCode && <span className="text-xs text-ink-soft">کد ثبت‌شده: <b dir="ltr">{chosen.deliveryCode}</b></span>}
            </div>
          </div>

          {locked ? (
            <p className="text-sm text-danger">
              {chosen.deliveryCodeStatus === "CONFIRMED"
                ? "کد این مرسوله قبلاً تایید شده است."
                : "تعداد دفعات مجاز ثبت کد برای این مرسوله تمام شده؛ ادمین باید ثبت را دوباره باز کند."}
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label className="label">کد تحویلی که از گیرنده گرفتید</label>
                <input className="input text-2xl tracking-widest text-center" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="----" />
                <p className="text-[11px] text-ink-soft mt-1">{chosen.attemptsLeft} بار دیگر می‌توانید برای این مرسوله کد ثبت کنید.</p>
              </div>
              <button type="submit" disabled={busy || !code.trim()} className="btn-primary min-h-[56px] px-8 text-base disabled:opacity-40">
                {busy ? "در حال ارسال به پاکشوما..." : "ثبت و ارسال کد"}
              </button>
            </div>
          )}
        </form>
      )}

      {msg && <p className={`mt-3 text-sm font-bold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}

export default function DeliveryCodes() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [bulkMsg, setBulkMsg] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [linkStatus, setLinkStatus] = useState(null); // فقط ادمین: آیا ارسال به پاکشوما تنظیم شده؟

  useEffect(() => {
    if (!isAdmin) return;
    api.get("/admin/pakshoma-test/delivery-settings").then(({ data }) => setLinkStatus(data.status)).catch(() => {});
  }, [isAdmin]);

  const load = useCallback(
    async ({ silent } = {}) => {
      if (!silent) setLoading(true);
      try {
        const { data } = await api.get("/delivery-codes", { params: { status: status || undefined, search: search || undefined, page } });
        setItems(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages || 1);
      } finally {
        setLoading(false);
      }
    },
    [status, search, page]
  );

  useEffect(() => {
    setPage(1);
  }, [status, search]);

  useEffect(() => {
    load();
  }, [load]);

  useLiveRefresh(["deliveryCodes", "parcels"], () => load({ silent: true }));

  async function resend(item) {
    setBusyId(item.id);
    try {
      await api.post(`/delivery-codes/${item.id}/resend`);
      await load({ silent: true });
    } catch (err) {
      alert(err.response?.data?.error || "ارسال مجدد ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  async function reopen(item) {
    if (!window.confirm("کد پاک شود و تحویل‌دهنده دوباره بتواند ثبت کند؟")) return;
    setBusyId(item.id);
    try {
      await api.post(`/delivery-codes/${item.id}/reopen`);
      await load({ silent: true });
    } catch (err) {
      alert(err.response?.data?.error || "باز کردن مجدد ناموفق بود.");
    } finally {
      setBusyId(null);
    }
  }

  async function resendPending() {
    setBulkBusy(true);
    setBulkMsg("");
    try {
      const { data } = await api.post("/delivery-codes/resend-pending");
      setBulkMsg(
        data.checked === 0 && data.stillPending === 0
          ? "کدِ منتظر پاسخی وجود ندارد."
          : `${data.checked} مورد ارسال شد: ${data.confirmed} تایید، ${data.rejected} رد، ${data.stillPending} هنوز بدون پاسخ.${data.remaining ? ` (${data.remaining} مورد باقی مانده؛ دوباره بزنید)` : ""}`
      );
      await load({ silent: true });
    } catch (err) {
      setBulkMsg(err.response?.data?.error || "ارسال مجدد ناموفق بود.");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <Layout>
      <h1 className="text-2xl font-extrabold text-navy flex items-center gap-2 mb-5">
        <ShieldCheck size={24} /> کد تحویل
      </h1>

      {linkStatus && !linkStatus.configured && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="shrink-0" />
          <span className="font-bold">ارسال کد تحویل به پاکشوما هنوز تنظیم نشده ({linkStatus.missing.join("، ")}). تا آن موقع کدهای ثبت‌شده «منتظر پاسخ» می‌مانند و بعد از تنظیم خودکار ارسال می‌شوند.</span>
          <Link to="/pakshoma-test" className="mr-auto rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white">رفتن به تنظیمات</Link>
        </div>
      )}

      <div className="card p-4 mb-4 text-sm text-ink">
        <p className="font-bold text-navy mb-1">صفحه‌ی راننده (بدون نیاز به حساب کاربری)</p>
        <p className="text-xs text-ink-soft mb-2">این لینک را برای راننده‌ها بفرستید؛ بدون ورود، با شماره حواله کد تحویل را ثبت می‌کنند، کد همان لحظه به پاکشوما فرستاده می‌شود و جواب درست/نادرست را می‌بینند.</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-bg px-3 py-1.5 text-xs" dir="ltr">{window.location.origin}/driver</code>
          <button
            type="button"
            className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-navy"
            onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/driver`)}
          >
            کپی لینک
          </button>
        </div>
      </div>

      <SubmitCard onSubmitted={() => load({ silent: true })} />

      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center">
        <input className="input w-auto min-w-[240px]" placeholder="جستجو: شماره حواله، نام یا شماره گیرنده" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="ALL">همه‌ی ثبت‌شده‌ها</option>
          <option value="SUBMITTED">منتظر پاسخ پاکشوما</option>
          <option value="CONFIRMED">تایید‌شده</option>
          <option value="REJECTED">ردشده (کد اشتباه)</option>
          <option value="NONE">هنوز کدی ثبت نشده</option>
        </select>
        <span className="text-xs text-ink-soft">{total.toLocaleString("en-US")} مورد</span>
        <button
          type="button"
          onClick={resendPending}
          disabled={bulkBusy}
          className="mr-auto inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-navy disabled:opacity-50"
          title="همه‌ی کدهایی که هنوز پاسخ پاکشوما را نگرفته‌اند دوباره فرستاده می‌شوند"
        >
          <Send size={14} /> {bulkBusy ? "در حال ارسال..." : "ارسال مجدد همه‌ی منتظرها"}
        </button>
      </div>
      {bulkMsg && <p className="text-sm text-navy font-bold mb-3">{bulkMsg}</p>}

      <div className="card overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-ink-soft">در حال بارگذاری...</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-bg text-ink-soft">
              <tr>
                <th className="text-right px-3 py-3">شماره حواله</th>
                <th className="text-right px-3 py-3">گیرنده</th>
                <th className="text-right px-3 py-3">شرکت</th>
                <th className="text-right px-3 py-3">کد ثبت‌شده</th>
                <th className="text-right px-3 py-3">ثبت‌کننده / زمان</th>
                <th className="text-right px-3 py-3">وضعیت</th>
                <th className="text-right px-3 py-3">اقدام</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-t border-line align-top">
                  <td className="px-3 py-3 whitespace-nowrap tracking-code">{it.havaleNumber || it.receiptNumber || it.trackingCode}</td>
                  <td className="px-3 py-3">
                    <p className="font-bold text-navy">{it.receiverName}</p>
                    <p className="text-xs text-ink-soft">{it.receiverCity || ""}</p>
                  </td>
                  <td className="px-3 py-3">{it.companyName}</td>
                  <td className="px-3 py-3 font-extrabold text-lg tracking-widest" dir="ltr" style={{ textAlign: "right" }}>
                    {it.deliveryCode || "—"}
                  </td>
                  <td className="px-3 py-3 text-xs text-ink-soft">
                    {it.deliveryCodeByName || "—"}
                    <br />
                    {it.deliveryCodeAt ? formatDateTime(it.deliveryCodeAt) : ""}
                  </td>
                  <td className="px-3 py-3">
                    <StatusBadge status={it.deliveryCodeStatus} />
                    {it.deliveryCodeNote && <p className="text-[11px] text-ink-soft mt-1 max-w-[260px] break-words">{it.deliveryCodeNote}</p>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-2">
                      {it.deliveryCode && it.deliveryCodeStatus !== "CONFIRMED" && (
                        <button disabled={busyId === it.id} onClick={() => resend(it)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-navy disabled:opacity-50" title="همین کد دوباره برای پاکشوما فرستاده می‌شود">
                          <Send size={14} /> ارسال مجدد
                        </button>
                      )}
                      {isAdmin && it.deliveryCode && (
                        <button disabled={busyId === it.id} onClick={() => reopen(it)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-navy disabled:opacity-50" title="کد پاک شود و تحویل‌دهنده دوباره بتواند ثبت کند">
                          <RotateCcw size={14} /> باز کردن مجدد
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-ink-soft">موردی پیدا نشد.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <button className="btn-ghost border border-line" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</button>
          <span>{page.toLocaleString("en-US")} / {totalPages.toLocaleString("en-US")}</span>
          <button className="btn-ghost border border-line" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>بعدی</button>
        </div>
      )}
    </Layout>
  );
}
