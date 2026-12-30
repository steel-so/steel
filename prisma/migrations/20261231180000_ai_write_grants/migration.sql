-- What `steel_ai_rw` may write (ADR 0103): the tables the write tools of the
-- AI change, and only the operations they use. The policies of ADR 0098
-- already keep every row inside the workspace.
BEGIN;

ALTER TABLE ai_access.tables ADD COLUMN writes text;

CREATE FUNCTION ai_access.allow_write(target regclass, operations text) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  UPDATE ai_access.tables SET writes = operations
    WHERE name = target::text AND rule = 'allow';
  IF NOT FOUND THEN
    RAISE EXCEPTION '% has no policy for the AI: call ai_access.allow first', target;
  END IF;
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %s FROM steel_ai_rw', target);
  EXECUTE format('GRANT %s ON %s TO steel_ai_rw', operations, target);
END $$;

CREATE OR REPLACE FUNCTION ai_access.regrant() RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE target record;
BEGIN
  GRANT USAGE ON SCHEMA ai_access, public TO steel_ai_ro, steel_ai_rw;
  GRANT SELECT ON ai_access.people TO steel_ai_ro, steel_ai_rw;
  FOR target IN SELECT name, writes FROM ai_access.tables WHERE rule <> 'deny' LOOP
    EXECUTE format('GRANT SELECT ON %s TO steel_ai_ro, steel_ai_rw', target.name);
    IF target.writes IS NOT NULL THEN
      EXECUTE format('GRANT %s ON %s TO steel_ai_rw', target.writes, target.name);
    END IF;
  END LOOP;
  IF to_regnamespace('ai_vector') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA ai_vector TO steel_ai_ro, steel_ai_rw;
  END IF;
END $$;

-- CRM
SELECT ai_access.allow_write('crm_leads', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_lead_stage_events', 'INSERT');
SELECT ai_access.allow_write('crm_lead_reopenings', 'INSERT');
SELECT ai_access.allow_write('crm_people', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_companies', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_opportunities', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_tasks', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_notes', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_timeline_events', 'INSERT');
SELECT ai_access.allow_write('crm_mailing_lists', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_mailing_list_members', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_dashboards', 'INSERT');
SELECT ai_access.allow_write('crm_forms', 'INSERT');
SELECT ai_access.allow_write('crm_campaigns', 'INSERT, UPDATE');
SELECT ai_access.allow_write('crm_campaign_recipients', 'INSERT');
SELECT ai_access.allow_write('crm_apollo_imports', 'INSERT');
SELECT ai_access.allow_write('documents', 'INSERT');
SELECT ai_access.allow_write('document_events', 'INSERT');

-- ServiceDesk
SELECT ai_access.allow_write('sd_tickets', 'INSERT, UPDATE');
SELECT ai_access.allow_write('sd_ticket_events', 'INSERT');
SELECT ai_access.allow_write('sd_ticket_messages', 'INSERT');
SELECT ai_access.allow_write('sd_ticket_tasks', 'INSERT, UPDATE, DELETE');
SELECT ai_access.allow_write('sd_ticket_approvals', 'INSERT, UPDATE');
SELECT ai_access.allow_write('sd_ticket_kb_links', 'INSERT');
SELECT ai_access.allow_write('sd_kb_articles', 'INSERT, UPDATE');
SELECT ai_access.allow_write('sd_settings', 'INSERT, UPDATE');

-- WhatsApp
SELECT ai_access.allow_write('whatsapp_conversations', 'INSERT, UPDATE');
SELECT ai_access.allow_write('whatsapp_conversation_events', 'INSERT');
SELECT ai_access.allow_write('whatsapp_messages', 'INSERT, UPDATE');
SELECT ai_access.allow_write('whatsapp_contacts', 'INSERT, UPDATE, DELETE');
SELECT ai_access.allow_write('whatsapp_quick_replies', 'INSERT, UPDATE, DELETE');
SELECT ai_access.allow_write('whatsapp_broadcast_lists', 'INSERT');
SELECT ai_access.allow_write('whatsapp_broadcast_recipients', 'INSERT');
SELECT ai_access.allow_write('whatsapp_usage_monthly', 'INSERT, UPDATE');

-- Wiki, connectors and agents
SELECT ai_access.allow_write('wiki_pages', 'INSERT');
SELECT ai_access.allow_write('ai_action_executions', 'INSERT, UPDATE');
SELECT ai_access.allow_write('ai_skills', 'INSERT, UPDATE');
SELECT ai_access.allow_write('steel_agents', 'UPDATE');

COMMIT;
