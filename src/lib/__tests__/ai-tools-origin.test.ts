import { describe, expect, it } from 'vitest'
import {
  EXTERNAL_WRITE_TOOL_NAMES,
  INTERNAL_READ_TOOL_NAMES,
  toolOrigin,
} from '@/src/lib/ai/tools/origin'

describe('toolOrigin()', () => {
  it.each([
    ['sd_get_ticket', 'READ', 'external'],
    ['zap_conversation_get', 'READ', 'external'],
    ['tool_nobody_classified', 'READ', 'external'],
    ['ws_members', 'READ', 'internal'],
    ['crm_create_task', 'CREATE', 'internal'],
    ['act_run', 'ACTION', 'external'],
    ['mcp_slack__post_message', 'ACTION', 'external'],
    ['mcp_slack__list', 'READ', 'external'],
  ] as const)('%s (%s) is %s', (name, kind, origin) => {
    expect(toolOrigin({ name, kind })).toBe(origin)
  })

  // Reviewed list: adding a name here means someone read what it returns.
  it('keeps the exceptions explicit', () => {
    expect([...INTERNAL_READ_TOOL_NAMES]).toHaveLength(15)
    expect([...EXTERNAL_WRITE_TOOL_NAMES]).toHaveLength(2)
  })
})
