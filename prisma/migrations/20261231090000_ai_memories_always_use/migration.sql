-- Memórias "sempre usadas" (Steel AI): a memory flagged always_use is injected
-- in every prompt of its agent, besides the ones picked by the token budget.
-- Additive and idempotent: a constant default, no backfill and no rewrite of
-- existing rows' meaning (false = previous behavior), N-1 code ignores it.
-- Reversal: see rollback.sql in this directory.

-- AlterTable
ALTER TABLE "ai_memories" ADD COLUMN IF NOT EXISTS "always_use" BOOLEAN NOT NULL DEFAULT false;
