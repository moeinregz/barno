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

  const { BALE_BOT_TOKEN, BALE_CHAT_ID } = process.env;
  if (BALE_BOT_TOKEN && BALE_CHAT_ID) {
    try {
      const response = await fetch("https://tapi.bale.ai/bot"+BALE_BOT_TOKEN+"/sendMessage", {
        method:"POST",signal:AbortSignal.timeout(5000),headers:{"Content-Type":"application/json"},
        body:JSON.stringify({chat_id:BALE_CHAT_ID,text:["درخواست همکاری "+lead.id,lead.companyName,lead.phone,lead.origin,lead.destination].filter(Boolean).join("\n").slice(0,3000)})
      });
      if (!response.ok || !(await response.json()).ok) throw new Error();
    } catch { console.warn("Bale delivery failed for lead",lead.id); }
  }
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
