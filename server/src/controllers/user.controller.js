const { teams, validTeam } = require("../services/teamTasks");
const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");
const { validatePasswordStrength } = require("../utils/password");
const { cleanCityList, cityFieldsFromText } = require("../utils/ticketCities");

const USER_SELECT = {
  id: true, name: true, username: true, phone: true, role: true, isActive: true, createdAt: true,
  partnerCompanyId: true, partnerCompany: { select: { id: true, name: true } },
  ticketCities: true, ticketIncludeNoCity: true,
};

// ticketCities در دیتابیس JSON است؛ به کلاینت آرایه‌ی رشته می‌دهیم.
const outUser = (u) => ({ ...u, ticketCities: cleanCityList(u.ticketCities) });
const storeCities = (input) => {
  const list = cleanCityList(input);
  return list.length ? JSON.stringify(list) : null;
};

async function listUsers(req, res) {
  const { role } = req.query;
  const where = role ? { role } : {};
  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: USER_SELECT,
  });
  const memberships = await prisma.taskMember.findMany({ where: { userId: { in: users.filter(u => u.role === "EMPLOYEE").map(u => u.id) } } });
  const byUser = new Map();
  for (const {userId, team} of memberships) {
    if (!byUser.has(userId)) byUser.set(userId, []);
    byUser.get(userId).push(team);
  }
  res.json({ teams, users: users.map(u => ({ ...outUser(u), teams: byUser.get(u.id) || [] })) });
}

async function createUser(req, res) {
  const { name, username, phone, password, role, partnerCompanyId, ticketCities, ticketIncludeNoCity } = req.body;

  if (!name || !username || !password) {
    return res.status(400).json({ error: "نام، نام کاربری و رمز عبور الزامی است." });
  }
  if (role && !["ADMIN", "EMPLOYEE", "WAREHOUSE", "COMPANY"].includes(role)) {
    return res.status(400).json({ error: "نقش نامعتبر است." });
  }
  if (role === "COMPANY" && !partnerCompanyId) {
    return res.status(400).json({ error: "برای نقش «شرکت همکار» باید یک شرکت انتخاب شود." });
  }

  const selected = req.body.teams ?? [];
  if (!Array.isArray(selected) || !selected.every(validTeam) || (selected.length && (role || "EMPLOYEE") !== "EMPLOYEE")) {
    return res.status(400).json({ error: "تیم انتخابی برای این کاربر معتبر نیست." });
  }
  const assigned = [...new Set(selected)];
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return res.status(400).json({ error: strength.message });
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return res.status(409).json({ error: "این نام کاربری قبلاً ثبت شده است." });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.$transaction(async db => {
    const created = await db.user.create({
      data: {
        name,
        username,
        phone: phone || null,
        password: hashed,
        role: role || "EMPLOYEE",
        partnerCompanyId: role === "COMPANY" ? Number(partnerCompanyId) : null,
        // محدودیت شهرِ تیکت فقط برای کارمند معنی دارد
        ticketCities: (role || "EMPLOYEE") === "EMPLOYEE" ? storeCities(ticketCities) : null,
        ticketIncludeNoCity: (role || "EMPLOYEE") === "EMPLOYEE" ? Boolean(ticketIncludeNoCity) : false,
      },
      select: USER_SELECT,
    });
    if (assigned.length) {
      await db.taskMember.createMany({ data: assigned.map(team => ({ userId: created.id, team })) });
    }
    return created;
  });

  res.status(201).json({ user: { ...outUser(user), teams: assigned } });
}

