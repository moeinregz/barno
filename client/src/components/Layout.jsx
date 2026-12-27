import { financeSection, funds, accounting } from "../financeSections";
import TaskAlert from "./TaskAlert";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard, PlusCircle, Building2, Users, LogOut, Truck, MapPinned,
  Ticket, Receipt, Clock, ClipboardList, Menu, X, Wallet, KeyRound, Boxes, FileWarning, Warehouse,
  ShieldCheck, Sparkles, Handshake, Bell, MessageSquare, Send, Database, ChevronDown, HandCoins, BookOpen, Phone, FileBarChart, PackageOpen, PackageCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { useLiveRefresh, useSocketEvent, useSocketStatus } from "../hooks/useLiveRefresh";
import "../styles/home.css";

const ROLE_LABEL = { ADMIN: "مدیر سیستم", EMPLOYEE: "کارمند", WAREHOUSE: "انبار", COMPANY: "شرکت همکار" };
const ROLE_ICON = { ADMIN: ShieldCheck, EMPLOYEE: Users, COMPANY: Building2 };

function initialsOf(name) {
  if (!name) return "؟";
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2);
}

// پخش یک الگوی بوق بلند با Web Audio - برای هشدارهای «تیکت جدید» و
// «درخواست ثبت فاکتور جدید» استفاده می‌شود. gain بالاتر و تعداد بوق بیشتر
// نسبت به قبل، تا در محیط شلوغ هم شنیده شود.
function playLoudAlarm({ beeps = 4, freq = 880, gain = 0.4, duration = 0.24, gap = 230 } = {}) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < beeps; i++) {
      const delay = i * gap;
      setTimeout(() => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = i % 2 === 0 ? freq : freq * 0.75;
        g.gain.setValueAtTime(gain, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + duration);
      }, delay);
    }
  } catch (err) {
    // مرورگرهایی که Web Audio ندارند - بی‌خطر نادیده گرفته می‌شود.
  }
}

