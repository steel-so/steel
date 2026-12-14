-- AlterTable
-- Nullable, no default: a metadata-only change (no table rewrite, no long lock).
-- Campaigns that already exist keep NULL = the provider pace they run at today.
ALTER TABLE "crm_campaigns" ADD COLUMN "send_interval_seconds" INTEGER;
