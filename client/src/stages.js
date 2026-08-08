// Keep this in sync with server/src/utils/stages.js if you rename stages.
export const STAGES = [
  { stage: 1, label: "ثبت بار" },
  { stage: 2, label: "بارگیری از فرستنده" },
  { stage: 3, label: "در حال حمل" },
  { stage: 4, label: "رسیده به مقصد" },
  { stage: 5, label: "تحویل به گیرنده" },
];

export function stageLabel(stage) {
  return STAGES.find((s) => s.stage === stage)?.label || "نامشخص";
}

export function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(new Date(value));
}

export function formatMoney(amount, currency) {
  const n = new Intl.NumberFormat("fa-IR").format(amount || 0);
  return `${n} ${currency || "تومان"}`;
}
