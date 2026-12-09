import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Printer, ArrowRight } from "lucide-react";
import api from "../api/axios";
import ReceiptCard from "../components/ReceiptCard";

// نمای «مشاهده همه رسید‌ها» - رسید هر گیرنده‌ی این فاکتور را جدا (مثل
// صفحه‌ی رسید تکی) اما همه را پشت‌سرهم روی یک صفحه نشان می‌دهد، طوری که
// موقع چاپ هر رسید روی صفحه‌ی کاغذ جدا بیفتد.
export default function InvoiceReceiptsPrint() {
  const { id } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/invoices/${id}`)
      .then(({ data }) => setInvoice(data.invoice))
      .catch((err) => setError(err.response?.data?.error || "فاکتور پیدا نشد."));
  }, [id]);

  if (error) return <p className="p-8 text-danger">{error}</p>;
  if (!invoice) return <p className="p-8 text-ink-soft">در حال بارگذاری...</p>;

  const parcels = invoice.parcels || [];

  return (
    <div className="min-h-screen bg-bg py-8 px-4">
      <div className="max-w-5xl mx-auto mb-4 flex justify-between print:hidden">
        <Link to={`/invoices/${invoice.id}`} className="btn-ghost border border-line">
          <ArrowRight size={16} /> بازگشت به فاکتور
        </Link>
        <button onClick={() => window.print()} className="btn-primary">
          <Printer size={16} /> چاپ همه رسید‌ها
        </button>
      </div>

      <div className="max-w-5xl mx-auto space-y-8">
        {parcels.length === 0 && (
          <div className="card p-8 text-center text-ink-soft">گیرنده‌ای برای این فاکتور ثبت نشده است.</div>
        )}
        {parcels.map((p, i) => (
          <div key={p.id} className={i > 0 ? "print:break-before-page" : ""}>
            <ReceiptCard parcel={p} invoice={invoice} />
          </div>
        ))}
      </div>
    </div>
  );
}
