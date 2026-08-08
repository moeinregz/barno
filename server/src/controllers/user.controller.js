const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");

async function listUsers(req, res) {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
  });
  res.json({ users });
}

async function createUser(req, res) {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: "نام، ایمیل و رمز عبور الزامی است." });
  }
  if (role && !["ADMIN", "EMPLOYEE"].includes(role)) {
    return res.status(400).json({ error: "نقش نامعتبر است." });
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: "این ایمیل قبلاً ثبت شده است." });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { name, email, password: hashed, role: role || "EMPLOYEE" },
    select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
  });

  res.status(201).json({ user });
}

async function setUserActive(req, res) {
  const id = Number(req.params.id);
  const { isActive } = req.body;

  const user = await prisma.user.update({
    where: { id },
    data: { isActive: Boolean(isActive) },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  res.json({ user });
}

module.exports = { listUsers, createUser, setUserActive };
