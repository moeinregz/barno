-- Apply once after the existing BasePerson/warehouse/default-carrier migrations.
CREATE TABLE IF NOT EXISTS `WarehouseOperatorAssignment` (
  `warehouseId` INT NOT NULL, `personId` INT NOT NULL,
  PRIMARY KEY (`warehouseId`, `personId`), INDEX `WarehouseOperatorAssignment_personId_idx` (`personId`),
  CONSTRAINT `WarehouseOperatorAssignment_warehouseId_fkey` FOREIGN KEY (`warehouseId`) REFERENCES `UnloadingWarehouse`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `WarehouseOperatorAssignment_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `BasePerson`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS `WarehouseCarrierAssignment` (
  `warehouseId` INT NOT NULL, `carrierCode` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`warehouseId`, `carrierCode`), INDEX `WarehouseCarrierAssignment_carrierCode_idx` (`carrierCode`),
  CONSTRAINT `WarehouseCarrierAssignment_warehouseId_fkey` FOREIGN KEY (`warehouseId`) REFERENCES `UnloadingWarehouse`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `WarehouseCarrierAssignment_carrierCode_fkey` FOREIGN KEY (`carrierCode`) REFERENCES `BaseCarrier`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `Parcel`
  ADD COLUMN `unloadingOperatorPersonId` INT NULL,
  ADD COLUMN `assignedCarrierCode` VARCHAR(191) NULL,
  ADD COLUMN `assignedCarrierId` INT NULL,
  ADD INDEX `Parcel_unloadingOperatorPersonId_idx` (`unloadingOperatorPersonId`),
  ADD INDEX `Parcel_assignedCarrierCode_idx` (`assignedCarrierCode`),
  ADD INDEX `Parcel_assignedCarrierId_idx` (`assignedCarrierId`);

INSERT INTO `WarehouseOperatorAssignment` (`warehouseId`, `personId`)
SELECT w.`id`, p.`id` FROM `UnloadingWarehouse` w INNER JOIN `BasePerson` p ON p.`id` = w.`personId`
LEFT JOIN `WarehouseOperatorAssignment` a ON a.`warehouseId` = w.`id` AND a.`personId` = p.`id`
WHERE a.`warehouseId` IS NULL;
INSERT INTO `WarehouseCarrierAssignment` (`warehouseId`, `carrierCode`)
SELECT w.`id`, c.`code` FROM `UnloadingWarehouse` w INNER JOIN `BaseCarrier` c ON c.`code` = w.`defaultCarrierCode`
LEFT JOIN `WarehouseCarrierAssignment` a ON a.`warehouseId` = w.`id` AND a.`carrierCode` = c.`code`
WHERE a.`warehouseId` IS NULL;
