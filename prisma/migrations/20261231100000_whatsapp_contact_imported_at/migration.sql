-- Contatos de WhatsApp: data da última importação de planilha. Uma
-- reimportação de contato já existente passa a atualizar essa data, e o
-- seletor de campanha ("Inseridos hoje") usa importedAt, ou createdAt quando nulo.
-- Additive and idempotent: nullable column, no default, no backfill, no index;
-- N-1 code ignores it. Reversal: see rollback.sql in this directory.

-- AlterTable
ALTER TABLE "whatsapp_contacts" ADD COLUMN IF NOT EXISTS "imported_at" TIMESTAMP(3);
