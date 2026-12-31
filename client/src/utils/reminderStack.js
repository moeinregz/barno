// Store only the display fields for alerts the current user has received.
export const emptyReminderStack = () => ({items:[], dismissed:[]});
export const reminderStorageKey = userId => "barno:reminder-stack:v1:" + String(userId);
export function readReminderStack(storage, userId) {
  try {
    const data = JSON.parse(storage.getItem(reminderStorageKey(userId)) || "null");
    if (Array.isArray(data?.items) && Array.isArray(data?.dismissed)) return data;
  } catch {}
  return emptyReminderStack();
}
export function saveReminderStack(storage, userId, state) {
  try { storage.setItem(reminderStorageKey(userId),JSON.stringify(state)); } catch {}
}
export function addReminder(state, notification, fallbackId) {
  if (notification?.kind !== "PARCEL_REMINDER") return state;
  const identifier = notification.id ?? fallbackId;
  if (identifier == null) return state;
  const id = String(identifier);
  if (state.dismissed.includes(id) || state.items.some(r=>r.id===id)) return state;
  // IDs identify individual events, so two reminders for the same shipment stack independently.
  const {title = "",body = "",link = "",createdAt = null} = notification;
  return {...state,items:[{id,title,body,link,createdAt},...state.items]};
}
export function dismissReminder(state, id) {
  id=String(id);
  if (!state.items.some(r=>r.id===id)) return state;
  return {items:state.items.filter(r=>r.id!==id),dismissed:[id,...state.dismissed].slice(0,500)};
}
