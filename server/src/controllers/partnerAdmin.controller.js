const prisma = require("../config/prisma");
const { refreshFreightLabelFlags } = require("../utils/freightLabels");
const { havalePatchForExisting } = require("../utils/havale");
const bcrypt = require("bcryptjs");
const { generateApiKey } = require("../utils/apiKey");
const { customAlphabet } = require("nanoid");

const randomPassword = customAlphabet("abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789", 10);

async function listPartners(req, res) {
  const partners = await prisma.partnerCompany.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { invoices: true } } },
  });
  const customers=await prisma.baseCustomer.findMany({select:{name:true,defFreight:true,defDelivery:true,defInsurance:true}});
  for(const p of partners){
    const matches=customers.filter(c=>c.name===p.name);
    if(matches.length===1)p.defaults=matches[0];
  }
  res.json({ partners });
}

async function createPartner(req, res) {
  const { name, contactPhone } = req.body;
  if (!name) return res.status(400).json({ error: "نام شرکت الزامی است." });

  const partner = await prisma.partnerCompany.create({
    data: { name, contactPhone, apiKey: generateApiKey() },
  });

  res.status(201).json({ partner });
}

async function updatePartner(req, res) {
  const id = Number(req.params.id);
  const { name, contactPhone, labelApiEnabled, deliveryCodeEnabled, havaleSource, havaleAsTracking, freightPayerLabels, showPakshomaCodes, showReceiverConfirm } = req.body;
  if (name !== undefined && !String(name).trim()) {
    return res.status(400).json({ error: "نام شرکت نمی‌تواند خالی باشد." });
  }
  const data = {};
  if (name !== undefined) data.name = String(name).trim();
  if (contactPhone !== undefined) data.contactPhone = String(contactPhone).trim() || null;
  if (labelApiEnabled !== undefined) data.labelApiEnabled = Boolean(labelApiEnabled);
  if (deliveryCodeEnabled !== undefined) data.deliveryCodeEnabled = Boolean(deliveryCodeEnabled);
  if (havaleAsTracking !== undefined) data.havaleAsTracking = Boolean(havaleAsTracking);
  if (freightPayerLabels !== undefined) data.freightPayerLabels = Boolean(freightPayerLabels);
  if (showPakshomaCodes !== undefined) data.showPakshomaCodes = Boolean(showPakshomaCodes);
  if (showReceiverConfirm !== undefined) data.showReceiverConfirm = Boolean(showReceiverConfirm);
  if (havaleSource !== undefined) {
    if (!["NONE", "RECEIPT_NUMBER", "INVOICE_NUMBER"].includes(havaleSource)) {
      return res.status(400).json({ error: "منبع شماره حواله نامعتبر است." });
    }
    data.havaleSource = havaleSource;
  }

  try {
    const defaults=req.body.defaults;
    if(defaults){
      const current=await prisma.partnerCompany.findUnique({where:{id}});
      if(!current||data.name)return res.status(400).json({error:"ابتدا نام شرکت را ذخیره کنید."});
      const rows=await prisma.baseCustomer.findMany({where:{name:current.name},take:2});
      if(rows.length>1)return res.status(409).json({error:"چند مشتری هم‌نام ثبت شده است."});
      const values={name:current.name};
      for(const [key,allowed] of Object.entries({defFreight:["PREPAID","POSTPAID"],defDelivery:["AT_TERMINAL","AT_ADDRESS"],defInsurance:["GOLD","NORMAL"]})){
        if(defaults[key]&&!allowed.includes(defaults[key]))return res.status(400).json({error:"پیش‌فرض نامعتبر است."});
        values[key]=defaults[key]||null;
      }
      await require("../services/catalog").save(prisma,"baseCustomer",values,rows[0]?.id,true);
    }
    const partner = await prisma.partnerCompany.update({ where: { id }, data });
    if (freightPayerLabels !== undefined || showPakshomaCodes !== undefined || showReceiverConfirm !== undefined) await refreshFreightLabelFlags(); // برچسب‌ها فوراً عوض شوند
    res.json({ partner });
  } catch (err) {
    if (err.code === "P2025") return res.status(404).json({ error: "شرکت پیدا نشد." });
    throw err;
  }
}

