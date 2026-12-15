-- AlterTable
ALTER TABLE `UnloadingWarehouse` ADD COLUMN `ambassadorInfo` TEXT NULL,
    ADD COLUMN `cardNumber` VARCHAR(191) NULL,
    ADD COLUMN `cardOwner` VARCHAR(191) NULL,
    ADD COLUMN `cityKind` VARCHAR(191) NULL,
    ADD COLUMN `floorPercent` DOUBLE NULL,
    ADD COLUMN `lineSheba` VARCHAR(191) NULL,
    ADD COLUMN `originCarrier` VARCHAR(191) NULL,
    ADD COLUMN `phone` VARCHAR(191) NULL,
    ADD COLUMN `shebaNumber` VARCHAR(191) NULL,
    ADD COLUMN `shebaOwner` VARCHAR(191) NULL,
    ADD COLUMN `shortDesc` TEXT NULL,
    ADD COLUMN `tehranKeeperMobile` VARCHAR(191) NULL,
    ADD COLUMN `tehranKeeperName` VARCHAR(191) NULL,
    ADD COLUMN `tehranOperatorMobile` VARCHAR(191) NULL,
    ADD COLUMN `tehranOperatorName` VARCHAR(191) NULL,
    ADD COLUMN `tehranOperatorPhone` VARCHAR(191) NULL,
    ADD COLUMN `unloadCarrierName` VARCHAR(191) NULL,
    ADD COLUMN `unloadName` VARCHAR(191) NULL,
    ADD COLUMN `unloadOperatorName` VARCHAR(191) NULL;

-- Carry over old details only when the city identifies exactly one legacy record.
UPDATE `UnloadingWarehouse` AS warehouse
JOIN (
    SELECT currentWarehouse.id AS warehouseId, MIN(candidate.id) AS legacyId
    FROM `UnloadingWarehouse` AS currentWarehouse
    JOIN (
        SELECT city, COUNT(*) AS warehouseCount
        FROM `UnloadingWarehouse`
        GROUP BY city
    ) AS cityCounts ON cityCounts.city = currentWarehouse.city
    JOIN `BaseUnloading` AS candidate ON (
        TRIM(candidate.destCity) = CONCAT(currentWarehouse.city, ' - ', currentWarehouse.province)
        OR TRIM(candidate.destCity) = CONCAT(currentWarehouse.province, ' - ', currentWarehouse.city)
        OR (cityCounts.warehouseCount = 1 AND TRIM(candidate.destCity) = currentWarehouse.city)
    )
    GROUP BY currentWarehouse.id
    HAVING COUNT(*) = 1
) AS matchByCity ON matchByCity.warehouseId = warehouse.id
JOIN `BaseUnloading` AS legacy ON legacy.id = matchByCity.legacyId
SET warehouse.`ambassadorInfo` = COALESCE(warehouse.`ambassadorInfo`, legacy.`ambassadorInfo`),
    warehouse.`cardNumber` = COALESCE(warehouse.`cardNumber`, legacy.`cardNumber`),
    warehouse.`cardOwner` = COALESCE(warehouse.`cardOwner`, legacy.`cardOwner`),
    warehouse.`cityKind` = COALESCE(warehouse.`cityKind`, legacy.`cityKind`),
    warehouse.`floorPercent` = COALESCE(warehouse.`floorPercent`, legacy.`floorPercent`),
    warehouse.`lineSheba` = COALESCE(warehouse.`lineSheba`, legacy.`lineSheba`),
    warehouse.`originCarrier` = COALESCE(warehouse.`originCarrier`, legacy.`originCarrier`),
    warehouse.`phone` = COALESCE(warehouse.`phone`, legacy.`phone`),
    warehouse.`shebaNumber` = COALESCE(warehouse.`shebaNumber`, legacy.`shebaNumber`),
    warehouse.`shebaOwner` = COALESCE(warehouse.`shebaOwner`, legacy.`shebaOwner`),
    warehouse.`shortDesc` = COALESCE(warehouse.`shortDesc`, legacy.`shortDesc`),
    warehouse.`tehranKeeperMobile` = COALESCE(warehouse.`tehranKeeperMobile`, legacy.`tehranKeeperMobile`),
    warehouse.`tehranKeeperName` = COALESCE(warehouse.`tehranKeeperName`, legacy.`tehranKeeperName`),
    warehouse.`tehranOperatorMobile` = COALESCE(warehouse.`tehranOperatorMobile`, legacy.`tehranOperatorMobile`),
    warehouse.`tehranOperatorName` = COALESCE(warehouse.`tehranOperatorName`, legacy.`tehranOperatorName`),
    warehouse.`tehranOperatorPhone` = COALESCE(warehouse.`tehranOperatorPhone`, legacy.`tehranOperatorPhone`),
    warehouse.`unloadCarrierName` = COALESCE(warehouse.`unloadCarrierName`, legacy.`unloadCarrierName`),
    warehouse.`unloadName` = COALESCE(warehouse.`unloadName`, legacy.`unloadName`),
    warehouse.`unloadOperatorName` = COALESCE(warehouse.`unloadOperatorName`, legacy.`unloadOperatorName`);
