-- ADR 0079: every chat is with an agent, one active conversation per
-- (agent, user). Additive and idempotent: nothing is deleted or dropped.
-- Reversal: see rollback.sql in this directory and docs/adr/0079.

-- AlterTable
ALTER TABLE "steel_agents" ADD COLUMN IF NOT EXISTS "system_key" TEXT;

-- AlterTable
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMP(3);

-- CreateIndex: at most one system agent per workspace and key.
CREATE UNIQUE INDEX IF NOT EXISTS "steel_agents_workspace_id_system_key_key"
  ON "steel_agents"("workspace_id", "system_key");

-- Backfill 1/3: the "Steel AI" system agent of each workspace that has chats
-- without an agent (the app creates it lazily for the others). Deterministic
-- id + ON CONFLICT make a re-run a no-op.
INSERT INTO "steel_agents" (
  "id", "workspace_id", "name", "description", "instructions",
  "trigger_type", "mode", "enabled", "system_key", "created_at", "updated_at"
)
SELECT
  'sysagent_' || md5(w."workspace_id"),
  w."workspace_id",
  'Steel AI',
  'Assistente padrão do workspace.',
  'Assistente padrão do workspace. Usa as ferramentas e as permissões do Steel AI.',
  'MANUAL',
  'CHAT',
  true,
  'steel-ai',
  now(),
  now()
FROM (
  SELECT DISTINCT "workspace_id" FROM "ai_conversations" WHERE "agent_id" IS NULL
) w
ON CONFLICT ("workspace_id", "system_key") DO NOTHING;

-- Backfill 2/3: chats without an agent go to the system agent of their workspace.
UPDATE "ai_conversations" c
SET "agent_id" = a."id"
FROM "steel_agents" a
WHERE c."agent_id" IS NULL
  AND a."workspace_id" = c."workspace_id"
  AND a."system_key" = 'steel-ai';

-- Backfill 3/3: where a user has several live conversations with the same
-- agent, the most recent stays active and the others become read-only history.
UPDATE "ai_conversations" c
SET "archived_at" = now()
FROM (
  SELECT "id",
    ROW_NUMBER() OVER (
      PARTITION BY "workspace_id", "agent_id", "user_id"
      ORDER BY "updated_at" DESC, "id" DESC
    ) AS rn
  FROM "ai_conversations"
  WHERE "agent_id" IS NOT NULL
    AND "archived_at" IS NULL
    AND "deleted_at" IS NULL
) r
WHERE c."id" = r."id" AND r.rn > 1;

-- CreateIndex: one active conversation per (workspace, agent, user). Legacy
-- surplus rows were archived above, so the index builds on any data.
CREATE UNIQUE INDEX IF NOT EXISTS "ai_conversations_active_agent_user_key"
  ON "ai_conversations"("workspace_id", "agent_id", "user_id")
  WHERE "agent_id" IS NOT NULL AND "archived_at" IS NULL AND "deleted_at" IS NULL;
