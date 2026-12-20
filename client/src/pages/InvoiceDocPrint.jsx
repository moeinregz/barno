import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Printer, ArrowRight } from "lucide-react";
import api from "../api/axios";
import { formatDate } from "../stages";
import { paymentMethodLabel, deliveryMethodLabel } from "../constants";

// چاپ‌های پیش‌فرض فاکتور (چیدمان نهایی بعداً مشخص می‌شود):
//  kind="pickup"  : رسید تحویل بار به فرستنده
//  kind="noprice" : رسید گیرنده بدون قیمت
const itemsText = (p) => (Array.isArray(p.items) && p.items.length ? p.items.map((it) => `${String(it.title || "").split("//")[0].trim()}${it.quantity ? ` ×${it.quantity}` : ""}`).join("، ") : p.content || "—");

export default function InvoiceDocPrint({ kind }) {
  const { id } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/invoices/${id}`).then(({ data }) => setInvoice(data.invoice)).catch((e) => setError(e.response?.data?.error || "فاکتور پیدا نشد."));
  }, [id]);
  if (error) return <p className="p-8 text-danger">{error}</p>;
  if (!invoice) return <p className="p-8 text-ink-soft">در حال بارگذاری...</p>;

  const parcels = invoice.parcels || [];
  const sender = invoice.senderName || invoice.companyName || "—";
  const title = kind === "pickup" ? "رسید تحویل بار به فرستنده" : "رسید گیرنده (بدون قیمت)";

  return (
    <div className="min-h-screen bg-bg px-4 py-8">
      <div className="mx-auto mb-4 flex max-w-4xl justify-between print:hidden">
        <Link to="/dashboard" className="btn-ghost border border-line"><ArrowRight size={16} /> بازگشت</Link>
        <button onClick={() => window.print()} className="btn-primary"><Printer size={16} /> چاپ</button>
      </div>

      {kind === "pickup" ? (
        <div className="card mx-auto max-w-4xl p-8 text-sm print:border-0 print:shadow-none">
          <h1 className="mb-1 text-center text-xl font-extrabold text-navy">{title}</h1>
          <div className="mb-4 flex flex-wrap justify-between gap-2 border-b border-line pb-3 text-xs text-ink-soft">
            <span>فرستنده: <b className="text-navy">{sender}</b></span>
            <span>شماره فاکتور: <b className="text-navy" dir="ltr">{invoice.invoiceNumber}</b></span>
            <span>تاریخ: <b className="text-navy">{formatDate(invoice.registeredAt)}</b></span>
          </div>
          <table className="w-full border-collapse text-xs">
            <thead><tr className="bg-bg">{["ردیف", "گیرنده", "شهر مقصد", "کالا"].map((h) => <th key={h} className="border border-line px-2 py-1.5 text-right">{h}</th>)}</tr></thead>
            <tbody>
              {parcels.map((p, i) => (
                <tr key={p.id}>
                  <td className="border border-line px-2 py-1.5">{i + 1}</td>
                  <td className="border border-line px-2 py-1.5">{p.receiverName}</td>
                  <td className="border border-line px-2 py-1.5">{p.receiverCity}</td>
                  <td className="border border-line px-2 py-1.5">{itemsText(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-ink-soft">تعداد گیرندگان: <b className="text-navy">{parcels.length}</b></p>
          <div className="mt-12 grid grid-cols-2 gap-8 text-center text-xs text-ink-soft">
            <div className="border-t border-line pt-2">امضای تحویل‌دهنده (فرستنده)</div>
            <div className="border-t border-line pt-2">امضای تحویل‌گیرنده (باربری)</div>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-4xl space-y-6">
          {parcels.length === 0 && <div className="card p-8 text-center text-ink-soft">گیرنده‌ای ثبت نشده است.</div>}
          {parcels.map((p, i) => (
            <div key={p.id} className={`card p-6 text-sm print:border print:shadow-none ${i > 0 ? "print:break-before-page" : ""}`}>
              <h2 className="mb-3 border-b border-line pb-2 text-base font-extrabold text-navy">{title} — فاکتور <span dir="ltr">{invoice.invoiceNumber}</span></h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                <p><span className="text-ink-soft">فرستنده: </span><b>{p.pickupSender || sender}</b></p>
                <p><span className="text-ink-soft">گیرنده: </span><b>{p.receiverName}</b></p>
                <p><span className="text-ink-soft">تلفن گیرنده: </span><b dir="ltr">{p.receiverPhone || "—"}</b></p>
                <p><span className="text-ink-soft">شهر مقصد: </span><b>{p.receiverCity || "—"}</b></p>
                <p className="col-span-2"><span className="text-ink-soft">آدرس: </span><b>{p.receiverAddress || "—"}</b></p>
                <p><span className="text-ink-soft">نوع کرایه: </span><b>{paymentMethodLabel(p.paymentMethod, p.payerLabels ?? invoice?.payerLabels)}</b></p>
                <p><span className="text-ink-soft">محل تحویل: </span><b>{deliveryMethodLabel(p.deliveryMethod)}</b></p>
                <p className="col-span-2"><span className="text-ink-soft">کالا: </span><b>{itemsText(p)}</b></p>
                <p><span className="text-ink-soft">باربری: </span><b>{p.carrierName || "—"}</b></p>
                <p><span className="text-ink-soft">کد رهگیری: </span><b dir="ltr">{p.trackingCode || "—"}</b></p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
