import { NavLink, useNavigate } from "react-router-dom";
import { LayoutDashboard, PlusCircle, Building2, Users, LogOut, Truck, MapPinned } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const navItem =
  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors";

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login");
  }

  return (
    <div className="min-h-screen flex bg-bg">
      <aside className="hidden md:flex w-64 shrink-0 flex-col bg-navy text-white/90 px-4 py-6">
        <div className="flex items-center gap-2.5 px-2 mb-8">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-navy">
            <Truck size={20} />
          </div>
          <div>
            <p className="font-extrabold text-white leading-tight">پنل باربری</p>
            <p className="text-[11px] text-white/50">مدیریت محموله‌ها</p>
          </div>
        </div>

        <nav className="flex flex-col gap-1">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              `${navItem} ${isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5"}`
            }
          >
            <LayoutDashboard size={18} /> داشبورد محموله‌ها
          </NavLink>
          <NavLink
            to="/shipments/new"
            className={({ isActive }) =>
              `${navItem} ${isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5"}`
            }
          >
            <PlusCircle size={18} /> ثبت محموله جدید
          </NavLink>
          <NavLink
            to="/track"
            className={({ isActive }) =>
              `${navItem} ${isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5"}`
            }
          >
            <MapPinned size={18} /> رهگیری عمومی
          </NavLink>

          {user?.role === "ADMIN" && (
            <>
              <div className="mt-4 mb-1 px-3 text-[11px] font-semibold uppercase text-white/40">
                مدیریت
              </div>
              <NavLink
                to="/partners"
                className={({ isActive }) =>
                  `${navItem} ${isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5"}`
                }
              >
                <Building2 size={18} /> شرکت‌های طرف قرارداد
              </NavLink>
              <NavLink
                to="/employees"
                className={({ isActive }) =>
                  `${navItem} ${isActive ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5"}`
                }
              >
                <Users size={18} /> کاربران و کارمندان
              </NavLink>
            </>
          )}
        </nav>

        <div className="mt-auto pt-6 border-t border-white/10">
          <p className="px-2 text-sm font-semibold text-white">{user?.name}</p>
          <p className="px-2 text-xs text-white/50 mb-3">
            {user?.role === "ADMIN" ? "مدیر سیستم" : "کارمند"}
          </p>
          <button onClick={handleLogout} className={`${navItem} w-full text-white/70 hover:bg-white/5`}>
            <LogOut size={18} /> خروج از حساب
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="md:hidden flex items-center justify-between bg-navy text-white px-4 py-3">
          <span className="font-bold">پنل باربری</span>
          <button onClick={handleLogout} className="text-sm text-white/70">
            خروج
          </button>
        </header>
        <main className="p-4 md:p-8 max-w-6xl mx-auto w-full">{children}</main>
      </div>
    </div>
  );
}
