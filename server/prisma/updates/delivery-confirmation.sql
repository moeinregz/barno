CREATE TABLE IF NOT EXISTS `FreightIncrease` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `sender` VARCHAR(191) NOT NULL,
  `fromDate` VARCHAR(10) NOT NULL,
  `toDate` VARCHAR(10) NOT NULL,
  `percent` DOUBLE NOT NULL,
  `createdBy` INTEGER NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `FreightIncrease_sender_fromDate_key` (`sender`, `fromDate`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `BaseCustomer` ADD COLUMN `deliveryProofMethods` VARCHAR(40) NULL;

-- CreateTable
CREATE TABLE IF NOT EXISTS `DeliveryOtp` (
    `parcelId` INTEGER NOT NULL,
    `phone` VARCHAR(16) NOT NULL,
    `hash` VARCHAR(64) NOT NULL,
    `sentAt` DATETIME(3) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`parcelId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
