-- CreateEnum
CREATE TYPE "CrmNotificationEventStatus" AS ENUM ('DELIVERED', 'DIGESTED', 'DEFERRED');

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_LEAD_QUALIFIED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_OPPORTUNITY_CREATED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_COMMERCIAL_INTEREST_AI';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_STAGE_AUTO_CHANGED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_LEAD_REPLIED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_PROPOSAL_PENDING';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_SALE_WON';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_GOAL_DEADLINE_NEAR';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_GOAL_REACHED';
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_NOTIFICATION_DIGEST';

-- AlterTable
ALTER TABLE "crm_settings"
    ADD COLUMN "crm_notifications_enabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "disabled_notification_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "mandatory_notification_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "crm_notification_daily_cap_per_user" INTEGER NOT NULL DEFAULT 50,
    ADD COLUMN "crm_notification_quiet_start" TEXT,
    ADD COLUMN "crm_notification_quiet_end" TEXT,
    ADD COLUMN "notify_managers_on_stage_auto" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "proposal_pending_days" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "crm_notification_preferences" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "in_app" BOOLEAN NOT NULL DEFAULT true,
    "email" BOOLEAN,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_notification_events" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "window_key" TEXT NOT NULL,
    "status" "CrmNotificationEventStatus" NOT NULL,
    "in_app" BOOLEAN NOT NULL DEFAULT true,
    "email" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT,
    "deliver_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_notification_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_notification_preferences_workspace_id_kind_idx" ON "crm_notification_preferences"("workspace_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "crm_notification_preferences_user_id_workspace_id_kind_key" ON "crm_notification_preferences"("user_id", "workspace_id", "kind");

-- CreateIndex
CREATE INDEX "crm_notification_events_user_id_workspace_id_status_created_at_idx" ON "crm_notification_events"("user_id", "workspace_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "crm_notification_events_status_deliver_at_idx" ON "crm_notification_events"("status", "deliver_at");

-- CreateIndex
CREATE UNIQUE INDEX "crm_notification_events_user_id_kind_entity_id_window_key_key" ON "crm_notification_events"("user_id", "kind", "entity_id", "window_key");

-- AddForeignKey
ALTER TABLE "crm_notification_preferences" ADD CONSTRAINT "crm_notification_preferences_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_notification_preferences" ADD CONSTRAINT "crm_notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_notification_events" ADD CONSTRAINT "crm_notification_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_notification_events" ADD CONSTRAINT "crm_notification_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The two catalog kinds that already existed as CRM_* (lead assigned and the
-- overdue task reminder) used to be muted on the generic preferences; carry
-- those mutes over so a muted user stays muted.
INSERT INTO "crm_notification_preferences" ("id", "user_id", "workspace_id", "kind", "in_app", "updated_at")
SELECT gen_random_uuid()::text, "user_id", "workspace_id",
       CASE "kind"::text WHEN 'CRM_LEAD_ASSIGNED' THEN 'LEAD_ASSIGNED' ELSE 'FOLLOWUP_OVERDUE' END,
       false, CURRENT_TIMESTAMP
FROM "notification_preferences"
WHERE "in_app" = false AND "kind"::text IN ('CRM_LEAD_ASSIGNED', 'CRM_TASK_DUE')
ON CONFLICT DO NOTHING;
