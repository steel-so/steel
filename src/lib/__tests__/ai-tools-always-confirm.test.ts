import { describe, expect, it } from 'vitest'
import { STEEL_AI_TOOLS } from '@/src/lib/ai/tools'
import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'

describe('always-confirm tools (ADR 0078)', () => {
  it('flags the Apollo import and nothing ordinary', () => {
    expect(isAlwaysConfirmTool({ name: 'crm_apollo_propose_import' })).toBe(
      true,
    )
    expect(isAlwaysConfirmTool({ name: 'crm_campaign_propose_launch' })).toBe(
      true,
    )
    expect(isAlwaysConfirmTool({ name: 'crm_campaign_save_draft' })).toBe(false)
    expect(isAlwaysConfirmTool({ name: 'crm_create_lead' })).toBe(false)
  })

  it('covers every delete and every customer-facing tool (ADR 0092)', () => {
    const unguarded = STEEL_AI_TOOLS.filter(
      (tool) =>
        (tool.kind === 'DELETE' || tool.customerFacing) &&
        !isAlwaysConfirmTool(tool),
    )
    expect(unguarded.map((tool) => tool.name)).toEqual([])
  })
})
