const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const tables = ["BaseCarrier", "BaseUnloading", "UnloadingWarehouse"];

async function migrate() {
  const people = await prisma.$queryRaw`
    SELECT TABLE_NAME FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'BasePerson'
  `;
  if (!people.length) throw new Error("BasePerson must exist before installing person assignments.");

  for (const table of tables) {
    const index = `${table}_personId_idx`;
    const foreignKey = `${table}_personId_fkey`;
    const [columns, indexes, constraints] = await Promise.all([
      prisma.$queryRaw`
        SELECT COLUMN_NAME FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND COLUMN_NAME = 'personId'
      `,
      prisma.$queryRaw`
        SELECT INDEX_NAME FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND INDEX_NAME = ${index}
      `,
      prisma.$queryRaw`
        SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND CONSTRAINT_NAME = ${foreignKey}
      `,
    ]);
    const changes = [];
    if (!columns.length) changes.push("ADD COLUMN `personId` INTEGER NULL");
    if (!indexes.length) changes.push(`ADD INDEX \`${index}\` (\`personId\`)`);
    if (!constraints.length) {
      changes.push(`ADD CONSTRAINT \`${foreignKey}\` FOREIGN KEY (\`personId\`) REFERENCES \`BasePerson\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE`);
    }
    // Table and identifier names come from the fixed list above.
    if (changes.length) await prisma.$executeRawUnsafe(`ALTER TABLE \`${table}\` ${changes.join(", ")}`);
    console.log(`${table}: person assignment schema ready`);
  }
}

migrate()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
