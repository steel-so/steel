CREATE TYPE "CrmOwnerStrategy" AS ENUM ('PORTFOLIO', 'PRODUCT', 'ROUND_ROBIN');

ALTER TABLE "crm_settings"
  ADD COLUMN "opportunity_owner_strategy" "CrmOwnerStrategy"[] NOT NULL DEFAULT ARRAY[]::"CrmOwnerStrategy"[],
  ADD COLUMN "opportunity_owner_pool" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "crm_products"
  ADD COLUMN "owner_id" TEXT,
  ADD COLUMN "team_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "crm_opportunities" ADD COLUMN "owner_strategy" "CrmOwnerStrategy";

CREATE TABLE "crm_owner_rotations" (
  "id" TEXT NOT NULL,
  "workspace_id" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "last_assigned_at" TIMESTAMP(3),
  "assigned_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "crm_owner_rotations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "crm_owner_rotations_workspace_id_scope_user_id_key" ON "crm_owner_rotations"("workspace_id", "scope", "user_id");
CREATE INDEX "crm_owner_rotations_workspace_id_scope_idx" ON "crm_owner_rotations"("workspace_id", "scope");
CREATE INDEX "crm_products_owner_id_idx" ON "crm_products"("owner_id");

ALTER TABLE "crm_products" ADD CONSTRAINT "crm_products_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "crm_owner_rotations" ADD CONSTRAINT "crm_owner_rotations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_owner_rotations" ADD CONSTRAINT "crm_owner_rotations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
