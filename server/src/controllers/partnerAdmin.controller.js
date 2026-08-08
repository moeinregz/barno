const prisma = require("../config/prisma");
const { generateApiKey } = require("../utils/apiKey");

async function listPartners(req, res) {
  const partners = await prisma.partnerCompany.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { shipments: true } } },
  });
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

module.exports = { listPartners, createPartner, regenerateApiKey, setPartnerActive };
