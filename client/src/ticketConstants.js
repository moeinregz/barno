export const TICKET_TITLES = [
  "خسارت",
  "ارسال اشتباهی",
  "تاخیر",
  "پرداخت اضافی",
  "امور مالی",
  "امور ثبت",
  "متفرقه",
];

export const TICKET_PRIORITIES = [
  { value: "LOW", label: "کم" },
  { value: "MEDIUM", label: "متوسط" },
  { value: "HIGH", label: "بالا" },
];

export const TICKET_STATUSES = [
  { value: "OPEN", label: "باز" },
  { value: "IN_PROGRESS", label: "در حال بررسی" },
  { value: "ANSWERED", label: "پاسخ داده‌شده" },
  { value: "PENDING_CLOSE", label: "در انتظار تایید بسته‌شدن" },
  { value: "CLOSED", label: "بسته‌شده" },
];

export function ticketPriorityLabel(v) {
  return TICKET_PRIORITIES.find((p) => p.value === v)?.label || v;
}
export function ticketStatusLabel(v) {
  return TICKET_STATUSES.find((s) => s.value === v)?.label || v;
}

export function priorityBadgeClass(v) {
  if (v === "HIGH") return "bg-danger/10 text-danger";
  if (v === "MEDIUM") return "bg-accent-soft text-navy";
  return "bg-line text-ink-soft";
}

export function statusBadgeClass(v) {
  if (v === "OPEN") return "bg-teal-soft text-teal";
  if (v === "IN_PROGRESS") return "bg-accent-soft text-navy";
  if (v === "ANSWERED") return "bg-success/10 text-success";
  if (v === "PENDING_CLOSE") return "bg-gold-soft text-navy border border-gold";
  return "bg-line text-ink-soft"; // CLOSED
}
