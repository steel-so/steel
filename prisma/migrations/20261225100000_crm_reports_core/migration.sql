-- AlterTable
ALTER TABLE "crm_campaigns" ADD COLUMN "investment_amount" DECIMAL(14,2),
ADD COLUMN "investment_currency" TEXT NOT NULL DEFAULT 'BRL';

-- CreateTable
CREATE TABLE "crm_report_entries" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "report_key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "crm_report_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_report_saved_views" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "report_key" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_report_saved_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_report_entries_workspace_id_deleted_at_idx" ON "crm_report_entries"("workspace_id", "deleted_at");

-- One live system entry per workspace and report (Prisma cannot declare a partial unique index).
CREATE UNIQUE INDEX "crm_report_entries_system_key" ON "crm_report_entries"("workspace_id", "report_key") WHERE "is_system" AND "deleted_at" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "crm_report_saved_views_workspace_id_user_id_report_key_key" ON "crm_report_saved_views"("workspace_id", "user_id", "report_key");

-- AddForeignKey
ALTER TABLE "crm_report_entries" ADD CONSTRAINT "crm_report_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_report_saved_views" ADD CONSTRAINT "crm_report_saved_views_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_report_saved_views" ADD CONSTRAINT "crm_report_saved_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
