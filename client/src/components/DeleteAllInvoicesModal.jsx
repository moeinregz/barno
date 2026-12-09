import { useEffect, useState } from "react";
import { Trash2, X, AlertTriangle } from "lucide-react";
import api from "../api/axios";

const fa = (n) => Number(n || 0).toLocaleString("en-US");

// حذف یک‌بارهٔ همه‌ی فاکتورها از داخل پنل (فقط ادمین). قبل از حذف تعداد دقیق
// نشان داده می‌شود، سرور نسخه‌ی پشتیبان از دیتابیس می‌گیرد و باید عبارت DELETE
// تایپ شود.
export default function DeleteAllInvoicesModal({ onClose, onDone }) {
  const [summary, setSummary] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needNoBackupOk, setNeedNoBackupOk] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    api
      .get("/invoices/delete-all/summary")
      .then(({ data }) => setSummary(data))
      .catch((err) => setLoadError(err.response?.data?.error || "دریافت اطلاعات ناموفق بود."));
  }, []);

  async function handleDelete(allowNoBackup = false) {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/invoices/delete-all", { confirm: confirmText.trim(), allowNoBackup });
      setResult(data);
      onDone?.();
    } catch (err) {
      if (err.response?.data?.code === "NO_BACKUP") {
        setNeedNoBackupOk(true);
        setError(err.response.data.error);
      } else {
        setError(err.response?.data?.error || "حذف ناموفق بود.");
      }
    } finally {
      setBusy(false);
    }
  }

  const canDelete = confirmText.trim() === "DELETE" && !busy && summary && summary.invoices > 0;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-navy-darker/60 backdrop-blur-sm">
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-extrabold text-danger text-lg flex items-center gap-2">
            <Trash2 size={20} /> حذف همه‌ی فاکتورها
          </h2>
          <button type="button" onClick={onClose} disabled={busy} className="text-ink-soft hover:text-danger" aria-label="بستن">
            <X size={18} />
          </button>
        </div>

        {result ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-navy">
              <p className="font-bold">انجام شد.</p>
              <p className="mt-1">
                {fa(result.deleted.invoices)} فاکتور، {fa(result.deleted.parcels)} مرسوله و {fa(result.deleted.history)} ردیف تاریخچه پاک شد.
              </p>
              {result.backupFile && <p className="mt-2 text-xs text-ink-soft break-all">نسخه‌ی پشتیبان روی سرور: {result.backupFile}</p>}
            </div>
            <div className="rounded-xl border border-gold bg-gold-soft px-4 py-3 text-xs text-navy leading-6">
              اگر عامل sync فاکس‌پرو دارید و می‌خواهید فاکتورها دوباره از فاکس‌پرو وارد شوند: عامل را متوقف کنید، فایل‌های
              <b> state.json </b> و <b> synced-rows.json </b> کنار آن را پاک کنید (companies-cache.json را پاک نکنید) و دوباره راه بیندازید.
            </div>
            <button type="button" className="btn-primary w-full justify-center" onClick={onClose}>
              بستن
            </button>
          </div>
        ) : loadError ? (
          <p className="text-sm text-danger">{loadError}</p>
        ) : !summary ? (
          <p className="text-sm text-ink-soft">در حال بارگذاری...</p>
        ) : (
          <>
            <div className="rounded-xl border-2 border-danger/40 bg-danger/5 p-4 text-sm text-navy space-y-1.5">
              <p className="font-extrabold text-danger flex items-center gap-1.5">
                <AlertTriangle size={16} /> این کار برگشت‌پذیر نیست
              </p>
              <p>
                <b>{fa(summary.invoices)}</b> فاکتور (از این تعداد {fa(summary.pending)} تا «در انتظار تایید»)، <b>{fa(summary.parcels)}</b> مرسوله/گیرنده و{" "}
                <b>{fa(summary.history)}</b> ردیف تاریخچه‌ی مرحله پاک می‌شود.
              </p>
            </div>

            <div className="text-xs text-ink-soft leading-6">
              <p className="font-bold text-navy mb-1">دست‌نخورده می‌ماند:</p>
              <ul className="list-disc pr-5 space-y-0.5">
                <li>کاربران، شرکت‌های همکار، کارمندان، انبارها و پنل SMS</li>
                <li>تیکت‌ها (فقط لینکشان به مرسوله برداشته می‌شود؛ {fa(summary.ticketsLinked)} تیکت وصل است)</li>
                <li>صندوق مالی: واریزی‌ها و تسویه‌ها و مانده‌ی صندوق‌ها ({fa(summary.settlementsLinked)} تراکنش فقط از فاکتور جدا می‌شود)</li>
                <li>دفترچه‌ی گیرنده‌ها</li>
              </ul>
              <p className="mt-2">
                {summary.autoBackup
                  ? "قبل از حذف، سرور از فایل دیتابیس یک نسخه‌ی پشتیبان کنار خودش می‌سازد."
                  : "پشتیبان‌گیری خودکار انجام نمی‌شود؛ اگر لازم است قبل از حذف از cPanel (Backup) یا phpMyAdmin (Export) پشتیبان بگیرید."}
              </p>
            </div>

            {summary.invoices === 0 ? (
              <p className="text-sm text-ink-soft">فاکتوری برای حذف وجود ندارد.</p>
            ) : (
              <>
                <div>
                  <label className="label">برای تایید، عبارت DELETE را تایپ کنید</label>
                  <input
                    className="input"
                    dir="ltr"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="DELETE"
                    autoComplete="off"
                  />
                </div>

                {error && <p className="text-sm text-danger">{error}</p>}

                <div className="flex flex-wrap items-center gap-3">
                  {needNoBackupOk ? (
                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={() => {
                        if (window.confirm("بدون نسخه‌ی پشتیبان حذف شود؟ این کار برگشت‌پذیر نیست.")) handleDelete(true);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-danger px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
                    >
                      <Trash2 size={15} /> {busy ? "در حال حذف..." : "ادامه بدون پشتیبان"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canDelete}
                      onClick={() => handleDelete(false)}
                      className="inline-flex items-center gap-2 rounded-xl bg-danger px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
                    >
                      <Trash2 size={15} /> {busy ? "در حال حذف..." : "حذف همه‌ی فاکتورها"}
                    </button>
                  )}
                  <button type="button" onClick={onClose} disabled={busy} className="btn-ghost border border-line">
                    انصراف
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
