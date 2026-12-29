import type { AnySteelAiTool } from './types'

/**
 * Write tools that ALWAYS wait for a human click, whatever the mode that
 * called them (ADR 0078, complementing ADR 0021): Autopilot in the app, an
 * MCP client with `mcp:write`, a Steel Agent tool configured as automatic
 * and the WhatsApp auto-reply. They spend a third party's credits (Apollo)
 * or reach people outside the workspace (ADR 0092), so a prompt injected into
 * read data can at most *propose* them. Deletes are never automatic either.
 *
 * Kept as an explicit list (not a per-tool flag) so the full set of actions
 * that ignore Autopilot is reviewable in one place.
 */
export const ALWAYS_CONFIRM_TOOL_NAMES: ReadonlySet<string> = new Set([
  // Spends Apollo credits (confirmation 1 of the campaign flow).
  'crm_apollo_propose_import',
  // Sends to third parties (confirmation 2): WhatsApp/e-mail campaign launch.
  'crm_campaign_propose_launch',
  // Every other `customerFacing` tool; a registry test keeps them in step.
  'act_run',
  'sd_cancel_ticket',
  'sd_move_ticket_phase',
  'sd_reply_to_requester',
  'sd_request_approval',
  'zap_media_send',
  'zap_message_send_text',
  'zap_template_send',
])

/** Whether the tool must be proposed and confirmed even in automatic modes. */
export function isAlwaysConfirmTool(
  tool: Pick<AnySteelAiTool, 'name'> & Partial<Pick<AnySteelAiTool, 'kind'>>,
) {
  return tool.kind === 'DELETE' || ALWAYS_CONFIRM_TOOL_NAMES.has(tool.name)
}
