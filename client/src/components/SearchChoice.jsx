import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";

const normalize = text => text.toLowerCase().replace(/[يى]/g,"ی").replace(/ك/g,"ک")
  .replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)&15)).replace(/[\s‌]+/g,"");

export default function SearchChoice({ label, value="", values, onChange, required, disabled, free=false }) {
  const id=useId(), input=useRef(null), list=useRef(null);
  const [typing,setTyping]=useState(false);
  const [query,search]=useState(null), [index,highlight]=useState(0), [position,place]=useState({});
  const open=query!==null;
  const choices=useMemo(()=>[...new Set([value,...values].filter(Boolean))]
    .sort((a,b)=>a.localeCompare(b,"fa")).map(name=>({name,key:normalize(name)})),[value,values]);
  const filtered=useMemo(()=>{
    const key=normalize(query||"");
    return key?choices.filter(c=>c.key.includes(key)).sort((a,b)=>
      Number(b.key===key)-Number(a.key===key)||Number(b.key.startsWith(key))-Number(a.key.startsWith(key))):choices;
  },[choices,query]);
  const active=filtered[index];
  useLayoutEffect(()=>{
    if(!open)return;
    const move=()=>{
      const r=input.current.getBoundingClientRect();
      const above=innerHeight-r.bottom<235 && r.top>innerHeight-r.bottom;
      place({left:r.left,width:r.width,maxHeight:Math.max(44,Math.min(224,(above?r.top:innerHeight-r.bottom)-10)),
        ...(above?{bottom:innerHeight-r.top+4}:{top:r.bottom+4})});
    };
    move();
    window.addEventListener("scroll",move,true);
    window.addEventListener("resize",move);
    return ()=>{window.removeEventListener("scroll",move,true);window.removeEventListener("resize",move)};
  },[open]);
  useLayoutEffect(()=>{
    if(open&&list.current){
      if(index===0)list.current.scrollTop=0;
      else list.current.children[index]?.scrollIntoView({block:"nearest"});
    }
  },[open,index,query]);
  function show(){
    setTyping(false);search("");highlight(0);input.current.select();
  }
  function choose(name){
    if(name!==value)onChange(name);
    search(null);
  }
  function keydown(e){
    if(e.nativeEvent.isComposing)return;
    if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();search(null)}
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      if(!open)show();
      else highlight(i=>Math.max(0,Math.min(filtered.length-1,i+(e.key==="ArrowDown"?1:-1))));
    }
    if(e.key==="Enter"&&open){
      e.preventDefault();
      if(typing&&!query)choose("");
      else if(active)choose(active.name);
      else if(free)choose(query.trim());
    }
  }
  return <div className="relative">
    <input ref={input} role="combobox" aria-label={label} aria-controls={open?id:undefined} aria-expanded={open}
      aria-autocomplete="list" aria-activedescendant={open&&active?id+"-"+index:undefined}
      className="input w-full !pl-9" placeholder="جست‌وجو یا انتخاب…" autoComplete="off"
      required={required} disabled={disabled} value={open&&typing?query:value}
      onFocus={show} onClick={()=>{if(!open)show()}} onKeyDown={keydown}
      onChange={e=>{
        const text=e.target.value;
        setTyping(true);search(text);highlight(0);
      }}
      onBlur={()=>{
        if(!open)return;
        if(typing&&!query){choose("");return}
        const exact=filtered.find(c=>c.key===normalize(query));
        choose(exact?.name||(free&&query.trim()?query.trim():value));
      }}/>
    <ChevronDown size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"/>
    {open&&createPortal(<div dir="rtl" id={id} role="listbox" aria-label={label} ref={list} style={position}
      className="fixed z-[9999] overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-1 text-sm text-navy shadow-xl"
      onMouseDown={e=>e.preventDefault()}>
      {filtered.map(({name},i)=><div role="option" aria-selected={value===name} key={name} id={id+"-"+i}
        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 hover:bg-blue-100 ${index===i?"bg-blue-50 font-bold":""}`}
        onClick={()=>choose(name)}>{name}{value===name&&<Check size={15}/>}</div>)}
      {!filtered.length&&<div className="p-3 text-ink-soft">{free?"برای ثبت متن، اینتر بزنید":"موردی پیدا نشد"}</div>}
    </div>,document.body)}
  </div>;
}
