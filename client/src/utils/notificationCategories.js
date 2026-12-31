// The application stores the destination link, not a category. Classify by the
// actual link (and known legacy warehouse correction titles), never by guessing
// the recipient's department. Unknown destinations keep their own "other" group.
export const notificationCategories = [
  {key:"tickets",label:"تیکت‌ها",description:"پیام‌ها و پیگیری تیکت‌های پشتیبانی"},
  {key:"delivery",label:"CRM / ERM و رسیدن به مقصد",description:"پیگیری گیرنده‌ها و موعد تحویل"},
  {key:"warehouse",label:"رسیدهای خروج از انبار",description:"مهلت ارسال و اصلاح کالاهای انبار"},
  {key:"tasks",label:"تسک‌ها",description:"تسک‌های جدید، بازخورد و تأیید کار"},
  {key:"other",label:"سایر یادآوری‌ها",description:"اعلان‌های عمومی و سایر بخش‌ها"},
];
const samePath = (path,base) => path===base || path.startsWith(base+"/");
export function notificationCategory(note) {
  let path="",team="";
  try {
    const link=note?.link;
    if (typeof link==="string" && /^\/(?!\/)/.test(link)) {
      const url=new URL(link,"https://barno.invalid");
      path=url.pathname.replace(/\/+$/,"");
      team=url.searchParams.get("team")?.toUpperCase() || "";
    }
  } catch {}
  const title=String(note?.title || "").replace(/[يى]/g,"ی").replace(/ك/g,"ک");
  if (samePath(path,"/tickets")) return "tickets";
  if (samePath(path,"/tasks")) return "tasks";
  if (["/warehouse-exit","/warehouse-exits","/warehouse-stock"].some(x=>samePath(path,x))) return "warehouse";
  if (["/crm","/arrival-status"].some(x=>samePath(path,x))) return "delivery";
  if (samePath(path,"/dashboard")) {
    if (team==="WAREHOUSE" || title.startsWith("مهلت ارسال")) return "warehouse";
    if (team==="SUPPORT" || team==="REGISTRATION" || title.startsWith("موعود تحویل")) return "delivery";
  }
  if (samePath(path,"/invoices") && title.startsWith("اصلاح کالای گیرنده")) return "warehouse";
  if (!path && title.startsWith("یادآوری تیکت")) return "tickets";
  if (!path && title.startsWith("یادآوری تسک")) return "tasks";
  return "other";
}
export function groupNotifications(items) {
  const result=Object.fromEntries(notificationCategories.map(({key})=>[key,[]]));
  for(const item of items) result[notificationCategory(item)].push(item);
  return result;
}
