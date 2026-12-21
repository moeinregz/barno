-- AlterTable
ALTER TABLE `Parcel` ADD COLUMN `financeTerms` TEXT NULL,
    ADD COLUMN `postCollector` VARCHAR(191) NULL,
    ADD COLUMN `postReceivedAmount` DOUBLE NULL,
    ADD COLUMN `postReceivedAt` DATETIME(3) NULL,
    ADD COLUMN `postReceivedBy` INTEGER NULL,
    ADD COLUMN `receiptUserId` INTEGER NULL;

-- AlterTable
ALTER TABLE `BaseCustomer` ADD COLUMN `clearancePercent` DOUBLE NULL,
    ADD COLUMN `freightRise` DOUBLE NULL,
    ADD COLUMN `perReceiverCost` DOUBLE NULL,
    ADD COLUMN `routingRules` TEXT NULL,
    ADD COLUMN `taxPercent` DOUBLE NULL;

-- AlterTable
ALTER TABLE `BaseFreightRate` ADD COLUMN `returnFreight` DOUBLE NULL;

-- AlterTable
ALTER TABLE `BaseCarrierContract` ADD COLUMN `fromDate` VARCHAR(191) NULL,
    ADD COLUMN `personId` INTEGER NULL,
    ADD COLUMN `risePercent` DOUBLE NULL,
    ADD COLUMN `toDate` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `StaffReward` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `duty` VARCHAR(191) NOT NULL,
    `province` VARCHAR(191) NOT NULL,
    `starts` VARCHAR(191) NOT NULL,
    `ends` VARCHAR(191) NOT NULL,
    `unit` DOUBLE NOT NULL,
    `terminal` DOUBLE NOT NULL,
    `address` DOUBLE NOT NULL,
    `threshold` DOUBLE NOT NULL,
    `bonus` DOUBLE NOT NULL,
    `fixedCost` DOUBLE NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProviderReading` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `provider` VARCHAR(191) NOT NULL,
    `balance` DOUBLE NOT NULL,
    `charge` DOUBLE NOT NULL,
    `unit` DOUBLE NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
