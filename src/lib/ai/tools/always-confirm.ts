import type { AnySteelAiTool } from './types'

/**
 * Write tools that ALWAYS wait for a human click, whatever the mode that
 * called them (ADR 0078, complementing ADR 0021): Autopilot in the app, an
 * MCP client with `mcp:write`, a Steel Agent tool configured as automatic
 * and the WhatsApp auto-reply. They spend a third party's credits (Apollo)
 * or reach people outside the workspace, so a prompt injected into read data
 * can at most *propose* them.
 *
 * Kept as an explicit list (not a per-tool flag) so the full set of actions
 * that ignore Autopilot is reviewable in one place.
 */
export const ALWAYS_CONFIRM_TOOL_NAMES: ReadonlySet<string> = new Set([
  // Spends Apollo credits (confirmation 1 of the campaign flow).
  'crm_apollo_propose_import',
  // Sends to third parties (confirmation 2): WhatsApp/e-mail campaign launch.
  'crm_campaign_propose_launch',
])

/** Whether the tool must be proposed and confirmed even in automatic modes. */
export function isAlwaysConfirmTool(tool: Pick<AnySteelAiTool, 'name'>) {
  return ALWAYS_CONFIRM_TOOL_NAMES.has(tool.name)
}
