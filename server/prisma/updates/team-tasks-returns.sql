-- AlterTable
ALTER TABLE `Parcel` ADD COLUMN `exitReportData` LONGTEXT NULL,
    ADD COLUMN `exitReportHidden` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `returnDetail` VARCHAR(191) NULL,
    ADD COLUMN `returnKind` VARCHAR(24) NULL;

-- CreateTable
CREATE TABLE `TaskMember` (
    `userId` INTEGER NOT NULL,
    `team` VARCHAR(24) NOT NULL,

    INDEX `TaskMember_team_idx`(`team`),
    PRIMARY KEY (`userId`, `team`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TeamTask` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `trackingCode` VARCHAR(191) NULL,
    `senderId` INTEGER NOT NULL,
    `senderName` VARCHAR(191) NOT NULL,
    `fromTeam` VARCHAR(24) NOT NULL,
    `toTeam` VARCHAR(24) NOT NULL,
    `assigneeId` INTEGER NULL,
    `assigneeName` VARCHAR(191) NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TeamTask_senderId_status_idx`(`senderId`, `status`),
    INDEX `TeamTask_toTeam_status_idx`(`toTeam`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaskEvent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `taskId` INTEGER NOT NULL,
    `authorId` INTEGER NOT NULL,
    `authorName` VARCHAR(191) NOT NULL,
    `action` VARCHAR(16) NOT NULL,
    `text` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TaskEvent_taskId_id_idx`(`taskId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `FundSettlement` (
    `kind` VARCHAR(24) NOT NULL,
    `partyKey` VARCHAR(120) NOT NULL,
    `scheduledAt` DATETIME(3) NOT NULL,
    `updatedBy` INTEGER NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `FundSettlement_scheduledAt_idx`(`scheduledAt`),
    PRIMARY KEY (`kind`, `partyKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `TaskEvent` ADD CONSTRAINT `TaskEvent_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `TeamTask`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
