CREATE TYPE "CrmMailingListMemberStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BLOCKED');
CREATE TYPE "CrmMailingListTemperature" AS ENUM ('COLD', 'WARM', 'HOT');

ALTER TABLE "crm_mailing_lists"
  ADD COLUMN "rating" INTEGER,
  ADD COLUMN "archived_at" TIMESTAMP(3),
  ADD CONSTRAINT "crm_mailing_lists_rating_range" CHECK ("rating" IS NULL OR ("rating" >= 0 AND "rating" <= 10));

ALTER TABLE "crm_mailing_list_members"
  ADD COLUMN "lead_id" TEXT,
  ADD COLUMN "status" "CrmMailingListMemberStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "company" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "state" TEXT,
  ADD COLUMN "origin" TEXT,
  ADD COLUMN "temperature" "CrmMailingListTemperature",
  ADD COLUMN "lead_stage" "CrmLeadStage";

CREATE INDEX "crm_mailing_lists_workspace_id_archived_at_idx" ON "crm_mailing_lists"("workspace_id", "archived_at");
CREATE INDEX "crm_mailing_list_members_mailing_list_id_status_idx" ON "crm_mailing_list_members"("mailing_list_id", "status");
CREATE INDEX "crm_mailing_list_members_lead_id_idx" ON "crm_mailing_list_members"("lead_id");
