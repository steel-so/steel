-- AlterTable
ALTER TABLE "crm_leads" ADD COLUMN "loss_reason" "CrmOpportunityLossReason",
ADD COLUMN "loss_detail" TEXT,
ADD COLUMN "loss_resume_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "crm_leads_workspace_id_loss_reason_idx" ON "crm_leads"("workspace_id", "loss_reason");
