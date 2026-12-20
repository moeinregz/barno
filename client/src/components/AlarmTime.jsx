import JalaliDateInput from "./JalaliDateInput";
import {todayIso} from "../utils/jalali";
export default function AlarmTime({value,change}){
  function set(date,time){
    change({date,time,iso:date && time ? date+"T"+time+":00+03:30" : ""});
  }
  return <div className="space-y-1">
    <JalaliDateInput value={value.date||""} onChange={date=>set(date,date?(value.time||"08:00"):"")}/>
    <input type="time" aria-label="ساعت هشدار تهران" className="input w-full" value={value.time||""} onChange={e=>set(e.target.value?(value.date||todayIso()):"",e.target.value)}/>
    <div className="flex flex-wrap gap-2 text-[11px] text-teal">
      <button type="button" onClick={()=>{const s=new Date(Date.now()+270*60000).toISOString();set(s.slice(0,10),s.slice(11,16))}}>یک ساعت دیگر</button>
      {value.iso && <button type="button" onClick={()=>change({})}>پاک کردن</button>}
    </div>
  </div>
}
