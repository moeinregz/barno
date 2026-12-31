import { funds, accounting } from "./financeSections.js";
import {
  LayoutDashboard, PlusCircle, Building2, Users, Truck, MapPinned,
  Ticket, Receipt, Clock, ClipboardList, Wallet, Boxes, Warehouse,
  ShieldCheck, Sparkles, Handshake, MessageSquare, Send, Database,
  BookOpen, Phone, FileBarChart, PackageOpen, PackageCheck,
} from "lucide-react";

// One role-aware menu definition shared by desktop and mobile navigation.
export function panelNavGroups(role, { pendingCount = 0, paymentRequestCount = 0 } = {}) {
  const isAdmin = role === "ADMIN";
  const isCompany = role === "COMPANY";
  const isStaff = isAdmin || role === "EMPLOYEE";
  const ticketLabel = isCompany ? "تیکت و بارگذاری فایل" : "تیکت‌های پشتیبانی";
  return [
    {
      key: "shipments", label: "محموله‌ها و فاکتورها", icon: Boxes,
      items: [
        { to: "/dashboard", icon: LayoutDashboard, label: isCompany ? "محموله‌ها" : "داشبورد" },
        { to: "/shipments", icon: Truck, label: "محموله‌ها", show: isStaff },
        { to: "/invoices/new", icon: PlusCircle, label: isCompany ? "ثبت درخواست بار جدید" : "ثبت فاکتور جدید", show: isStaff || isCompany },
        { to: "/my-requests", icon: ClipboardList, label: "درخواست‌های من", show: isCompany },
        { to: "/warehouse-stock", icon: PackageOpen, label: "انبار", show: isStaff },
        { to: "/arrival-status", icon: PackageCheck, label: "وضعیت رسیدن به مقصد", show: isStaff },
        { to: "/warehouse-exit", icon: Receipt, label: "رسید خروج از انبار", show: isStaff || role === "WAREHOUSE" },
        { to: "/crm", icon: Phone, label: "CRM / ERM (پیگیری گیرنده‌ها)", show: isStaff },
      ],
    },
    {
      key: "finance", label: "مالی", icon: Wallet,
      items: [
        { to: funds[0][0], icon: Wallet, label: "صندوق مالی", show: isAdmin },
        { to: "/fund", icon: Building2, label: "صندوق مالی مشتریان", show: isAdmin || isCompany },
        { to: accounting[0][0], icon: BookOpen, label: "امور مالی", badge: paymentRequestCount, show: isAdmin },
      ],
    },
    {
      key: "reports", label: "گزارشات", icon: FileBarChart,
      items: [
        { to: "/reports/affairs", icon: ClipboardList, label: "گزارش امور مشتریان", show: isAdmin },
        { to: "/reports/statement", icon: Receipt, label: "صورت‌حساب مشتریان", show: isAdmin },
        { to: "/reports/special", icon: Sparkles, label: "گزارش ویژه", show: isAdmin },
        { to: "/call-reports", icon: Phone, label: "گزارشات تماس", show: isAdmin },
        { to: "/invoices/pending", icon: Clock, label: "درخواست‌های در انتظار تایید", badge: pendingCount, show: isStaff },
      ],
    },
    {
      key: "support", label: "ارتباطات و پشتیبانی", icon: MessageSquare,
      items: [
        { to: "/tasks", icon: ClipboardList, label: "تسک‌ها", show: isStaff || role === "WAREHOUSE" },
        { to: "/tickets", icon: Ticket, label: ticketLabel },
        { to: "/sms-panel", icon: MessageSquare, label: "پنل SMS", show: isAdmin },
        { to: "/route-finder", icon: MapPinned, label: "مسیریاب", show: isStaff },
      ],
    },
    {
      key: "settings", label: "اطلاعات و تنظیمات", icon: Database,
      items: [
        { to: "/settings/maintenance", icon: ShieldCheck, label: "پاک‌سازی انتخابی", show: isAdmin },
        { to: "/base-data", icon: Database, label: "اطلاعات پایه", show: isAdmin },
        { to: "/partners", icon: Building2, label: "شرکت‌های طرف قرارداد", show: isAdmin },
        { to: "/pickup-contracts", icon: Truck, label: "قرارداد رانندگان ورودی", show: isAdmin },
        { to: "/leads", icon: Handshake, label: "درخواست‌های همکاری", show: isAdmin },
        { to: "/base-data/unloadingWarehouses", icon: Warehouse, label: "انبارهای تخلیه بار", show: isAdmin },
        { to: "/employees", icon: Users, label: "کاربران و کارمندان", show: isAdmin },
        { to: "/pakshoma-test", icon: Send, label: "وب‌سرویس پاکشوما", show: isAdmin },
      ],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((it) => it.show === undefined || it.show) }))
    .filter((g) => g.items.length > 0);

}
