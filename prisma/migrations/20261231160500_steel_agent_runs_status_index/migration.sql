-- Alone in its file: CONCURRENTLY does not run inside a transaction, and Prisma
-- sends a file with several statements as one. If it fails, drop the invalid
-- index it leaves before deploying again.
CREATE INDEX CONCURRENTLY "steel_agent_runs_status_updated_at_idx" ON "steel_agent_runs"("status", "updated_at");
