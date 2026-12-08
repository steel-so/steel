-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_LEAD_STAGE_AUTOMATED';

-- CreateEnum
CREATE TYPE "CrmLeadStageEventMode" AS ENUM ('MANUAL', 'AUTOMATIC');

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN     "funnel_automation_disabled_events" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "funnel_automation_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "funnel_automation_max_per_lead_per_day" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "funnel_automation_max_stage" "CrmLeadStage" NOT NULL DEFAULT 'NEGOTIATION',
ADD COLUMN     "funnel_notify_owner" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "crm_lead_stage_events" (
    "id" TEXT NOT NULL,
    "lead_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "from_stage" "CrmLeadStage" NOT NULL,
    "to_stage" "CrmLeadStage" NOT NULL,
    "mode" "CrmLeadStageEventMode" NOT NULL,
    "event" TEXT,
    "source" TEXT NOT NULL,
    "ref_id" TEXT,
    "actor_id" TEXT,
    "previous_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reverted_at" TIMESTAMP(3),
    "reverted_by_id" TEXT,

    CONSTRAINT "crm_lead_stage_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_lead_stage_events_lead_id_created_at_idx" ON "crm_lead_stage_events"("lead_id", "created_at");

-- CreateIndex
CREATE INDEX "crm_lead_stage_events_lead_id_event_ref_id_idx" ON "crm_lead_stage_events"("lead_id", "event", "ref_id");

-- CreateIndex
CREATE INDEX "crm_lead_stage_events_workspace_id_idx" ON "crm_lead_stage_events"("workspace_id");

-- AddForeignKey
ALTER TABLE "crm_lead_stage_events" ADD CONSTRAINT "crm_lead_stage_events_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_lead_stage_events" ADD CONSTRAINT "crm_lead_stage_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_lead_stage_events" ADD CONSTRAINT "crm_lead_stage_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_lead_stage_events" ADD CONSTRAINT "crm_lead_stage_events_reverted_by_id_fkey" FOREIGN KEY ("reverted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
