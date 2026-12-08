-- CreateEnum
CREATE TYPE "CrmOpportunityLossReason" AS ENUM ('PRICE', 'COMPETITOR_HIRED', 'NO_BUDGET', 'NO_INTEREST', 'NO_RESPONSE', 'PRODUCT_MISMATCH', 'PROJECT_CANCELED', 'PROJECT_POSTPONED');

-- AlterTable
ALTER TABLE "crm_opportunities" ADD COLUMN "loss_reason" "CrmOpportunityLossReason",
ADD COLUMN "loss_detail" TEXT,
ADD COLUMN "loss_resume_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "crm_opportunity_reopenings" ADD COLUMN "previous_loss_reason" "CrmOpportunityLossReason",
ADD COLUMN "previous_loss_detail" TEXT;

-- CreateIndex
CREATE INDEX "crm_opportunities_workspace_id_loss_reason_idx" ON "crm_opportunities"("workspace_id", "loss_reason");
