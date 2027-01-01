// Apply only to a copy of the SQL Server Prisma schema bundled with BarnoLAN.
const fs = require("node:fs");
const [source, output] = process.argv.slice(2);
if (!source || !output) throw new Error("Usage: node port-warehouse-assignments-sqlserver.cjs <input.prisma> <output.prisma>");
let schema = fs.readFileSync(source, "utf8");
if (!/provider\s*=\s*"sqlserver"/.test(schema) || /model WarehouseOperatorAssignment\s*\{/.test(schema)) {
  throw new Error("Expected an unmodified Barno SQL Server schema");
}
for (const [model, field] of Object.entries({
  UnloadingWarehouse: "operatorAssignments WarehouseOperatorAssignment[]\n  carrierAssignments WarehouseCarrierAssignment[]",
  BasePerson: "warehouseOperatorAssignments WarehouseOperatorAssignment[]",
  BaseCarrier: "warehouseCarrierAssignments WarehouseCarrierAssignment[]",
  Parcel: "unloadingOperatorPersonId Int?\n  assignedCarrierCode String? @db.NVarChar(191)\n  assignedCarrierId Int?\n  @@index([unloadingOperatorPersonId])\n  @@index([assignedCarrierCode])\n  @@index([assignedCarrierId])",
})) {
  const marker = `model ${model} {`;
  if (!schema.includes(marker)) throw new Error(`Missing ${model}`);
  schema = schema.replace(marker, marker + "\n  " + field);
}
schema += `
model WarehouseOperatorAssignment {
  warehouseId Int
  personId Int
  warehouse UnloadingWarehouse @relation(fields: [warehouseId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "FK_WarehouseOperatorAssignment_Warehouse")
  person BasePerson @relation(fields: [personId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "FK_WarehouseOperatorAssignment_Person")
  @@id([warehouseId, personId], map: "PK_WarehouseOperatorAssignment")
  @@index([personId], map: "IX_WarehouseOperatorAssignment_Person")
}
model WarehouseCarrierAssignment {
  warehouseId Int
  carrierCode String @db.NVarChar(191)
  warehouse UnloadingWarehouse @relation(fields: [warehouseId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "FK_WarehouseCarrierAssignment_Warehouse")
  carrier BaseCarrier @relation(fields: [carrierCode], references: [code], onDelete: NoAction, onUpdate: NoAction, map: "FK_WarehouseCarrierAssignment_Carrier")
  @@id([warehouseId, carrierCode], map: "PK_WarehouseCarrierAssignment")
  @@index([carrierCode], map: "IX_WarehouseCarrierAssignment_Carrier")
}
`;
fs.writeFileSync(output, schema, {flag:"wx"});
