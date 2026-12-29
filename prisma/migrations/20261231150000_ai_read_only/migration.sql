-- Read-only AI, per person, per access profile and per agent. Off for
-- everything that already exists.
-- AlterTable
ALTER TABLE "memberships" ADD COLUMN "ai_read_only" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN "ai_read_only" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "steel_agents" ADD COLUMN "read_only" BOOLEAN NOT NULL DEFAULT false;