// ویرایش اطلاعات کاربر (نام، نام‌کاربری، شماره، نقش، شرکت) و در صورت
// ارسال «password»، تغییر رمز عبور - همه با هم یا هرکدام جدا، از پنل ادمین.
async function updateUser(req, res) {
  const id = Number(req.params.id);
  const { name, username, phone, role, partnerCompanyId, password, ticketCities, ticketIncludeNoCity } = req.body;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: "کاربر پیدا نشد." });

  if (role && !["ADMIN", "EMPLOYEE", "WAREHOUSE", "COMPANY"].includes(role)) {
    return res.status(400).json({ error: "نقش نامعتبر است." });
  }
  const finalRole = role || existing.role;
  const finalPartnerCompanyId = partnerCompanyId !== undefined ? partnerCompanyId : existing.partnerCompanyId;
  if (finalRole === "COMPANY" && !finalPartnerCompanyId) {
    return res.status(400).json({ error: "برای نقش «شرکت همکار» باید یک شرکت انتخاب شود." });
  }

  const data = {};
  if (name !== undefined) data.name = name;
  if (phone !== undefined) data.phone = phone || null;
  if (role !== undefined) data.role = finalRole;
  if (partnerCompanyId !== undefined || role !== undefined) {
    data.partnerCompanyId = finalRole === "COMPANY" ? Number(finalPartnerCompanyId) : null;
  }

  // شهرهای تیکتِ کارمند: فقط وقتی نقش نهایی «کارمند» است؛ با تغییر نقش به غیر کارمند پاک می‌شود.
  if (finalRole !== "EMPLOYEE") {
    if (role !== undefined || ticketCities !== undefined) { data.ticketCities = null; data.ticketIncludeNoCity = false; }
  } else {
    if (ticketCities !== undefined) data.ticketCities = storeCities(ticketCities);
    if (ticketIncludeNoCity !== undefined) data.ticketIncludeNoCity = Boolean(ticketIncludeNoCity);
  }

  if (username !== undefined && username !== existing.username) {
    const usernameTaken = await prisma.user.findUnique({ where: { username } });
    if (usernameTaken) {
      return res.status(409).json({ error: "این نام کاربری قبلاً استفاده شده است." });
    }
    data.username = username;
  }

  if (password) {
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.message });
    }
    data.password = await bcrypt.hash(password, 10);
  }

  const user = await prisma.user.update({ where: { id }, data, select: USER_SELECT });
  res.json({ user: outUser(user) });
}

async function setUserActive(req, res) {
  const id = Number(req.params.id);
  const { isActive } = req.body;

  const user = await prisma.user.update({
    where: { id },
    data: { isActive: Boolean(isActive) },
    select: USER_SELECT,
  });

  res.json({ user: outUser(user) });
}

async function deleteUser(req, res) {
  const id = Number(req.params.id);

  if (id === req.user.id) {
    return res.status(400).json({ error: "نمی‌توانید حساب خودتان را حذف کنید." });
  }

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: "کاربر پیدا نشد." });

  await prisma.user.delete({ where: { id } });
  res.json({ success: true });
}

// فهرست شهرهای قابل انتخاب برای «شهرهای تیکتِ کارمند»: شهرهای واقعی مرسوله‌ها و تیکت‌ها + شهرهای انبارهای تخلیه
// (به‌شکل «شهر - استان»). تکراری‌ها (از نظر املا) یکی می‌شوند و گزینه‌ی بدون استان فقط وقتی می‌ماند که شکل کامل‌ترش نباشد.
async function cityOptions(req, res) {
  const [parcelRows, ticketRows] = await Promise.all([
    prisma.parcel.findMany({ where: { receiverCity: { not: null } }, distinct: ["receiverCity"], select: { receiverCity: true }, take: 5000 }),
    prisma.ticket.findMany({ where: { destinationCity: { not: null } }, distinct: ["destinationCity"], select: { destinationCity: true }, take: 5000 }),
  ]);
  const warehouse = require("../data/unloadingWarehouseCities.json").map((w) => `${w.city} - ${w.province}`);
  // فهرست کامل استان/شهر پاکشوما، تا همه‌ی شهرهای ایران (مثل شیراز، اصفهان) قابل انتخاب باشند، نه فقط شهرهایی که تا الان تیکت داشته‌اند.
  const geo = require("../data/pakshomaGeo.json");
  const provinceName = new Map(geo.provinces.map((p) => [p.id, p.name]));
  const geoCities = geo.cities.filter((c) => provinceName.has(c.provinceId)).map((c) => `${c.name} - ${provinceName.get(c.provinceId)}`);
  const all = [...warehouse, ...geoCities, ...parcelRows.map((r) => r.receiverCity), ...ticketRows.map((r) => r.destinationCity)];

  const byId = new Map();
  const hasProvince = new Set();
  for (const raw of cleanCityList(all, 20000)) {
    const f = cityFieldsFromText(raw);
    if (f.provinceKey) hasProvince.add(f.cityKey);
    const id = `${f.cityKey}|${f.provinceKey || ""}`;
    if (!byId.has(id)) byId.set(id, { text: raw, ...f });
  }
  const cities = [...byId.values()]
    .filter((c) => c.provinceKey || !hasProvince.has(c.cityKey))
    .map((c) => c.text)
    .sort((a, b) => a.localeCompare(b, "fa"));
  // گزینه‌های «استان»: هر کدام به‌شکل «استان X» ذخیره می‌شود و یعنی همه‌ی شهرهای آن استان.
  const provinces = geo.provinces
    .map((p) => String(p.name || "").replace(/^استان\s+/, "").trim())
    .filter((n) => n && n !== "ندارد")
    .map((n) => `استان ${n}`)
    .sort((a, b) => a.localeCompare(b, "fa"));
  res.json({ provinces, cities });
}

module.exports = { listUsers, createUser, updateUser, setUserActive, deleteUser, cityOptions };
