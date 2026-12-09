import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate } from "../stages";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

export default function Notifications() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load({ silent } = {}) {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get("/notifications");
      setItems(data.items || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["notifications", "tickets"], () => load({ silent: true }));

  async function openNotification(n) {
    if (!n.isRead) {
      api.patch(`/notifications/${n.id}/read`).catch(() => {});
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    }
    if (n.link) navigate(n.link);
  }

  async function markAllRead() {
    await api.patch("/notifications/read-all").catch(() => {});
    setItems((list) => list.map((x) => ({ ...x, isRead: true })));
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-navy flex items-center gap-2">
            <Bell size={18} /> یادآوری‌ها
          </h1>
          {items.some((n) => !n.isRead) && (
            <button onClick={markAllRead} className="btn-secondary text-xs flex items-center gap-1">
              <CheckCheck size={14} /> همه خوانده شد
            </button>
          )}
        </div>

        {loading && <p className="text-sm text-ink-soft">در حال بارگذاری...</p>}
        {!loading && items.length === 0 && (
          <p className="text-sm text-ink-soft">هیچ یادآوری‌ای ندارید.</p>
        )}

        <div className="space-y-2">
          {items.map((n) => (
            <button
              key={n.id}
              onClick={() => openNotification(n)}
              className={`w-full text-right card p-4 flex items-start justify-between gap-3 transition ${
                n.isRead ? "opacity-60" : "border-r-4 border-r-brand"
              }`}
            >
              <div>
                <p className="font-bold text-navy text-sm">{n.title}</p>
                {n.body && <p className="text-xs text-ink-soft mt-1">{n.body}</p>}
              </div>
              <span className="text-[11px] text-ink-soft shrink-0">{formatDate(n.createdAt)}</span>
            </button>
          ))}
        </div>
      </div>
    </Layout>
  );
}
