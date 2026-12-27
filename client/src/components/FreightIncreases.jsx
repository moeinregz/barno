import { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import api from "../api/axios";
import { formatIsoDate } from "../stages";
import JalaliDateInput from "./JalaliDateInput";

const url = "/accounting/freight-increases";
const empty = { sender: "", fromDate: new Date(Date.now()+210*60000).toISOString().slice(0,10), toDate: "", percent: "" };
const digits = s => s.replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
  .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace("٫", ".");

export default function FreightIncreases({ reload }) {
  const [data, setData] = useState({ companies: [], periods: [], legacy: [] });
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    try { setData((await api.get(url)).data); }
    catch { setError("خواندن بازه‌های افزایش کرایه ناموفق بود."); }
  }
  useEffect(() => { load(); }, []);
  const previous = data.legacy.find(c => c.name === form.sender);
  const change = patch => { setForm(f => ({ ...f, ...patch })); setError(""); setMessage(""); };
  const periods = data.periods.filter(r => !form.sender || r.sender === form.sender);

  async function perform(action) {
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await action();
      setForm(empty);
      setMessage(response.config.method === "delete" ? "افزایش حذف شد." :
        "بازه ذخیره شد. تعداد نرخ‌های مشمول " + response.data.count.toLocaleString("fa-IR"));
      await Promise.all([load(),reload()]);
    } catch (e) { setError(e.response?.data?.error || "ذخیره انجام نشد."); }
    finally { setBusy(false); }
  }
  function submit(e) {
    e.preventDefault();
    if (!form.fromDate || !form.toDate || form.fromDate > form.toDate) return setError("تاریخ شروع و پایان را به ترتیب انتخاب کنید.");
    const percent = Number(form.percent);
    if (!/^\d+(\.\d{1,2})?$/.test(form.percent) || percent <= 0 || percent > 1000)
      return setError("درصد مثبت تا ۱۰۰۰ با حداکثر دو رقم اعشار وارد کنید.");
    const warning = previous ? "\nدرصد ثابت قبلی حذف و فقط این بازه اعمال می‌شود." : "";
    if (!confirm(`کرایه‌های ${form.sender} از ${formatIsoDate(form.fromDate)} تا ${formatIsoDate(form.toDate)} به میزان ${percent}٪ افزایش یابد؟${warning}`)) return;
    const input = {...form,percent};
    perform(() => form.id ? api.put(url+"/"+form.id,input) : api.post(url,input));
  }
  function remove(path, name) {
    if (confirm("افزایش کرایه «"+name+"» حذف شود؟ فاکتورهای ثبت‌شده تغییر نمی‌کنند.")) perform(() => api.delete(path));
  }

  return <section className="border-b border-line p-4 text-sm text-navy">
    <h2 className="flex items-center gap-2 font-extrabold"><TrendingUp size={18} className="text-teal"/>افزایش کرایه شرکت</h2>
    <p className="my-2 text-xs leading-6 text-ink-soft">درصد روی نرخ پایهٔ پیش‌کرایه، پس‌کرایه و برگشتی در روز ثبت اعمال می‌شود. روز شروع و پایان هم محاسبه می‌شوند. مبلغ دستی و فاکتورهای قبلی تغییر نمی‌کنند.</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="min-w-0 grow basis-48">شرکت
          <select className="input mt-1" required disabled={!!form.id} value={form.sender} onChange={e=>change({sender:e.target.value})}>
            <option value="">انتخاب شرکت</option>
            {data.companies.map(name=><option key={name}>{name}</option>)}
          </select>
        </label>
        <div className="space-y-1">از تاریخ<JalaliDateInput value={form.fromDate} onChange={fromDate=>change({fromDate})}/></div>
        <div className="space-y-1">تا تاریخ<JalaliDateInput value={form.toDate} onChange={toDate=>change({toDate})}/></div>
        <label className="w-28">درصد افزایش<input className="input mt-1" required dir="ltr" inputMode="decimal" placeholder="مثلاً ۱۰" value={form.percent} onChange={e=>change({percent:digits(e.target.value)})}/></label>
        <button className="btn-primary">{form.id?"ذخیره تغییرات":"ثبت افزایش"}</button>
        {form.id && <button type="button" className="btn-ghost" onClick={()=>{setForm(empty);setError("")}}>انصراف</button>}
      </fieldset>
    </form>
    {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    {message && <p role="status" className="mt-3 text-teal">{message}</p>}
    {data.legacy.filter(c=>!form.sender||c.name===form.sender).map(c=>
      <div key={c.id} className="mt-2 flex flex-wrap gap-3 rounded-xl bg-amber-50 p-3 text-xs">
        {c.name} · افزایش ثابت قبلی {c.freightRise}٪ تا ثبت اولین بازه برقرار است.
        <button className="text-danger" disabled={busy} onClick={()=>remove("/accounting/legacy-freight/"+c.id,c.name)}>حذف افزایش ثابت</button>
      </div>)}
    {periods.length>0 && <div className="mt-3 max-h-52 divide-y divide-line overflow-auto rounded-xl border border-line bg-slate-50">
      {periods.map(r=><div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-xs">
        <strong className="min-w-32">{r.sender}</strong>
        <span>از {formatIsoDate(r.fromDate)} تا {formatIsoDate(r.toDate)}</span>
        <b>{r.percent.toLocaleString("fa-IR")}٪</b>
        <span className="me-auto">{r.fromDate>data.today?"آینده":r.toDate<data.today?"پایان‌یافته":"فعال"}</span>
        <button disabled={busy} className="font-bold text-teal" onClick={()=>change({...r,percent:String(r.percent)})}>ویرایش</button>
        <button disabled={busy} className="text-danger" onClick={()=>remove(url+"/"+r.id,r.sender)}>حذف</button>
      </div>)}
    </div>}
  </section>;
}
