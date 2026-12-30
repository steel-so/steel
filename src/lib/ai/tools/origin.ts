import { isMcpToolName } from '@/src/lib/steel-agents/mcp-tools'
import { GET_SKILL_TOOL_NAME } from '../context/skill-command'
import type { ToolResultOrigin } from './tool-result'
import type { AnySteelAiTool } from './types'

/**
 * Who wrote what a tool returns (ADR 0091). Once a run has read `external`
 * content its writes wait for a person, so this list is a security control:
 * a tool enters it only when its result holds nothing but numbers, ids and
 * text written by the team. Anything not listed counts as external.
 */
export const INTERNAL_READ_TOOL_NAMES: ReadonlySet<string> = new Set([
  'act_list_connectors',
  'crm_get_forecast',
  'crm_list_mailing_lists',
  'crm_list_pipelines',
  GET_SKILL_TOOL_NAME,
  'sd_catalog',
  'sd_ticket_counts',
  'ws_ai_usage',
  'ws_invitations',
  'ws_members',
  'ws_overview',
  'zap_broadcasts_list',
  'zap_connections_status',
  'zap_quick_replies_list',
  'zap_templates_list',
])

/** Writes that answer with third-party text instead of what they wrote. */
export const EXTERNAL_WRITE_TOOL_NAMES: ReadonlySet<string> = new Set([
  'act_run',
  'sd_create_kb_draft_from_ticket',
])

export function toolOrigin(
  tool: Pick<AnySteelAiTool, 'name' | 'kind'>,
): ToolResultOrigin {
  if (isMcpToolName(tool.name)) return 'external'
  const internal =
    tool.kind === 'READ'
      ? INTERNAL_READ_TOOL_NAMES.has(tool.name)
      : !EXTERNAL_WRITE_TOOL_NAMES.has(tool.name)
  return internal ? 'internal' : 'external'
}
