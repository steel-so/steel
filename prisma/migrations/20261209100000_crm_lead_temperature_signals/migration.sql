-- AlterEnum
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'lead_viewed';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'lead_clicked';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'lead_replied';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'product_interest';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'info_requested';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'price_requested';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'demo_requested';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'proposal_requested';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'no_interaction';
ALTER TYPE "CrmLeadRuleField" ADD VALUE 'commercial_refusal';

-- CreateEnum
CREATE TYPE "CrmLeadTemperature" AS ENUM ('COLD', 'WARM', 'HOT', 'QUALIFIED');

-- AlterTable
ALTER TABLE "crm_leads" ADD COLUMN "temperature" "CrmLeadTemperature" NOT NULL DEFAULT 'COLD',
ADD COLUMN "temperature_manual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "score_manual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "last_interaction_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "crm_lead_signals" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "lead_id" TEXT NOT NULL,
    "kind" "CrmLeadRuleField" NOT NULL,
    "event_key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "excerpt" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_lead_signals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crm_lead_signals_lead_id_kind_event_key_key" ON "crm_lead_signals"("lead_id", "kind", "event_key");
CREATE INDEX "crm_lead_signals_lead_id_created_at_idx" ON "crm_lead_signals"("lead_id", "created_at");
CREATE INDEX "crm_lead_signals_workspace_id_idx" ON "crm_lead_signals"("workspace_id");

-- AddForeignKey
ALTER TABLE "crm_lead_signals" ADD CONSTRAINT "crm_lead_signals_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
