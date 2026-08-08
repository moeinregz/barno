import { useEffect, useState, useCallback } from "react";
import { Users, Plus } from "lucide-react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { formatDate } from "../stages";

export default function EmployeesAdmin() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "EMPLOYEE" });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await api.get("/users");
    setUsers(data.users);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function update(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      await api.post("/users", form);
      setForm({ name: "", email: "", password: "", role: "EMPLOYEE" });
      await load();
    } catch (err) {
      setError(err.response?.data?.error || "ثبت کاربر ناموفق بود.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(id, isActive) {
    await api.patch(`/users/${id}/active`, { isActive: !isActive });
    await load();
  }

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <Users size={20} />
        </div>
        <h1 className="text-2xl font-extrabold text-navy">کاربران و کارمندان</h1>
      </div>

      <form onSubmit={handleCreate} className="card p-5 mb-6 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="label">نام</label>
          <input required className="input" value={form.name} onChange={update("name")} />
        </div>
        <div>
          <label className="label">ایمیل</label>
          <input required type="email" className="input" value={form.email} onChange={update("email")} />
        </div>
        <div>
          <label className="label">رمز عبور</label>
          <input required type="password" className="input" value={form.password} onChange={update("password")} />
        </div>
        <div>
          <label className="label">نقش</label>
          <select className="input" value={form.role} onChange={update("role")}>
            <option value="EMPLOYEE">کارمند</option>
            <option value="ADMIN">ادمین</option>
          </select>
        </div>
        <button type="submit" disabled={creating} className="btn-primary h-[42px]">
          <Plus size={16} /> افزودن کاربر
        </button>
      </form>

      {error && <p className="text-danger text-sm mb-4">{error}</p>}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-bg text-ink-soft text-xs font-semibold">
            <tr>
              <th className="text-right px-4 py-3">نام</th>
              <th className="text-right px-4 py-3">ایمیل</th>
              <th className="text-right px-4 py-3">نقش</th>
              <th className="text-right px-4 py-3">تاریخ عضویت</th>
              <th className="text-right px-4 py-3">وضعیت</th>
              <th className="text-right px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium">{u.name}</td>
                <td className="px-4 py-3 text-ink-soft">{u.email}</td>
                <td className="px-4 py-3">{u.role === "ADMIN" ? "ادمین" : "کارمند"}</td>
                <td className="px-4 py-3 text-ink-soft">{formatDate(u.createdAt)}</td>
                <td className="px-4 py-3">
                  <span className={`badge ${u.isActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                    {u.isActive ? "فعال" : "غیرفعال"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => handleToggle(u.id, u.isActive)}
                    className={`text-xs font-semibold ${u.isActive ? "text-danger" : "text-success"}`}
                  >
                    {u.isActive ? "غیرفعال کردن" : "فعال کردن"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p className="text-center text-ink-soft py-6 text-sm">در حال بارگذاری...</p>}
      </div>
    </Layout>
  );
}
