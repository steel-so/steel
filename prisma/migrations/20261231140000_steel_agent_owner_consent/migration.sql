-- An agent acts with the permissions of its owner, so the owner has to accept
-- it. Agents that already have an owner keep running: they are accepted here.
-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'AGENT_OWNER_CONSENT_REQUESTED';

-- AlterTable
ALTER TABLE "steel_agents" ADD COLUMN "owner_accepted_at" TIMESTAMP(3);

UPDATE "steel_agents" SET "owner_accepted_at" = CURRENT_TIMESTAMP WHERE "owner_id" IS NOT NULL;
