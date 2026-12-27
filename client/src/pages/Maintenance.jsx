import {useEffect,useState} from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
const url="/admin/base-tables/maintenance";
export default function Maintenance(){
  const [groups,setGroups]=useState([]),[keys,setKeys]=useState([]),[plan,setPlan]=useState(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  useEffect(()=>{api.get(url).then(r=>setGroups(r.data.groups)).catch(()=>setMessage("خواندن فهرست ممکن نشد"))},[]);
  async function submit(event){
    event.preventDefault();
    if(busy||!keys.length)return;
    const data=new FormData(event.currentTarget);
    setBusy(true);setMessage("");
    try{
      if(!plan){setPlan((await api.post(url+"/preview",{keys})).data);return}
      if(!window.confirm("تمام رکوردهای بخش‌های انتخاب‌شده حذف می‌شوند. ادامه می‌دهید؟"))return;
      const r=await api.post(url+"/apply",{...Object.fromEntries(data),token:plan.token},{timeout:200000});
      setMessage("پاک‌سازی انجام شد. نسخه پشتیبان در پوشه .barno-backups حساب هاست ذخیره شد. "+r.data.backup);
      setKeys([]);setPlan(null);
    }catch(e){setPlan(null);setMessage(e.response?.data?.error||"نتیجه مشخص نیست. پیش از تلاش دوباره، داده‌ها را بررسی کنید.")}
    finally{setBusy(false)}
  }
  return <Layout><form onSubmit={submit} className="mx-auto max-w-5xl space-y-4">
    <h1 className="font-black text-xl">پاک‌سازی انتخابی اطلاعات</h1>
    <p className="text-sm">حساب‌های کاربری، فایل‌های پیوست و تنظیمات ورود حفظ می‌شوند. با حذف شخص یا باربری، اتصال آن به انبارها هم حذف می‌شود. از پایگاه داده و پیوست‌ها نسخه کامل بگیرید.</p>
    <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {groups.map(g=><label key={g.id} className="flex items-center gap-2 rounded-xl border border-line p-3 bg-white text-sm"><input type="checkbox" checked={keys.includes(g.id)} onChange={e=>{
        setPlan(null);setMessage("");setKeys(e.target.checked?[...keys,g.id]:keys.filter(k=>k!==g.id))
      }}/>{g.label}</label>)}
    </fieldset>
    {keys.includes("invoices")&&<p className="text-danger">عامل به‌روز فاکس‌پرو داده‌های موجود در منبع را دوباره می‌خواند. فاکتورهای دستی و تغییرات محلی از آن منبع قابل بازیابی نیستند.</p>}
    {message&&<p className="card p-3 break-words" role="status">{message}</p>}
    {plan&&<div className="card p-4 space-y-3">
      <h2 className="font-bold">پیش‌نمایش حذف · {Object.values(plan.counts).reduce((a,b)=>a+b,0).toLocaleString("fa-IR")} رکورد</h2>
      {Object.entries(plan.counts).map(([m,n])=><div key={m} className="flex justify-between border-b border-line text-sm"><span>{plan.labels[m]} · {m}</span><b>{n.toLocaleString("fa-IR")}</b></div>)}
      {plan.blocked.map(s=><p className="text-danger" key={s}>{s}</p>)}
      {!plan.blocked.length&&<>
        <label className="block">رمز حساب مدیر<input required type="password" className="input" autoComplete="current-password" name="password"/></label>
        <label className="block">برای تأیید بنویسید «حذف موارد انتخابی»<input required pattern="حذف موارد انتخابی" className="input" name="confirm"/></label>
      </>}
      <button type="button" className="btn-ghost" disabled={busy} onClick={()=>setPlan(null)}>لغو</button>
    </div>}
    <button className={plan?"btn-primary !bg-red-700":"btn-primary"} disabled={!keys.length||busy||plan?.blocked?.length}>{busy?"در حال بررسی…":plan?"پشتیبان‌گیری و حذف موارد انتخابی":"پیش‌نمایش بدون حذف"}</button>
  </form></Layout>
}
