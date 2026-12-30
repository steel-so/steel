-- What `steel_ai_rw` may write (ADR 0103): the tables the write tools of the
-- AI change, and only the operations they use. The policies of ADR 0098
-- already keep every row inside the workspace. What spends money, reaches a
-- customer or decides who an agent answers for has a rule of its own (ADR 0104).
BEGIN;

ALTER TABLE ai_access.tables ADD COLUMN IF NOT EXISTS writes text;

CREATE OR REPLACE FUNCTION ai_access.allow_write(target regclass, operations text) RETURNS void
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
    PERFORM ai_access.grant_read(target.name);
    IF target.writes IS NOT NULL THEN
      EXECUTE format('GRANT %s ON %s TO steel_ai_rw', target.writes, target.name);
    END IF;
  END LOOP;
  IF to_regnamespace('ai_vector') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA ai_vector TO steel_ai_ro, steel_ai_rw;
  END IF;
END $$;

-- Whether a person confirmed the action running now, of one of these tools, and
-- it has not finished. `steel_ai_rw` cannot write this table.
CREATE OR REPLACE FUNCTION ai_access.confirmed(VARIADIC tools text[]) RETURNS boolean
  LANGUAGE sql STABLE
  AS $$ SELECT EXISTS (
    SELECT 1 FROM public.ai_pending_actions a
    WHERE a.id = nullif(current_setting('app.action_id', true), '')
      AND a.tool_name = ANY (tools)
      AND a.status = 'EXECUTED' AND a.executed_at IS NULL
      AND a.decided_by_id IS NOT NULL AND NOT a.auto_executed) $$;

-- On top of the workspace policy: both have to pass.
CREATE OR REPLACE FUNCTION ai_access.write_when(target regclass, operation text, condition text) RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE
  policy text := 'ai_write_' || lower(operation);
BEGIN
  PERFORM ai_access.run_locked(ARRAY[
    format('DROP POLICY IF EXISTS %I ON %s', policy, target),
    format('CREATE POLICY %I ON %s AS RESTRICTIVE FOR %s TO steel_ai_rw %s WITH CHECK (%s)',
      policy, target, operation,
      CASE operation WHEN 'UPDATE' THEN format('USING (%s)', condition) ELSE '' END,
      condition)
  ]);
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
SELECT ai_access.allow_write('whatsapp_messages', 'INSERT');
SELECT ai_access.allow_write('whatsapp_contacts', 'INSERT, UPDATE, DELETE');
SELECT ai_access.allow_write('whatsapp_quick_replies', 'INSERT, UPDATE, DELETE');
SELECT ai_access.allow_write('whatsapp_broadcast_lists', 'INSERT');
SELECT ai_access.allow_write('whatsapp_broadcast_recipients', 'INSERT');
SELECT ai_access.allow_write('whatsapp_usage_monthly', 'INSERT, UPDATE');

-- Wiki, connectors and agents
SELECT ai_access.allow_write('wiki_pages', 'INSERT');
SELECT ai_access.allow_write('ai_action_executions', 'INSERT, UPDATE');
SELECT ai_access.allow_write('ai_skills', 'INSERT, UPDATE');
-- The routine of the agent, never its owner, instructions or reach.
SELECT ai_access.allow_write('steel_agents',
  'UPDATE (mode, trigger_type, cron, timezone, event_key, enabled, next_run_at, owner_accepted_at, updated_at)');

-- A campaign stays a draft until a person confirms the launch.
SELECT ai_access.write_when('crm_campaigns', 'INSERT', $$status = 'DRAFT'$$);
SELECT ai_access.write_when('crm_campaigns', 'UPDATE',
  $$status = 'DRAFT' OR ai_access.confirmed('crm_campaign_propose_launch')$$);
SELECT ai_access.write_when('crm_campaign_recipients', 'INSERT',
  $$ai_access.confirmed('crm_campaign_propose_launch')$$);
SELECT ai_access.write_when('whatsapp_broadcast_lists', 'INSERT', $$status = 'DRAFT'$$);
SELECT ai_access.write_when('whatsapp_broadcast_recipients', 'INSERT',
  $$EXISTS (SELECT 1 FROM public.whatsapp_broadcast_lists l WHERE l.id = broadcast_list_id AND l.status = 'DRAFT')$$);

-- Apollo credits and messages to customers.
SELECT ai_access.write_when('crm_apollo_imports', 'INSERT',
  $$ai_access.confirmed('crm_apollo_propose_import')$$);
SELECT ai_access.write_when('whatsapp_messages', 'INSERT',
  $$direction = 'OUT' AND ai_access.confirmed('zap_message_send_text', 'zap_media_send', 'zap_template_send')$$);

-- The AI may withdraw the consent of the owner, not give it.
CREATE OR REPLACE FUNCTION ai_access.refuse_owner_consent() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'the AI cannot accept an agent for its owner' USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE OR REPLACE TRIGGER ai_access_owner_consent BEFORE UPDATE OF owner_accepted_at ON public.steel_agents
  FOR EACH ROW
  WHEN (current_user = 'steel_ai_rw' AND NEW.owner_accepted_at IS NOT NULL
        AND NEW.owner_accepted_at IS DISTINCT FROM OLD.owner_accepted_at)
  EXECUTE FUNCTION ai_access.refuse_owner_consent();

COMMIT;
