import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { ok } from '@/src/lib/result'
import {
  CrmCampaignRecipientRepository,
  CrmCampaignRepository,
} from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignRulesRepository } from '@/src/repositories/crm-campaign-rules.repository'
import { CrmCampaignHandoffService } from '../crm-campaign-handoff.service'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/repositories/crm-campaign-rules.repository')

const NOW = new Date('2026-12-08T12:00:00Z')

const source = createFakeCrmCampaign({
  id: 'src',
  fallbackCampaignId: 'nurture',
  fallbackAfterDays: 7,
})
const nurture = createFakeCrmCampaign({
  id: 'nurture',
  workspaceId: source.workspaceId,
  purpose: 'RELATIONSHIP',
  status: 'SENDING',
  emailEnabled: true,
})

const recipient = (id: string, email: string) =>
  ({
    id,
    personId: null,
    leadId: `lead-${id}`,
    name: id,
    email,
    waId: null,
  }) as never

describe('CrmCampaignHandoffService.run()', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(CrmCampaignRepository.listRunnable).mockResolvedValue(
      ok([source]),
    )
    vi.mocked(CrmCampaignRepository.findByIdUnscoped).mockResolvedValue(
      ok(nurture),
    )
    vi.mocked(CrmCampaignRulesRepository.markHandedOff).mockResolvedValue(
      ok(undefined),
    )
    vi.mocked(CrmCampaignRecipientRepository.createMany).mockResolvedValue(
      ok(1),
    )
  })

  it('should move unanswered contacts to the relationship campaign', async () => {
    vi.mocked(CrmCampaignRulesRepository.findUnanswered).mockResolvedValue(
      ok([recipient('a', 'a@x.com')]),
    )
    vi.mocked(CrmCampaignRulesRepository.existingContacts).mockResolvedValue(
      ok([]),
    )

    const result = await CrmCampaignHandoffService.run(NOW)

    expect(result).toEqual(ok({ handedOff: 1 }))
    const rows = vi.mocked(CrmCampaignRecipientRepository.createMany).mock
      .calls[0][2]
    expect(rows[0]).toMatchObject({ email: 'a@x.com', emailStatus: 'PENDING' })
    expect(CrmCampaignRulesRepository.markHandedOff).toHaveBeenCalledWith(
      ['a'],
      NOW,
    )
  })

  it('should not enroll a contact already in the target', async () => {
    vi.mocked(CrmCampaignRulesRepository.findUnanswered).mockResolvedValue(
      ok([recipient('a', 'a@x.com')]),
    )
    vi.mocked(CrmCampaignRulesRepository.existingContacts).mockResolvedValue(
      ok([{ personId: null, leadId: null, email: 'a@x.com' }]),
    )

    const result = await CrmCampaignHandoffService.run(NOW)

    expect(result).toEqual(ok({ handedOff: 0 }))
    expect(CrmCampaignRecipientRepository.createMany).not.toHaveBeenCalled()
  })

  it('should ignore a fallback that is not a running relationship campaign', async () => {
    vi.mocked(CrmCampaignRepository.findByIdUnscoped).mockResolvedValue(
      ok({ ...nurture, purpose: 'SALES' }),
    )

    const result = await CrmCampaignHandoffService.run(NOW)

    expect(result).toEqual(ok({ handedOff: 0 }))
    expect(CrmCampaignRulesRepository.findUnanswered).not.toHaveBeenCalled()
  })
})
