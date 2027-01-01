-- BarnoLAN application SQL Server database ONLY. Choose BarnoCentral or
-- BarnoPilot explicitly in SSMS before running. Never target FoxPro's DB.
SET XACT_ABORT ON;
IF DB_NAME() NOT IN (N'BarnoCentral',N'BarnoPilot')
   OR OBJECT_ID(N'barno.Parcel',N'U') IS NULL
   OR COL_LENGTH(N'barno.Parcel',N'unloadCarryToSite') IS NULL
    THROW 51001, 'Select an existing BarnoCentral or BarnoPilot application database with barno.Parcel.', 1;
BEGIN TRY
    BEGIN TRAN;
    IF COL_LENGTH(N'barno.Parcel',N'receiverConsentedDeliveryFee') IS NULL
        ALTER TABLE [barno].[Parcel] ADD [receiverConsentedDeliveryFee] BIT NOT NULL
            CONSTRAINT [Parcel_receiverConsentedDeliveryFee_df] DEFAULT 0;
    IF COL_LENGTH(N'barno.Parcel',N'receiverConsentedUnloadingFee') IS NULL
        ALTER TABLE [barno].[Parcel] ADD [receiverConsentedUnloadingFee] BIT NOT NULL
            CONSTRAINT [Parcel_receiverConsentedUnloadingFee_df] DEFAULT 0;
    IF (SELECT COUNT(*) FROM sys.columns
        WHERE object_id=OBJECT_ID(N'barno.Parcel')
          AND name IN (N'receiverConsentedDeliveryFee',N'receiverConsentedUnloadingFee')
          AND TYPE_NAME(system_type_id)=N'bit' AND is_nullable=0) <> 2
        THROW 51002, 'Existing consent columns have incompatible types. No destructive correction performed.', 1;
    COMMIT TRAN;
    PRINT 'Barno recipient payment consent columns ready.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRAN;
    THROW;
END CATCH;
