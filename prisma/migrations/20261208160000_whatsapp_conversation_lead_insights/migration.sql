ALTER TABLE "whatsapp_conversations"
  ADD COLUMN "lead_id" TEXT,
  ADD COLUMN "crm_campaign_id" TEXT,
  ADD COLUMN "ai_insights" JSONB,
  ADD COLUMN "ai_insights_at" TIMESTAMP(3);

CREATE INDEX "whatsapp_conversations_lead_id_idx" ON "whatsapp_conversations"("lead_id");
CREATE INDEX "whatsapp_conversations_crm_campaign_id_idx" ON "whatsapp_conversations"("crm_campaign_id");

ALTER TABLE "whatsapp_conversations"
  ADD CONSTRAINT "whatsapp_conversations_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "whatsapp_conversations_crm_campaign_id_fkey" FOREIGN KEY ("crm_campaign_id") REFERENCES "crm_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;
