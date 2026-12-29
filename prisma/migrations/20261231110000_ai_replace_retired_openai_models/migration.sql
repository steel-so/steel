-- OpenAI retires gpt-4o-mini and gpt-4.1-mini on 2027-01-14 and already retired
-- gpt-5 and gpt-5-mini. Replaces every saved CHOICE of those models; records of
-- past calls (messages, runs, usage, feedback) keep the model that answered.
-- Idempotent: a second run finds nothing to change. N-1 code does not know the
-- new keys and falls back to an enabled model it knows.

-- AlterTable
ALTER TABLE "whatsapp_ai_configs" ALTER COLUMN "model" SET DEFAULT 'gpt-6-luna';

UPDATE "whatsapp_ai_configs"
SET "model" = 'gpt-6-luna'
WHERE "model" IN ('gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini', 'gpt-5');

-- Settings take the new default of the task class.
UPDATE "workspace_ai_settings"
SET "crm_assistant_model" = 'openai:gpt-6.1-terra'
WHERE "crm_assistant_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "workspace_ai_settings"
SET "agent_model" = 'openai:gpt-6.1-terra'
WHERE "agent_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "workspace_ai_settings"
SET "whatsapp_reply_model" = 'openai:gpt-6-luna'
WHERE "whatsapp_reply_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "workspace_ai_settings"
SET "whatsapp_sentiment_model" = 'openai:gpt-6-luna'
WHERE "whatsapp_sentiment_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "platform_ai_settings"
SET "classification_model" = 'openai:gpt-6-luna'
WHERE "classification_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "platform_ai_settings"
SET "conversation_model" = 'openai:gpt-6-luna'
WHERE "conversation_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "platform_ai_settings"
SET "assistant_model" = 'openai:gpt-6.1-terra'
WHERE "assistant_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "platform_ai_settings"
SET "agent_model" = 'openai:gpt-6.1-terra'
WHERE "agent_model" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

-- A workspace that allowed any retired model gets the two that replace them:
-- the defaults above must be enabled to be used.
UPDATE "workspace_ai_settings"
SET "enabled_models" =
  ARRAY['openai:gpt-6-luna', 'openai:gpt-6.1-terra']
  || ARRAY(
    SELECT kept."key"
    FROM unnest("enabled_models") WITH ORDINALITY AS kept("key", "position")
    WHERE kept."key" NOT IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5', 'openai:gpt-6-luna', 'openai:gpt-6.1-terra')
    ORDER BY kept."position"
  )
WHERE "enabled_models" && ARRAY['openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5'];

-- Models picked by a person keep their price range: small to Luna, large to Terra.
UPDATE "user_ai_preferences"
SET "model_key" = CASE "model_key" WHEN 'openai:gpt-5' THEN 'openai:gpt-6.1-terra' ELSE 'openai:gpt-6-luna' END
WHERE "model_key" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "steel_agents"
SET "model_key" = CASE "model_key" WHEN 'openai:gpt-5' THEN 'openai:gpt-6.1-terra' ELSE 'openai:gpt-6-luna' END
WHERE "model_key" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');

UPDATE "ai_conversations"
SET "model_key" = CASE "model_key" WHEN 'openai:gpt-5' THEN 'openai:gpt-6.1-terra' ELSE 'openai:gpt-6-luna' END
WHERE "model_key" IN ('openai:gpt-4o-mini', 'openai:gpt-4.1-mini', 'openai:gpt-5-mini', 'openai:gpt-5');
