-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_GOAL_PROGRESS';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_GOAL_REACHED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_GOAL_AT_RISK';

-- CreateEnum
CREATE TYPE "CrmGoalPeriodicity" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "CrmGoalScope" AS ENUM ('USER', 'TEAM');

-- CreateEnum
CREATE TYPE "CrmGoalMetric" AS ENUM ('LEADS_CAPTURED', 'LEADS_WORKED', 'LEADS_QUALIFIED', 'MEETINGS_DONE', 'PROPOSALS_SENT', 'CONTRACTS_SIGNED', 'CAMPAIGNS_SENT', 'SALES_WON', 'SALES_VALUE', 'MRR');

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "goal_notifications_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "goal_alert_thresholds" INTEGER[] DEFAULT ARRAY[50, 80, 100]::INTEGER[],
ADD COLUMN "goal_notify_managers" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "crm_goals" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT,
    "metric" "CrmGoalMetric" NOT NULL,
    "scope" "CrmGoalScope" NOT NULL DEFAULT 'USER',
    "owner_user_id" TEXT,
    "team_id" TEXT,
    "periodicity" "CrmGoalPeriodicity" NOT NULL,
    "target" DECIMAL(14,2) NOT NULL,
    "custom_starts_at" TIMESTAMP(3),
    "custom_ends_at" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "legacy_quota_id" TEXT,
    "created_by_id" TEXT NOT NULL,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "crm_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_goal_period_results" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "goal_id" TEXT NOT NULL,
    "metric" "CrmGoalMetric" NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "target" DECIMAL(14,2) NOT NULL,
    "achieved" DECIMAL(14,2) NOT NULL,
    "pct" INTEGER NOT NULL,
    "closed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_goal_period_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_goal_alerts" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "goal_id" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "threshold" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_goal_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crm_goals_legacy_quota_id_key" ON "crm_goals"("legacy_quota_id");

-- CreateIndex
CREATE INDEX "crm_goals_workspace_id_active_deleted_at_idx" ON "crm_goals"("workspace_id", "active", "deleted_at");

-- CreateIndex
CREATE INDEX "crm_goals_workspace_id_owner_user_id_idx" ON "crm_goals"("workspace_id", "owner_user_id");

-- CreateIndex
CREATE INDEX "crm_goals_team_id_idx" ON "crm_goals"("team_id");

-- CreateIndex
CREATE INDEX "crm_goal_period_results_workspace_id_period_start_idx" ON "crm_goal_period_results"("workspace_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "crm_goal_period_results_goal_id_period_start_key" ON "crm_goal_period_results"("goal_id", "period_start");

-- CreateIndex
CREATE INDEX "crm_goal_alerts_workspace_id_idx" ON "crm_goal_alerts"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_goal_alerts_goal_id_period_start_threshold_key" ON "crm_goal_alerts"("goal_id", "period_start", "threshold");

-- AddForeignKey
ALTER TABLE "crm_goals" ADD CONSTRAINT "crm_goals_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goals" ADD CONSTRAINT "crm_goals_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goals" ADD CONSTRAINT "crm_goals_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "whatsapp_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goals" ADD CONSTRAINT "crm_goals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goal_period_results" ADD CONSTRAINT "crm_goal_period_results_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goal_period_results" ADD CONSTRAINT "crm_goal_period_results_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "crm_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goal_alerts" ADD CONSTRAINT "crm_goal_alerts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_goal_alerts" ADD CONSTRAINT "crm_goal_alerts_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "crm_goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every quota becomes a SALES_VALUE goal bound to its month or
-- quarter (America/Sao_Paulo), linked back through legacy_quota_id.
INSERT INTO "crm_goals" (
    "id", "workspace_id", "metric", "scope", "owner_user_id", "periodicity",
    "target", "custom_starts_at", "custom_ends_at", "legacy_quota_id",
    "created_by_id", "updated_by_id", "created_at", "updated_at"
)
SELECT
    'cgq_' || q."id",
    q."workspace_id",
    'SALES_VALUE'::"CrmGoalMetric",
    'USER'::"CrmGoalScope",
    q."owner_id",
    CASE q."period" WHEN 'MONTH' THEN 'MONTHLY' ELSE 'QUARTERLY' END::"CrmGoalPeriodicity",
    q."target_amount",
    (q.first_day::timestamp AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC',
    ((q.first_day + CASE q."period" WHEN 'MONTH' THEN INTERVAL '1 month' ELSE INTERVAL '3 months' END)::timestamp AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC',
    q."id",
    q."created_by_id",
    q."updated_by_id",
    q."created_at",
    q."updated_at"
FROM (
    SELECT cq.*,
        CASE cq."period"
            WHEN 'MONTH' THEN to_date(cq."period_key" || '-01', 'YYYY-MM-DD')
            ELSE make_date(substr(cq."period_key", 1, 4)::int, (substr(cq."period_key", 7, 1)::int - 1) * 3 + 1, 1)
        END AS first_day
    FROM "crm_quotas" cq
    WHERE cq."target_amount" > 0
      AND ((cq."period" = 'MONTH' AND cq."period_key" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
        OR (cq."period" = 'QUARTER' AND cq."period_key" ~ '^[0-9]{4}-Q[1-4]$'))
) q;
