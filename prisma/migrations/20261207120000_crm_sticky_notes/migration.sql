-- CreateTable
CREATE TABLE "crm_sticky_notes" (
    "id" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "color" "StickyColor" NOT NULL DEFAULT 'YELLOW',
    "workspace_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crm_sticky_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crm_sticky_notes_workspace_id_updated_at_idx" ON "crm_sticky_notes"("workspace_id", "updated_at");

-- AddForeignKey
ALTER TABLE "crm_sticky_notes" ADD CONSTRAINT "crm_sticky_notes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crm_sticky_notes" ADD CONSTRAINT "crm_sticky_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
