import {useCallback,useState,useEffect} from "react";
import {Link} from "react-router-dom";
import api from "../api/axios";
import {useLiveRefresh} from "../hooks/useLiveRefresh";
export default function TaskAlert({userId}){
  const [tasks,set]=useState([]);
  const [now,tick]=useState(Date.now);
  const load=useCallback(async()=>{
    try{const {data}=await api.get("/tasks/unanswered");set(data.tasks||[])}catch{}
    tick(Date.now());
  },[]);
  useLiveRefresh(["tasks"],load);
  useEffect(()=>{load();const t=setInterval(load,30000);return()=>clearInterval(t)},[load]);
  useEffect(()=>{
    const t=setInterval(()=>tick(Date.now()),1000);
    return()=>clearInterval(t);
  },[]);
  const key=t=>"task-later:"+userId+":"+t.id;
  const visible=tasks.filter(t=>Number(localStorage.getItem(key(t)))<=now);
  if(!visible.length)return null;
  return <aside role="status" className="fixed bottom-3 start-3 z-[65] max-w-[90vw] rounded-2xl border border-amber-300 bg-white p-4 shadow-xl print:hidden">
    <Link to={"/tasks?id="+visible[0].id} className="block max-w-xs truncate font-bold text-navy">🔔 {visible.length} تسک بی‌پاسخ · {visible[0].title}</Link>
    <div className="mt-2 flex justify-between gap-4 text-xs"><Link className="text-teal" to="/tasks?inbox=1">تسک‌های دریافتی</Link>
    <button onClick={()=>{visible.forEach(t=>localStorage.setItem(key(t),String(Date.now()+300000)));tick(Date.now())}}>۵ دقیقه دیگر</button></div>
  </aside>
}
