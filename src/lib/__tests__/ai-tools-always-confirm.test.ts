import { describe, expect, it } from 'vitest'
import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'

describe('always-confirm tools (ADR 0078)', () => {
  it('flags the Apollo import and nothing ordinary', () => {
    expect(isAlwaysConfirmTool({ name: 'crm_apollo_propose_import' })).toBe(
      true,
    )
    expect(isAlwaysConfirmTool({ name: 'crm_create_lead' })).toBe(false)
  })
})
