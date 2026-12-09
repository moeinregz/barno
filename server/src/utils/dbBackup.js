const path = require("node:path");
const prisma = require("../config/prisma");

async function backupSqliteDatabase(prefix) {
  const file = path.resolve(`${prefix}-${Date.now()}.sqlite`);
  await prisma.$executeRaw`VACUUM INTO ${file}`;
  return file;
}

module.exports = { backupSqliteDatabase };
