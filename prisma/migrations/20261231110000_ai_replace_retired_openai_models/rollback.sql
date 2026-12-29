-- Manual reversal of 20261231110000_ai_replace_retired_openai_models.
-- Not run by Prisma. Only the column default can be restored: the replaced
-- choices are not recorded, and the retired models no longer answer.

ALTER TABLE "whatsapp_ai_configs" ALTER COLUMN "model" SET DEFAULT 'gpt-4o-mini';
