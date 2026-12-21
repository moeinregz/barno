import JalaliDateInput from "./JalaliDateInput";

const textFields = [
  ["invoiceFrom", "از فاکتور"], ["invoiceTo", "تا فاکتور"], ["receiptFrom", "از رسید"], ["receiptTo", "تا رسید"],
  ["sender", "فرستنده"], ["receiver", "گیرنده"], ["city", "شهر مقصد"], ["carrier", "باربری"],
  ["phone", "تلفن"], ["havale", "شماره حواله"],
];
const flags = [["sent", "ارسال"], ["arrived", "رسیده"], ["delivered", "تحویل"], ["returnLoad", "بار برگشتی"], ["fromReceiver", "تحویل از گیرنده"]];

export default function ShipmentFilters({ value, onChange, omit = [], transportOnly = false }) {
  const field = (key) => value[key] ?? "";
  const visible = (key) => !omit.includes(key);
  return <div className="flex flex-wrap items-center gap-2">
    {!transportOnly && <>
      {visible("from") && <label className="inline-flex items-center gap-1 text-xs">از تاریخ<JalaliDateInput value={field("from")} onChange={(v) => onChange("from", v)} /></label>}
      {visible("to") && <label className="inline-flex items-center gap-1 text-xs">تا تاریخ<JalaliDateInput value={field("to")} onChange={(v) => onChange("to", v)} /></label>}
      {textFields.filter(([key]) => visible(key)).map(([key, label]) => <input key={key} className="input w-28" aria-label={label} placeholder={label} value={field(key)} onChange={(e) => onChange(key, e.target.value)} />)}
      {flags.filter(([key]) => visible(key)).map(([key, label]) => <select key={key} className="input w-auto" aria-label={label} value={field(key)} onChange={(e) => onChange(key, e.target.value)}>
        <option value="">{label} · همه</option><option value="1">{label} · بله</option><option value="0">{label} · خیر</option>
      </select>)}
      {visible("payment") && <select className="input w-auto" aria-label="نوع کرایه" value={field("payment")} onChange={(e) => onChange("payment", e.target.value)}>
        <option value="">همه نوع کرایه</option><option value="PREPAID">پیش‌کرایه</option><option value="POSTPAID">پس‌کرایه</option>
      </select>}
    </>}
    <select className="input w-auto" aria-label="تسویه توسط تخلیه بار" value={field("settleByUnloader")} onChange={e=>onChange("settleByUnloader",e.target.value)}>
      <option value="">تسویه تخلیه بار · همه</option><option value="1">تسویه توسط تخلیه بار</option><option value="0">بدون تسویه تخلیه بار</option>
    </select>
    <select className="input w-auto" aria-label="شامل برگشتی هست" value={field("includeReturns")} onChange={(e) => onChange("includeReturns", e.target.value)}>
      <option value="">همهٔ بارها</option><option value="1">شامل برگشتی هست</option><option value="0">بدون برگشتی</option>
    </select>
    <select className="input w-auto" aria-label="نوع بار" value={field("transport")} onChange={(e) => onChange("transport", e.target.value)}>
      <option value="">همه نوع بار</option><option value="POST">بار پستی</option><option value="DIRECT">دربستی</option>
    </select>
  </div>;
}
