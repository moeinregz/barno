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
  const warehouses = await prisma.unloadingWarehouse.count();
  console.log(JSON.stringify({ carriers: records.size, unloadingWarehouses: warehouses }));
  if (flag !== "--apply") return;
  await prisma.$transaction(async (db) => {
    for (const [code, name] of records) {
      await db.baseCarrier.upsert({ where: { code }, create: { code, name, cityName: "" }, update: { name } });
    }
  }, { timeout: 60000 });
  console.log("Carrier directory imported.");
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