function NavTab({ sectionActive, to, icon: Icon, badge, end, children }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `nav-tab ${isActive || sectionActive ? "nav-tab-active" : ""}`}>
      {({ isActive }) => (
        <>
          <span className="nav-tab-grommet" />
          <Icon size={18} className="shrink-0" strokeWidth={2.25} />
          <span className="truncate">{children}</span>
          {!!badge && (
            <span
              className={`mr-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold ${
                isActive || sectionActive ? "bg-navy-darker text-white" : "bg-accent text-navy-darker"
              }`}
            >
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

function NavGroupLabel({ children }) {
  return (
    <div className="mt-5 mb-2 flex items-center gap-2 px-3">
      <span className="route-divider flex-1" />
      <span className="text-[11px] font-bold text-white/45">{children}</span>
    </div>
  );
}

export default function Layout({ children, wide }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [parcelReminder, setParcelReminder] = useState(null);
  const isAdmin = user?.role === "ADMIN";
  const isEmployee = user?.role === "EMPLOYEE";
  const isCompany = user?.role === "COMPANY";
  const isStaff = user?.role === "ADMIN" || user?.role === "EMPLOYEE";
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingFoxproCount, setPendingFoxproCount] = useState(0);
  const [paymentRequestCount, setPaymentRequestCount] = useState(0);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [invoiceRequestAlert, setInvoiceRequestAlert] = useState(null); // { count } وقتی درخواست ثبت فاکتور جدید برسد
  const [ticketAlert, setTicketAlert] = useState(null); // { count } وقتی تیکت پاسخ‌نداده باشد - با کلیک «باشه» بسته می‌شود، خودش بسته نمی‌شود
  const prevPendingCountRef = useRef(null); // null تا وقتی اولین بار دریافت نشده - برای جلوگیری از هشدار کاذب هنگام بارگذاری صفحه

  useEffect(() => {
    if (isAdmin || isEmployee) {
      api.get("/invoices/pending").then(({ data }) => {
        setPendingCount(data.items.length);
        prevPendingCountRef.current = data.items.length;
      }).catch(() => {});
      api.get("/invoices/pending-foxpro").then(({ data }) => setPendingFoxproCount(data.total ?? data.items.length)).catch(() => {});
    }
    if (isAdmin) {
      api.get("/invoices/payment-requests").then(({ data }) => setPaymentRequestCount(data.total ?? data.items.length)).catch(() => {});
    }
  }, [isAdmin, isEmployee]);

  // --- هشدار تیکت پاسخ‌نداده (status=OPEN) ---
  // صدای بلند + نوتیف وسط صفحه که فقط با کلیک «باشه» بسته می‌شود - چون صدای
  // تنها ممکن است در محیط شلوغ/با هدفون گم شود. حالا علاوه بر چک هر ۲ دقیقه،
  // به‌محض ثبت تیکت جدید (یا پاسخ تازه‌ی شرکت) از طریق سوکت هم فوراً اجرا
  // می‌شود.
  function alarmForUnansweredTickets() {
    if (!isAdmin && !isEmployee) return;
    api
      .get("/tickets", { params: { status: "OPEN", pageSize: 1 } })
      .then(({ data }) => {
        const total = data.total ?? 0;
        if (total > 0) {
          playLoudAlarm({ beeps: 4, freq: 880 });
          setTicketAlert({ count: total });
        }
      })
      .catch(() => {});
  }

  // --- شمارنده‌ها و هشدار «درخواست ثبت فاکتور جدید» ---
  // اگر تعداد درخواست‌های در انتظار تایید نسبت به آخرین چک بیشتر شده باشد،
  // آلارم بلند + نوتیف وسط صفحه نشان داده می‌شود.
  function refreshStaffCounts() {
    if (isAdmin || isEmployee) {
      api
        .get("/invoices/pending")
        .then(({ data }) => {
          const count = data.items.length;
          setPendingCount(count);
          const prev = prevPendingCountRef.current;
          if (prev !== null && count > prev) {
            playLoudAlarm({ beeps: 5, freq: 660 });
            setInvoiceRequestAlert({ count: count - prev });
          }
          prevPendingCountRef.current = count;
        })
        .catch(() => {});
      api.get("/invoices/pending-foxpro").then(({ data }) => setPendingFoxproCount(data.total ?? data.items.length)).catch(() => {});
    }
    if (isAdmin) {
      api.get("/invoices/payment-requests").then(({ data }) => setPaymentRequestCount(data.total ?? data.items.length)).catch(() => {});
    }
  }

  // یادآوری‌های داخل پنل (مثلاً یادآوری تیکت)
  function refreshNotifications() {
    if (!user) return;
    api.get("/notifications").then(({ data }) => setUnreadNotifCount(data.unreadCount || 0)).catch(() => {});
  }

  const liveOk = useSocketStatus();

  // بلادرنگ: هر تغییری که در سیستم رخ دهد، شمارنده‌های منو همان لحظه به‌روز می‌شوند.
  useLiveRefresh(["invoices", "parcels", "fund"], refreshStaffCounts);
  useLiveRefresh(["notifications", "tickets"], refreshNotifications);
  useSocketEvent("ticket:new", alarmForUnansweredTickets);
  useSocketEvent("notification:new", (notification) => {
    if (notification.kind === "PARCEL_REMINDER") {setParcelReminder(notification);playLoudAlarm({beeps:2,freq:540});}
  });
  useEffect(() => {
    if (!parcelReminder) return;
    const timeout = setTimeout(() => setParcelReminder(null), 12000);
    return () => clearTimeout(timeout);
  }, [parcelReminder]);

  // پشتیبان (اگر اتصال سوکت به هر دلیل برقرار نبود): چک دوره‌ای قبلی.
  useEffect(() => {
    if (!isAdmin && !isEmployee) return;
    const t1 = setInterval(alarmForUnansweredTickets, 2 * 60 * 1000);
    const t2 = setInterval(refreshStaffCounts, 60 * 1000);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, isEmployee]);

  useEffect(() => {
    if (!user) return;
    refreshNotifications();
    const t = setInterval(refreshNotifications, 60 * 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Close the mobile drawer automatically whenever the route changes.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  // نوتیف وسط صفحه‌ی «درخواست ثبت فاکتور جدید» را بعد از چند ثانیه خودش می‌بندد.
  useEffect(() => {
    if (!invoiceRequestAlert) return;
    const t = setTimeout(() => setInvoiceRequestAlert(null), 12000);
    return () => clearTimeout(t);
  }, [invoiceRequestAlert]);

  function handleLogout() {
    logout();
    navigate("/login");
  }

  // منو در ۴ دسته‌ی کشویی: فقط دسته‌ی فعال باز است؛ شمارنده‌ی هر دسته وقتی بسته است روی عنوانش دیده می‌شود.
  const ticketLabel = isCompany ? "تیکت و بارگذاری فایل" : "تیکت‌های پشتیبانی";
  const navGroups = [
    {
      key: "shipments", label: "محموله‌ها و فاکتورها", icon: Boxes,
      items: [
        { to: "/dashboard", icon: LayoutDashboard, label: isCompany ? "محموله‌ها" : "داشبورد" },
        { to: "/shipments", icon: Truck, label: "محموله‌ها", show: isStaff },
        { to: "/pickup-contracts", icon: Truck, label: "قرارداد رانندگان ورودی", show: isAdmin },
        { to: "/invoices/new", icon: PlusCircle, label: isCompany ? "ثبت درخواست بار جدید" : "ثبت فاکتور جدید", show: isStaff || isCompany },
        { to: "/my-requests", icon: ClipboardList, label: "درخواست‌های من", show: isCompany },
        { to: "/invoices/pending", icon: Clock, label: "درخواست‌های در انتظار تایید", badge: pendingCount, show: isStaff },
        { to: "/invoices/pending-foxpro", icon: ClipboardList, label: "در انتظار ثبت در VFP", badge: pendingFoxproCount, show: isStaff },
        { to: "/warehouse-stock", icon: PackageOpen, label: "انبار", show: isStaff },
        { to: "/arrival-status", icon: PackageCheck, label: "وضعیت رسیدن به مقصد", show: isStaff },
        { to: "/warehouse-exit", icon: Receipt, label: "رسید خروج از انبار", show: isStaff || user?.role === "WAREHOUSE" },
        { to: "/crm", icon: Phone, label: "CRM / ERM (پیگیری گیرنده‌ها)", show: isStaff },
        { to: "/delivery-codes", icon: KeyRound, label: "کد تحویل", show: isStaff },
        { to: "/track", icon: MapPinned, label: "رهگیری عمومی" },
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
      ],
    },
    {
      key: "support", label: "ارتباطات و پشتیبانی", icon: MessageSquare,
      items: [

        { to: "/tasks", icon: ClipboardList, label: "تسک‌ها", show: isStaff || user?.role === "WAREHOUSE" },
        { to: "/notifications", icon: Bell, label: "یادآوری‌ها", badge: unreadNotifCount },
        { to: "/tickets", icon: Ticket, label: ticketLabel },
        { to: "/call-reports", icon: Phone, label: "گزارشات تماس", show: isAdmin },
        { to: "/sms-panel", icon: MessageSquare, label: "پنل SMS", show: isAdmin },
      ],
    },
    {
      key: "settings", label: "اطلاعات و تنظیمات", icon: Database,
      items: [
        { to: "/settings/maintenance", icon: ShieldCheck, label: "پاک‌سازی انتخابی", show: isAdmin },
        { to: "/base-data", icon: Database, label: "اطلاعات پایه", show: isAdmin },
        { to: "/partners", icon: Building2, label: "شرکت‌های طرف قرارداد", show: isAdmin },
        { to: "/leads", icon: Handshake, label: "درخواست‌های همکاری", show: isAdmin },
        { to: "/base-data/unloadingWarehouses", icon: Warehouse, label: "انبارهای تخلیه بار", show: isAdmin },
        { to: "/route-finder", icon: MapPinned, label: "مسیریاب", show: isStaff },
        { to: "/employees", icon: Users, label: "کاربران و کارمندان", show: isAdmin },
        { to: "/pakshoma-test", icon: Send, label: "وب‌سرویس پاکشوما", show: isAdmin },
      ],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((it) => it.show === undefined || it.show) }))
    .filter((g) => g.items.length > 0);

  const financeHome = financeSection(location.pathname)?.[0][0];
  const matches = (to, path) => path === to || path.startsWith(`${to}/`) || to === financeHome;
  const activeGroupKey = (() => {
    let best = null, bestLen = -1;
    for (const g of navGroups) for (const it of g.items) {
      if (matches(it.to, location.pathname) && it.to.length > bestLen) { best = g.key; bestLen = it.to.length; }
    }
    return best;
  })();
  const [openKey, setOpenKey] = useState(activeGroupKey);
  const [hoverKey, setHoverKey] = useState(null);      // منوی بالای صفحه (دسکتاپ): گروهی که موس روی آن است
  const hoverTimer = useRef(null);
  const hoverOpen = (k) => { clearTimeout(hoverTimer.current); setHoverKey(k); };
  const hoverClose = () => { clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setHoverKey(null), 140); };
  useEffect(() => { setHoverKey(null); }, [location.pathname]);
  useEffect(() => { if (activeGroupKey) setOpenKey(activeGroupKey); }, [activeGroupKey]);

  const navLinks = (
    <div className="space-y-1.5">
      {navGroups.map((g) => {
        const open = openKey === g.key;
        const GIcon = g.icon;
        const total = g.items.reduce((n, it) => n + (Number(it.badge) || 0), 0);
        if (g.key === "finance" && isCompany) return <NavTab key={g.key} to="/fund" icon={GIcon} badge={total}>{g.items[0].label}</NavTab>;
        return (
          <div key={g.key} className={`rounded-tag border transition ${open ? "border-white/15 bg-white/[0.05]" : "border-transparent"}`}>
            <button
              type="button"
              onClick={() => setOpenKey(open ? null : g.key)}
              aria-expanded={open}
              className="flex w-full items-center gap-2.5 rounded-tag px-3 py-2.5 text-sm font-extrabold text-white/90 hover:bg-white/[0.06] transition"
            >
              <GIcon size={18} strokeWidth={2.25} className="shrink-0 text-accent" />
              <span className="flex-1 truncate text-right">{g.label}</span>
              {!open && total > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-extrabold text-navy-darker">{total}</span>
              )}
              <ChevronDown size={16} className={`shrink-0 text-white/50 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
              <div className="space-y-0.5 px-1.5 pb-2">
                {g.items.map((it) => (
                  <NavTab key={it.to} sectionActive={financeHome===it.to} to={it.to} icon={it.icon} badge={it.badge}>{it.label}</NavTab>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const RoleIcon = ROLE_ICON[user?.role] || ShieldCheck;

  const brandBlock = (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex h-11 w-11 items-center justify-center rounded-tag bg-gradient-to-br from-accent to-accent-dark/40 text-navy-darker shadow-bold-accent shrink-0">
        <Truck size={21} strokeWidth={2.5} />
      </div>
      <div className="min-w-0">
        <p className="font-black text-white leading-tight tracking-tight truncate flex items-center gap-1.5">
          باربری بارنو
        </p>
        <p className="text-[11px] text-white/45 font-medium flex items-center gap-1">
          <Boxes size={11} className="text-accent" /> پنل مدیریت اختصاصی
        </p>
      </div>
    </div>
  );

  const userBlock = (
    <div className="mt-auto pt-5">
      <div className="route-divider mb-4" />
      <p
        className="flex items-center gap-1.5 text-[11px] text-white/60 mb-2 px-1"
        title={liveOk ? "اتصال لحظه‌ای برقرار است" : "اتصال لحظه‌ای برقرار نیست؛ صفحه‌ها هر ۱۵ ثانیه خودکار به‌روز می‌شوند"}
      >
        <span className={`inline-block h-2 w-2 rounded-full ${liveOk ? "bg-success animate-pulse" : "bg-gold"}`} />
        {liveOk ? "اتصال لحظه‌ای فعال" : "به‌روزرسانی خودکار (هر ۱۵ ثانیه)"}
      </p>
      <div className="flex items-center gap-2.5 rounded-tag border border-white/10 bg-white/[0.05] px-3 py-2.5 mb-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent-dark/50 text-navy-darker text-xs font-black">
          {initialsOf(user?.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white truncate">{user?.name}</p>
          <p className="text-[11px] text-white/45 font-medium flex items-center gap-1">
            <RoleIcon size={11} className="text-accent" /> {ROLE_LABEL[user?.role] || user?.role}
          </p>
        </div>
      </div>
      <button onClick={handleLogout} className="nav-tab w-full">
        <span className="nav-tab-grommet" />
        <LogOut size={18} strokeWidth={2.25} /> خروج از حساب
      </button>
    </div>
  );

  const topBar = (
    <header className="brn-navy-bg sticky top-0 z-40 hidden md:flex h-14 items-center gap-3 border-b border-white/10 px-4 text-white shadow-bold-sm">
      <NavLink to="/dashboard" className="flex shrink-0 items-center gap-2 pe-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-tag bg-gradient-to-br from-accent to-accent-dark/40 text-navy-darker"><Truck size={18} strokeWidth={2.5} /></span>
        <span className="font-black leading-tight tracking-tight">باربری بارنو</span>
      </NavLink>

      <nav className="flex min-w-0 flex-1 items-center gap-1">
        {navGroups.map((g) => {
          const GIcon = g.icon;
          const total = g.items.reduce((n, it) => n + (Number(it.badge) || 0), 0);
          const active = activeGroupKey === g.key;
          if (g.key === "finance" && isCompany) return (
            <NavLink key={g.key} to="/fund" onMouseEnter={()=>setHoverKey(null)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-tag px-3 py-2 text-[13px] font-extrabold ${active?"bg-white/15 text-white":"text-white/80 hover:bg-white/10"}`}>
              <GIcon size={16}/>{isCompany?g.items[0].label:g.label}
              {total>0&&<span className="rounded-full bg-accent px-1.5 text-xs text-navy">{total}</span>}
            </NavLink>
          );
          const open = hoverKey === g.key;
          return (
            <div key={g.key} className="relative" onMouseEnter={() => hoverOpen(g.key)} onMouseLeave={hoverClose}>
              <button
                type="button"
                onClick={() => setHoverKey(open ? null : g.key)}
                aria-expanded={open}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-tag px-3 py-2 text-[13px] font-extrabold transition ${active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10"}`}
              >
                <GIcon size={16} strokeWidth={2.25} className="text-accent" />
                {g.label}
                {total > 0 && <span className="flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-navy-darker">{total}</span>}
                <ChevronDown size={14} className={`text-white/50 transition-transform ${open ? "rotate-180" : ""}`} />
              </button>
              {open && (
                <div className="absolute right-0 top-full z-50 w-64 pt-1">
                  <div className="overflow-hidden rounded-xl border border-white/15 bg-navy-darker p-1.5 shadow-bold-lg">
                    {g.items.map((it) => {
                      const IIcon = it.icon;
                      return (
                        <NavLink key={it.to} to={it.to} className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-bold transition ${isActive || financeHome===it.to ? "bg-accent text-navy-darker" : "text-white/85 hover:bg-white/10"}`}>
                          <IIcon size={15} className="shrink-0" />
                          <span className="flex-1 truncate">{it.label}</span>
                          {!!it.badge && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-extrabold text-navy-darker">{it.badge}</span>}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-2">
        <span title={liveOk ? "اتصال لحظه‌ای برقرار است" : "اتصال لحظه‌ای برقرار نیست؛ صفحه‌ها هر ۱۵ ثانیه خودکار به‌روز می‌شوند"} className={`inline-block h-2 w-2 rounded-full ${liveOk ? "animate-pulse bg-success" : "bg-gold"}`} />
        <NavLink to="/notifications" className="relative rounded-lg p-1.5 text-white/80 hover:bg-white/10" title="یادآوری‌ها">
          <Bell size={18} />
          {unreadNotifCount > 0 && <span className="absolute -top-0.5 -left-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-extrabold text-navy-darker">{unreadNotifCount}</span>}
        </NavLink>
        <div className="flex items-center gap-2 rounded-tag border border-white/10 bg-white/[0.06] py-1 pe-3 ps-1.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent-dark/50 text-[11px] font-black text-navy-darker">{initialsOf(user?.name)}</span>
          <div className="leading-tight">
            <p className="max-w-[110px] truncate text-xs font-bold">{user?.name}</p>
            <p className="text-[10px] text-white/50">{ROLE_LABEL[user?.role] || user?.role}</p>
          </div>
        </div>
        <button onClick={handleLogout} className="rounded-lg p-2 text-white/80 hover:bg-white/10" title="خروج از حساب"><LogOut size={17} /></button>
      </div>
    </header>
  );

  return (
    <div className="brn min-h-screen flex flex-col bg-bg">
      {topBar}
      {/* نوتیف وسط صفحه برای درخواست ثبت فاکتور جدید */}
      {invoiceRequestAlert && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-navy-darker/70 backdrop-blur-md">
          <div className="brn-reveal-scale brn-visible card max-w-sm w-full p-7 text-center border border-gold/40 shadow-bold-lg relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-l from-gold via-accent to-gold" />
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-gold-dark">
              <FileWarning size={26} />
            </div>
            <h2 className="text-lg font-extrabold text-navy-darker mb-1.5">درخواست ثبت فاکتور جدید</h2>
            <p className="text-sm text-ink-soft mb-6 leading-6">
              {invoiceRequestAlert.count > 1
                ? `${invoiceRequestAlert.count} درخواست ثبت فاکتور جدید ثبت شده و در انتظار تایید است.`
                : "یک درخواست ثبت فاکتور جدید ثبت شده و در انتظار تایید است."}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => {
                  setInvoiceRequestAlert(null);
                  navigate("/invoices/pending");
                }}
                className="btn-accent"
              >
                مشاهده درخواست‌ها
              </button>
              <button onClick={() => setInvoiceRequestAlert(null)} className="btn-ghost border border-line">
                بستن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نوتیف وسط صفحه برای تیکت پاسخ‌نداده - عمداً خودش بسته نمی‌شود؛ باید
          دستی «باشه» زده شود تا مطمئن شویم دیده شده است. */}
      {ticketAlert && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-navy-darker/70 backdrop-blur-md">
          <div className="brn-reveal-scale brn-visible card max-w-sm w-full p-7 text-center border border-danger/40 shadow-bold-lg relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-l from-danger via-accent to-danger" />
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-danger/10 text-danger">
              <Ticket size={26} />
            </div>
            <h2 className="text-lg font-extrabold text-navy-darker mb-1.5">تیکت پاسخ‌نداده</h2>
            <p className="text-sm text-ink-soft mb-6 leading-6">
              {ticketAlert.count > 1
                ? `${ticketAlert.count} تیکت پشتیبانی هنوز پاسخ داده نشده است.`
                : "یک تیکت پشتیبانی هنوز پاسخ داده نشده است."}
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => {
                  setTicketAlert(null);
                  navigate("/tickets");
                }}
                className="btn-accent"
              >
                مشاهده تیکت‌ها
              </button>
              <button onClick={() => setTicketAlert(null)} className="btn-ghost border border-line">
                باشه
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile drawer + backdrop */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-navy-darker/65 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
          <aside className="brn-navy-bg relative flex w-80 max-w-[85vw] flex-col text-white/90 px-4 py-6 overflow-y-auto">
            <div className="brn-blob pointer-events-none absolute -top-24 -right-16 h-56 w-56 rounded-full bg-accent/10 blur-3xl" />
            <div className="relative flex items-center justify-between mb-6">
              {brandBlock}
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="text-white/80 p-1.5 rounded-lg border border-white/15 hover:bg-white/10 shrink-0"
                aria-label="بستن منو"
              >
                <X size={20} />
              </button>
            </div>
            <div className="relative route-divider mb-4" />
            <nav className="relative flex flex-col gap-1.5 flex-1 min-h-0">{navLinks}</nav>
            <div className="relative">{userBlock}</div>
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <header className="brn-navy-bg md:hidden sticky top-0 z-30 flex items-center justify-between text-white px-4 py-3 border-b border-white/10 shadow-bold-sm">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="text-white p-1.5 rounded-lg border border-white/15 active:bg-white/10"
            aria-label="باز کردن منو"
          >
            <Menu size={20} />
          </button>
          <span className="font-black tracking-tight flex items-center gap-1.5">
            <Truck size={16} className="text-accent" /> بارنو
          </span>
          <button onClick={handleLogout} className="text-sm font-bold text-white/70">
            خروج
          </button>
        </header>
        <main className="w-full max-w-none p-3 md:px-5 md:py-4">{(isStaff||user?.role==="WAREHOUSE")&&<TaskAlert userId={user.id}/>}{parcelReminder && <aside className="fixed bottom-4 end-4 z-[70] m-2 max-w-sm rounded-xl border border-accent bg-white p-3 text-navy shadow-card" role="status">
          <div className="flex gap-2">
            <button type="button" className="flex-1 text-start" onClick={() => { navigate(parcelReminder.link); setParcelReminder(null); }}>
              <span className="block text-sm font-bold">{parcelReminder.title}</span>
              <span className="text-xs text-teal">باز کردن جزئیات گیرنده</span>
            </button>
            <button type="button" aria-label="بستن یادآوری" className="px-2 text-lg" onClick={() => setParcelReminder(null)}>×</button>
          </div>
        </aside>}
        {children}</main>
      </div>
    </div>
  );
}
