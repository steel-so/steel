-- What the AI may see in the database (ADR 0098): two logins under row level
-- security, one per-workspace policy per table. The application itself is not
-- affected: it owns the tables, and RLS is enabled without FORCE.
--
-- Every new table needs one line of this kind in its own migration, or the
-- catalog test fails:
--   SELECT ai_access.allow('t');                      -- has workspace_id
--   SELECT ai_access.allow_child('t', 'fk', 'parent');  -- belongs to a parent
--   SELECT ai_access.allow_own('t', 'user_id');       -- belongs to a person
--   SELECT ai_access.share('t');                      -- same for every tenant
--   SELECT ai_access.deny('t');                       -- the AI never reads it
-- And one more when the table keeps a credential:
--   SELECT ai_access.hide('t', ARRAY['encrypted_token']);
--
-- Several transactions, so no table stays locked for the length of the file.
-- Each statement can run again: after a failure, mark the migration as rolled
-- back (`prisma migrate resolve --rolled-back`) and deploy again.

-- Another login that reads the tables without owning them would silently see
-- them empty. Stop before changing anything.
DO $$
DECLARE blind text;
BEGIN
  SELECT string_agg(r.rolname, ', ') INTO blind
  FROM pg_roles r
  WHERE r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolbypassrls
    AND r.rolname NOT IN ('steel_ai_ro', 'steel_ai_rw')
    AND EXISTS (
      SELECT 1 FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
        AND has_table_privilege(r.oid, c.oid, 'SELECT')
        AND NOT pg_has_role(r.oid, c.relowner, 'USAGE'));
  IF blind IS NOT NULL THEN
    RAISE EXCEPTION 'row level security would hide the tables from: %', blind
      USING HINT = 'See docs/runbooks/acesso-da-ia-ao-banco.md';
  END IF;
END $$;

BEGIN;

-- Without a password and without LOGIN: enabling them is a manual step
-- (docs/runbooks/acesso-da-ia-ao-banco.md). Roles belong to the cluster, so
-- another database may have created them already.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['steel_ai_ro', 'steel_ai_rw'] LOOP
    BEGIN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT', r);
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END;
  END LOOP;
END $$;
ALTER ROLE steel_ai_ro SET default_transaction_read_only = on;
ALTER ROLE steel_ai_ro SET statement_timeout = '10s';
ALTER ROLE steel_ai_rw SET statement_timeout = '15s';
ALTER ROLE steel_ai_ro SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE steel_ai_rw SET idle_in_transaction_session_timeout = '15s';

-- Outside `public`, which Prisma compares with its schema.
CREATE SCHEMA IF NOT EXISTS ai_access;
GRANT USAGE ON SCHEMA ai_access, public TO steel_ai_ro, steel_ai_rw;

-- Unset means no workspace, and no workspace sees no rows.
CREATE OR REPLACE FUNCTION ai_access.workspace_id() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.workspace_id', true), '') $$;
CREATE OR REPLACE FUNCTION ai_access.user_id() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

-- The class of every table: the catalog test compares it with the database,
-- and `regrant` rebuilds the grants after a restore, which drops them.
CREATE TABLE IF NOT EXISTS ai_access.tables (
  name text PRIMARY KEY,
  rule text NOT NULL CHECK (rule IN ('allow', 'share', 'deny')),
  hidden text[]
);

-- The whole table, or every column but the hidden ones.
CREATE OR REPLACE FUNCTION ai_access.grant_read(target regclass) RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE
  secrets text[] := (SELECT hidden FROM ai_access.tables WHERE name = target::text);
BEGIN
  IF secrets IS NULL THEN
    EXECUTE format('GRANT SELECT ON %s TO steel_ai_ro, steel_ai_rw', target);
    RETURN;
  END IF;
  EXECUTE format('REVOKE SELECT ON %s FROM steel_ai_ro, steel_ai_rw', target);
  EXECUTE format('GRANT SELECT (%s) ON %s TO steel_ai_ro, steel_ai_rw', (
    SELECT string_agg(quote_ident(attname), ', ') FROM pg_attribute
    WHERE attrelid = target AND attnum > 0 AND NOT attisdropped
      AND attname <> ALL (secrets)
  ), target);
