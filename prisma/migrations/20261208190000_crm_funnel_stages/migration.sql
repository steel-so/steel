-- Funnel stages: RECEIVED, QUALIFIED, IN_SERVICE, DEMO_SCHEDULED, DEMO_DONE,
-- PROPOSAL_SENT, NEGOTIATION, AWAITING_APPROVAL, WON, LOST.
-- Old -> new: IN_CONTACT -> IN_SERVICE, OPPORTUNITY -> NEGOTIATION,
-- PROPOSAL -> PROPOSAL_SENT, CLOSED + close_result WON -> WON, any other
-- CLOSED -> LOST. RECEIVED and QUALIFIED keep their names.

CREATE TYPE "CrmLeadStage_new" AS ENUM (
  'RECEIVED',
  'QUALIFIED',
  'IN_SERVICE',
  'DEMO_SCHEDULED',
  'DEMO_DONE',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'AWAITING_APPROVAL',
  'WON',
  'LOST'
);

ALTER TABLE "crm_leads" ALTER COLUMN "stage" DROP DEFAULT;
ALTER TABLE "crm_settings" ALTER COLUMN "lead_reopen_stage" DROP DEFAULT;

ALTER TABLE "crm_leads"
  ALTER COLUMN "stage" TYPE "CrmLeadStage_new"
  USING (
    CASE "stage"::text
      WHEN 'IN_CONTACT' THEN 'IN_SERVICE'
      WHEN 'OPPORTUNITY' THEN 'NEGOTIATION'
      WHEN 'PROPOSAL' THEN 'PROPOSAL_SENT'
      WHEN 'CLOSED' THEN (CASE WHEN "close_result"::text = 'WON' THEN 'WON' ELSE 'LOST' END)
      ELSE "stage"::text
    END
  )::"CrmLeadStage_new";

ALTER TABLE "crm_lead_reopenings"
  ALTER COLUMN "to_stage" TYPE "CrmLeadStage_new"
  USING (
    CASE "to_stage"::text
      WHEN 'IN_CONTACT' THEN 'IN_SERVICE'
      WHEN 'OPPORTUNITY' THEN 'NEGOTIATION'
      WHEN 'PROPOSAL' THEN 'PROPOSAL_SENT'
      WHEN 'CLOSED' THEN 'LOST'
      ELSE "to_stage"::text
    END
  )::"CrmLeadStage_new";

ALTER TABLE "crm_settings"
  ALTER COLUMN "lead_reopen_stage" TYPE "CrmLeadStage_new"
  USING (
    CASE "lead_reopen_stage"::text
      WHEN 'IN_CONTACT' THEN 'IN_SERVICE'
      WHEN 'OPPORTUNITY' THEN 'NEGOTIATION'
      WHEN 'PROPOSAL' THEN 'PROPOSAL_SENT'
      WHEN 'CLOSED' THEN 'RECEIVED'
      ELSE "lead_reopen_stage"::text
    END
  )::"CrmLeadStage_new";

-- Mailing list members keep the lead's stage as a snapshot. CLOSED follows the
-- linked lead (already converted to WON/LOST above), LOST when it has none.
ALTER TABLE "crm_mailing_list_members"
  ALTER COLUMN "lead_stage" TYPE TEXT USING "lead_stage"::text;

UPDATE "crm_mailing_list_members" AS m
  SET "lead_stage" = CASE
    WHEN m."lead_stage" = 'IN_CONTACT' THEN 'IN_SERVICE'
    WHEN m."lead_stage" = 'OPPORTUNITY' THEN 'NEGOTIATION'
    WHEN m."lead_stage" = 'PROPOSAL' THEN 'PROPOSAL_SENT'
    ELSE COALESCE((SELECT l."stage"::text FROM "crm_leads" l WHERE l."id" = m."lead_id" AND l."stage"::text IN ('WON', 'LOST')), 'LOST')
  END
  WHERE m."lead_stage" IN ('IN_CONTACT', 'OPPORTUNITY', 'PROPOSAL', 'CLOSED');

ALTER TABLE "crm_mailing_list_members"
  ALTER COLUMN "lead_stage" TYPE "CrmLeadStage_new" USING "lead_stage"::"CrmLeadStage_new";

