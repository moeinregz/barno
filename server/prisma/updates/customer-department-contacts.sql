-- AlterTable
ALTER TABLE `BaseCustomer` ADD COLUMN `financeContactName` VARCHAR(191) NULL,
    ADD COLUMN `financeContactPhone` VARCHAR(191) NULL,
    ADD COLUMN `financeContactRole` VARCHAR(191) NULL,
    ADD COLUMN `operationsContactName` VARCHAR(191) NULL,
    ADD COLUMN `operationsContactPhone` VARCHAR(191) NULL,
    ADD COLUMN `operationsContactRole` VARCHAR(191) NULL,
    ADD COLUMN `otherContactName` VARCHAR(191) NULL,
    ADD COLUMN `otherContactPhone` VARCHAR(191) NULL,
    ADD COLUMN `otherContactRole` VARCHAR(191) NULL,
    ADD COLUMN `registrationContactName` VARCHAR(191) NULL,
    ADD COLUMN `registrationContactPhone` VARCHAR(191) NULL,
    ADD COLUMN `registrationContactRole` VARCHAR(191) NULL,
    ADD COLUMN `supportContactName` VARCHAR(191) NULL,
    ADD COLUMN `supportContactPhone` VARCHAR(191) NULL,
    ADD COLUMN `supportContactRole` VARCHAR(191) NULL;

