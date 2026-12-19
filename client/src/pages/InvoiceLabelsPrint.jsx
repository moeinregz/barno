import { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Printer, ArrowRight } from "lucide-react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import Label, { parcelLabels } from "../components/BijakLabel";

// یک برچسب/رسید چاپی جدا برای هر «قلم کالا» از هر گیرنده‌ی فاکتور می‌سازد.
// مثلاً فاکتوری با ۲ گیرنده که هرکدام ۴ قلم کالا دارند = ۸ برگه‌ی چاپی جدا،
// هرکدام با شمارنده‌ی «۱ از ۴»، «۲ از ۴» و... مخصوص همان گیرنده.
export default function InvoiceLabelsPrint() {
  const { id } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [skip, setSkip] = useState(new Set()); // گیرنده‌هایی که همین الان سرور اجازه‌ی چاپشان را نداد

  const load = useCallback(() => api.get(`/invoices/${id}`)
    .then(({ data }) => setInvoice(data.invoice))
    .catch((err) => setError(err.response?.data?.error || "فاکتور پیدا نشد.")), [id]);
  useEffect(() => { load(); }, [load]);
  // بعد از بستن پنجره‌ی چاپ، وضعیت «چاپ‌شده» از سرور دوباره خوانده می‌شود.
  useEffect(() => {
    const h = () => { setSkip(new Set()); load(); };
    window.addEventListener("afterprint", h);
    return () => window.removeEventListener("afterprint", h);
  }, [load]);

  if (error) return <p className="p-8 text-danger">{error}</p>;
  if (!invoice) return <p className="p-8 text-ink-soft">در حال بارگذاری...</p>;

  // برای هر مرسوله (گیرنده)، به ازای هر قلم کالا یک برچسب جدا؛ اگر مرسوله‌ای
  // اصلاً قلم مشخصی نداشت (رکوردهای خیلی قدیمی)، حداقل یک برچسب برایش می‌سازیم.
  const labels = (invoice.parcels || []).flatMap(parcelLabels);

  // غیرادمین: برچسب گیرنده‌ای که قبلاً چاپ شده دیگر چاپ نمی‌شود. ادمین هر چند بار.
  const isBlocked = (parcel) => skip.has(parcel.id) || (!isAdmin && Boolean(parcel.labelPrintedAt));
  const printable = labels.filter((l) => !isBlocked(l.parcel));

  async function printAll() {
    setMsg("");
    const ids = [...new Set(printable.map((l) => l.parcel.id))];
    if (!ids.length) { setMsg("برچسب همه‌ی گیرنده‌های این فاکتور قبلاً چاپ شده است."); return; }
    try {
      const { data } = await api.post(`/invoices/${invoice.id}/labels/claim`, { parcelIds: ids });
      if (data.blocked?.length) setSkip(new Set(data.blocked));
      if (!data.allowed?.length) { setMsg("برچسب این گیرنده‌ها قبلاً چاپ شده است."); load(); return; }
      setTimeout(() => window.print(), 150);
    } catch (e) { setMsg(e.response?.data?.error || "چاپ برچسب مجاز نشد."); }
  }

  return (
    <div className="min-h-screen bg-bg py-8 px-4">
      <div className="max-w-2xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to={`/invoices/${invoice.id}`} className="btn-ghost border border-line">
          <ArrowRight size={16} /> بازگشت به فاکتور
        </Link>
        <button onClick={printAll} disabled={!printable.length} className="btn-primary disabled:opacity-40">
          <Printer size={16} /> چاپ برچسب‌ها ({printable.length})
        </button>
      </div>
      <div className="max-w-2xl mx-auto mb-4 rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink-soft print:hidden">
        برچسب هر گیرنده فقط یک‌بار قابل چاپ است{isAdmin ? " (شما ادمین هستید و می‌توانید دوباره چاپ کنید)" : ""}.
        {msg && <b className="mr-2 text-danger">{msg}</b>}
      </div>

      {labels.length === 0 && (
        <p className="max-w-2xl mx-auto text-ink-soft text-sm">این فاکتور هیچ گیرنده/قلمی برای چاپ ندارد.</p>
      )}

      {labels.map((l, i) => (
        <Label key={i} invoice={invoice} parcel={l.parcel} item={l.item} index={l.index} total={l.total} blocked={isBlocked(l.parcel)} />
      ))}
    </div>
  );
}
