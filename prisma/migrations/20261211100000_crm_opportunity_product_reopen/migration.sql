-- AlterTable
ALTER TABLE "crm_opportunities" ADD COLUMN "product_id" TEXT;

-- Backfill: primary product = first catalog line item of each opportunity.
UPDATE "crm_opportunities" o
SET "product_id" = li."product_id"
FROM (
    SELECT DISTINCT ON ("opportunity_id") "opportunity_id", "product_id"
    FROM "crm_opportunity_line_items"
    WHERE "product_id" IS NOT NULL
    ORDER BY "opportunity_id", "position" ASC, "created_at" ASC
) li
WHERE li."opportunity_id" = o."id";

-- CreateTable
CREATE TABLE "crm_opportunity_reopenings" (
    "id" TEXT NOT NULL,
    "opportunity_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "previous_stage_id" TEXT NOT NULL,
    "to_stage_id" TEXT NOT NULL,
    "reopened_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_opportunity_reopenings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_opportunities_lead_id_product_id_idx" ON "crm_opportunities"("lead_id", "product_id");

-- CreateIndex
CREATE INDEX "crm_opportunities_product_id_idx" ON "crm_opportunities"("product_id");

-- CreateIndex
CREATE INDEX "crm_opportunity_reopenings_opportunity_id_created_at_idx" ON "crm_opportunity_reopenings"("opportunity_id", "created_at");

-- CreateIndex
CREATE INDEX "crm_opportunity_reopenings_workspace_id_idx" ON "crm_opportunity_reopenings"("workspace_id");

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "crm_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunity_reopenings" ADD CONSTRAINT "crm_opportunity_reopenings_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunity_reopenings" ADD CONSTRAINT "crm_opportunity_reopenings_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunity_reopenings" ADD CONSTRAINT "crm_opportunity_reopenings_reopened_by_id_fkey" FOREIGN KEY ("reopened_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
