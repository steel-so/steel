-- CreateEnum
CREATE TYPE "CrmOpportunityKind" AS ENUM ('NEW_BUSINESS', 'UPSELL', 'CROSS_SELL', 'RENEWAL');

-- CreateEnum
CREATE TYPE "CrmRenewalStatus" AS ENUM ('PENDING', 'IN_NEGOTIATION', 'RENEWED', 'NOT_RENEWED', 'CHURNED');

-- CreateEnum
CREATE TYPE "CrmProductRelationKind" AS ENUM ('COMPLEMENT', 'UPGRADE', 'CROSS_SELL');

-- AlterTable
ALTER TABLE "crm_opportunities" ADD COLUMN "kind" "CrmOpportunityKind" NOT NULL DEFAULT 'NEW_BUSINESS',
ADD COLUMN "customer_id" TEXT,
ADD COLUMN "renewal_contract_id" TEXT,
ADD COLUMN "renewal_term_end" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "crm_customer_contracts" ADD COLUMN "renewal_status" "CrmRenewalStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "churn_reason" TEXT,
ADD COLUMN "renewal_resolved_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "renewal_lead_days" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN "renewal_auto_create_opportunity" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "crm_product_relations" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "related_product_id" TEXT NOT NULL,
    "relation" "CrmProductRelationKind" NOT NULL,
    "min_contract_age_days" INTEGER,
    "note" TEXT,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_product_relations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_opportunities_customer_id_idx" ON "crm_opportunities"("customer_id");

-- CreateIndex
CREATE INDEX "crm_opportunities_workspace_id_kind_idx" ON "crm_opportunities"("workspace_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "crm_opportunities_renewal_contract_id_renewal_term_end_key" ON "crm_opportunities"("renewal_contract_id", "renewal_term_end");

-- CreateIndex
CREATE INDEX "crm_customer_contracts_workspace_id_renewal_status_idx" ON "crm_customer_contracts"("workspace_id", "renewal_status");

-- CreateIndex
CREATE INDEX "crm_product_relations_workspace_id_idx" ON "crm_product_relations"("workspace_id");

-- CreateIndex
CREATE INDEX "crm_product_relations_related_product_id_idx" ON "crm_product_relations"("related_product_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_product_relations_product_id_related_product_id_relation_key" ON "crm_product_relations"("product_id", "related_product_id", "relation");

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "crm_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_renewal_contract_id_fkey" FOREIGN KEY ("renewal_contract_id") REFERENCES "crm_customer_contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_product_relations" ADD CONSTRAINT "crm_product_relations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_product_relations" ADD CONSTRAINT "crm_product_relations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "crm_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_product_relations" ADD CONSTRAINT "crm_product_relations_related_product_id_fkey" FOREIGN KEY ("related_product_id") REFERENCES "crm_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_product_relations" ADD CONSTRAINT "crm_product_relations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
