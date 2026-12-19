import { PackageCheck } from "lucide-react";
import { paymentMethodLabel, deliveryMethodLabel } from "../constants";

export function parcelLabels(parcel) {
  const items = Array.isArray(parcel.items) && parcel.items.length
    ? parcel.items
    : [{ title: parcel.content || "—", quantity: parcel.goodsQuantity }];
  return items.map((item, idx) => ({ parcel, item, index: idx + 1, total: items.length }));
}

export default function BijakLabel({ invoice, parcel, item, index, total, blocked }) {
  const senderName = invoice.senderName || invoice.companyName;
  return (
    <div className={`max-w-2xl mx-auto card p-8 mb-6 print:shadow-none print:border print:border-navy print:mb-0 label-page text-sm ${blocked ? "opacity-50 print:hidden" : ""}`}>
      {parcel.labelPrintedAt && (
        <p className={`mb-3 rounded-lg px-2 py-1 text-xs font-bold print:hidden ${blocked ? "bg-danger/10 text-danger" : "bg-gold-soft text-navy"}`}>
          {blocked ? "برچسب این گیرنده قبلاً چاپ شده و دیگر قابل چاپ نیست." : `قبلاً ${parcel.labelPrintCount || 1} بار چاپ شده (فقط ادمین می‌تواند دوباره چاپ کند).`}
        </p>
      )}
      <div className="flex items-start justify-between border-b border-line pb-4 mb-5 gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-navy/20 text-navy shrink-0">
            <PackageCheck size={24} />
          </div>
          <div>
            <p className="text-xs text-ink-soft">فرستنده</p>
            <p className="font-extrabold text-navy">
              {senderName || "—"}
            </p>
            {(parcel.carrierName || parcel.tehranAgentPhone) && (
              <p className="text-xs text-ink-soft mt-0.5">
                {parcel.carrierName || ""}
                {parcel.tehranAgentPhone ? `   ${parcel.tehranAgentPhone}` : ""}
              </p>
            )}
          </div>
        </div>
        {total > 1 && (
          <span className="badge bg-accent-soft text-navy shrink-0 whitespace-nowrap">
            رسید {index} از {total}
          </span>
        )}
      </div>

      <div className="space-y-2.5 mb-5">
        <FieldRow label="گیرنده" value={parcel.receiverName} />
        <FieldRow label="تلفن گیرنده" value={parcel.receiverPhone} />
        <FieldRow label="محل تحویل بار" value={deliveryMethodLabel(parcel.deliveryMethod)} />
        <FieldRow label="نوع کرایه" value={paymentMethodLabel(parcel.paymentMethod, parcel.payerLabels ?? invoice?.payerLabels)} />
        {item?.title && (
          <FieldRow label="محتوا" value={`${item.title}${item.quantity ? ` (${item.quantity} عدد)` : ""}`} />
        )}
      </div>

      <p className="text-center font-extrabold text-navy text-3xl leading-relaxed">
        {parcel.receiverCity || "—"}
      </p>
      <p className="text-center font-bold text-navy text-xl leading-relaxed mt-1">
        {parcel.receiverAddress || "—"}
      </p>

      <style>{`
        @media print {
          .label-page { page-break-after: always; }
          .label-page:last-child { page-break-after: auto; }
        }
      `}</style>
    </div>
  );
}

function FieldRow({ label, value }) {
  return (
    <div className="flex gap-2">
      <span className="text-ink-soft shrink-0">{label} :</span>
      <span className="font-semibold">{value || "—"}</span>
    </div>
  );
}
