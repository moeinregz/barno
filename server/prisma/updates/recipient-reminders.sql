-- CreateTable
CREATE TABLE `ParcelReminder` (
    `userId` INTEGER NOT NULL,
    `parcelId` INTEGER NOT NULL,
    `intervalMinutes` INTEGER NOT NULL,
    `nextAt` DATETIME(3) NOT NULL,

    INDEX `ParcelReminder_nextAt_idx`(`nextAt`),
    INDEX `ParcelReminder_parcelId_idx`(`parcelId`),
    PRIMARY KEY (`userId`, `parcelId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ParcelReminder` ADD CONSTRAINT `ParcelReminder_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ParcelReminder` ADD CONSTRAINT `ParcelReminder_parcelId_fkey` FOREIGN KEY (`parcelId`) REFERENCES `Parcel`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