// اعمال تنظیمات «شماره حواله» روی همه‌ی مرسوله‌های قبلیِ یک شرکت (بعد از عوض‌کردن
// منبع حواله یا روشن‌کردن «حواله = کد رهگیری»). مرسوله‌ها دسته‌دسته پردازش می‌شوند.
async function applyHavaleToCompany(req, res) {
  const id = Number(req.params.id);
  const company = await prisma.partnerCompany.findUnique({ where: { id } });
  if (!company) return res.status(404).json({ error: "شرکت پیدا نشد." });
  if (company.havaleSource === "NONE") {
    return res.status(400).json({ error: "اول «منبع شماره حواله» را (شماره رسید یا شماره فاکتور) انتخاب و ذخیره کنید." });
  }

  let lastId = 0;
  let checked = 0;
  let changed = 0;
  for (;;) {
    const parcels = await prisma.parcel.findMany({
      where: { id: { gt: lastId }, invoice: { partnerCompanyId: id } },
      include: { invoice: { select: { invoiceNumber: true } } },
      orderBy: { id: "asc" },
      take: 200,
    });
    if (!parcels.length) break;
    for (const p of parcels) {
      checked += 1;
      const patch = await havalePatchForExisting(company, p, { invoiceNumber: p.invoice.invoiceNumber });
      if (Object.keys(patch).length) {
        await prisma.parcel.update({ where: { id: p.id }, data: patch });
        changed += 1;
      }
    }
    lastId = parcels[parcels.length - 1].id;
  }
  res.json({ checked, changed });
}

async function regenerateApiKey(req, res) {
  const id = Number(req.params.id);
  const partner = await prisma.partnerCompany.update({
    where: { id },
    data: { apiKey: generateApiKey() },
  });
  res.json({ partner });
}

async function setPartnerActive(req, res) {
  const id = Number(req.params.id);
  const { isActive } = req.body;
  const partner = await prisma.partnerCompany.update({
    where: { id },
    data: { isActive: Boolean(isActive) },
  });
  res.json({ partner });
}

async function deletePartner(req, res) {
  const id = Number(req.params.id);

  const partner = await prisma.partnerCompany.findUnique({
    where: { id },
    include: { _count: { select: { invoices: true, users: true } } },
  });
  if (!partner) return res.status(404).json({ error: "شرکت پیدا نشد." });

  if (partner._count.invoices > 0 || partner._count.users > 0) {
    return res.status(409).json({
      error:
        "این شرکت قابل حذف نیست چون فاکتور یا کاربر به آن متصل است. ابتدا کاربرهای مربوطه را از «کاربران و کارمندان» حذف کنید، یا به‌جای حذف، شرکت را «غیرفعال» کنید.",
    });
  }

  await prisma.partnerCompany.delete({ where: { id } });
  res.json({ success: true });
}

module.exports = { fixSenders, listPartners, createPartner, updatePartner, applyHavaleToCompany, regenerateApiKey, setPartnerActive, deletePartner, autoProvisionPartner };

// ---------------------------------------------------------------------
// برای عامل همگام‌سازی (foxpro-sync-agent): وقتی یه مشتری/کد فرستنده‌ی
// جدید توی سامانه بیرونی دیده می‌شه، این تابع یا شرکت متناظرش رو (اگه از
// قبل ساخته شده) برمی‌گردونه، یا خودش می‌سازدش - همراه با یک حساب کاربری
// COMPANY برای ورود به پنل. رمز عبور فقط همین یه بار (موقع ساخت) در
// پاسخ برگردونده می‌شه؛ بعدش دیگه قابل بازیابی نیست (باید Reset بشه).
// ---------------------------------------------------------------------
async function autoProvisionPartner(req, res) {
  const { externalCode, name } = req.body;
  if (!externalCode || !name) {
    return res.status(400).json({ error: "externalCode و name الزامی هستند." });
  }

  const existing = await prisma.partnerCompany.findUnique({ where: { externalCode: String(externalCode) } });
  if (existing) {
    return res.json({ companyId: existing.id, apiKey: existing.apiKey, created: false });
  }

  let partner;
  try {
    partner = await prisma.partnerCompany.create({
      data: { name, externalCode: String(externalCode), apiKey: generateApiKey() },
    });
  } catch (err) {
    // اگه هم‌زمان یه درخواست دیگه همین شرکت رو ساخته بود (race condition)،
    // همون رو برمی‌گردونیم به‌جای خطا دادن.
    if (err.code === "P2002") {
      const race = await prisma.partnerCompany.findUnique({ where: { externalCode: String(externalCode) } });
      if (race) return res.json({ companyId: race.id, apiKey: race.apiKey, created: false });
    }
    throw err;
  }

  // یه حساب کاربری COMPANY هم می‌سازیم تا این مشتری بتونه با نام
  // کاربری/رمز وارد پنل بشه و فقط محموله‌های خودش رو ببینه.
  const username = `c${externalCode}`;
  const password = randomPassword();
  await prisma.user.create({
    data: {
      name,
      username,
      password: await bcrypt.hash(password, 10),
      role: "COMPANY",
      partnerCompanyId: partner.id,
    },
  });

  res.status(201).json({
    companyId: partner.id,
    apiKey: partner.apiKey,
    created: true,
    login: { username, password }, // فقط همین یک‌بار نمایش داده می‌شه
  });
}