END $$;

-- `CREATE POLICY` and `ENABLE ROW LEVEL SECURITY` take a short exclusive lock.
-- A busy table is retried instead of failing the deploy, and no request waits
-- behind this for more than two seconds.
CREATE OR REPLACE FUNCTION ai_access.run_locked(statements text[]) RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE
  attempt int := 0;
  statement text;
BEGIN
  PERFORM set_config('lock_timeout', '2s', true);
  LOOP
    BEGIN
      FOREACH statement IN ARRAY statements LOOP
        EXECUTE statement;
      END LOOP;
      RETURN;
    EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
      attempt := attempt + 1;
      IF attempt >= 30 THEN RAISE; END IF;
      PERFORM pg_sleep(1);
    END;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION ai_access.allow_when(target regclass, condition text) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ai_access.run_locked(ARRAY[
    format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target),
    format('DROP POLICY IF EXISTS ai_tenant ON %s', target),
    format('CREATE POLICY ai_tenant ON %s TO steel_ai_ro, steel_ai_rw USING (%s) WITH CHECK (%s)', target, condition, condition)
  ]);
  INSERT INTO ai_access.tables VALUES (target::text, 'allow')
    ON CONFLICT (name) DO UPDATE SET rule = excluded.rule;
  PERFORM ai_access.grant_read(target);
END $$;

-- Credentials: not even their ciphertext is for the AI. Call it in the same
-- transaction as the class of the table.
CREATE OR REPLACE FUNCTION ai_access.hide(target regclass, columns text[]) RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c, ', ') INTO missing FROM unnest(columns) AS c
  WHERE NOT EXISTS (SELECT 1 FROM pg_attribute
                    WHERE attrelid = target AND attname = c AND NOT attisdropped);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION '% has no column %', target, missing;
  END IF;
  UPDATE ai_access.tables SET hidden = columns WHERE name = target::text AND rule = 'allow';
  IF NOT FOUND THEN
    RAISE EXCEPTION '% has no policy for the AI: call ai_access.allow first', target;
  END IF;
  PERFORM ai_access.grant_read(target);
END $$;

CREATE OR REPLACE FUNCTION ai_access.allow(target regclass) RETURNS void
  LANGUAGE sql AS $$
  SELECT ai_access.allow_when(target, 'workspace_id = (SELECT ai_access.workspace_id())')
$$;

-- The policy of the parent applies inside the subquery.
CREATE OR REPLACE FUNCTION ai_access.allow_child(target regclass, fk name, parent regclass) RETURNS void
  LANGUAGE sql AS $$
  SELECT ai_access.allow_when(target, format('EXISTS (SELECT 1 FROM %s parent WHERE parent.id = %s.%I)', parent, target, fk))
$$;

CREATE OR REPLACE FUNCTION ai_access.allow_own(target regclass, owner_column name) RETURNS void
  LANGUAGE sql AS $$
  SELECT ai_access.allow_when(target, format('%I = (SELECT ai_access.user_id())', owner_column))
$$;

CREATE OR REPLACE FUNCTION ai_access.share(target regclass) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('GRANT SELECT ON %s TO steel_ai_ro, steel_ai_rw', target);
  INSERT INTO ai_access.tables VALUES (target::text, 'share')
    ON CONFLICT (name) DO UPDATE SET rule = excluded.rule;
END $$;

CREATE OR REPLACE FUNCTION ai_access.deny(target regclass) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('REVOKE ALL ON %s FROM steel_ai_ro, steel_ai_rw', target);
  INSERT INTO ai_access.tables VALUES (target::text, 'deny')
    ON CONFLICT (name) DO UPDATE SET rule = excluded.rule;
