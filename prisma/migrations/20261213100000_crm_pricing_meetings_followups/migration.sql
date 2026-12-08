-- AlterEnum
ALTER TYPE "CrmCatalogItemKind" ADD VALUE 'PLAN';

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'CRM_MEETING_REMINDER';

-- CreateEnum
CREATE TYPE "CrmTaskKind" AS ENUM ('TASK', 'FOLLOW_UP', 'MEETING');

-- CreateEnum
CREATE TYPE "CrmCalendarEventKind" AS ENUM ('MEETING', 'DEMO');

-- CreateEnum
CREATE TYPE "CrmCalendarEventStatus" AS ENUM ('SCHEDULED', 'DONE', 'CANCELED');

-- AlterTable
ALTER TABLE "crm_tasks" ADD COLUMN "lead_id" TEXT,
ADD COLUMN "kind" "CrmTaskKind" NOT NULL DEFAULT 'TASK';

-- AlterTable
ALTER TABLE "crm_calendar_events" ADD COLUMN "lead_id" TEXT,
ADD COLUMN "lead_meeting_id" TEXT,
ADD COLUMN "kind" "CrmCalendarEventKind" NOT NULL DEFAULT 'MEETING',
ADD COLUMN "status" "CrmCalendarEventStatus" NOT NULL DEFAULT 'SCHEDULED',
ADD COLUMN "format" "CrmLeadMeetingFormat",
ADD COLUMN "location" TEXT,
ADD COLUMN "owner_id" TEXT;

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "close_date_warning_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "close_date_late_stage_probability" INTEGER NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "crm_price_lists" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "valid_from" TIMESTAMP(3),
    "valid_until" TIMESTAMP(3),
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "crm_price_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_price_list_items" (
    "id" TEXT NOT NULL,
    "price_list_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "price" DECIMAL(14,2) NOT NULL,
    "valid_from" TIMESTAMP(3),
    "valid_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_price_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_price_lists_workspace_id_idx" ON "crm_price_lists"("workspace_id");

-- CreateIndex
CREATE INDEX "crm_price_lists_deleted_at_idx" ON "crm_price_lists"("deleted_at");

-- CreateIndex
CREATE INDEX "crm_price_list_items_product_id_idx" ON "crm_price_list_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_price_list_items_price_list_id_product_id_key" ON "crm_price_list_items"("price_list_id", "product_id");

-- CreateIndex
CREATE INDEX "crm_tasks_lead_id_idx" ON "crm_tasks"("lead_id");

-- CreateIndex
CREATE INDEX "crm_tasks_workspace_id_kind_due_date_idx" ON "crm_tasks"("workspace_id", "kind", "due_date");

-- CreateIndex
CREATE INDEX "crm_calendar_events_lead_id_starts_at_idx" ON "crm_calendar_events"("lead_id", "starts_at");

-- CreateIndex
CREATE INDEX "crm_calendar_events_workspace_id_kind_status_starts_at_idx" ON "crm_calendar_events"("workspace_id", "kind", "status", "starts_at");

-- AddForeignKey
ALTER TABLE "crm_price_lists" ADD CONSTRAINT "crm_price_lists_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_price_lists" ADD CONSTRAINT "crm_price_lists_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_price_list_items" ADD CONSTRAINT "crm_price_list_items_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "crm_price_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_price_list_items" ADD CONSTRAINT "crm_price_list_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "crm_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_tasks" ADD CONSTRAINT "crm_tasks_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_calendar_events" ADD CONSTRAINT "crm_calendar_events_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_calendar_events" ADD CONSTRAINT "crm_calendar_events_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
