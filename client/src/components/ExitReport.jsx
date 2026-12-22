import { GoodsName } from "../components/GoodsDisplay";
import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import api from "../api/axios";
import MoneyInput from "./MoneyInput";
import ReceiptCard from "./ReceiptCard";
import { formatDate } from "../stages";

const terms = "کالای مشروحه بالا را صحیح و سالم تحویل گرفتم و متعهد می‌شوم طبق شرایط حمل، کالا را در مقصد به تحویل‌گیرنده مجاز تحویل دهم و رسید دریافت کنم. در صورت بروز تأخیر، کسری، مفقودی یا آسیب‌دیدگی، موضوع را بلافاصله به متصدی حمل اطلاع می‌دهم.";
const money = n => Number(n).toLocaleString("fa-IR");
const cityOf = row => row.city?.trim() || "شهر نامشخص";
const sum = row => row.fares.reduce((s,n) => s + Number(n),0);

function PrintPages({ receipt, meta, rows, parcels, mode, close }) {
  useEffect(() => {
    let disposed = false;
    const finish = () => close();
    window.addEventListener("afterprint", finish);
    document.fonts.ready.then(() => requestAnimationFrame(() => { if (!disposed) window.print(); }));
    return () => { disposed = true; window.removeEventListener("afterprint",finish); };
  }, []);
  const cities = [...new Set(receipt.items.map(cityOf))];
  return createPortal(<div dir="rtl" id="exit-sheets" className="fixed inset-0 z-[9999] overflow-auto bg-white p-4 text-black">
    <style>{`@media print {
      @page { margin: 10mm; }
      body > *:not(#exit-sheets) {display:none!important}
      #exit-sheets {position:static!important; overflow:visible!important; padding:0!important}
      #exit-sheets article + article {break-before:page}
      #exit-sheets tr, #exit-sheets footer {break-inside:avoid}
      #exit-sheets thead {display:table-header-group}
    }
    #exit-sheets .manifest td, #exit-sheets .manifest th {border:1px solid #222;padding:5px}
    `}</style>
    <div className="mb-4 flex gap-2 print:hidden"><button className="btn-ghost" onClick={close}>بازگشت</button>
      <button className="btn-primary" onClick={() => window.print()}>چاپ</button></div>
    {mode === "receipts" ? parcels.map(p => <article key={p.id}><ReceiptCard noPrice parcel={p} invoice={p.invoice}/></article>) :
      cities.map(city => {
        const group = receipt.items.filter(r => cityOf(r) === city);
        const lines = group.flatMap(p => {
          const row = rows.find(r => r.id === p.id);
          return row.items.map((item,i) => ({p,item,category:row.goodsCategories?.[i],fare:row.fares[i]}));
        });
        const contacts = [...new Set(group.map(p => {
          const r = rows.find(v => v.id === p.id);
          return [r.address,r.phone].filter(Boolean).join(" · ");
        }).filter(Boolean))];
        return <article key={city} className="manifest mx-auto max-w-5xl space-y-3 text-xs leading-6">
          <h1 className="text-center text-lg font-bold">شرکت حمل و نقل بارنو · صورت بار {city}</h1>
          <div className="flex flex-wrap justify-between gap-2 border-y border-black py-2 font-bold">
            <span>راننده {receipt.driver}</span><span>پلاک <bdi>{meta.plate}</bdi></span>
            <span>شماره بارنامه {meta.waybill}</span><span>تاریخ خروج {formatDate(receipt.date)}</span>
          </div>
          <table className="w-full border-collapse text-right"><thead><tr>
            {["ردیف","رهگیری","فرستنده","گیرنده","کالا","تعداد","کرایه (ریال)"].map(t => <th key={t}>{t}</th>)}
          </tr></thead><tbody>
            {lines.map(({p,item,fare,category},i) => <tr key={i}><td>{i+1}</td><td>{p.tracking}</td><td>{p.sender}</td>
              <td>{p.receiver}</td><td><GoodsName item={item} category={category}/></td><td>{item.quantity}</td><td>{money(fare)}</td></tr>)}
            <tr className="font-bold"><td colSpan={6}>جمع شهر · {group.length} مرسوله · {lines.length} قلم</td>
              <td>{money(lines.reduce((s,l) => s+Number(l.fare),0))}</td></tr>
          </tbody></table>
          <footer className="space-y-2">
            <p>کرایه کل ماشین برای همه شهرها · {money(meta.truckFare)} ریال</p>
            <b>نشانی و شماره تخلیه‌بار</b>{contacts.length ? contacts.map(c => <div key={c}>{c}</div>) : <div>........................................</div>}
            <p className="whitespace-pre-wrap break-words text-justify">{meta.terms}</p>
            <div className="flex justify-around pb-20 pt-6 font-bold"><span>مهر و امضای متصدی</span><span>امضا و اثر انگشت راننده</span></div>
          </footer>
        </article>;
      })}
  </div>,document.body);
}

