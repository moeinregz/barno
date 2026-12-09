// جدول منظم اطلاعات بازشونده‌ی هر گیرنده (CRM / رسیدن به مقصد / انبار):
// شش ستون هم‌عرض؛ هر خانه یک برچسب کوچک بالا و مقدار پایین. جمع span هر ردیف باید ۶ باشد.
const SPAN = { 1: "col-span-1", 2: "col-span-2", 3: "col-span-3", 4: "col-span-4", 5: "col-span-5", 6: "col-span-6" };

export function Grid({ children }) {
  return <div className="grid grid-cols-6 gap-px overflow-hidden rounded-lg border border-line-strong bg-line-strong text-[11.5px]">{children}</div>;
}

export function Cell({ label, span = 1, tone = "", children }) {
  return (
    <div className={`${SPAN[span] || SPAN[1]} min-w-0 bg-white px-2 py-1.5 ${tone}`}>
      <div className="mb-0.5 text-[10px] font-bold leading-tight text-ink-soft">{label}</div>
      <div className="min-h-[24px] break-words font-semibold leading-snug text-navy">{children === undefined || children === null || children === "" ? <span className="font-normal text-ink-soft">—</span> : children}</div>
    </div>
  );
}
