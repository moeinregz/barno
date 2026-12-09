const PRIORITIES = {
  LOW: "کم",
  MEDIUM: "متوسط",
  HIGH: "بالا",
};

const STATUSES = {
  OPEN: "باز",
  IN_PROGRESS: "در حال بررسی",
  ANSWERED: "پاسخ داده‌شده",
  PENDING_CLOSE: "در انتظار تایید بسته‌شدن",
  CLOSED: "بسته‌شده",
};

function priorityLabel(v) {
  return PRIORITIES[v] || v;
}
function statusLabel(v) {
  return STATUSES[v] || v;
}
function isValidPriority(v) {
  return Object.keys(PRIORITIES).includes(v);
}
function isValidStatus(v) {
  return Object.keys(STATUSES).includes(v);
}

module.exports = { PRIORITIES, STATUSES, priorityLabel, statusLabel, isValidPriority, isValidStatus };
