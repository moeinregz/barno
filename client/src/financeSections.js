export const funds = [
  ["/finance/carriers", "باربری‌ها"],
  ["/finance/unloadings", "تخلیه بارها"],
  ["/finance/receivers", "گیرندگان"],
  ["/finance/ambassadors", "سفیرها"],
  ["/finance/cities", "شهرها"],
];

export const accounting = [
  ["/finance-entry", "دریافت و پرداخت"],
  ["/finance-report", "دفتر حساب"],
  ["/finance-invoice", "هزینه فاکتور"],
  ["/postpaid", "وصول پس‌کرایه"],
  ["/profit", "سود شرکت‌ها"],
  ["/rewards", "کارکرد کارکنان"],
  ["/petty-cash", "تنخواه"],
  ["/payment-requests", "تأیید پرداخت‌ها"],
];

export function financeSection(path) {
  const url = path.replace(/\/+$/, "");
  return [funds, accounting].find(tabs => tabs.some(([to]) => to === url));
}
