-- AlterTable
ALTER TABLE `UnloadingWarehouse` ADD COLUMN `defaultCarrierCode` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `BaseUnloading` ADD COLUMN `defaultCarrierCode` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `UnloadingWarehouse_defaultCarrierCode_idx` ON `UnloadingWarehouse`(`defaultCarrierCode`);

-- CreateIndex
CREATE INDEX `BaseUnloading_defaultCarrierCode_idx` ON `BaseUnloading`(`defaultCarrierCode`);

-- AddForeignKey
ALTER TABLE `UnloadingWarehouse` ADD CONSTRAINT `UnloadingWarehouse_defaultCarrierCode_fkey` FOREIGN KEY (`defaultCarrierCode`) REFERENCES `BaseCarrier`(`code`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BaseUnloading` ADD CONSTRAINT `BaseUnloading_defaultCarrierCode_fkey` FOREIGN KEY (`defaultCarrierCode`) REFERENCES `BaseCarrier`(`code`) ON DELETE SET NULL ON UPDATE CASCADE;
