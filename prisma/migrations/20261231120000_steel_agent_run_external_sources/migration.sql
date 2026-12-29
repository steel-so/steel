-- Where the third-party content a run has read came from (ADR 0091).
-- Runs created before this column read as "none"; a paused one recomputes it
-- from its saved transcript when it resumes.
-- AlterTable
ALTER TABLE "steel_agent_runs" ADD COLUMN "external_sources" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
