-- Manual reversal of 20261230100000_steel_ai_one_conversation_per_agent.
-- Not run by Prisma. Run only after deploying the code from before ADR 0079.
-- Nothing here deletes a conversation or a message.

BEGIN;

-- 1. Drop the uniqueness rule.
DROP INDEX IF EXISTS "ai_conversations_active_agent_user_key";

-- 2. Chats of the system agent go back to "no agent" (the old default Steel IA).
UPDATE "ai_conversations"
SET "agent_id" = NULL
WHERE "agent_id" IN (
  SELECT "id" FROM "steel_agents" WHERE "system_key" IS NOT NULL
);

-- 3. Archived history is listed again.
UPDATE "ai_conversations" SET "archived_at" = NULL WHERE "archived_at" IS NOT NULL;

-- 4. Optional, only after step 2 (the old code would list the system agent as
--    a custom one). The columns stay: they are additive and harmless.
-- DELETE FROM "steel_agents" WHERE "system_key" IS NOT NULL;

COMMIT;
