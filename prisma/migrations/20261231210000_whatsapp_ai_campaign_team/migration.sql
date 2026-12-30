ALTER TABLE "whatsapp_ai_campaigns" ALTER COLUMN "skip_no_whatsapp" SET DEFAULT true;

ALTER TABLE "whatsapp_ai_campaigns" ADD COLUMN "team_id" TEXT;

CREATE INDEX "whatsapp_ai_campaigns_team_id_idx" ON "whatsapp_ai_campaigns"("team_id");

ALTER TABLE "whatsapp_ai_campaigns" ADD CONSTRAINT "whatsapp_ai_campaigns_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "whatsapp_teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "whatsapp_ai_campaign_recipients" ADD COLUMN "opened_conversation" BOOLEAN NOT NULL DEFAULT false;
