const officialCarrier = { NOT: { code: { contains: "-" } } };

function carrierDirectory(db) {
  return db.baseCarrier.findMany({
    where: officialCarrier,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { person: { select: { name: true } } },
  });
}

async function carrierCityDirectory(db) {
  const rows = await db.baseCarrier.findMany({
    where: { code: { contains: "-city-" }, personId: { not: null } },
    orderBy: [{ cityName: "asc" }, { id: "asc" }],
    include: { person: { select: { name: true } } },
  });
  return rows.filter(r => /-city-[a-f0-9]{24}$/.test(r.code) && r.personId != null);
}

async function financeCarrierDirectory(db) {
  const [official, city] = await Promise.all([carrierDirectory(db), carrierCityDirectory(db)]);
  return [...new Map([...official, ...city].map(a => [a.id, a])).values()];
}

async function exactCityCarrier(db, code, warehouse) {
  const {norm} = require("./warehouseMatch");
  const labels = [warehouse.city, warehouse.city+"-"+warehouse.province, warehouse.province+"-"+warehouse.city].map(norm);
  const matches = (await carrierCityDirectory(db)).filter(a => a.code.startsWith(code+"-city-") &&
    labels.includes(norm(a.cityName)));
  return matches.length===1 ? matches[0] : null;
}

function unloadingDirectory(db) {
  return db.unloadingWarehouse.findMany({
    orderBy: [{ city: "asc" }, { province: "asc" }],
    include: { defaultCarrier:{select:{name:true}},person: { select: { name: true } } },
  });
}

const warehouseLabel = (warehouse) => `${warehouse.city} - ${warehouse.province}`;
const warehouseKey = (warehouse) => `w:${warehouse.id}`;

module.exports = { officialCarrier, carrierDirectory, carrierCityDirectory, financeCarrierDirectory, exactCityCarrier, unloadingDirectory, warehouseLabel, warehouseKey };
