import { Link } from "react-router-dom";
import { Tag, Receipt, Truck, FileMinus, FileText } from "lucide-react";

// پنج دکمه‌ی چاپ برای هر فاکتور (ستون «چاپ‌ها» در جدول فاکتورهای داشبورد). با رفتن موس، عنوان بالای دکمه نشان داده می‌شود.
function Btn({ to, title, icon: Icon }) {
  return (
    <Link to={to} onClick={(e) => e.stopPropagation()} aria-label={title}
      className="group relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-white text-navy hover:bg-accent-soft">
      <Icon size={15} />
      <span className="pointer-events-none absolute bottom-full right-1/2 z-30 mb-1.5 hidden translate-x-1/2 whitespace-nowrap rounded-md bg-navy px-2 py-1 text-[11px] font-bold text-white shadow-lg group-hover:block">{title}</span>
    </Link>
  );
}

export default function InvoicePrintButtons({ invoice, role }) {
  const staff = role === "ADMIN" || role === "EMPLOYEE";
  const id = invoice.id;
  return (
    <div className="flex items-center gap-1">
      <Btn to={`/invoices/${id}/print-labels`} title="چاپ برچسب‌ها" icon={Tag} />
      {staff && <Btn to={`/invoices/${id}/receipts`} title="رسید گیرندگان" icon={Receipt} />}
      {staff && <Btn to={`/invoices/${id}/print-sender-pickup`} title="رسید تحویل بار به فرستنده" icon={Truck} />}
      {staff && <Btn to={`/invoices/${id}/print-receipts-no-price`} title="رسید گیرنده بدون قیمت" icon={FileMinus} />}
      {staff && <Btn to={`/invoices/${id}/print`} title="فاکتور فرستندگان" icon={FileText} />}
    </div>
  );
}
