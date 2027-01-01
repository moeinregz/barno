import { toLatinDigits } from "../utils/digits.js";

const MAX = 100;
const RETENTION = 30 * 24 * 60 * 60 * 1000;
const STATES = new Set(["answered", "missed", "declined", "failed", "canceled", "interrupted", "unanswered"]);
export function callerLookupNumber(peer, direction) {
  let value = toLatinDigits(peer).trim().replace(/[()\s\u200e\u200f-]/g, "");
  // The CRM adds one outbound access digit. Never remove a digit from an
  // incoming caller or alter the number actually dialed.
  if (direction === "outgoing" && /^9(?:0[1-9]\d{9}|0098[1-9]\d{9})$/.test(value)) value = value.slice(1);
  const match = value.match(/^(?:(?:\+98|0098|98|0))?([1-9]\d{9})$/);
  return match ? "0" + match[1] : null;
}
export function safePeer(value) {
  const number = toLatinDigits(value).trim().replace(/[()\s\u200e\u200f-]/g, "");
  return /^\+?\d{1,20}$/.test(number) ? number : "";
}
export function historyKey(userId) {
  return Number.isSafeInteger(userId) && userId > 0 ? "barno:phone-history:v1:user:" + userId : null;
}
export function recentCalls(rows, now = Date.now()) {
  if (!Array.isArray(rows)) return [];
  const ids = new Set();
  return rows.filter(row =>
    row && typeof row.id === "string" && row.id.length <= 100 &&
    ["incoming","outgoing"].includes(row.direction) && STATES.has(row.result) &&
    Number.isFinite(row.startedAt) && row.startedAt >= now - RETENTION && row.startedAt <= now + 60_000
  ).sort((a,b) => b.startedAt - a.startedAt)
    .filter(row => { if (ids.has(row.id)) return false; ids.add(row.id); return true; })
    .slice(0,MAX)
    .map(row => ({
      id:row.id, direction:row.direction, peer:safePeer(row.peer),
      result:row.result, startedAt:row.startedAt,
      duration: Number.isFinite(row.duration) ? Math.max(0,Math.min(86400,Math.floor(row.duration))) : 0,
      name:typeof row.name === "string" ? row.name.trim().slice(0,160) : "",
      silentTest:row.silentTest === true,
    }));
}
export function readHistory(storage,key,now=Date.now()) {
  if (!key) return [];
  try {
    const rows = recentCalls(JSON.parse(storage.getItem(key) || "[]"), now);
    try { storage.setItem(key, JSON.stringify(rows)); } catch {} // prune expired content
    return rows;
  } catch { return []; }
}
export function writeHistory(storage,key,rows,now=Date.now()) {
  const cleaned=recentCalls(rows,now);
  if (key) try { storage.setItem(key, JSON.stringify(cleaned)); } catch {}
  return cleaned;
}
