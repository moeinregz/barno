-- AlterTable
ALTER TABLE `Invoice` ADD COLUMN `pickupContractId` INTEGER NULL,
    ADD COLUMN `pickupDriver` VARCHAR(191) NULL,
    ADD COLUMN `pickupPlate` VARCHAR(191) NULL,
    ADD COLUMN `pickupSite` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Parcel` ADD COLUMN `pickupSender` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `TicketReminder` ADD COLUMN `repeatMinutes` INTEGER NULL;

-- AlterTable
ALTER TABLE `TeamTask` ADD COLUMN `dueAt` DATETIME(3) NULL,
    ADD COLUMN `nextAlarm` DATETIME(3) NULL,
    ADD COLUMN `repeatMinutes` INTEGER NULL;

-- CreateTable
CREATE TABLE `PickupContract` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `driver` VARCHAR(191) NOT NULL,
    `plate` VARCHAR(191) NULL,
    `site` VARCHAR(191) NULL,
    `unit` INTEGER NOT NULL,
    `rates` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DeadlineRule` (
    `team` VARCHAR(24) NOT NULL,
    `enabled` BOOLEAN NOT NULL,
    `days` INTEGER NOT NULL,
    `clock` VARCHAR(5) NOT NULL,
    `minutes` INTEGER NOT NULL,
    `nextAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`team`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Invoice_pickupContractId_idx` ON `Invoice`(`pickupContractId`);

-- CreateIndex
CREATE INDEX `TeamTask_nextAlarm_idx` ON `TeamTask`(`nextAlarm`);
