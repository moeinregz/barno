import SearchChoice from "./SearchChoice";
const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa"));
export function Ambassadors({value,change,readOnly}){
  let rows=[];
  try{rows=JSON.parse(value||"[]")}catch{return <span>فهرست سفیران نامعتبر است</span>}
  function save(list){change(JSON.stringify(list))}
  return <div className="space-y-2">{rows.map((r,i)=>{
    const update=(key,v)=>save(rows.map((item,k)=>k===i?{...item,[key]:v}:item));
    return readOnly?<p key={i}>{r.name} · {r.notes}</p>:<div key={i} className="flex gap-2">
      <input className="input" placeholder="نام سفیر" required value={r.name} onChange={e=>update("name",e.target.value)}/>
      <input className="input" placeholder="توضیحات" value={r.notes} onChange={e=>update("notes",e.target.value)}/>
      <button type="button" className="text-danger" onClick={()=>save(rows.filter((_,k)=>i!==k))}>حذف</button>
    </div>
  })}{!readOnly&&<button type="button" className="btn-ghost" onClick={()=>save([...rows,{name:"",notes:""}])}>+ افزودن سفیر</button>}</div>
}
export default function CatalogInput({table,field,form,row,options,setForm,children}){
  const k=field.key,t=table.key,v=form[k]??"";
  const set=(val,patch={})=>setForm(f=>({...f,[k]:val,...patch}));
  const read=value=><input className="input bg-bg" readOnly value={value??""}/>;
  const select=(values,change=set,disabled=false)=><select required={field.required} disabled={disabled} className="input" value={v} onChange={e=>change(e.target.value)}>
    <option value="">انتخاب کنید</option>{unique([v,...values]).map(a=><option key={a}>{a}</option>)}</select>;
  const {regions=[],codes={},goods=[]}=options;
  if(k==="code"&&["cities","customers","goods","carriers"].includes(t))return read(row?.code||codes[table.model]||"خودکار هنگام ثبت");
  if(k==="ambassadorsJson")return <Ambassadors value={v} change={set}/>;
  if(["cities","unloadingWarehouses"].includes(t)){
    const cityKey=t==="cities"?"name":"city",locked=!!row&&t==="unloadingWarehouses";
    if(k==="province")return select(regions.map(p=>p.name),a=>set(a,{[cityKey]:""}),locked);
    if(k===cityKey)return select(regions.find(p=>p.name===form.province)?.cities||[],set,locked||!form.province);
  }
  if(t==="goods"&&k==="categoryCode")return read(form.category?(goods.find(g=>g.category===form.category.trim())?.categoryCode||options.categoryCode):"");
  if(t==="goods"&&k==="category")return <><input list="categories" className="input" value={v} onChange={e=>set(e.target.value)}/><datalist id="categories">{unique(goods.map(g=>g.category)).map(c=><option key={c}>{c}</option>)}</datalist></>;
  const lookup=(values,change=set,free=false)=><SearchChoice label={field.label} value={v} values={values} onChange={change} required={field.required} free={free}/>;
  if(t==="rates"&&k==="sender")return lookup(options.senders||[],set,true);
  if(t==="rates"&&k==="destCity")return lookup(["همه شهرها",...(options.cities||[])]);
  if(t==="rates"&&k==="fromDate")return <>{children}<small>ماه ویرایش {new Intl.DateTimeFormat("fa-IR",{month:"long",year:"numeric",timeZone:"Asia/Tehran"}).format(new Date())}</small></>;
  if(t==="rates"&&k==="goodsName")return lookup(goods.map(g=>g.name),name=>set(name,{goodsCategory:goods.find(g=>g.name===name)?.category||""}));
  if(t==="rates"&&k==="goodsCategory")return lookup(goods.map(g=>g.category?.trim()));
  if(t==="carrierContracts"&&k==="goodsName")return select(goods.map(g=>g.category));
  if(t==="carrierContracts"&&k==="carrier")return select(options.carriers||[]);
  return children;
}
