const officialCarrier = { NOT: { code: { contains: "-" } } };

function carrierDirectory(db) {
  return db.baseCarrier.findMany({
    where: officialCarrier,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { person: { select: { name: true } } },
  });
}

function unloadingDirectory(db) {
  return db.unloadingWarehouse.findMany({
    orderBy: [{ city: "asc" }, { province: "asc" }],
    include: { defaultCarrier:{select:{name:true}},person: { select: { name: true } } },
  });
}

const warehouseLabel = (warehouse) => `${warehouse.city} - ${warehouse.province}`;
const warehouseKey = (warehouse) => `w:${warehouse.id}`;

module.exports = { officialCarrier, carrierDirectory, unloadingDirectory, warehouseLabel, warehouseKey };
