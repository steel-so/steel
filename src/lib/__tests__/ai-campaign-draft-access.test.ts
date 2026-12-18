import { describe, expect, it } from 'vitest'
import { canReadCampaignDraft } from '@/src/lib/ai/campaign/draft-access'
import type { AiToolAccess } from '@/src/lib/ai/tools/registry'

function access(over: Partial<AiToolAccess> = {}): AiToolAccess {
  return {
    modules: ['CRM'],
    isPrivileged: false,
    permissions: { email: ['VIEW', 'CREATE'] },
    agentModeEnabled: true,
    aiEnabled: true,
    agentsEnabled: true,
    autopilotEnabled: false,
    ...over,
  } as AiToolAccess
}

describe('canReadCampaignDraft()', () => {
  it('should allow who may save the draft', () => {
    expect(canReadCampaignDraft(access())).toBe(true)
    expect(
      canReadCampaignDraft(access({ isPrivileged: true, permissions: null })),
    ).toBe(true)
  })

  it('should hide the draft from a member without e-mail create permission', () => {
    expect(
      canReadCampaignDraft(access({ permissions: { email: ['VIEW'] } })),
    ).toBe(false)
    expect(canReadCampaignDraft(access({ permissions: null }))).toBe(false)
  })

  it('should hide the draft when the CRM module is off', () => {
    expect(canReadCampaignDraft(access({ modules: [] }))).toBe(false)
  })
})
