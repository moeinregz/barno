-- Add only; no existing amounts or payment records are modified.
-- False means no explicit customer-paid consent has been recorded.
ALTER TABLE `Parcel`
  ADD COLUMN `receiverConsentedDeliveryFee` BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN `receiverConsentedUnloadingFee` BOOLEAN NOT NULL DEFAULT FALSE;
