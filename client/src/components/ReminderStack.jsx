import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, X } from "lucide-react";
import { useSocketEvent } from "../hooks/useLiveRefresh";
import { addReminder, dismissReminder, readReminderStack, reminderStorageKey, saveReminderStack } from "../utils/reminderStack";
export default function ReminderStack({userId, onAlert}) {
  const navigate = useNavigate();
  const [stack,setStack] = useState(()=>readReminderStack(window.localStorage,userId));
  const current = useRef(stack);
  function change(next) {
    if (next === current.current) return false;
    current.current = next;
    saveReminderStack(window.localStorage,userId,next);
    setStack(next);
    return true;
  }
  useSocketEvent("notification:new", notification=>{
    const fallbackId = notification?.id == null ? "legacy:" + (globalThis.crypto?.randomUUID?.() || Date.now() + ":" + Math.random()) : undefined;
    if (change(addReminder(current.current,notification,fallbackId))) onAlert?.();
  });
  useEffect(()=>{
    const onStorage = event=>{
      if (event.key !== reminderStorageKey(userId)) return;
      const next=readReminderStack(window.localStorage,userId);
      current.current=next;
      setStack(next);
    };
    window.addEventListener("storage",onStorage);
    return ()=>window.removeEventListener("storage",onStorage);
  },[userId]);

  if (!stack.items.length) return null;
  return <aside aria-label="یادآوری‌های جدید" aria-live="polite" className="fixed bottom-4 end-4 z-[70] flex max-h-[65vh] w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto overscroll-contain rounded-2xl p-1 print:hidden">
    {stack.items.map(notification=><article key={notification.id} data-reminder-id={notification.id} className="relative flex shrink-0 items-start gap-3 rounded-xl border border-accent bg-white p-3 shadow-card">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-teal"><Bell size={18}/></span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-extrabold text-navy">{notification.title}</p>
        {notification.body && <p className="mt-1 break-words text-xs leading-6 text-ink-soft">{notification.body}</p>}
        {typeof notification.link==="string" && /^\/(?!\/)/.test(notification.link) && <button type="button" className="mt-1 text-xs font-bold text-teal underline underline-offset-2" onClick={()=>navigate(notification.link)}>باز کردن جزئیات</button>}
      </div>
      <button type="button" aria-label="بستن یادآوری" title="بستن یادآوری" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-danger-soft hover:text-danger" onClick={()=>change(dismissReminder(current.current,notification.id))}><X size={16}/></button>
    </article>)}
  </aside>;
}
