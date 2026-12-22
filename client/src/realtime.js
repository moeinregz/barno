// اتصال بلادرنگ (Socket.IO) به سرور. سرور فقط «سیگنال تغییر» می‌فرستد و
// صفحه‌ها داده‌ی خودشان را دوباره از API می‌گیرند (نگاه کنید به
// hooks/useLiveRefresh.js). اگر وب‌سوکت روی هاست بسته باشد، Socket.IO
// خودکار روی long-polling ادامه می‌دهد.
import { io } from "socket.io-client";

let socket = null;
let currentToken = null;
let connected = false;
const statusListeners = new Set();

function setConnected(v) {
  if (connected === v) return;
  connected = v;
  statusListeners.forEach((fn) => fn(v));
}
const changeListeners = new Set();
const eventListeners = new Map(); // eventName -> Set<fn>

function serverOrigin() {
  const apiBase = (import.meta.env.VITE_LOCAL_NETWORK === "true" ? window.location.origin + "/api" : import.meta.env.VITE_API_URL || "http://localhost:4000/api");
  return apiBase.replace(/\/api\/?$/, "");
}

export function connectSocket() {
  const token = localStorage.getItem("token");
  if (!token) return;
  if (socket && currentToken === token) return;
  disconnectSocket();

  currentToken = token;
  socket = io(serverOrigin(), {
    path: "/socket.io",
    auth: { token },
    // فقط long-polling: روی هاست cPanel (Apache + Passenger) آپگرید به وب‌سوکت
    // رد می‌شود ("WebSocket connection failed") و چون وب‌سوکت اولین ترنسپورت
    // بود، Socket.IO هرگز سراغ polling نمی‌رفت. long-polling همان لحظه‌ای کار
    // می‌کند (سرور درخواست را باز نگه می‌دارد تا رویداد برسد) و از همه‌ی
    // پروکسی‌ها رد می‌شود. اگر هاستی وب‌سوکت را پشتیبانی کرد، این را به
    // ["polling", "websocket"] برگردانید.
    transports: ["polling"],
    upgrade: false,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  socket.on("data:changed", (payload) => {
    changeListeners.forEach((fn) => fn(payload?.topics || ["*"]));
  });

  // بعد از قطع و وصل مجدد ممکن است سیگنال‌هایی از دست رفته باشد -> همه‌چیز را تازه کن.
  let connectedBefore = false;
  socket.on("connect", () => {
    setConnected(true);
    console.info("[realtime] وصل شد -", socket.io.engine.transport.name);
    if (connectedBefore) changeListeners.forEach((fn) => fn(["*"]));
    connectedBefore = true;
  });
  socket.on("disconnect", () => setConnected(false));
  socket.on("connect_error", (err) => {
    setConnected(false);
    console.warn("[realtime] اتصال برقرار نشد:", err.message);
  });

  // رویدادهای خاص (مثلاً ticket:new) که صفحه‌ها با useSocketEvent می‌گیرند.
  ["ticket:new", "notification:new"].forEach((name) => {
    socket.on(name, (payload) => {
      eventListeners.get(name)?.forEach((fn) => fn(payload));
    });
  });
}

export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  currentToken = null;
  setConnected(false);
}

export function onDataChanged(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

export function onSocketEvent(name, fn) {
  if (!eventListeners.has(name)) eventListeners.set(name, new Set());
  eventListeners.get(name).add(fn);
  return () => eventListeners.get(name)?.delete(fn);
}

export function isSocketConnected() {
  return connected;
}

export function onSocketStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}