END $$;

-- Who has ever been in a workspace. Records keep pointing to people who left,
-- and Prisma fails a query whose required author is invisible.
CREATE TABLE IF NOT EXISTS ai_access.people (
  workspace_id text NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS people_user_id_idx ON ai_access.people (user_id);
ALTER TABLE ai_access.people ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_tenant ON ai_access.people;
CREATE POLICY ai_tenant ON ai_access.people TO steel_ai_ro, steel_ai_rw
  USING (workspace_id = (SELECT ai_access.workspace_id()));

CREATE OR REPLACE FUNCTION ai_access.remember_person() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO ai_access.people VALUES (NEW.workspace_id, NEW.user_id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER ai_access_remember_person AFTER INSERT ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION ai_access.remember_person();

-- Every person a record of the workspace points to.
CREATE OR REPLACE FUNCTION ai_access.sync_people() RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE fk record;
BEGIN
  FOR fk IN
    SELECT c.conrelid::regclass AS target, a.attname AS person
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.users'::regclass
      AND c.connamespace = 'public'::regnamespace
      AND EXISTS (SELECT 1 FROM pg_attribute w WHERE w.attrelid = c.conrelid
                  AND w.attname = 'workspace_id' AND NOT w.attisdropped)
  LOOP
    EXECUTE format(
      'INSERT INTO ai_access.people SELECT DISTINCT workspace_id, %1$I FROM %2$s WHERE %1$I IS NOT NULL AND workspace_id IS NOT NULL ON CONFLICT DO NOTHING',
      fk.person, fk.target);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION ai_access.regrant() RETURNS void
  LANGUAGE plpgsql AS $$
DECLARE target text;
BEGIN
  GRANT USAGE ON SCHEMA ai_access, public TO steel_ai_ro, steel_ai_rw;
  GRANT SELECT ON ai_access.people TO steel_ai_ro, steel_ai_rw;
  FOR target IN SELECT name FROM ai_access.tables WHERE rule <> 'deny' LOOP
    PERFORM ai_access.grant_read(target);
  END LOOP;
  IF to_regnamespace('ai_vector') IS NOT NULL THEN
    GRANT USAGE ON SCHEMA ai_vector TO steel_ai_ro, steel_ai_rw;
  END IF;
END $$;

COMMIT;

-- Apart, so its scans do not hold the locks taken above.
SELECT ai_access.sync_people();
SELECT ai_access.regrant();

-- Vectors exist only where the pgvector extension does.
DO $$
BEGIN
  IF to_regclass('ai_vector.ai_knowledge_embeddings') IS NOT NULL THEN
    PERFORM ai_access.allow('ai_vector.ai_knowledge_embeddings');
  END IF;
END $$;

-- One transaction per table, so each lock is released at once.
BEGIN; SELECT ai_access.allow_own('"UserPreference"', 'user_id'); COMMIT;
BEGIN; SELECT ai_access.deny('_prisma_migrations'); COMMIT;
BEGIN; SELECT ai_access.deny('accounts'); COMMIT;
BEGIN; SELECT ai_access.deny('admin_audit_logs'); COMMIT;
BEGIN; SELECT ai_access.deny('admin_operations'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_action_connectors'); SELECT ai_access.hide('ai_action_connectors', ARRAY['encrypted_headers']); COMMIT;
BEGIN; SELECT ai_access.allow('ai_action_executions'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_action_logs'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_action_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_attachments'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_digest_settings'); COMMIT;
BEGIN; SELECT ai_access.allow_child('ai_eval_cases', 'set_id', 'ai_eval_sets'); COMMIT;
BEGIN; SELECT ai_access.allow_child('ai_eval_results', 'run_id', 'ai_eval_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_eval_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_eval_sets'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_feedback'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_insights'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_knowledge_chunks'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_memories'); COMMIT;
BEGIN; SELECT ai_access.allow_child('ai_messages', 'conversation_id', 'ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_pending_actions'); COMMIT;
BEGIN; SELECT ai_access.allow_child('ai_procedure_run_steps', 'run_id', 'ai_procedure_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_procedure_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_procedure_versions'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_procedures'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_skills'); COMMIT;
BEGIN; SELECT ai_access.allow('ai_usage'); COMMIT;
BEGIN; SELECT ai_access.deny('api_tokens'); COMMIT;
BEGIN; SELECT ai_access.share('apollo_keywords'); COMMIT;
BEGIN; SELECT ai_access.share('apollo_segments'); COMMIT;
BEGIN; SELECT ai_access.deny('backups'); COMMIT;
BEGIN; SELECT ai_access.allow_child('bio_link_events', 'bio_link_id', 'bio_links'); COMMIT;
BEGIN; SELECT ai_access.allow('bio_links'); COMMIT;
BEGIN; SELECT ai_access.allow('canvas_collab_states'); COMMIT;
BEGIN; SELECT ai_access.deny('changelog_items'); COMMIT;
BEGIN; SELECT ai_access.deny('changelog_recipients'); COMMIT;
BEGIN; SELECT ai_access.deny('changelogs'); COMMIT;
BEGIN; SELECT ai_access.deny('component_dailies'); COMMIT;
BEGIN; SELECT ai_access.deny('consent_events'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_activities'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_ai_attachments', 'conversation_id', 'crm_ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_ai_messages', 'conversation_id', 'crm_ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_ai_usage'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_apollo_imports'); SELECT ai_access.hide('crm_apollo_imports', ARRAY['webhook_token_hash']); COMMIT;
BEGIN; SELECT ai_access.allow('crm_banners'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_cadence_enrollments'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_cadence_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_cadence_steps'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_cadences'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_calendar_events'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_campaign_conversions', 'campaign_id', 'crm_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_campaign_link_clicks'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_campaign_recipients'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_cnpj_enrichment_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_communication_blocks'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_companies'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_company_enrichments'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_competitor_idea_sets', 'competitor_id', 'crm_tracked_competitors'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_competitor_metric_snapshots', 'competitor_id', 'crm_tracked_competitors'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_competitor_posts', 'competitor_id', 'crm_tracked_competitors'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_contracts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_custom_field_definitions'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_custom_field_values', 'definition_id', 'crm_custom_field_definitions'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_customer_campaign_enrollments'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_customer_contracts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_customer_health'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_customers'); COMMIT;
BEGIN; SELECT ai_access.deny('crm_dashboard_tv_links'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_dashboard_widgets', 'dashboard_id', 'crm_dashboards'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_dashboards'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_deal_room_actions', 'room_id', 'crm_deal_rooms'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_deal_room_events', 'room_id', 'crm_deal_rooms'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_deal_room_materials', 'room_id', 'crm_deal_rooms'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_deal_room_messages', 'room_id', 'crm_deal_rooms'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_deal_room_visitors', 'room_id', 'crm_deal_rooms'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_deal_rooms'); SELECT ai_access.hide('crm_deal_rooms', ARRAY['token']); COMMIT;
BEGIN; SELECT ai_access.allow('crm_deals_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_duplicate_candidates'); COMMIT;
BEGIN; SELECT ai_access.deny('crm_email_accounts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_brands'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_email_campaign_recipients', 'campaign_id', 'crm_email_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_messages'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_opt_outs'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_saved_blocks'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_template_versions'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_email_templates'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_form_submissions', 'form_id', 'crm_forms'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_forms'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_goal_alerts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_goal_period_results'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_goals'); COMMIT;
BEGIN; SELECT ai_access.deny('crm_google_business_connections'); COMMIT;
BEGIN; SELECT ai_access.deny('crm_google_business_daily_metrics'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_google_reviews'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_hook_vault_items'); COMMIT;
BEGIN; SELECT ai_access.deny('crm_integration_api_keys'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_contact_attempts'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_lead_interest_products', 'lead_id', 'crm_leads'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_meetings'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_lead_proposal_presentations', 'lead_id', 'crm_leads'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_lead_qualifications', 'lead_id', 'crm_leads'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_reopenings'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_routing_rules'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_score_events'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_scoring_rules'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_signals'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_lead_stage_events'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_leads'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_mailing_list_members', 'mailing_list_id', 'crm_mailing_lists'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_mailing_lists'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_merge_logs'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_digests'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_issue_recipients'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_issue_whatsapp'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_issues'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_newsletter_link_clicks', 'issue_id', 'crm_newsletter_issues'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_newsletter_poll_votes', 'poll_id', 'crm_newsletter_polls'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_polls'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_reengagement_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_reengagements'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_segments'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_subscribers'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_usage_monthly'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_welcome_deliveries'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_newsletter_welcome_link_clicks', 'delivery_id', 'crm_newsletter_welcome_deliveries'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_welcome_steps'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletter_whatsapp_recipients'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_newsletters'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_notes'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_notification_events'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_notification_preferences'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_opportunities'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_opportunity_health'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_opportunity_line_items', 'opportunity_id', 'crm_opportunities'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_opportunity_reopenings'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_owner_rotations'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_people'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_pipeline_stages', 'pipeline_id', 'crm_pipelines'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_pipelines'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_price_list_items', 'price_list_id', 'crm_price_lists'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_price_lists'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_product_relations'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_products'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_proposal_charges'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_proposal_sections', 'proposal_id', 'crm_proposals'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_proposal_signatures'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_proposal_template_sections', 'template_id', 'crm_proposal_templates'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_proposal_templates'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_proposal_views', 'proposal_id', 'crm_proposals'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_proposals'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_quotas'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_report_entries'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_report_saved_views'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_reports'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_retention_actions'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_retention_settings'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_scheduled_post_media', 'post_id', 'crm_scheduled_posts'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_scheduled_post_targets', 'post_id', 'crm_scheduled_posts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_scheduled_posts'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_segments'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_settings'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_social_connection_metric_snapshots', 'connection_id', 'crm_social_connections'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_social_connection_posts', 'connection_id', 'crm_social_connections'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_social_connections'); SELECT ai_access.hide('crm_social_connections', ARRAY['access_token', 'refresh_token']); COMMIT;
BEGIN; SELECT ai_access.allow('crm_sticky_notes'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_tasks'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_timeline_events'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_tracked_competitors'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_workflow_run_steps', 'run_id', 'crm_workflow_runs'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_workflow_runs', 'workflow_id', 'crm_workflows'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_workflow_trigger_deliveries'); COMMIT;
BEGIN; SELECT ai_access.allow_child('crm_workflow_versions', 'workflow_id', 'crm_workflows'); COMMIT;
BEGIN; SELECT ai_access.allow('crm_workflows'); COMMIT;
BEGIN; SELECT ai_access.allow('document_events'); COMMIT;
BEGIN; SELECT ai_access.allow('document_exports'); COMMIT;
BEGIN; SELECT ai_access.allow('document_imports'); COMMIT;
BEGIN; SELECT ai_access.allow('document_recipients'); SELECT ai_access.hide('document_recipients', ARRAY['token']); COMMIT;
BEGIN; SELECT ai_access.allow('document_responses'); COMMIT;
BEGIN; SELECT ai_access.allow_child('document_section_stats', 'document_id', 'documents'); COMMIT;
BEGIN; SELECT ai_access.allow('document_sessions'); COMMIT;
BEGIN; SELECT ai_access.allow('document_versions'); COMMIT;
BEGIN; SELECT ai_access.allow('documents'); COMMIT;
BEGIN; SELECT ai_access.deny('feature_flag_workspaces'); COMMIT;
BEGIN; SELECT ai_access.share('feature_flags'); COMMIT;
BEGIN; SELECT ai_access.deny('health_checks'); COMMIT;
BEGIN; SELECT ai_access.deny('incident_updates'); COMMIT;
BEGIN; SELECT ai_access.deny('incidents'); COMMIT;
BEGIN; SELECT ai_access.deny('integration_grants'); COMMIT;
BEGIN; SELECT ai_access.deny('integration_sync_states'); COMMIT;
BEGIN; SELECT ai_access.allow('memberships'); COMMIT;
BEGIN; SELECT ai_access.allow('module_usage_daily'); COMMIT;
BEGIN; SELECT ai_access.deny('notification_delivery_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('notification_preferences'); COMMIT;
BEGIN; SELECT ai_access.allow_own('notification_setting', 'user_id'); COMMIT;
BEGIN; SELECT ai_access.allow('notifications'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_access_tokens'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_client_assertions'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_client_resources'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_clients'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_consents'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_refresh_tokens'); COMMIT;
BEGIN; SELECT ai_access.deny('oauth_resources'); COMMIT;
BEGIN; SELECT ai_access.share('platform_ai_settings'); COMMIT;
BEGIN; SELECT ai_access.deny('platform_zapi_lines'); COMMIT;
BEGIN; SELECT ai_access.allow('profiles'); COMMIT;
BEGIN; SELECT ai_access.allow_child('project_favorites', 'project_id', 'projects'); COMMIT;
BEGIN; SELECT ai_access.allow_child('project_members', 'project_id', 'projects'); COMMIT;
BEGIN; SELECT ai_access.allow('projects'); COMMIT;
BEGIN; SELECT ai_access.allow('qa_criteria'); COMMIT;
BEGIN; SELECT ai_access.allow('qa_review_configs'); COMMIT;
BEGIN; SELECT ai_access.allow('qa_reviews'); COMMIT;
BEGIN; SELECT ai_access.allow('satisfaction_survey_configs'); COMMIT;
BEGIN; SELECT ai_access.allow('satisfaction_surveys'); SELECT ai_access.hide('satisfaction_surveys', ARRAY['token']); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ai_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ai_suggestions'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_approval_rounds'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_automation_rules'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_business_calendars'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_cab_boards'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_cab_members', 'board_id', 'sd_cab_boards'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_canned_responses'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_categories'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_change_windows'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_classifications'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_config_item_types'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_config_items'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_contact_customers', 'contact_id', 'sd_contacts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_contacts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_contract_periods'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_contract_rates', 'contract_id', 'sd_contracts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_contracts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_custom_field_definitions'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_customers'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_department_members', 'department_id', 'sd_departments'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_departments'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_escalation_rules'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_impacts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_incident_clusters'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_integration_links'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_integrations'); SELECT ai_access.hide('sd_integrations', ARRAY['encrypted_signing_secret', 'encrypted_token']); COMMIT;
BEGIN; SELECT ai_access.allow('sd_inventory_alerts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_inventory_devices'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_inventory_discovery_ranges'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_inventory_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_inventory_snmp_targets'); SELECT ai_access.hide('sd_inventory_snmp_targets', ARRAY['community_enc', 'v3_auth_key_enc', 'v3_priv_key_enc']); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_inventory_software', 'device_id', 'sd_inventory_devices'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_kb_articles'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_kb_comments', 'article_id', 'sd_kb_articles'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_kb_reviews'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_mail_messages'); COMMIT;
BEGIN; SELECT ai_access.deny('sd_mailboxes'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_major_incident_pages'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_major_incident_tickets'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_major_incident_updates'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_major_incidents'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_monitor_alerts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_monitor_host_aliases'); COMMIT;
BEGIN; SELECT ai_access.deny('sd_monitor_sources'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_notification_preferences'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_oncall_layers', 'schedule_id', 'sd_oncall_schedules'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_oncall_overrides'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_oncall_participants', 'layer_id', 'sd_oncall_layers'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_oncall_schedules'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_parts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_phase_transitions'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_phases'); COMMIT;
BEGIN; SELECT ai_access.deny('sd_portal_accesses'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_priorities'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_priority_matrix'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_recurring_ticket_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_recurring_tickets'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_report_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_saved_views'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_scheduled_reports'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_severities'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_sla_policies'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_sla_targets', 'policy_id', 'sd_sla_policies'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_software_license_assets', 'config_item_id', 'sd_config_items'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_software_licenses'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_status_components'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_status_maintenance_pages'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_status_maintenances'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_status_pages'); COMMIT;
BEGIN; SELECT ai_access.deny('sd_status_subscribers'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_swarm_members', 'swarm_id', 'sd_swarms'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_swarms'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_approvals'); SELECT ai_access.hide('sd_ticket_approvals', ARRAY['token_hash']); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_attachments'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_costs'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_escalations'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_events'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_ticket_followers', 'ticket_id', 'sd_tickets'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_ticket_kb_links', 'article_id', 'sd_kb_articles'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_messages'); COMMIT;
BEGIN; SELECT ai_access.allow_child('sd_ticket_participants', 'ticket_id', 'sd_tickets'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_parts'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_risk_predictions'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_signatures'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_tasks'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_ticket_templates'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_tickets'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_time_entries'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_urgencies'); COMMIT;
BEGIN; SELECT ai_access.allow('sd_wfm_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('search_documents'); COMMIT;
BEGIN; SELECT ai_access.deny('sessions'); COMMIT;
BEGIN; SELECT ai_access.deny('short_links'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_authors', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_blog_categories', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_blog_tags', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_collection_items', 'collection_id', 'site_collections'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_collections', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_experiment_events', 'experiment_id', 'site_experiments'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_experiments', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_globals', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_pages', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_post_categories', 'post_id', 'site_posts'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_post_tags', 'post_id', 'site_posts'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_posts', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_redirects', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_seo_keywords', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_seo_snapshots', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_versions', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow_child('site_views', 'site_id', 'sites'); COMMIT;
BEGIN; SELECT ai_access.allow('sites'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agent_assignments'); COMMIT;
BEGIN; SELECT ai_access.allow_child('steel_agent_delegates', 'agent_id', 'steel_agents'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agent_policies'); COMMIT;
BEGIN; SELECT ai_access.allow_child('steel_agent_run_steps', 'run_id', 'steel_agent_runs'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agent_runs'); COMMIT;
BEGIN; SELECT ai_access.allow_child('steel_agent_simulation_cases', 'simulation_id', 'steel_agent_simulations'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agent_simulations'); COMMIT;
BEGIN; SELECT ai_access.allow_child('steel_agent_tools', 'agent_id', 'steel_agents'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agent_versions'); COMMIT;
BEGIN; SELECT ai_access.allow('steel_agents'); COMMIT;
BEGIN; SELECT ai_access.deny('steel_mcp_servers'); COMMIT;
BEGIN; SELECT ai_access.allow_own('sticky_notes', 'user_id'); COMMIT;
BEGIN; SELECT ai_access.deny('subscriptions'); COMMIT;
BEGIN; SELECT ai_access.deny('two_factors'); COMMIT;
BEGIN; SELECT ai_access.allow('user_ai_preferences'); COMMIT;
BEGIN; SELECT ai_access.deny('user_tour_progress'); COMMIT;
BEGIN; SELECT ai_access.allow_when('users', 'id IN (SELECT p.user_id FROM ai_access.people p)'); COMMIT;
BEGIN; SELECT ai_access.deny('verifications'); COMMIT;
BEGIN; SELECT ai_access.allow('voice_agent_routes'); COMMIT;
BEGIN; SELECT ai_access.deny('voice_agent_settings'); COMMIT;
BEGIN; SELECT ai_access.deny('webhook_deliveries'); COMMIT;
BEGIN; SELECT ai_access.deny('webhook_endpoints'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ad_referrals'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ad_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ad_spends'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_agent_presence'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_agent_report_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ai_campaign_action_runs'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whatsapp_ai_campaign_recipients', 'campaign_id', 'whatsapp_ai_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ai_campaigns'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ai_configs'); SELECT ai_access.hide('whatsapp_ai_configs', ARRAY['encrypted_openai_api_key']); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ai_knowledge_documents'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_ai_media'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_archive_settings'); COMMIT;
BEGIN; SELECT ai_access.deny('whatsapp_archives'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_boleto_charges'); COMMIT;
BEGIN; SELECT ai_access.deny('whatsapp_boleto_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_broadcast_lists'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whatsapp_broadcast_recipients', 'broadcast_list_id', 'whatsapp_broadcast_lists'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_chatbot_node_stats'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_chatbot_sessions'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_chatbots'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_close_statuses'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_coexistence_syncs'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_connections'); SELECT ai_access.hide('whatsapp_connections', ARRAY['encrypted_meta_access_token', 'encrypted_meta_pin', 'encrypted_zapi_client_token', 'encrypted_zapi_token', 'webhook_secret']); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_contact_blocks'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_contacts'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_conversation_events'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_conversations'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_cost_entries'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_crm_outbound'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_flow_responses'); SELECT ai_access.hide('whatsapp_flow_responses', ARRAY['flow_token']); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_flows'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_group_messages'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whatsapp_group_participants', 'group_id', 'whatsapp_groups'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_groups'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_messages'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_meta_channel_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_meta_spend_snapshots'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_number_validations'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_phone_calls'); SELECT ai_access.hide('whatsapp_phone_calls', ARRAY['callback_token_hash']); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_pix_charges'); COMMIT;
BEGIN; SELECT ai_access.deny('whatsapp_pix_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_prices'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_quick_replies'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_sched_appointments'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whatsapp_sched_professional_services', 'professional_id', 'whatsapp_sched_professionals'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_sched_professionals'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_sched_services'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_scheduling_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_settings'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_sla_cycles'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_sla_policies'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_spend_caps'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whatsapp_team_members', 'team_id', 'whatsapp_teams'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_teams'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_templates'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_usage_monthly'); COMMIT;
BEGIN; SELECT ai_access.allow('whatsapp_widget_settings'); COMMIT;
BEGIN; SELECT ai_access.deny('whatsapp_widget_visitors'); COMMIT;
BEGIN; SELECT ai_access.allow_child('whiteboard_versions', 'whiteboard_id', 'whiteboards'); COMMIT;
BEGIN; SELECT ai_access.allow('whiteboards'); COMMIT;
BEGIN; SELECT ai_access.allow_child('wiki_comments', 'wiki_page_id', 'wiki_pages'); COMMIT;
BEGIN; SELECT ai_access.allow('wiki_labels'); COMMIT;
BEGIN; SELECT ai_access.allow_child('wiki_page_favorites', 'wiki_page_id', 'wiki_pages'); COMMIT;
BEGIN; SELECT ai_access.allow_child('wiki_page_labels', 'label_id', 'wiki_labels'); COMMIT;
BEGIN; SELECT ai_access.allow('wiki_pages'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_access_logs'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_ai_guardrails'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_ai_settings'); COMMIT;
BEGIN; SELECT ai_access.deny('workspace_exports'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_feature_overrides'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_integrations'); SELECT ai_access.hide('workspace_integrations', ARRAY['encrypted_signing_secret', 'encrypted_token']); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_invitations'); SELECT ai_access.hide('workspace_invitations', ARRAY['token']); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_module_access'); COMMIT;
BEGIN; SELECT ai_access.deny('workspace_module_connections'); COMMIT;
BEGIN; SELECT ai_access.allow('workspace_sending_domains'); COMMIT;
BEGIN; SELECT ai_access.allow_when('workspaces', 'id = (SELECT ai_access.workspace_id())'); COMMIT;
