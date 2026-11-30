ALTER TABLE "crm_leads" ADD COLUMN "company_id" TEXT;
ALTER TABLE "crm_opportunities" ADD COLUMN "lead_id" TEXT;

CREATE INDEX "crm_leads_company_id_idx" ON "crm_leads"("company_id");
CREATE INDEX "crm_opportunities_lead_id_idx" ON "crm_opportunities"("lead_id");

ALTER TABLE "crm_leads" ADD CONSTRAINT "crm_leads_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "crm_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "crm_opportunities" ADD CONSTRAINT "crm_opportunities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "crm_leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
