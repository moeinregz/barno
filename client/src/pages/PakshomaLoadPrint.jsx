import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { Printer, ArrowRight } from "lucide-react";
import { formatIsoDate } from "../stages";

// خروجی PDF اطلاعات بار دریافت‌شده از وب‌سرویس پاکشوما.
// داده را صفحه‌ی «وب‌سرویس پاکشوما» در sessionStorage می‌گذارد؛ این صفحه بدون منو باز می‌شود و پنجره‌ی
// چاپ مرورگر (ذخیره به‌صورت PDF) خودکار می‌آید. فونت و راست‌به‌چپ همان فونت سایت است.
const nf = (n) => (n == null || n === "" ? "—" : Number(n).toLocaleString("en-US"));

function readData() {
  try {
    return JSON.parse(sessionStorage.getItem("pakshomaLoadPrint") || "null");
  } catch {
    return null;
  }
}

export default function PakshomaLoadPrint() {
  const data = useMemo(readData, []);
  const printed = useRef(false);

  const groups = useMemo(() => {
    const map = new Map();
    for (const it of data?.items || []) {
      const key = it.OrderNumber ?? it.Number ?? it.ShippingOrderID ?? `row-${map.size}`;
      if (!map.has(key)) map.set(key, { key, head: it, rows: [] });
      map.get(key).rows.push(it);
    }
    return [...map.values()];
  }, [data]);

  useEffect(() => {
    if (!data || printed.current) return;
    printed.current = true;
    const t = setTimeout(() => window.print(), 600);
    return () => clearTimeout(t);
  }, [data]);

  if (!data?.items?.length) {
    return (
      <div className="p-8 text-sm text-ink-soft leading-7">
        داده‌ای برای چاپ نیست. اول از صفحه‌ی «وب‌سرویس پاکشوما» اطلاعات بار را دریافت کنید و دکمه‌ی «دریافت PDF» را بزنید.{" "}
        <Link to="/pakshoma-test" className="underline text-navy font-bold">بازگشت</Link>
      </div>
    );
  }

  const totalQty = data.items.reduce((a, r) => a + (Number(r.Quantity) || 0), 0);
  const totalPrice = data.items.reduce((a, r) => a + (Number(r.EffectiveNetPrice) || 0), 0);
  const first = data.items[0];

  return (
    <div className="min-h-screen bg-bg py-8 px-4 print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } @media print { .no-break { break-inside: avoid; } }`}</style>

      <div className="max-w-5xl mx-auto mb-4 flex justify-between print:hidden">
        <Link to="/pakshoma-test" className="btn-ghost border border-line"><ArrowRight size={16} /> بازگشت</Link>
        <button onClick={() => window.print()} className="btn-primary"><Printer size={16} /> دریافت PDF / چاپ</button>
      </div>

      <div className="max-w-5xl mx-auto card p-6 print:shadow-none print:border-0 print:p-0 text-sm">
        <div className="flex items-start justify-between border-b-2 border-navy pb-3 mb-4 gap-4">
          <div>
            <h1 className="text-lg font-extrabold text-navy">اطلاعات بار — وب‌سرویس پاکشوما</h1>
            <p className="text-xs text-ink-soft mt-1">
              تاریخ دریافت: {new Date(data.fetchedAt || Date.now()).toLocaleString("fa-IR")}
            </p>
          </div>
          <div className="text-xs text-left space-y-1" dir="ltr">
            <p><b>Pelak:</b> {data.pelak}</p>
            <p><b>DateKhoroj:</b> {data.dateKhoroj} ({formatIsoDate(data.dateKhoroj)})</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-4 text-xs">
          <div className="rounded-lg border border-line p-2"><p className="text-ink-soft">تعداد حواله / گیرنده</p><p className="font-extrabold text-navy text-sm">{groups.length}</p></div>
          <div className="rounded-lg border border-line p-2"><p className="text-ink-soft">جمع تعداد کالا</p><p className="font-extrabold text-navy text-sm">{totalQty}</p></div>
          <div className="rounded-lg border border-line p-2"><p className="text-ink-soft">جمع مبلغ (ریال)</p><p className="font-extrabold text-navy text-sm" dir="ltr">{nf(totalPrice)}</p></div>
        </div>
        {(first.CarrierName || first.transportername) && (
          <p className="text-xs text-ink-soft mb-4">
            {first.CarrierName ? <>شرکت حمل: <b className="text-ink">{first.CarrierName}</b></> : null}
            {first.CarrierName && first.transportername ? " — " : ""}
            {first.transportername ? <>حمل‌کننده: <b className="text-ink">{first.transportername}</b></> : null}
          </p>
        )}

        <div className="space-y-4">
          {groups.map((g, idx) => {
            const h = g.head;
            const sub = g.rows.reduce((a, r) => a + (Number(r.EffectiveNetPrice) || 0), 0);
            return (
              <div key={g.key} className="no-break rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mb-2">
                  <p className="font-extrabold text-navy">{idx + 1}. حواله {h.OrderNumber}</p>
                  {h.Number && <span className="text-xs text-ink-soft">شماره تحویل: {h.Number}</span>}
                  {h.dateGregorian && <span className="text-xs text-ink-soft">تاریخ: {formatIsoDate(h.dateGregorian)}</span>}
                  {h.kerayehaml && <span className="text-xs text-ink-soft">کرایه بعهده‌ی: <b className="text-ink">{h.kerayehaml}</b></span>}
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs mb-2">
                  <p><span className="text-ink-soft">گیرنده: </span>{String(h.GirandehName || "").replace(/\s+/g, " ")}</p>
                  <p><span className="text-ink-soft">تلفن: </span><span dir="ltr">{h.telephoneGirandeh}</span></p>
                  <p><span className="text-ink-soft">استان / شهر: </span>{[h.Province, h.city].filter(Boolean).join(" / ")}</p>
                  <p className="col-span-3"><span className="text-ink-soft">آدرس: </span>{String(h.NeshaniGirandeh || "").replace(/\s+/g, " ")}</p>
                </div>
                <table className="w-full text-xs border border-line">
                  <thead className="bg-slate-50">
                    <tr>
                      {["کد محصول", "کالا", "گروه", "تعداد", "مبلغ (ریال)"].map((c) => (<th key={c} className="p-1.5 text-right font-bold text-navy border-b border-line">{c}</th>))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((r, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="p-1.5 whitespace-nowrap font-bold" dir="ltr">{r.Productnumber || "—"}</td>
                        <td className="p-1.5">{r.partname}</td>
                        <td className="p-1.5">{r.groupname}</td>
                        <td className="p-1.5">{r.Quantity}</td>
                        <td className="p-1.5" dir="ltr">{nf(r.EffectiveNetPrice)}</td>
                      </tr>
                    ))}
                    <tr className="border-t border-line bg-slate-50 font-bold">
                      <td className="p-1.5" colSpan={4}>جمع این حواله</td>
                      <td className="p-1.5" dir="ltr">{nf(sub)}</td>
                    </tr>
                  </tbody>
                </table>
                {h.OrderInfo && <p className="text-[11px] text-ink-soft leading-6 mt-2 break-words">{String(h.OrderInfo).trim()}</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
