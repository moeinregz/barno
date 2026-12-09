import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Printer, ArrowRight, FileText } from "lucide-react";
import api from "../api/axios";
import { formatDate, formatMoney } from "../stages";
import { paymentMethodLabel, deliveryMethodLabel } from "../constants";

// نمای کامل یک فاکتور روی یک صفحه (همه‌ی گیرندگان با هم) - برای گرفتن
// خروجی PDF/چاپ فاکتور، مثلاً قبل از ثبت دستی آن در Visual FoxPro.
export default function InvoicePrint() {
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
  const currency = parcels[0]?.currency;

  const grandGoodsValue = parcels.reduce((s, p) => s + (p.goodsValue || 0), 0);
  const grandFreight = parcels.reduce((s, p) => s + (p.agreedFreightCost ?? p.freightCost ?? 0), 0);
  const grandInsurance = parcels.reduce((s, p) => s + (p.insuranceCost || 0), 0);
  const grandCity = parcels.reduce((s, p) => s + (p.paymentMethod === "POSTPAID" ? (p.agreedCityCost ?? p.declaredCityCost ?? 0) : 0), 0);
  const grandOther = parcels.reduce((s, p) => s + (p.otherCosts || 0), 0);
  const grandTotal = grandFreight + grandInsurance + grandCity + grandOther;

  return (
    <div className="min-h-screen bg-bg py-8 px-4">
      <div className="max-w-5xl mx-auto mb-4 flex justify-between print:hidden">
        <Link to={`/invoices/${invoice.id}`} className="btn-ghost border border-line">
          <ArrowRight size={16} /> بازگشت به فاکتور
        </Link>
        <button onClick={() => window.print()} className="btn-primary">
          <Printer size={16} /> دریافت PDF / چاپ فاکتور
        </button>
      </div>

      <div className="max-w-5xl mx-auto card p-8 print:shadow-none print:border-0 text-sm">
        <div className="flex items-start justify-between border-b-2 border-navy pb-4 mb-4 gap-4">
          <div>
            <p className="text-xs text-ink-soft mb-1">قرارداد حمل کالا</p>
            <h1 className="text-xl font-extrabold text-navy">{invoice.companyName || "شرکت حمل و نقل"}</h1>
            <p className="text-xs text-ink-soft mt-1">فاکتور</p>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-navy shrink-0">
            <FileText size={22} />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-6 mb-5">
          <table className="w-full">
            <tbody>
              <Row label="شماره فاکتور" value={invoice.invoiceNumber} mono />
              <Row label="تاریخ ثبت" value={formatDate(invoice.registeredAt)} />
              <Row label="نام ثبت‌کننده" value={invoice.senderName} />
              <Row label="تلفن فرستنده" value={invoice.senderPhone} />
            </tbody>
          </table>
          <table className="w-full">
            <tbody>
              <Row label="شهر مبدا" value={invoice.senderCity} />
              <Row label="آدرس مبدا" value={invoice.senderAddress} />
              <Row label="تعداد گیرندگان" value={invoice.receiverCount} />
              <Row label="تعداد مرسوله‌ها" value={invoice.parcelCount} />
            </tbody>
          </table>
        </div>

        <table className="w-full text-xs mt-4 border border-line rounded-xl overflow-hidden">
          <thead className="bg-bg text-ink-soft font-semibold">
            <tr>
              <th className="text-right px-2.5 py-2 border-b border-line">ردیف</th>
              <th className="text-right px-2.5 py-2 border-b border-line">گیرنده</th>
              <th className="text-right px-2.5 py-2 border-b border-line">شهر / آدرس</th>
              <th className="text-right px-2.5 py-2 border-b border-line">محتوا</th>
              <th className="text-right px-2.5 py-2 border-b border-line">تعداد</th>
              <th className="text-right px-2.5 py-2 border-b border-line">ارزش کالا</th>
              <th className="text-right px-2.5 py-2 border-b border-line">کرایه</th>
              <th className="text-right px-2.5 py-2 border-b border-line">بیمه</th>
              <th className="text-right px-2.5 py-2 border-b border-line">سایر هزینه‌ها</th>
              <th className="text-right px-2.5 py-2 border-b border-line">شیوه پرداخت</th>
            </tr>
          </thead>
          <tbody>
            {parcels.length === 0 && (
              <tr>
                <td colSpan={10} className="px-2.5 py-3 text-center text-ink-soft">گیرنده‌ای ثبت نشده است</td>
              </tr>
            )}
            {parcels.map((p, i) => (
              <tr key={p.id} className="border-b border-line last:border-b-0 align-top">
                <td className="px-2.5 py-2">{i + 1}</td>
                <td className="px-2.5 py-2">
                  <p className="font-semibold text-navy">{p.receiverName}</p>
                  <p className="text-ink-soft">{p.receiverPhone || "—"}</p>
                </td>
                <td className="px-2.5 py-2">
                  <p>{p.receiverCity || "—"}</p>
                  <p className="text-ink-soft">{p.receiverAddress || "—"}</p>
                </td>
                <td className="px-2.5 py-2">{p.content || "—"}</td>
                <td className="px-2.5 py-2">{p.goodsQuantity ?? "—"}</td>
                <td className="px-2.5 py-2 whitespace-nowrap">{p.goodsValue != null ? formatMoney(p.goodsValue, p.currency) : "—"}</td>
                <td className="px-2.5 py-2 whitespace-nowrap">
                  {(p.agreedFreightCost ?? p.freightCost) != null ? formatMoney(p.agreedFreightCost ?? p.freightCost, p.currency) : "—"}
                </td>
                <td className="px-2.5 py-2 whitespace-nowrap">{p.insuranceCost != null ? formatMoney(p.insuranceCost, p.currency) : "—"}</td>
                <td className="px-2.5 py-2 whitespace-nowrap">{p.otherCosts != null ? formatMoney(p.otherCosts, p.currency) : "—"}</td>
                <td className="px-2.5 py-2">{paymentMethodLabel(p.paymentMethod, p.payerLabels ?? invoice.payerLabels)} / {deliveryMethodLabel(p.deliveryMethod)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="grid sm:grid-cols-2 gap-4 mt-5">
          <div />
          <div className="rounded-xl bg-accent-soft p-4">
            <div className="flex justify-between text-sm font-extrabold text-navy pb-2 mb-2 border-b border-navy/10">
              <span>جمع ارزش کالا</span>
              <span>{formatMoney(grandGoodsValue, currency)}</span>
            </div>
            <CostRow label="جمع کرایه" value={grandFreight} currency={currency} />
            <CostRow label="جمع بیمه" value={grandInsurance} currency={currency} />
            {grandCity > 0 && <CostRow label="جمع کرایه شهری" value={grandCity} currency={currency} />}
            <CostRow label="سایر هزینه‌ها" value={grandOther} currency={currency} />
            <div className="flex justify-between text-sm font-extrabold text-navy pt-2 mt-2 border-t border-navy/10">
              <span>جمع کل صورت‌حساب</span>
              <span>{formatMoney(grandTotal, currency)}</span>
            </div>
          </div>
        </div>

        {invoice.notes && (
          <div className="mt-5 rounded-xl border border-line p-4 text-xs">
            <p className="font-bold text-navy mb-1">یادداشت‌های فاکتور:</p>
            <p className="text-ink-soft">{invoice.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, mono }) {
  return (
    <tr className="border-b border-line last:border-b-0">
      <td className="py-2 text-ink-soft w-1/3 align-top">{label}</td>
      <td className={`py-2 font-semibold ${mono ? "tracking-code" : ""}`}>{value || "—"}</td>
    </tr>
  );
}

function CostRow({ label, value, currency }) {
  return (
    <div className="flex justify-between text-sm py-1">
      <span className="text-ink-soft">{label}</span>
      <span className="font-bold">{value != null ? formatMoney(value, currency) : "—"}</span>
    </div>
  );
}
