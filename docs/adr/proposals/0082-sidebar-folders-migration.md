# Proposta de migração — ADR 0082 (barra lateral do Steel AI)

**Não adicionada ao `prisma/migrations`.** Só entra com o OK do membro do
produto (regra da ADR 0079). Nome sugerido da pasta:
`20261231110000_steel_ai_sidebar_folders`.

Propriedades: aditiva (só cria tabela, colunas anuláveis ou com default e
índices), idempotente, nada é apagado nem alterado, compatível com N-1 (o
código anterior ignora as colunas e a tabela novas) e sem backfill de dados.

## `migration.sql`

```sql
-- ADR 0082: pastas, ordem e marcador de leitura da barra lateral do Steel AI.
-- Additive and idempotent: nothing is deleted or dropped. N-1 code ignores it.
-- Reversal: see rollback.sql in this directory and docs/adr/0082.

-- CreateTable
CREATE TABLE IF NOT EXISTS "ai_conversation_folders" (
  "id" TEXT NOT NULL,
  "workspace_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "parent_id" TEXT,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "collapsed" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "ai_conversation_folders_pkey" PRIMARY KEY ("id")
);

-- AlterTable: all nullable or defaulted; NULL last_read_at = "no unread tracking yet".
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "folder_id" TEXT;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "sort_order" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "pinned_position" INTEGER;
ALTER TABLE "ai_conversations" ADD COLUMN IF NOT EXISTS "last_read_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ai_conversation_folders_workspace_id_user_id_deleted_at_position_idx"
  ON "ai_conversation_folders"("workspace_id", "user_id", "deleted_at", "position");
CREATE INDEX IF NOT EXISTS "ai_conversation_folders_parent_id_idx"
  ON "ai_conversation_folders"("parent_id");
CREATE INDEX IF NOT EXISTS "ai_conversations_workspace_id_user_id_folder_id_idx"
  ON "ai_conversations"("workspace_id", "user_id", "folder_id");

-- AddForeignKey (guarded so a re-run is a no-op)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_conversation_folders_workspace_id_fkey') THEN
    ALTER TABLE "ai_conversation_folders"
      ADD CONSTRAINT "ai_conversation_folders_workspace_id_fkey"
      FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_conversation_folders_user_id_fkey') THEN
    ALTER TABLE "ai_conversation_folders"
      ADD CONSTRAINT "ai_conversation_folders_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_conversation_folders_parent_id_fkey') THEN
    ALTER TABLE "ai_conversation_folders"
      ADD CONSTRAINT "ai_conversation_folders_parent_id_fkey"
      FOREIGN KEY ("parent_id") REFERENCES "ai_conversation_folders"("id")
      ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ai_conversations_folder_id_fkey') THEN
    ALTER TABLE "ai_conversations"
      ADD CONSTRAINT "ai_conversations_folder_id_fkey"
      FOREIGN KEY ("folder_id") REFERENCES "ai_conversation_folders"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
```


## `rollback.sql` (manual, em transação)

```sql
BEGIN;
-- Safe step: detach and drop only the indexes and the conversation FK.
-- The columns and the table stay (harmless to N-1); nothing is deleted.
ALTER TABLE "ai_conversations" DROP CONSTRAINT IF EXISTS "ai_conversations_folder_id_fkey";
UPDATE "ai_conversations" SET "folder_id" = NULL WHERE "folder_id" IS NOT NULL;
DROP INDEX IF EXISTS "ai_conversations_workspace_id_user_id_folder_id_idx";

-- Optional, DESTRUCTIVE (loses only sidebar preferences: folders, order, read
-- markers). Back up first and uncomment on purpose.
-- ALTER TABLE "ai_conversations" DROP COLUMN IF EXISTS "folder_id";
-- ALTER TABLE "ai_conversations" DROP COLUMN IF EXISTS "sort_order";
-- ALTER TABLE "ai_conversations" DROP COLUMN IF EXISTS "pinned_position";
-- ALTER TABLE "ai_conversations" DROP COLUMN IF EXISTS "last_read_at";
-- DROP TABLE IF EXISTS "ai_conversation_folders";
COMMIT;
```

## `schema.prisma` correspondente

```prisma
model AiConversationFolder {
  id          String    @id @default(cuid())
  workspaceId String    @map("workspace_id")
  userId      String    @map("user_id")
  parentId    String?   @map("parent_id")
  name        String
  position    Int       @default(0)
  collapsed   Boolean   @default(false)
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")
  deletedAt   DateTime? @map("deleted_at")

  workspace     Workspace              @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  user          User                   @relation(fields: [userId], references: [id], onDelete: Cascade)
  parent        AiConversationFolder?  @relation("AiFolderTree", fields: [parentId], references: [id], onDelete: NoAction)
  children      AiConversationFolder[] @relation("AiFolderTree")
  conversations AiConversation[]

  @@index([workspaceId, userId, deletedAt, position])
  @@index([parentId])
  @@map("ai_conversation_folders")
}

// AiConversation, new fields:
//   folderId       String?   @map("folder_id")
//   sortOrder      Int       @default(0) @map("sort_order")
//   pinnedPosition Int?      @map("pinned_position")
//   lastReadAt     DateTime? @map("last_read_at")
//   folder         AiConversationFolder? @relation(fields: [folderId], references: [id], onDelete: SetNull)
//   @@index([workspaceId, userId, folderId])
```
