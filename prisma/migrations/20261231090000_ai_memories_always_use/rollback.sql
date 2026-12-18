-- Manual reversal of 20261231090000_ai_memories_always_use.
-- Not run by Prisma. Run only after deploying code that no longer reads
-- "always_use". Loses only the flag; no memory is deleted.

ALTER TABLE "ai_memories" DROP COLUMN IF EXISTS "always_use";
