const types = {
  EXTERNAL: "برگشتی از باربری دیگر",
  EXCHANGE: "تعویض کالا",
  WRONG_CITY: "ارسال به شهر اشتباه",
  RETURN: "مرجوعی بارنو",
};
const hints = {
  EXTERNAL: "بارنو فقط برگشت این بار را انجام می‌دهد.",
  EXCHANGE: "کالای برگشتی را در اقلام همین ردیف ثبت کنید.",
  WRONG_CITY: "شهر درست را در فیلد شهر مقصد گیرنده وارد کنید.",
  RETURN: "همان کالایی که بارنو فرستاده، با بارنو برمی‌گردد.",
};
export const returnLabel = p => types[p.returnKind] || "برگشتی (نوع نامشخص)";
export function returnError(p) {
  if (!p.isReturnLoad) return "";
  if (!types[p.returnKind] && !p.id) return "نوع برگشتی را مشخص کنید.";
  if (p.returnKind === "EXCHANGE" && !p.returnDetail?.trim()) return "کالای تحویلی را بنویسید.";
  if (p.returnKind === "EXCHANGE" && !p.items?.some(i => i.title?.trim())) return "کالای برگشتی را در اقلام وارد کنید.";
  if (p.returnKind === "WRONG_CITY" && (!p.returnDetail?.trim() || !p.receiverCity?.trim() || p.returnDetail.trim() === p.receiverCity.trim()))
    return "شهر اشتباه و مقصد صحیح را جداگانه وارد کنید.";
  return "";
}

export default function ReturnType({ parcel: p, onChange }) {
  const value = p.isReturnLoad ? p.returnKind || "UNKNOWN" : "";
  return <div className="col-span-full flex w-full flex-wrap items-end gap-2 rounded-lg bg-accent-soft p-2 text-xs">
    <label className="min-w-0 flex-1 font-bold">نوع بار
      <select className="input w-full" value={value} onChange={e => {
        const kind = e.target.value;
        onChange({ returnKind: kind, isReturnLoad: Boolean(kind), returnDetail: "",
          ...(!kind ? { receivedFromReceiver: false } : {}) });
      }}>
        <option value="">عادی</option>
        {value === "UNKNOWN" && <option disabled value="UNKNOWN">برگشتی · انتخاب نوع</option>}
        {Object.entries(types).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
    {types[value] && value !== "RETURN" && <label className="min-w-0 flex-1 font-bold">
      {{ EXCHANGE: "کالای تحویلی", WRONG_CITY: "شهر اشتباه", EXTERNAL: "باربری قبلی (اختیاری)" }[value]}
      <input maxLength={191} className="input w-full" value={p.returnDetail || ""} onChange={e => onChange({returnDetail:e.target.value})}/>
    </label>}
    {p.isReturnLoad && <p className="w-full text-ink-soft">۵ مرحله · {hints[value] || "نوع برگشتی را انتخاب کنید."}</p>}
  </div>;
}
