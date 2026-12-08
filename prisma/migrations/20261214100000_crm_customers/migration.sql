-- CreateEnum
CREATE TYPE "CrmCustomerStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "CrmCustomerContractStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELED', 'RENEWED');

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "customer_inactive_after_days" INTEGER NOT NULL DEFAULT 90;

-- CreateTable
CREATE TABLE "crm_customers" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "person_id" TEXT,
    "company_id" TEXT,
    "status" "CrmCustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "status_reason" TEXT,
    "status_changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status_auto" BOOLEAN NOT NULL DEFAULT false,
    "customer_since" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source_lead_id" TEXT,
    "account_owner_id" TEXT,
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_customers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crm_customers_person_or_company_check" CHECK ("person_id" IS NOT NULL OR "company_id" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "crm_customer_contracts" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "product_id" TEXT,
    "line_item_id" TEXT,
    "opportunity_id" TEXT,
    "name" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "billing_type" "CrmBillingType" NOT NULL DEFAULT 'ONE_TIME',
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3),
    "renewal_date" TIMESTAMP(3),
    "status" "CrmCustomerContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_customer_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_customers_workspace_id_status_idx" ON "crm_customers"("workspace_id", "status");

-- CreateIndex
CREATE INDEX "crm_customers_account_owner_id_idx" ON "crm_customers"("account_owner_id");

-- CreateIndex
CREATE INDEX "crm_customers_source_lead_id_idx" ON "crm_customers"("source_lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_customers_workspace_id_person_id_key" ON "crm_customers"("workspace_id", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_customers_workspace_id_company_id_key" ON "crm_customers"("workspace_id", "company_id");

-- CreateIndex
CREATE INDEX "crm_customer_contracts_workspace_id_status_idx" ON "crm_customer_contracts"("workspace_id", "status");

-- CreateIndex
CREATE INDEX "crm_customer_contracts_customer_id_status_idx" ON "crm_customer_contracts"("customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "crm_customer_contracts_customer_id_line_item_id_key" ON "crm_customer_contracts"("customer_id", "line_item_id");

-- AddForeignKey
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "crm_people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "crm_companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_source_lead_id_fkey" FOREIGN KEY ("source_lead_id") REFERENCES "crm_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customers" ADD CONSTRAINT "crm_customers_account_owner_id_fkey" FOREIGN KEY ("account_owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customer_contracts" ADD CONSTRAINT "crm_customer_contracts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "crm_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customer_contracts" ADD CONSTRAINT "crm_customer_contracts_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "crm_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customer_contracts" ADD CONSTRAINT "crm_customer_contracts_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "crm_opportunities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
