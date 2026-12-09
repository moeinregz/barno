const prisma = require("../config/prisma");

// عمومی (بدون نیاز به ورود) - فرم «درخواست همکاری» توی صفحه‌ی اصلی سایت
// این را صدا می‌زند.
async function createLead(req, res) {
  const { companyName, phone, origin, destination } = req.body;
  const name = (companyName || "").trim();
  const phoneTrimmed = (phone || "").trim();

  if (!name || !phoneTrimmed) {
    return res.status(400).json({ error: "نام شرکت و شماره تماس الزامی است." });
  }

  const lead = await prisma.partnershipLead.create({
    data: {
      companyName: name,
      phone: phoneTrimmed,
      origin: (origin || "").trim() || null,
      destination: (destination || "").trim() || null,
    },
  });

  res.status(201).json({ lead: { id: lead.id } });
}

// فقط ادمین - فهرست همه‌ی درخواست‌های همکاری، جدیدترین اول.
async function listLeads(req, res) {
  const leads = await prisma.partnershipLead.findMany({ orderBy: { createdAt: "desc" } });
  res.json({ leads });
}

// فقط ادمین - تغییر وضعیت (پیگیری‌شده/بسته‌شده) یا افزودن یادداشت داخلی.
async function updateLead(req, res) {
  const id = Number(req.params.id);
  const { status, adminNote } = req.body;

  const data = {};
  if (status !== undefined) {
    if (!["NEW", "CONTACTED", "CLOSED"].includes(status)) {
      return res.status(400).json({ error: "وضعیت نامعتبر است." });
    }
    data.status = status;
  }
  if (adminNote !== undefined) data.adminNote = adminNote;

  const lead = await prisma.partnershipLead.update({ where: { id }, data });
  res.json({ lead });
}

module.exports = { createLead, listLeads, updateLead };
