-- What an external MCP tool is allowed to be is the admin's word, never the
-- server's: every tool is a write until it is listed in "read_only_tools".
-- "suspended_tools" holds the released tools whose definition changed.
-- AlterTable
ALTER TABLE "steel_mcp_servers"
  ADD COLUMN "read_only_tools" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "suspended_tools" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
