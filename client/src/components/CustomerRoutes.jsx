import {useEffect,useState} from "react";
import api from "../api/axios";

const clean=s=>s.replace(/[كي]/g,c=>c==="ك"?"ک":"ی").replace(/[\s‌]/g,"");
const title=h=>[h.city,h.province,h.unloadName,h.defaultCarrier?.name||h.originCarrier,"#"+h.id].filter(Boolean).join(" · ");

export default function CustomerRoutes({value,onChange,readOnly}){
  const [hubs,setHubs]=useState([]),[error,setError]=useState("");
  const [search,setSearch]=useState(""),[onlyExcluded,setOnlyExcluded]=useState(false);
  useEffect(()=>{
    api.get("/warehouses").then(r=>setHubs(r.data.warehouses.filter(h=>h.active!==false)))
      .catch(()=>setError("دریافت انبارها ناموفق بود."));
  },[]);
  let config;
  try {config=JSON.parse(value||"[]")}catch{return <p>خطا در خواندن مسیرها</p>}
  const {routes,excluded}=Array.isArray(config)?{routes:config,excluded:[]}:config;
  const blocked=new Set(excluded);
  const visible=hubs.filter(h=>(!onlyExcluded||blocked.has(h.id)) && clean(title(h)).includes(clean(search)));
  function save(next,ids=excluded){
    onChange(JSON.stringify({routes:next,excluded:ids}));
  }
  function toggle(id){
    if(blocked.has(id))return save(routes,excluded.filter(k=>k!==id));
    const remaining=routes.filter(r=>r.id!==id);
    if(remaining.length!==routes.length && !confirm("این انبار مسیر پیش‌فرض هم دارد. مسیرهای مربوط به آن برای این شرکت حذف شوند؟"))return;
    save(remaining,[...excluded,id]);
  }
  function patch(i,data){save(routes.map((r,j)=>i===j?{...r,...data}:r))}
  return <div className="space-y-2 text-xs">
    <p className="leading-6 text-ink-soft">تیک هر انبار را بردارید تا مسیریاب برای این مشتری از آن استفاده نکند. با تیک دوباره، انبار به فهرست برمی‌گردد.</p>
    <div className="flex flex-wrap items-center gap-2">
      <input aria-label="جستجوی تخلیه بار" placeholder="شهر، استان یا نام تخلیه بار" className="input min-w-32 flex-1" value={search} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}} onChange={e=>setSearch(e.target.value)}/>
      <button type="button" aria-pressed={onlyExcluded} className={onlyExcluded?"btn-primary":"btn-ghost"} onClick={()=>setOnlyExcluded(!onlyExcluded)}>
        {onlyExcluded?"همه انبارها":"فقط غیرفعال‌ها"} ({hubs.filter(h=>blocked.has(h.id)).length})
      </button>
    </div>
    {error?<p className="text-danger">{error}</p>:<div className="grid max-h-52 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
      {visible.map(h=><label key={h.id} className={`flex items-center gap-2 rounded-lg p-2 ${blocked.has(h.id)?"bg-red-50 text-danger":"bg-slate-50 text-navy"}`}>
        <input type="checkbox" className="accent-teal" disabled={readOnly} checked={!blocked.has(h.id)} onChange={()=>toggle(h.id)}/>
        {title(h)}
      </label>)}
      {!visible.length && <span>انباری برای نمایش نیست.</span>}
    </div>}
    <details open={!!routes.length}>
      <summary className="cursor-pointer py-2 font-bold text-teal">مسیر ثابت برای یک شهر (اختیاری)</summary>
      {routes.map((r,i)=><div key={i} className="mb-2 grid items-end gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
        <label className="min-w-0">شهر گیرنده<input list="base-cities" disabled={readOnly} className="input" value={r.city} onChange={e=>patch(i,{city:e.target.value})}/></label>
        <label className="min-w-0">محل تحویل<select disabled={readOnly} className="input" value={r.method} onChange={e=>patch(i,{method:e.target.value})}><option value="">همه</option><option value="AT_ADDRESS">درب محل</option><option value="AT_TERMINAL">باربری</option></select></label>
        <label className="min-w-0">تخلیه بار پیش‌فرض<select disabled={readOnly} className="input" value={r.id} onChange={e=>patch(i,{id:+e.target.value})}><option value="">انتخاب انبار</option>{hubs.filter(h=>!blocked.has(h.id)).map(h=><option key={h.id} value={h.id}>{title(h)}</option>)}</select></label>
        {!readOnly&&<button type="button" className="p-2 text-danger" onClick={()=>save(routes.filter((_,j)=>j!==i))}>حذف</button>}
      </div>)}
      {!readOnly&&<button className="btn-ghost" type="button" onClick={()=>save([...routes,{city:"",id:"",method:""}])}>+ مسیر ثابت</button>}
    </details>
  </div>;
}
