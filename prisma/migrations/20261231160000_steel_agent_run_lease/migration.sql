-- Who is executing a Steel Agent run and until when (ADR 0096).
ALTER TABLE "steel_agent_runs" ADD COLUMN "lease_token" TEXT,
ADD COLUMN "lease_until" TIMESTAMP(3);

CREATE INDEX "steel_agent_runs_status_updated_at_idx" ON "steel_agent_runs"("status", "updated_at");
