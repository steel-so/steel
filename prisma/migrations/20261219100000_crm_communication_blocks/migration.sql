-- CreateEnum
CREATE TYPE "CrmCommunicationBlockKind" AS ENUM ('EMAIL', 'PHONE', 'DOMAIN');

-- CreateEnum
CREATE TYPE "CrmCommunicationBlockScope" AS ENUM ('ALL', 'EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "CrmCommunicationBlockReason" AS ENUM ('MANUAL', 'COMPLAINT', 'LEGAL_REQUEST', 'OPT_OUT', 'HARD_BOUNCE', 'COMPETITOR', 'DO_NOT_CONTACT', 'OTHER');

-- CreateEnum
CREATE TYPE "CrmCommunicationBlockSource" AS ENUM ('USER', 'IMPORT', 'AUTO');

-- CreateTable
CREATE TABLE "crm_communication_blocks" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "kind" "CrmCommunicationBlockKind" NOT NULL,
    "value" TEXT NOT NULL,
    "channel_scope" "CrmCommunicationBlockScope" NOT NULL DEFAULT 'ALL',
    "reason" "CrmCommunicationBlockReason" NOT NULL DEFAULT 'MANUAL',
    "note" VARCHAR(500),
    "source" "CrmCommunicationBlockSource" NOT NULL DEFAULT 'USER',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "removed_at" TIMESTAMP(3),
    "removed_by_id" TEXT,
    "removed_reason" VARCHAR(500),

    CONSTRAINT "crm_communication_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_communication_blocks_workspace_id_kind_value_idx" ON "crm_communication_blocks"("workspace_id", "kind", "value");

-- CreateIndex
CREATE INDEX "crm_communication_blocks_workspace_id_removed_at_created_at_idx" ON "crm_communication_blocks"("workspace_id", "removed_at", "created_at");

-- One active block per target (unblocking keeps the row as history).
CREATE UNIQUE INDEX "crm_communication_blocks_active_key" ON "crm_communication_blocks"("workspace_id", "kind", "value", "channel_scope") WHERE "removed_at" IS NULL;

-- AddForeignKey
ALTER TABLE "crm_communication_blocks" ADD CONSTRAINT "crm_communication_blocks_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