export default function ExitReport({ receipt, onCorrection, admin, reload }) {
  const [rows,setRows] = useState([]);
  const [meta,setMeta] = useState({});
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [print,setPrint] = useState(null);
  const direct = receipt.mode === "DIRECT";
  const url = "/operations/exit-reports/" + receipt.items[0].id;
  async function load() {
    if (busy || rows.length) return;
    setBusy(true); setNotice("");
    try {
      const {data} = await api.get(url);
      const first = data.rows[0];
      setRows(data.rows);
      setMeta({plate:first.plate || "",carrier:first.carrier || "دربستی", waybill:first.waybill || "",
        truckFare:first.truckFare || "", terms:first.terms ?? terms});
    } catch (e) { setNotice(e.response?.data?.error || "اطلاعات در دسترس نیست. گزارش را ببندید و دوباره باز کنید."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm("گزارش خروج این دسته حذف شود؟ فاکتورها، هزینه‌ها و وضعیت ارسال حفظ می‌شوند.")) return;
    setBusy(true);
    try { await api.delete(url); await reload(); }
    catch (e) { setNotice(e.response?.data?.error || "حذف گزارش انجام نشد."); }
    finally { setBusy(false); }
  }
  async function submit(mode, id) {
    setNotice("");
    if (mode) {
      for (const r of rows) {
        const i = r.fares.findIndex(n => !Number.isSafeInteger(Number(n)) || Number(n) <= 0);
        const p = receipt.items.find(item => item.id === r.id);
        if (i !== -1) return setNotice(`کرایه قلم ${i+1} «${r.items[i].title}» برای ${p.receiver} با رهگیری ${p.tracking} وارد نشده است.`);
      }
      if (direct && (!meta.plate.trim() || !meta.waybill.trim() || !Number(meta.truckFare)))
        return setNotice("پلاک، کرایه ماشین و شماره بارنامه را وارد کنید.");
      if (direct && !window.confirm("باربری، پلاک، کرایه و شماره رسید همه گیرنده‌های این دسته پیش از باز شدن پنجره چاپ در انبار ثبت می‌شود. ادامه می‌دهید؟")) return;
    }
    setBusy(true);
    try {
      const {data} = await api.put(url,{...meta,rows,print:Boolean(mode && direct)});
      setRows(data.rows);
      setNotice(mode && direct ? "اطلاعات دسته در انبار ثبت شد." : "گزارش ذخیره شد.");
      if(mode==="labels") window.location.assign("/warehouse-exit/print-labels?ids="+(id || rows.map(r=>r.id).join(",")));
      else if (mode) setPrint({mode, parcels:data.receipts.filter(p => !id || p.id === id)});
    } catch(e) { setNotice(e.response?.data?.error || "ذخیره گزارش انجام نشد."); }
    finally { setBusy(false); }
  }
  const set = (key,v) => setMeta(m => ({...m,[key]:v}));
  const change = (id,patch) => setRows(old => old.map(r => r.id === id ? {...r,...patch} : r));
  return <details className="rounded-xl border border-line-strong" onToggle={e => { if(e.currentTarget.open) load(); }}>
    <summary className="cursor-pointer rounded-xl bg-accent-soft p-3 text-sm text-navy">
      <span className="ms-2 inline-flex flex-wrap gap-3"><strong>{receipt.driver || "بدون راننده"}</strong>
        <span>{direct ? "دربستی مستقیم" : "انتقال به باربری"}</span>
        {receipt.date && <span>{formatDate(receipt.date)} · {new Date(receipt.date).toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tehran"})}</span>}
        <span>{receipt.items.length} مرسوله</span><span>{[...new Set(receipt.items.map(cityOf))].join("، ")}</span>
      </span>
    </summary>
    {notice && <p role="status" className="bg-gold-soft p-3 text-sm font-bold">{notice}</p>}
    {busy && <p className="p-3 text-sm">در حال پردازش…</p>}
    {rows.length > 0 && <fieldset disabled={busy} className="min-w-0 space-y-3 p-3 text-sm">
      {direct && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[["plate","شماره پلاک"],["waybill","شماره بارنامه"],["carrier","نام باربری"]].map(([key,title]) =>
          <label className="label" key={key}>{title}<input className="input w-full" maxLength={191} value={meta[key]} onChange={e => set(key,e.target.value)}/></label>)}
        <label className="label">کرایه ماشین (ریال)<MoneyInput className="input w-full" value={meta.truckFare} onChange={e => set("truckFare",e.target.value)}/></label>
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost border border-line" onClick={() => submit()}>ذخیره گزارش</button>
        {direct && <button className="btn-primary" onClick={() => submit("receipts")}>چاپ رسیدهای بدون قیمت</button>}
        {!direct && <button className="btn-primary" onClick={()=>submit("labels")}>چاپ همه بیجک‌ها</button>}
        {direct && <button className="btn-primary" onClick={() => submit("cities")}>چاپ به تفکیک شهر</button>}
        {direct && <span className="text-xs text-ink-soft">با ذخیره، کرایه کل ماشین در حساب باربری کد ۵۸ ثبت می‌شود.</span>}
        <b className="text-xs">جمع کرایه اقلام · {money(rows.reduce((s,r) => s+sum(r),0))} ریال</b>
        {admin && <button className="btn-ghost ms-auto text-danger" onClick={remove}>حذف گزارش</button>}
      </div>
      <div className="overflow-auto"><table className="table-modern w-full"><thead><tr>
        {["گیرنده / رهگیری","فرستنده","مقصد","کالا و کرایه هر قلم (ریال)","عملیات"].map(t => <th key={t}>{t}</th>)}
      </tr></thead><tbody>{receipt.items.map(p => {
        const r = rows.find(v => v.id === p.id);
        if (!r) return null;
        return <tr key={p.id}><td><b>{p.receiver}</b><div>{p.tracking}</div></td><td>{p.sender}</td>
          <td>{p.city}<div className="text-xs">{p.carrier}</div></td>
          <td className="min-w-[260px]">{r.items.map((it,i) => <label key={i} className="my-1 flex items-center justify-between gap-2">
            <span>{i+1}. <GoodsName item={it} category={r.goodsCategories?.[i]}/> × {it.quantity} <small>{it.productCode} {it.trackingNo}</small></span>
            <MoneyInput className="input !w-32" aria-label={`کرایه ${p.tracking} قلم ${i+1}`} value={r.fares[i]}
              onChange={e => change(p.id,{fares:r.fares.map((f,j) => i===j ? e.target.value : f)})}/>
          </label>)}{r.items.length > 1 && <small>جمع · {money(sum(r))} ریال</small>}</td>
          <td>{!direct && <button className="btn-ghost" onClick={()=>submit("labels",p.id)}>چاپ بیجک</button>}{direct && <button className="btn-ghost" onClick={() => submit("receipts",p.id)}>چاپ رسید</button>}
            <button className="btn-ghost" onClick={() => onCorrection(p)}>درخواست اصلاح کالا</button></td></tr>;
      })}</tbody></table></div>
      {direct && <div className="space-y-2 rounded-xl bg-bg p-3">
        <b>اطلاعات برگه راننده</b>
        {[...new Set(receipt.items.map(cityOf))].map(city => {
          const ids = receipt.items.filter(p => cityOf(p) === city).map(p=>p.id);
          const r = rows.find(row=>ids.includes(row.id));
          if (!r) return null;
          const update = patch => setRows(old=>old.map(row=>ids.includes(row.id)?{...row,...patch}:row));
          return <div key={city} className="flex flex-wrap items-center gap-2"><b>{city}</b>
            <input className="input min-w-0 flex-1" placeholder="نشانی تخلیه بار" value={r.address || ""} onChange={e=>update({address:e.target.value})}/>
            <input className="input" placeholder="تلفن تخلیه بار" value={r.phone || ""} onChange={e=>update({phone:e.target.value})}/></div>;
        })}
        <label className="label">توضیحات و تعهد راننده · پیش از چاپ بررسی شود<textarea rows={4} maxLength={5000} className="input w-full" value={meta.terms} onChange={e=>set("terms",e.target.value)}/></label>
      </div>}
    </fieldset>}
    {print && <PrintPages {...{receipt,meta,rows,...print}} close={()=>setPrint(null)}/>}
  </details>;
}