-- Columns outside the Prisma schema (manual backup tables made on a server)
-- may still use the old enum and would block the DROP TYPE. Their values are
-- kept as plain text, so the backup rows survive untouched.
DO $$
DECLARE
  stray RECORD;
BEGIN
  FOR stray IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_type t ON t.oid = a.atttypid
    WHERE t.typname = 'CrmLeadStage'
      AND t.typnamespace = current_schema()::regnamespace
      AND c.relkind IN ('r', 'p')
      AND a.attnum > 0
      AND NOT a.attisdropped
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ALTER COLUMN %I DROP DEFAULT',
      stray.schema_name, stray.table_name, stray.column_name);
    EXECUTE format('ALTER TABLE %I.%I ALTER COLUMN %I TYPE TEXT USING %I::text',
      stray.schema_name, stray.table_name, stray.column_name, stray.column_name);
  END LOOP;
END $$;

DROP TYPE "CrmLeadStage";
ALTER TYPE "CrmLeadStage_new" RENAME TO "CrmLeadStage";

ALTER TABLE "crm_leads" ALTER COLUMN "stage" SET DEFAULT 'RECEIVED';
ALTER TABLE "crm_settings" ALTER COLUMN "lead_reopen_stage" SET DEFAULT 'RECEIVED';

-- Lead stages also live inside saved JSON (campaign audiences, segments).
-- Only the arrays under the keys "leadStages" and "stages" are rewritten, and
-- CLOSED expands to both WON and LOST so a saved audience keeps its reach.
CREATE FUNCTION pg_temp.crm_remap_lead_stage_json(doc jsonb) RETURNS jsonb AS $$
DECLARE
  result jsonb;
  entry record;
BEGIN
  IF jsonb_typeof(doc) = 'array' THEN
    SELECT COALESCE(jsonb_agg(pg_temp.crm_remap_lead_stage_json(item)), '[]'::jsonb)
      INTO result
      FROM jsonb_array_elements(doc) AS item;
    RETURN result;
  END IF;

  IF jsonb_typeof(doc) <> 'object' THEN
    RETURN doc;
  END IF;

  result := '{}'::jsonb;
  FOR entry IN SELECT key, value FROM jsonb_each(doc) LOOP
    IF entry.key IN ('leadStages', 'stages') AND jsonb_typeof(entry.value) = 'array' THEN
      result := result || jsonb_build_object(
        entry.key,
        COALESCE((
          SELECT jsonb_agg(DISTINCT mapped)
          FROM jsonb_array_elements_text(entry.value) AS old_stage,
          LATERAL unnest(
            CASE old_stage
              WHEN 'IN_CONTACT' THEN ARRAY['IN_SERVICE']
              WHEN 'OPPORTUNITY' THEN ARRAY['NEGOTIATION']
              WHEN 'PROPOSAL' THEN ARRAY['PROPOSAL_SENT']
              WHEN 'CLOSED' THEN ARRAY['WON', 'LOST']
              ELSE ARRAY[old_stage]
            END
          ) AS mapped
        ), '[]'::jsonb)
      );
    ELSE
      result := result || jsonb_build_object(
        entry.key,
        pg_temp.crm_remap_lead_stage_json(entry.value)
      );
    END IF;
  END LOOP;
  RETURN result;
END;
$$ LANGUAGE plpgsql;

UPDATE "crm_campaigns"
  SET "audience" = pg_temp.crm_remap_lead_stage_json("audience")
  WHERE "audience"::text LIKE '%leadStages%';

UPDATE "crm_segments"
  SET "definition" = pg_temp.crm_remap_lead_stage_json("definition")
  WHERE "definition"::text LIKE '%leadStage%';

UPDATE "crm_newsletter_segments"
  SET "definition" = pg_temp.crm_remap_lead_stage_json("definition")
  WHERE "definition"::text LIKE '%leadStage%';

UPDATE "crm_newsletter_issues"
  SET "segment" = pg_temp.crm_remap_lead_stage_json("segment")
  WHERE "segment"::text LIKE '%leadStage%';
