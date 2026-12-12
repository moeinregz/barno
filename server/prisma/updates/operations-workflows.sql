-- AlterTable
ALTER TABLE `Parcel` ADD COLUMN `crmResponse` VARCHAR(20) NULL,
    ADD COLUMN `warehouseExitAt` DATETIME(3) NULL,
    ADD COLUMN `warehouseExitDriver` VARCHAR(191) NULL,
    ADD COLUMN `warehouseExitMode` VARCHAR(12) NULL;

-- CreateTable
CREATE TABLE `PettyCashAccount` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `balance` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PettyCashEntry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `accountId` INTEGER NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `location` VARCHAR(191) NULL,
    `source` VARCHAR(80) NULL,
    `requestKey` VARCHAR(36) NULL,
    `createdByUserId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PettyCashEntry_requestKey_key`(`requestKey`),
    INDEX `PettyCashEntry_source_idx`(`source`),
    INDEX `PettyCashEntry_accountId_id_idx`(`accountId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PettyCashEntry` ADD CONSTRAINT `PettyCashEntry_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `PettyCashAccount`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

