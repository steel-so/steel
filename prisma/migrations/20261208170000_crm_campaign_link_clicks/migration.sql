CREATE TABLE "crm_campaign_link_clicks" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "clicked_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "crm_campaign_link_clicks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "crm_campaign_link_clicks_campaign_id_clicked_at_idx" ON "crm_campaign_link_clicks"("campaign_id", "clicked_at");
CREATE INDEX "crm_campaign_link_clicks_campaign_id_url_idx" ON "crm_campaign_link_clicks"("campaign_id", "url");
CREATE INDEX "crm_campaign_link_clicks_recipient_id_clicked_at_idx" ON "crm_campaign_link_clicks"("recipient_id", "clicked_at");

ALTER TABLE "crm_campaign_link_clicks" ADD CONSTRAINT "crm_campaign_link_clicks_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "crm_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_campaign_link_clicks" ADD CONSTRAINT "crm_campaign_link_clicks_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "crm_campaign_recipients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "crm_newsletter_link_clicks" ADD COLUMN "ip_address" TEXT, ADD COLUMN "user_agent" TEXT;
ALTER TABLE "crm_newsletter_welcome_link_clicks" ADD COLUMN "ip_address" TEXT, ADD COLUMN "user_agent" TEXT;
