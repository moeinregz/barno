-- BarnoLAN SQL Server application DB only, or a compatible Barno SQL Server mirror. The FoxPro source database is not modified.
-- Requires pre-existing equivalent dbo tables, with BaseCarrier.code NVARCHAR(191).
SET XACT_ABORT ON;
IF OBJECT_ID(N'dbo.UnloadingWarehouse', N'U') IS NULL OR OBJECT_ID(N'dbo.BasePerson', N'U') IS NULL
 OR OBJECT_ID(N'dbo.BaseCarrier', N'U') IS NULL OR OBJECT_ID(N'dbo.Parcel', N'U') IS NULL
  THROW 50001, 'Barno application schema not present; do not run against FoxPro source.', 1;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.WarehouseOperatorAssignment',N'U') IS NULL
BEGIN
  CREATE TABLE dbo.WarehouseOperatorAssignment (
    warehouseId INT NOT NULL, personId INT NOT NULL,
    CONSTRAINT PK_WarehouseOperatorAssignment PRIMARY KEY (warehouseId,personId),
    CONSTRAINT FK_WarehouseOperatorAssignment_Warehouse FOREIGN KEY (warehouseId) REFERENCES dbo.UnloadingWarehouse(id),
    CONSTRAINT FK_WarehouseOperatorAssignment_Person FOREIGN KEY (personId) REFERENCES dbo.BasePerson(id)
  );
  CREATE INDEX IX_WarehouseOperatorAssignment_Person ON dbo.WarehouseOperatorAssignment(personId);
END;
IF OBJECT_ID(N'dbo.WarehouseCarrierAssignment',N'U') IS NULL
BEGIN
  CREATE TABLE dbo.WarehouseCarrierAssignment (
    warehouseId INT NOT NULL, carrierCode NVARCHAR(191) NOT NULL,
    CONSTRAINT PK_WarehouseCarrierAssignment PRIMARY KEY (warehouseId,carrierCode),
    CONSTRAINT FK_WarehouseCarrierAssignment_Warehouse FOREIGN KEY (warehouseId) REFERENCES dbo.UnloadingWarehouse(id),
    CONSTRAINT FK_WarehouseCarrierAssignment_Carrier FOREIGN KEY (carrierCode) REFERENCES dbo.BaseCarrier(code)
  );
  CREATE INDEX IX_WarehouseCarrierAssignment_Carrier ON dbo.WarehouseCarrierAssignment(carrierCode);
END;
IF COL_LENGTH('dbo.Parcel','unloadingOperatorPersonId') IS NULL
  ALTER TABLE dbo.Parcel ADD unloadingOperatorPersonId INT NULL;
IF COL_LENGTH('dbo.Parcel','assignedCarrierId') IS NULL
  ALTER TABLE dbo.Parcel ADD assignedCarrierId INT NULL;
IF COL_LENGTH('dbo.Parcel','assignedCarrierCode') IS NULL
  ALTER TABLE dbo.Parcel ADD assignedCarrierCode NVARCHAR(191) NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Parcel') AND name=N'Parcel_unloadingOperatorPersonId_idx')
  EXEC(N'CREATE INDEX Parcel_unloadingOperatorPersonId_idx ON dbo.Parcel(unloadingOperatorPersonId)');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Parcel') AND name=N'Parcel_assignedCarrierCode_idx')
  EXEC(N'CREATE INDEX Parcel_assignedCarrierCode_idx ON dbo.Parcel(assignedCarrierCode)');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.Parcel') AND name=N'Parcel_assignedCarrierId_idx')
  EXEC(N'CREATE INDEX Parcel_assignedCarrierId_idx ON dbo.Parcel(assignedCarrierId)');
EXEC(N'INSERT INTO dbo.WarehouseOperatorAssignment (warehouseId,personId)
SELECT w.id,p.id FROM dbo.UnloadingWarehouse w JOIN dbo.BasePerson p ON p.id=w.personId
WHERE NOT EXISTS (SELECT 1 FROM dbo.WarehouseOperatorAssignment a WHERE a.warehouseId=w.id AND a.personId=p.id)');
EXEC(N'INSERT INTO dbo.WarehouseCarrierAssignment (warehouseId,carrierCode)
SELECT w.id,c.code FROM dbo.UnloadingWarehouse w JOIN dbo.BaseCarrier c ON c.code=w.defaultCarrierCode
WHERE NOT EXISTS (SELECT 1 FROM dbo.WarehouseCarrierAssignment a WHERE a.warehouseId=w.id AND a.carrierCode=c.code)');
COMMIT TRANSACTION;
