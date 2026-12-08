-- System triggers of the CRM workflows (automation engine).
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'MESSAGE_DELIVERED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'MESSAGE_READ';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'EMAIL_OPENED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'LINK_CLICKED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'BUTTON_CLICKED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'MESSAGE_REPLIED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'NO_RESPONSE';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'LEAD_SCORE_CHANGED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'COMMERCIAL_INTEREST_DETECTED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'PROPOSAL_SENT';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'PROPOSAL_ACCEPTED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'PROPOSAL_DECLINED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'GOAL_REACHED';
ALTER TYPE "CrmWorkflowTriggerType" ADD VALUE IF NOT EXISTS 'CONTRACT_EXPIRING';

-- CreateTable
CREATE TABLE "crm_workflow_trigger_deliveries" (
    "id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_workflow_trigger_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_workflow_trigger_deliveries_created_at_idx" ON "crm_workflow_trigger_deliveries"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "crm_workflow_trigger_deliveries_workflow_id_dedupe_key_key" ON "crm_workflow_trigger_deliveries"("workflow_id", "dedupe_key");
