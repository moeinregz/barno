const prisma = require("../config/prisma");

async function listHubs(req, res) {
  const hubs = await prisma.destinationHub.findMany({ orderBy: { city: "asc" } });
  res.json({ hubs });
}

// Used by the shipment form: given the receiver's city, suggest which hub/
// terminal we usually send goods to for that city.
async function lookupHub(req, res) {
  const city = (req.query.city || "").trim();
  if (!city) return res.json({ hub: null });

  const hub = await prisma.destinationHub.findUnique({ where: { city } });
  res.json({ hub: hub || null });
}

async function upsertHub(req, res) {
  const { city, hubName } = req.body;
  if (!city || !hubName) return res.status(400).json({ error: "شهر و نام مقصد الزامی است." });

  const hub = await prisma.destinationHub.upsert({
    where: { city },
    update: { hubName },
    create: { city, hubName },
  });
  res.status(201).json({ hub });
}

async function deleteHub(req, res) {
  const id = Number(req.params.id);
  await prisma.destinationHub.delete({ where: { id } });
  res.json({ ok: true });
}

module.exports = { listHubs, lookupHub, upsertHub, deleteHub };
