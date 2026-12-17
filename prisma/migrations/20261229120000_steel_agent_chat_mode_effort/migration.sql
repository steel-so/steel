-- Additive and nullable, no backfill (null = previous behavior):
--   chat_mode        default chat mode of the agent (Ask/Build/Autopilot/Teste);
--                    null = the conversation's own mode (EXPLORE by default).
--   reasoning_effort reasoning effort sent to the model; null = provider default.
-- Reversal (manual, nothing else depends on the columns):
--   ALTER TABLE "steel_agents" DROP COLUMN IF EXISTS "chat_mode";
--   ALTER TABLE "steel_agents" DROP COLUMN IF EXISTS "reasoning_effort";

-- AlterTable
ALTER TABLE "steel_agents" ADD COLUMN IF NOT EXISTS "chat_mode" "AiConversationMode";
ALTER TABLE "steel_agents" ADD COLUMN IF NOT EXISTS "reasoning_effort" TEXT;
