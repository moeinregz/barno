const fs = require("node:fs");
const prisma = require("../src/config/prisma");

async function main() {
  const [filename, flag] = process.argv.slice(2);
  if (!filename || (flag && flag !== "--apply")) {
    throw new Error("Usage: node scripts/import-carrier-directory.js /path/barbary.json [--apply]");
  }
  const input = JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
  if (!Array.isArray(input) || !input.length || input.length > 500) {
    throw new Error("Expected a non-empty export of the Barbary master table (up to 500 records).");
  }
  const records = new Map();
  for (const row of input) {
    const code = String(row.code ?? "").trim();
    const name = String(row.name ?? "").trim();
    if (!/^\d+$/.test(code) || !name || name.length > 191 || records.has(code)) {
      throw new Error(`Invalid or duplicated Barbary code: ${code || "(blank)"}`);
    }
    records.set(code, name);
  }
  const [legacy, warehouses] = await Promise.all([
    prisma.baseCarrier.findMany({ where: { code: { contains: "-" }, personId: { not: null } }, select: { code: true, personId: true } }),
    prisma.unloadingWarehouse.count(),
  ]);
  const operators = new Map();
  for (const row of legacy) {
    const [code] = row.code.split("-");
    if (!records.has(code)) continue;
    if (!operators.has(code)) operators.set(code, new Set());
    operators.get(code).add(row.personId);
  }
  const conflicts = [...operators].filter(([, people]) => people.size > 1).map(([code]) => code);
  console.log(JSON.stringify({ carriers: records.size, unloadingWarehouses: warehouses, carrierCodesWithConflictingPeople: conflicts }));
  if (flag !== "--apply") return;
  await prisma.$transaction(async (db) => {
    for (const [code, name] of records) {
      const people = operators.get(code);
      const personId = people?.size === 1 ? [...people][0] : null;
      await db.baseCarrier.upsert({ where: { code }, create: { code, name, cityName: "", personId }, update: { name } });
      if (personId) await db.baseCarrier.updateMany({ where: { code, personId: null }, data: { personId } });
    }
  }, { timeout: 60000 });
  console.log("Carrier directory imported.");
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
