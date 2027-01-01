const { officialCarrier } = require("./partyDirectory.service");
const bad = message => Object.assign(new Error(message), { status: 400 });
const id = v => Number.isInteger(v) && v > 0 && v <= 2147483647;
const code = v => typeof v === "string" && v.length > 0 && v.length <= 191 && v === v.trim();

function parseAssignments(value) {
  const data = value || {};
  function parse(items, preferred, valid) {
    if (!Array.isArray(items) || items.length > 100 || !items.every(valid) ||
        new Set(items).size !== items.length || (items.length ? !items.includes(preferred) : preferred !== null)) {
      throw bad("برای هر فهرست غیرخالی دقیقاً یک گزینهٔ پیش‌فرض از همان فهرست انتخاب کنید.");
    }
    return items;
  }
  return {
    operatorIds: parse(data.operatorIds, data.defaultOperatorId, id),
    carrierCodes: parse(data.carrierCodes, data.defaultCarrierCode, code),
    defaultOperatorId: data.defaultOperatorId, defaultCarrierCode: data.defaultCarrierCode,
  };
}

const include = {
  operatorAssignments: { select: { person: { select: { id: true, name: true } } } },
  carrierAssignments: { select: { carrier: { select: { code: true, name: true, personId: true } } } },
  person: { select: { id: true, name: true } },
  defaultCarrier: { select: { code: true, name: true, personId: true } },
};

function serialize(row) {
  // Also include defaults set through older forms/import paths.
  function merge(rows, fallback, key) {
    const members = new Map(rows.map(x => [x[key], x]));
    if (fallback) members.set(fallback[key], fallback);
    return [...members.values()];
  }
  return {
    defaultOperatorId: row.personId,
    defaultCarrierCode: row.defaultCarrierCode,
    operators: merge(row.operatorAssignments.map(x => x.person), row.person, "id"),
    carriers: merge(row.carrierAssignments.map(x => x.carrier), row.defaultCarrier, "code"),
  };
}

async function read(db, warehouseId) {
  const row = await db.unloadingWarehouse.findUnique({ where: { id: warehouseId }, include });
  if (!row) throw Object.assign(new Error("انبار پیدا نشد."), { status: 404 });
  return serialize(row);
}
async function options(db) {
  const [operators, carriers] = await Promise.all([
    db.basePerson.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.baseCarrier.findMany({ where: officialCarrier, select: { code: true, name: true, personId: true }, orderBy: { name: "asc" } }),
  ]);
  return { operators, carriers };
}
async function save(db, warehouseId, body) {
  const a = parseAssignments(body);
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async tx => {
        const old = await read(tx, warehouseId);
        const [operatorCount, carriers] = await Promise.all([
          tx.basePerson.count({ where: { id: { in: a.operatorIds } } }),
          tx.baseCarrier.findMany({ where: { code: { in: a.carrierCodes } }, select: { code: true } }),
        ]);
        const allowed = await tx.baseCarrier.findMany({ where: { ...officialCarrier, code: { in: a.carrierCodes } }, select: { code: true } });
        const prior = new Set(old.carriers.map(x => x.code));
        const selectable = new Set(allowed.map(x => x.code));
        if (operatorCount !== a.operatorIds.length ||
            a.carrierCodes.some(c => !carriers.some(r => r.code === c) || !selectable.has(c) && !prior.has(c))) {
          throw bad("متصدی یا باربری انتخاب‌شده در اطلاعات پایه وجود ندارد.");
        }
        await tx.unloadingWarehouse.update({ where: { id: warehouseId }, data: {
          personId: a.defaultOperatorId, defaultCarrierCode: a.defaultCarrierCode,
        } });
        await tx.warehouseOperatorAssignment.deleteMany({ where: { warehouseId } });
        await tx.warehouseCarrierAssignment.deleteMany({ where: { warehouseId } });
        if (a.operatorIds.length) await tx.warehouseOperatorAssignment.createMany({
          data: a.operatorIds.map(personId => ({ warehouseId, personId })),
        });
        if (a.carrierCodes.length) await tx.warehouseCarrierAssignment.createMany({
          data: a.carrierCodes.map(carrierCode => ({ warehouseId, carrierCode })),
        });
        return read(tx, warehouseId);
      }, { isolationLevel: "Serializable" });
    } catch (e) { if (e.code !== "P2034" || attempt === 2) throw e; }
  }
}
module.exports = { parseAssignments, read, options, save };
