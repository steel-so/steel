-- CreateEnum
CREATE TYPE "CrmCustomerEnrollmentSource" AS ENUM ('AUDIENCE', 'WINBACK');

-- AlterTable
ALTER TABLE "crm_settings" ADD COLUMN "customer_winback_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "customer_winback_campaign_id" TEXT;

-- AlterTable
ALTER TABLE "crm_campaign_recipients" ADD COLUMN "customer_id" TEXT;

-- CreateTable
CREATE TABLE "crm_customer_campaign_enrollments" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "source" "CrmCustomerEnrollmentSource" NOT NULL,
    "customer_status" "CrmCustomerStatus" NOT NULL,
    "enrolled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_customer_campaign_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_customer_campaign_enrollments_workspace_id_customer_id_idx" ON "crm_customer_campaign_enrollments"("workspace_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "crm_customer_campaign_enrollments_campaign_id_customer_id_key" ON "crm_customer_campaign_enrollments"("campaign_id", "customer_id");

-- CreateIndex
CREATE INDEX "crm_campaign_recipients_customer_id_idx" ON "crm_campaign_recipients"("customer_id");

-- AddForeignKey
ALTER TABLE "crm_customer_campaign_enrollments" ADD CONSTRAINT "crm_customer_campaign_enrollments_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "crm_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_customer_campaign_enrollments" ADD CONSTRAINT "crm_customer_campaign_enrollments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "crm_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
