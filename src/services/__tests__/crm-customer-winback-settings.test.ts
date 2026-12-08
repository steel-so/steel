import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-customer-campaign.repository')
vi.mock('@/src/repositories/crm-settings.repository')

import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { validateWinbackSettings } from '../crm-customer-winback-settings'

const campaigns = vi.mocked(CrmCustomerCampaignRepository)
const settings = vi.mocked(CrmSettingsRepository)

beforeEach(() => {
  vi.resetAllMocks()
  campaigns.findRelationshipCampaign.mockResolvedValue(ok({ id: 'cmp1' }))
  settings.findByWorkspace.mockResolvedValue(ok(null))
})

describe('validateWinbackSettings', () => {
  it('should accept an update that does not touch the win-back', async () => {
    expectOk(await validateWinbackSettings('ws1', {}))
    expect(campaigns.findRelationshipCampaign).not.toHaveBeenCalled()
    expect(settings.findByWorkspace).not.toHaveBeenCalled()
  })

  it('should accept a relationship campaign of the workspace', async () => {
    expectOk(
      await validateWinbackSettings('ws1', {
        customerWinbackEnabled: true,
        customerWinbackCampaignId: 'cmp1',
      }),
    )
    expect(campaigns.findRelationshipCampaign).toHaveBeenCalledWith(
      'ws1',
      'cmp1',
    )
  })

  it('should refuse a campaign that is not a relationship one of the workspace', async () => {
    campaigns.findRelationshipCampaign.mockResolvedValue(ok(null))
    expectErr(
      await validateWinbackSettings('ws1', {
        customerWinbackCampaignId: 'cmp9',
      }),
      'VALIDATION_ERROR',
    )
  })

  it('should refuse enabling it without a campaign', async () => {
    expectErr(
      await validateWinbackSettings('ws1', { customerWinbackEnabled: true }),
      'VALIDATION_ERROR',
    )
  })

  it('should enable it when the saved campaign is already set', async () => {
    settings.findByWorkspace.mockResolvedValue(
      ok(createFakeCrmSettings({ customerWinbackCampaignId: 'cmp1' })),
    )
    expectOk(
      await validateWinbackSettings('ws1', { customerWinbackEnabled: true }),
    )
  })

  it('should refuse enabling it while clearing the campaign', async () => {
    expectErr(
      await validateWinbackSettings('ws1', {
        customerWinbackEnabled: true,
        customerWinbackCampaignId: null,
      }),
      'VALIDATION_ERROR',
    )
  })

  it('should always let it be switched off', async () => {
    expectOk(
      await validateWinbackSettings('ws1', {
        customerWinbackEnabled: false,
        customerWinbackCampaignId: null,
      }),
    )
  })
})