// ---------------------------------------------------------------------
// اصلاح فرستنده/شرکتِ فاکتورهایی که از فاکس‌پرو آمده‌اند و اشتباه ثبت شده‌اند.
// عامل همگام‌سازی برای هر فاکتور (Sal-Shomareh) کد فرستنده (Factors.CdFrst) و نام او (Moshtarian.Name) را
// می‌فرستد؛ اینجا فاکتور به شرکتِ همان کد وصل و senderName درست می‌شود.
// apply=false (پیش‌فرض) فقط گزارش می‌دهد. شرکتِ بدون ردیف (externalCode) باید قبلاً با /companies/auto ساخته شده باشد.
// ---------------------------------------------------------------------
async function fixSenders(req, res) {
  const { items, apply } = req.body || {};
  if (!Array.isArray(items)) return res.status(400).json({ error: "items الزامی است." });

  const codes = [...new Set(items.map((x) => String(x.externalCode)))];
  const partners = await prisma.partnerCompany.findMany({ where: { externalCode: { in: codes } }, select: { id: true, name: true, externalCode: true } });
  const byCode = new Map(partners.map((p) => [p.externalCode, p]));
  const missingCodes = codes.filter((c) => !byCode.has(c));

  // حروف عربی/فارسی (ي ك) و فاصله‌ها نباید تنهایی «تفاوت» حساب شوند
  const norm = (s) => String(s || "").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
  const invoices = await prisma.invoice.findMany({
    where: { invoiceNumber: { in: items.map((x) => String(x.invoiceNumber)) } },
    select: { id: true, invoiceNumber: true, senderName: true, partnerCompanyId: true, partnerCompany: { select: { name: true } } },
  });
  const invByNo = new Map(invoices.map((i) => [i.invoiceNumber, i]));

  let notInPanel = 0, same = 0, changed = 0, noPartner = 0;
  const sample = [];
  const partnerChangedList = [];
  for (const it of items) {
    const inv = invByNo.get(String(it.invoiceNumber));
    if (!inv) { notInPanel++; continue; }
    const partner = byCode.get(String(it.externalCode));
    if (!partner) { noPartner++; continue; }
    const name = norm(it.name);
    const data = {};
    if (inv.partnerCompanyId !== partner.id) { data.partnerCompanyId = partner.id; data.companyName = norm(partner.name) || partner.name; }
    if (name && norm(inv.senderName) !== name) data.senderName = name;
    if (!Object.keys(data).length) { same++; continue; }
    changed++;
    if ("partnerCompanyId" in data) partnerChangedList.push({ invoiceNumber: inv.invoiceNumber, fromPartner: inv.partnerCompany?.name || "—", toPartner: partner.name });
    if (sample.length < 15) sample.push({ invoiceNumber: inv.invoiceNumber, from: inv.senderName, to: name || inv.senderName, partnerChanged: "partnerCompanyId" in data });
    if (apply === true) await prisma.invoice.update({ where: { id: inv.id }, data });
  }

  // نام خودِ شرکت‌ها هم با Moshtarian.Name یکی شود
  const nameByCode = new Map();
  for (const it of items) if (it.name) nameByCode.set(String(it.externalCode), String(it.name).trim());
  const renamed = [];
  for (const p of partners) {
    const n = nameByCode.get(p.externalCode);
    if (n && norm(n) !== norm(p.name)) {
      renamed.push({ code: p.externalCode, from: p.name, to: n });
      if (apply === true) await prisma.partnerCompany.update({ where: { id: p.id }, data: { name: norm(n) } });
    }
  }

  res.json({ applied: apply === true, total: items.length, notInPanel, same, changed, noPartner, missingCodes, renamedPartners: renamed, sample, partnerChangedList: partnerChangedList.slice(0, 200) });
}
