-- CreateEnum
CREATE TYPE "CrmTimelineEntityType" AS ENUM ('LEAD', 'PERSON', 'COMPANY', 'OPPORTUNITY', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "CrmTimelineCategory" AS ENUM ('CAPTURE', 'PROFILE_CHANGE', 'LIST_MEMBERSHIP', 'CAMPAIGN_RECEIVED', 'CONTENT_ACCESSED', 'CLICK_REPLY', 'CONVERSATION', 'SCORE_CHANGE', 'COMMERCIAL_MOVE', 'PROPOSAL_NEGOTIATION', 'SALE_WON_LOST', 'CANCELLATION', 'AUTOMATION_REVERTED', 'COMMS_BLOCK_OPTOUT');

-- CreateEnum
CREATE TYPE "CrmTimelineOrigin" AS ENUM ('USER', 'AUTOMATION', 'SYSTEM', 'WEBHOOK', 'API', 'IMPORT', 'AI');

-- CreateTable
CREATE TABLE "crm_timeline_events" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "entity_type" "CrmTimelineEntityType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "related_entities" JSONB NOT NULL DEFAULT '[]',
    "category" "CrmTimelineCategory" NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" TEXT,
    "actor_label" TEXT NOT NULL,
    "origin" "CrmTimelineOrigin" NOT NULL,
    "source" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ref_type" TEXT,
    "ref_id" TEXT,
    "request_id" TEXT,
    "anonymized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_timeline_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crm_timeline_events_workspace_id_entity_type_entity_id_ref__key" ON "crm_timeline_events"("workspace_id", "entity_type", "entity_id", "ref_type", "ref_id");

-- CreateIndex
CREATE INDEX "crm_timeline_events_workspace_id_entity_type_entity_id_occ_idx" ON "crm_timeline_events"("workspace_id", "entity_type", "entity_id", "occurred_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "crm_timeline_events_workspace_id_category_occurred_at_idx" ON "crm_timeline_events"("workspace_id", "category", "occurred_at");

-- AddForeignKey
ALTER TABLE "crm_timeline_events" ADD CONSTRAINT "crm_timeline_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
