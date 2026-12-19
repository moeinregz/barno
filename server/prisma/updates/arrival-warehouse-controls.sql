-- AlterTable
ALTER TABLE `UnloadingWarehouse` ADD COLUMN `acceptsReturns` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Parcel` ADD COLUMN `arrivalAmbassadorName` VARCHAR(191) NULL,
    ADD COLUMN `arrivalAmbassadorNote` TEXT NULL;

-- AlterTable
ALTER TABLE `BaseCustomer` ADD COLUMN `arrivalShowOutOfCity` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `arrivalShowPickupTrip` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `arrivalShowWaiting` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `BaseUnloading` ADD COLUMN `acceptsReturns` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `defaultForCity` BOOLEAN NOT NULL DEFAULT false;

