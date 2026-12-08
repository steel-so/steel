-- Normaliza crm_leads.source para a lista fixa de origens (src/lib/crm-lead-origin.ts).
UPDATE "crm_leads" SET "source" = CASE
  WHEN lower("source") LIKE '%apollo%' THEN 'Apollo'
  WHEN lower("source") ~ '(importa|csv|arquivo|planilha|^api$)' THEN 'Importação de arquivo'
  WHEN lower("source") LIKE '%landing%' THEN 'Landing Pages'
  WHEN lower("source") ~ '(^form|formul|^site$|website)' THEN 'Formulário do site'
  WHEN lower("source") LIKE '%instagram%' AND lower("source") ~ '(ads|anúncio|anuncio)' THEN 'Meta Ads'
  WHEN lower("source") LIKE '%facebook%' AND lower("source") ~ '(ads|anúncio|anuncio)' THEN 'Meta Ads'
  WHEN lower("source") ~ '(meta ads|click-to-whatsapp)' THEN 'Meta Ads'
  WHEN lower("source") ~ '(google)' THEN 'Google Ads'
  WHEN lower("source") LIKE '%whatsapp%' THEN 'WhatsApp'
  WHEN lower("source") LIKE '%instagram%' THEN 'Instagram'
  WHEN lower("source") LIKE '%facebook%' THEN 'Facebook'
  WHEN lower("source") LIKE '%linkedin%' THEN 'LinkedIn'
  WHEN lower("source") LIKE '%tiktok%' THEN 'TikTok'
  WHEN lower("source") ~ '(indica)' THEN 'Indicação'
  ELSE 'Cadastro manual'
END
WHERE "source" IS NOT NULL
  AND "source" NOT IN ('Apollo','Importação de arquivo','Cadastro manual','Landing Pages','Formulário do site','WhatsApp','Instagram','Facebook','LinkedIn','TikTok','Google Ads','Meta Ads','Indicação');
