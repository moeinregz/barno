import { useEffect, useRef } from "react";
import { useState } from "react";
import { onDataChanged, onSocketEvent, onSocketStatus, isSocketConnected } from "../realtime";

// وقتی سرور خبر تغییرِ یکی از موضوع‌های داده‌شده را بدهد، callback را (با
// کمی تأخیر برای جمع‌کردن سیگنال‌های پشت‌سرهم) صدا می‌زند. callback همیشه
// آخرین نسخه‌ی خودش را می‌بیند، پس نیازی به useCallback نیست.
//
//   useLiveRefresh(["tickets"], () => load({ silent: true }));
export function useLiveRefresh(topics, callback, delay = 350) {
  const cbRef = useRef(callback);
  cbRef.current = callback;
  const key = topics.join("|");

  useEffect(() => {
    let timer = null;
    const mine = new Set(key.split("|"));
    const off = onDataChanged((changed) => {
      if (!changed.includes("*") && !changed.some((t) => mine.has(t))) return;
      clearTimeout(timer);
      timer = setTimeout(() => cbRef.current?.(), delay);
    });

    // شبکه‌ی اطمینان: اگر هاست وب‌سوکت/long-polling را مسدود کرده باشد (سوکت وصل
    // نباشد)، هر ۱۵ ثانیه و هر بار که تب دوباره دیده می‌شود، صفحه خودش
    // بی‌صدا به‌روز می‌شود - پس حتی بدون سوکت هم نیازی به رفرش دستی نیست.
    const poll = setInterval(() => {
      if (!isSocketConnected() && !document.hidden) cbRef.current?.();
    }, 15000);
    const onVisible = () => {
      if (!document.hidden) cbRef.current?.();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      off();
    };
  }, [key, delay]);
}

// وضعیت اتصال بلادرنگ (برای نقطه‌ی سبز/نارنجی در منو).
export function useSocketStatus() {
  const [ok, setOk] = useState(isSocketConnected());
  useEffect(() => onSocketStatus(setOk), []);
  return ok;
}

// گوش‌دادن به یک رویداد خاص سوکت (مثلاً "ticket:new").
export function useSocketEvent(name, handler) {
  const hRef = useRef(handler);
  hRef.current = handler;
  useEffect(() => onSocketEvent(name, (payload) => hRef.current?.(payload)), [name]);
}
