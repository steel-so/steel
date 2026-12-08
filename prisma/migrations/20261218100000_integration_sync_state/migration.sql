-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'INTEGRATION_ALERT';

-- CreateTable
CREATE TABLE "integration_sync_states" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "last_sync_at" TIMESTAMP(3),
    "last_attempt_at" TIMESTAMP(3),
    "last_error" TEXT,
    "alerted_status" TEXT,
    "alerted_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "integration_sync_states_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "integration_sync_states_kind_target_id_key" ON "integration_sync_states"("kind", "target_id");
