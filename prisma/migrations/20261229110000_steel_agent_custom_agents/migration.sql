-- CreateEnum
CREATE TYPE "SteelAgentMode" AS ENUM ('CHAT', 'AUTONOMOUS', 'BOTH');

-- AlterTable
ALTER TABLE "steel_agents" ADD COLUMN     "avatar_config" JSONB,
ADD COLUMN     "mode" "SteelAgentMode" NOT NULL DEFAULT 'AUTONOMOUS',
ADD COLUMN     "model_key" TEXT;

-- AlterTable
ALTER TABLE "ai_conversations" ADD COLUMN     "agent_id" TEXT;

-- AlterTable
ALTER TABLE "ai_memories" ADD COLUMN     "agent_id" TEXT;

-- AlterTable
ALTER TABLE "ai_skills" ADD COLUMN     "agent_id" TEXT;

-- CreateIndex
CREATE INDEX "ai_conversations_workspace_id_agent_id_idx" ON "ai_conversations"("workspace_id", "agent_id");

-- CreateIndex
CREATE INDEX "ai_memories_workspace_id_agent_id_idx" ON "ai_memories"("workspace_id", "agent_id");

-- CreateIndex
CREATE INDEX "ai_skills_workspace_id_agent_id_idx" ON "ai_skills"("workspace_id", "agent_id");

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "steel_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_skills" ADD CONSTRAINT "ai_skills_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "steel_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "steel_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
