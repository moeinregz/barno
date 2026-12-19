import { useEffect, useState, useCallback, useMemo } from "react";
import { Users, Plus, Trash2, Pencil, Search, ChevronRight, ChevronLeft } from "lucide-react";
import Layout from "../components/Layout";
import PasswordStrengthChecklist from "../components/PasswordStrengthChecklist";
import CityMultiSelect from "../components/CityMultiSelect";
import api from "../api/axios";
import { formatDate } from "../stages";
import { isPasswordValid } from "../utils/password";
import { useLiveRefresh } from "../hooks/useLiveRefresh";

const ROLE_LABEL = { ADMIN: "ادمین", EMPLOYEE: "کارمند", WAREHOUSE: "انبار", COMPANY: "شرکت همکار" };
const PAGE_SIZE = 10;
const EMPTY_FORM = { teams: [], name: "", username: "", phone: "", password: "", role: "EMPLOYEE", partnerCompanyId: "", ticketCities: [], ticketIncludeNoCity: false };

export default function EmployeesAdmin() {
  const [teams, setTeams] = useState({});
  const [users, setUsers] = useState([]);
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [cityOptions, setCityOptions] = useState([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const [editingUser, setEditingUser] = useState(null); // null = closed, {...} = editing
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async ({ silent } = {}) => {
    if (!silent) setLoading(true);
    const [{ data: usersData }, { data: partnersData }, citiesRes] = await Promise.all([
      api.get("/users"),
      api.get("/admin/partners"),
      api.get("/users/city-options").catch(() => ({ data: { cities: [] } })),
    ]);
    setTeams(usersData.teams || {});
    setUsers(usersData.users);
    setPartners(partnersData.partners);
    setCityOptions(citiesRes.data.provinces || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // بلادرنگ: با هر تغییر مرتبط در سیستم، بدون رفرش و بدون چشمک‌زدن به‌روز می‌شود.
  useLiveRefresh(["users"], () => load({ silent: true }));

  function update(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    if (!isPasswordValid(form.password)) {
      setError("رمز عبور وارد شده شرایط لازم را ندارد.");
      return;
    }
    setCreating(true);
    try {
      await api.post("/users", { ...form, teams: isEmployeeRole ? form.teams : [] });
      setForm(EMPTY_FORM);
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

  async function handleDelete(id, name) {
    if (!window.confirm(`کاربر «${name}» برای همیشه حذف شود؟ این عمل قابل بازگشت نیست.`)) return;
    try {
      await api.delete(`/users/${id}`);
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "حذف کاربر ناموفق بود.");
    }
  }

  function openEdit(u) {
    setEditingUser(u);
    setEditForm({
      name: u.name,
      username: u.username,
      phone: u.phone || "",
      role: u.role,
      partnerCompanyId: u.partnerCompanyId || "",
      ticketCities: u.ticketCities || [],
      ticketIncludeNoCity: Boolean(u.ticketIncludeNoCity),
      password: "", // خالی = رمز عوض نشود
    });
    setEditError("");
  }

  function updateEdit(field) {
    return (e) => setEditForm((f) => ({ ...f, [field]: e.target.value }));
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    setEditError("");
    if (editForm.password && !isPasswordValid(editForm.password)) {
      setEditError("رمز عبور جدید شرایط لازم را ندارد.");
      return;
    }
    setSaving(true);
    try {
      const payload = { ...editForm };
      if (!payload.password) delete payload.password; // یعنی رمز عوض نشود
      await api.put(`/users/${editingUser.id}`, payload);
      setEditingUser(null);
      setEditForm(null);
      await load();
    } catch (err) {
      setEditError(err.response?.data?.error || "ذخیره تغییرات ناموفق بود.");
    } finally {
      setSaving(false);
    }
  }

  const isCompanyRole = form.role === "COMPANY";
  const isEmployeeRole = form.role === "EMPLOYEE";
  const isEditEmployeeRole = editForm?.role === "EMPLOYEE";
  const isEditCompanyRole = editForm?.role === "COMPANY";

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.name, u.username, u.phone, u.partnerCompany?.name, ROLE_LABEL[u.role]]
        .filter(Boolean)
        .some((f) => f.toLowerCase().includes(q))
    );
  }, [users, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE),
    [filteredUsers, pageSafe]
  );

  return (
    <Layout>
      <div className="flex items-center gap-2 mb-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-navy">
          <Users size={20} />
        </div>
        <h1 className="text-2xl font-extrabold text-navy">کاربران، کارمندان و شرکت‌های همکار</h1>
      </div>

      <form onSubmit={handleCreate} className="card p-5 mb-6 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div>
          <label className="label">نام</label>
          <input required className="input" value={form.name} onChange={update("name")} />
        </div>
        <div>
          <label className="label">نام کاربری</label>
          <input required className="input" value={form.username} onChange={update("username")} dir="ltr" />
        </div>
        <div>
          <label className="label">شماره تماس</label>
          <input className="input" value={form.phone} onChange={update("phone")} placeholder="09123456789" dir="ltr" />
        </div>
        <div className="lg:col-span-2">
          <label className="label">رمز عبور</label>
          <input required type="password" className="input" value={form.password} onChange={update("password")} dir="ltr" />
          {form.password && <PasswordStrengthChecklist password={form.password} />}
        </div>
        <div>
          <label className="label">نقش</label>
          <select className="input" value={form.role} onChange={update("role")}>
            <option value="EMPLOYEE">کارمند</option>
                  <option value="WAREHOUSE">انبار</option>
            <option value="ADMIN">ادمین</option>
            <option value="COMPANY">شرکت همکار</option>
          </select>
        </div>
        {isCompanyRole && (
          <div>
            <label className="label">شرکت *</label>
            <select required className="input" value={form.partnerCompanyId} onChange={update("partnerCompanyId")}>
              <option value="">انتخاب کنید...</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
        {isEmployeeRole && (
          <fieldset className="sm:col-span-2 lg:col-span-6">
            <legend className="label">تیم‌های کارمند (اختیاری)</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(teams).map(([key, title]) => (
                <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${form.teams.includes(key) ? "border-teal bg-teal-soft" : "border-line"}`}>
                  <input type="checkbox" checked={form.teams.includes(key)} onChange={e => {
                    const checked = e.target.checked;
                    setForm(f => ({ ...f, teams: checked ? [...f.teams, key] : f.teams.filter(t => t !== key) }));
                  }} />
                  {title}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-ink-soft">برای دریافت تسک یک یا چند تیم انتخاب کنید. عضویت در تیم، سطح دسترسی کارمند را تغییر نمی‌دهد.</p>
          </fieldset>
        )}
        {isEmployeeRole && (
          <div className="sm:col-span-2 lg:col-span-6">
            <label className="label">استان‌های تیکت‌هایی که این کارمند می‌بیند (اختیاری)</label>
            <CityMultiSelect
              options={cityOptions}
              value={form.ticketCities}
              onChange={(v) => setForm((f) => ({ ...f, ticketCities: v }))}
              includeNoCity={form.ticketIncludeNoCity}
              onIncludeNoCityChange={(v) => setForm((f) => ({ ...f, ticketIncludeNoCity: v }))}
            />
            <p className="text-[11px] text-ink-soft mt-1.5">
              از فهرست، استان‌های مورد نظر را انتخاب کنید (یا جستجو کنید)؛ کارمند فقط تیکت‌های همه‌ی شهرهای همین استان‌ها را می‌بیند. خالی بگذارید یعنی همه‌ی استان‌ها.
            </p>
          </div>
        )}
        <button type="submit" disabled={creating} className="btn-primary h-[42px]">
          <Plus size={16} /> افزودن کاربر
        </button>
      </form>

      {isCompanyRole && partners.length === 0 && (
        <p className="text-xs text-ink-soft mb-4">
          هنوز هیچ شرکتی در بخش «شرکت‌های طرف قرارداد» ثبت نشده - اول از آنجا یک شرکت بسازید.
        </p>
      )}
      {error && <p className="text-danger text-sm mb-4">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative max-w-sm flex-1 min-w-[220px]">
          <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            className="input pr-9"
            placeholder="جستجو: نام، نام کاربری، شماره تماس، شرکت..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span className="text-xs text-ink-soft whitespace-nowrap">
          {filteredUsers.length} کاربر{search ? " (فیلترشده)" : ""} از {users.length}
        </span>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm table-modern">
            <thead>
              <tr>
                <th className="text-right px-4 py-3">نام</th>
                <th className="text-right px-4 py-3">نام کاربری</th>
                <th className="text-right px-4 py-3">شماره تماس</th>
                <th className="text-right px-4 py-3">نقش</th>
                <th className="text-right px-4 py-3">شرکت</th>
                <th className="text-right px-4 py-3">شهرهای تیکت</th>
                <th className="text-right px-4 py-3">تاریخ عضویت</th>
                <th className="text-right px-4 py-3">وضعیت</th>
                <th className="text-right px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {pagedUsers.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium whitespace-nowrap">{u.name}</td>
                  <td className="px-4 py-3 text-ink-soft whitespace-nowrap" dir="ltr">{u.username}</td>
                  <td className="px-4 py-3 text-ink-soft whitespace-nowrap" dir="ltr">{u.phone || "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{ROLE_LABEL[u.role] || u.role}
                    {u.role === "EMPLOYEE" && <div className="mt-1 text-xs text-ink-soft">{u.teams?.map(key => teams[key]).join("، ") || "بدون تیم"}</div>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{u.partnerCompany?.name || "—"}</td>
                  <td className="px-4 py-3 max-w-[240px]">
                    {u.role !== "EMPLOYEE" ? (
                      "—"
                    ) : u.ticketCities?.length ? (
                      <div className="flex flex-wrap gap-1" title={u.ticketCities.join("، ")}>
                        {u.ticketCities.slice(0, 3).map((c) => (
                          <span key={c} className="badge bg-accent-soft text-navy text-[11px]">{c.split(" - ")[0]}</span>
                        ))}
                        {u.ticketCities.length > 3 && <span className="text-[11px] text-ink-soft">+{u.ticketCities.length - 3}</span>}
                      </div>
                    ) : (
                      <span className="text-xs text-ink-soft">همه‌ی شهرها</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-ink-soft whitespace-nowrap">{formatDate(u.createdAt)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`badge ${u.isActive ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                      {u.isActive ? "فعال" : "غیرفعال"}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleToggle(u.id, u.isActive)}
                        className={`text-xs font-semibold ${u.isActive ? "text-danger" : "text-success"}`}
                      >
                        {u.isActive ? "غیرفعال کردن" : "فعال کردن"}
                      </button>
                      <button onClick={() => openEdit(u)} className="text-ink-soft hover:text-navy" title="ویرایش کاربر">
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => handleDelete(u.id, u.name)}
                        className="text-ink-soft hover:text-danger"
                        title="حذف کاربر"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && pagedUsers.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-ink-soft">
                    {search ? "کاربری با این مشخصات پیدا نشد." : "هنوز کاربری ثبت نشده است."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {loading && <p className="text-center text-ink-soft py-6 text-sm">در حال بارگذاری...</p>}

        {!loading && filteredUsers.length > 0 && totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 py-4 border-t border-line">
            <button className="btn-ghost border border-line" disabled={pageSafe <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronRight size={16} /> قبلی
            </button>
            <span className="text-sm text-ink-soft px-2">صفحه {pageSafe} از {totalPages}</span>
            <button className="btn-ghost border border-line" disabled={pageSafe >= totalPages} onClick={() => setPage((p) => p + 1)}>
              بعدی <ChevronLeft size={16} />
            </button>
          </div>
        )}
      </div>

      {editingUser && editForm && (
        <div className="fixed inset-0 bg-navy/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveEdit} className="card w-full max-w-lg p-6 space-y-4">
            <h2 className="font-extrabold text-navy text-lg">ویرایش کاربر «{editingUser.name}»</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">نام</label>
                <input required className="input" value={editForm.name} onChange={updateEdit("name")} />
              </div>
              <div>
                <label className="label">نام کاربری</label>
                <input required className="input" value={editForm.username} onChange={updateEdit("username")} dir="ltr" />
              </div>
              <div>
                <label className="label">شماره تماس</label>
                <input className="input" value={editForm.phone} onChange={updateEdit("phone")} dir="ltr" />
              </div>
              <div>
                <label className="label">نقش</label>
                <select className="input" value={editForm.role} onChange={updateEdit("role")}>
                  <option value="EMPLOYEE">کارمند</option>
                  <option value="WAREHOUSE">انبار</option>
                  <option value="ADMIN">ادمین</option>
                  <option value="COMPANY">شرکت همکار</option>
                </select>
              </div>
              {isEditCompanyRole && (
                <div className="sm:col-span-2">
                  <label className="label">شرکت *</label>
                  <select required className="input" value={editForm.partnerCompanyId} onChange={updateEdit("partnerCompanyId")}>
                    <option value="">انتخاب کنید...</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {isEditEmployeeRole && (
                <div className="sm:col-span-2">
                  <label className="label">استان‌های تیکت‌هایی که این کارمند می‌بیند</label>
                  <CityMultiSelect
                    options={cityOptions}
                    value={editForm.ticketCities || []}
                    onChange={(v) => setEditForm((f) => ({ ...f, ticketCities: v }))}
                    includeNoCity={Boolean(editForm.ticketIncludeNoCity)}
                    onIncludeNoCityChange={(v) => setEditForm((f) => ({ ...f, ticketIncludeNoCity: v }))}
                  />
                  <p className="text-[11px] text-ink-soft mt-1.5">خالی = همه‌ی استان‌ها. تغییر استان‌ها فوری اعمال می‌شود (نیازی به ورود دوباره‌ی کارمند نیست).</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="label">رمز عبور جدید (اختیاری - خالی بماند یعنی تغییر نکند)</label>
                <input type="password" className="input" value={editForm.password} onChange={updateEdit("password")} dir="ltr" />
                {editForm.password && <PasswordStrengthChecklist password={editForm.password} />}
              </div>
            </div>
            {editError && <p className="text-danger text-sm">{editError}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => { setEditingUser(null); setEditForm(null); }} className="btn-ghost border border-line">
                انصراف
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? "در حال ذخیره..." : "ذخیره تغییرات"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}
