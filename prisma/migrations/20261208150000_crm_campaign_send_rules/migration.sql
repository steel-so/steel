CREATE TYPE "CrmCampaignPurpose" AS ENUM ('SALES', 'RELATIONSHIP');

ALTER TABLE "crm_campaigns"
  ADD COLUMN "first_channel" "CrmCampaignChannel" NOT NULL DEFAULT 'EMAIL',
  ADD COLUMN "purpose" "CrmCampaignPurpose" NOT NULL DEFAULT 'SALES',
  ADD COLUMN "product_id" TEXT,
  ADD COLUMN "max_attempts_per_lead" INTEGER,
  ADD COLUMN "stop_on_reply" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "fallback_campaign_id" TEXT,
  ADD COLUMN "fallback_after_days" INTEGER;

ALTER TABLE "crm_campaign_recipients" ADD COLUMN "handoff_at" TIMESTAMP(3);
