const isSqlServer = () => /^sqlserver:\/\//i.test(process.env.DATABASE_URL || "");
async function lockParcel(tx, id) {
  if (isSqlServer()) return tx.$queryRaw`SELECT id FROM [barno].[Parcel] WITH (UPDLOCK, HOLDLOCK) WHERE id = ${id}`;
  return tx.$queryRaw`SELECT id FROM Parcel WHERE id = ${id} FOR UPDATE`;
}
const saveJson = value => isSqlServer() && value != null ? JSON.stringify(value) : value;
const readJson = value => isSqlServer() && typeof value === "string" ? JSON.parse(value) : value;
module.exports = {isSqlServer,lockParcel,saveJson,readJson};
