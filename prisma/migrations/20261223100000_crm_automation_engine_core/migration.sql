-- AlterEnum: DEACTIVATED becomes PAUSED, CANCELED is new (irreversible).
ALTER TYPE "CrmWorkflowStatus" RENAME VALUE 'DEACTIVATED' TO 'PAUSED';
ALTER TYPE "CrmWorkflowStatus" ADD VALUE 'CANCELED';

-- AlterEnum
ALTER TYPE "CrmWorkflowRunStatus" ADD VALUE 'SKIPPED';

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_WORKFLOW_NOTICE';

-- CreateEnum
CREATE TYPE "CrmWorkflowInFlightPolicy" AS ENUM ('KEEP', 'HOLD');

-- AlterTable
ALTER TABLE "crm_workflows" ADD COLUMN "paused_at" TIMESTAMP(3),
ADD COLUMN "in_flight_policy" "CrmWorkflowInFlightPolicy" NOT NULL DEFAULT 'KEEP',
ADD COLUMN "canceled_at" TIMESTAMP(3),
ADD COLUMN "canceled_by_id" TEXT,
ADD COLUMN "archived_at" TIMESTAMP(3),
ADD COLUMN "duplicated_from_id" TEXT;

-- AlterTable
ALTER TABLE "crm_workflow_versions" ADD COLUMN "created_by_id" TEXT,
ADD COLUMN "change_note" TEXT,
ADD COLUMN "published_at" TIMESTAMP(3),
ADD COLUMN "restored_from_version" INTEGER;

-- Versions already published keep the date they were last touched.
UPDATE "crm_workflow_versions"
SET "published_at" = "updated_at"
WHERE "status" IN ('ACTIVE', 'ARCHIVED');

-- AlterTable
ALTER TABLE "crm_workflow_runs" ADD COLUMN "trigger_event" TEXT,
ADD COLUMN "entity_type" TEXT,
ADD COLUMN "entity_id" TEXT,
ADD COLUMN "entity_label" TEXT,
ADD COLUMN "held" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "outcome" TEXT,
ADD COLUMN "rerun_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "crm_workflow_run_steps" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "workflow_run_retention_days" INTEGER NOT NULL DEFAULT 90;

-- CreateIndex
CREATE INDEX "crm_workflow_runs_workflow_id_entity_type_entity_id_idx" ON "crm_workflow_runs"("workflow_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "crm_workflow_runs_created_at_idx" ON "crm_workflow_runs"("created_at");
