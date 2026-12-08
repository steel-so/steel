import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { createFakeResolvedCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { databaseError } from '@/src/errors'
import type { CustomerAudienceRecord } from '@/src/lib/crm-campaign/customer-audience'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/repositories/crm-campaign-audience.repository')
vi.mock('@/src/repositories/crm-customer-campaign.repository')
vi.mock('../crm-settings.service')

import { auditMutation } from '@/lib/axiom/audit'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignAudienceRepository } from '@/src/repositories/crm-campaign-audience.repository'
import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmCustomerWinbackService as Service } from '../crm-customer-winback.service'
import {
  CrmSettingsService,
  type ResolvedCrmSettings,
} from '../crm-settings.service'

const campaigns = vi.mocked(CrmCampaignRepository)
const audience = vi.mocked(CrmCampaignAudienceRepository)
const customers = vi.mocked(CrmCustomerCampaignRepository)
const settings = vi.mocked(CrmSettingsService)

const WS = 'ws1'
const NOW = new Date('2026-12-20T12:00:00.000Z')

function resolved(overrides: Partial<ResolvedCrmSettings> = {}) {
  return ok(
    createFakeResolvedCrmSettings({
      customerWinbackEnabled: true,
      customerWinbackCampaignId: 'cmp1',
      ...overrides,
    }),
  )
}

function record(
  overrides: Partial<CustomerAudienceRecord> = {},
): CustomerAudienceRecord {
  return {
    id: 'cu1',
    status: 'INACTIVE',
    customerSince: new Date('2026-01-01T12:00:00.000Z'),
    lastActivityAt: new Date('2026-06-01T12:00:00.000Z'),
    accountOwnerId: null,
    sourceLeadId: null,
    person: {
      id: 'p1',
      name: 'Maria Souza',
      emails: ['maria@acme.com'],
      phones: ['11999990000'],
    },
    company: null,
    contracts: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  settings.resolve.mockResolvedValue(resolved())
  campaigns.findByIdUnscoped.mockResolvedValue(
    ok(
      createFakeCrmCampaign({
        id: 'cmp1',
        workspaceId: WS,
        purpose: 'RELATIONSHIP',
        status: 'SENDING',
        emailEnabled: true,
        whatsappEnabled: true,
      }),
    ),
  )
  customers.findAudienceRecord.mockResolvedValue(ok(record()))
  audience.emailOptOuts.mockResolvedValue(
    ok({ emails: new Set(), personIds: new Set() }),
  )
  audience.whatsappOptOuts.mockResolvedValue(ok(new Set()))
  customers.enrollWithRecipient.mockResolvedValue(ok(true))
  campaigns.transition.mockResolvedValue(ok(null))
})

describe('CrmCustomerWinbackService.onInactivated', () => {
  it('should enroll the customer with a recipient reachable on both channels', async () => {
    const outcome = await Service.onInactivated(WS, 'cu1', NOW)

    expect(outcome).toEqual({ status: 'enrolled' })
    expect(customers.enrollWithRecipient).toHaveBeenCalledWith({
      workspaceId: WS,
      campaignId: 'cmp1',
      customerId: 'cu1',
      customerStatus: 'INACTIVE',
      enrolledAt: NOW,
      recipient: {
        personId: 'p1',
        leadId: null,
        name: 'Maria Souza',
        email: 'maria@acme.com',
        waId: '5511999990000',
        emailStatus: 'PENDING',
        emailSkipReason: null,
        whatsappStatus: 'PENDING',
        whatsappSkipReason: null,
      },
    })
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_campaign',
        targetId: 'cmp1',
        actorId: null,
        meta: expect.objectContaining({ via: 'customer_winback' }),
      }),
    )
  })

  it('should do nothing while the manager has not enabled it', async () => {
    settings.resolve.mockResolvedValue(
      resolved({ customerWinbackEnabled: false }),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toEqual({
      status: 'skipped',
      reason: 'disabled',
    })
    expect(customers.enrollWithRecipient).not.toHaveBeenCalled()
  })

  it('should do nothing without a chosen campaign', async () => {
    settings.resolve.mockResolvedValue(
      resolved({ customerWinbackCampaignId: null }),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'disabled',
    })
  })

  it('should be idempotent: a customer already in the campaign is not enrolled twice', async () => {
    customers.enrollWithRecipient.mockResolvedValue(ok(false))

    expect(await Service.onInactivated(WS, 'cu1', NOW)).toEqual({
      status: 'skipped',
      reason: 'already_enrolled',
    })
    expect(auditMutation).not.toHaveBeenCalled()
    expect(campaigns.transition).not.toHaveBeenCalled()
  })

  it('should skip a campaign of another workspace or a sales one', async () => {
    campaigns.findByIdUnscoped.mockResolvedValue(
      ok(
        createFakeCrmCampaign({
          workspaceId: 'other',
          purpose: 'RELATIONSHIP',
        }),
      ),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'campaign_missing',
    })

    campaigns.findByIdUnscoped.mockResolvedValue(
      ok(createFakeCrmCampaign({ workspaceId: WS, purpose: 'SALES' })),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'campaign_missing',
    })
    campaigns.findByIdUnscoped.mockResolvedValue(ok(null))
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'campaign_missing',
    })
  })

  it.each(['DRAFT', 'CANCELED', 'FAILED'] as const)(
    'should not enroll into a %s campaign',
    async (status) => {
      campaigns.findByIdUnscoped.mockResolvedValue(
        ok(
          createFakeCrmCampaign({
            workspaceId: WS,
            purpose: 'RELATIONSHIP',
            status,
          }),
        ),
      )
      expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
        reason: 'campaign_not_running',
      })
      expect(customers.enrollWithRecipient).not.toHaveBeenCalled()
    },
  )

  it('should reopen a COMPLETED campaign so the new recipient is sent', async () => {
    campaigns.findByIdUnscoped.mockResolvedValue(
      ok(
        createFakeCrmCampaign({
          id: 'cmp1',
          workspaceId: WS,
          purpose: 'RELATIONSHIP',
          status: 'COMPLETED',
        }),
      ),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toEqual({
      status: 'enrolled',
    })
    expect(campaigns.transition).toHaveBeenCalledWith('cmp1', ['COMPLETED'], {
      status: 'SENDING',
      completedAt: null,
    })
  })

  it('should not reopen a campaign when the customer was already in', async () => {
    campaigns.findByIdUnscoped.mockResolvedValue(
      ok(
        createFakeCrmCampaign({
          workspaceId: WS,
          purpose: 'RELATIONSHIP',
          status: 'COMPLETED',
        }),
      ),
    )
    customers.enrollWithRecipient.mockResolvedValue(ok(false))
    await Service.onInactivated(WS, 'cu1', NOW)
    expect(campaigns.transition).not.toHaveBeenCalled()
  })

  it('should skip a customer that is not inactive any more or is gone', async () => {
    customers.findAudienceRecord.mockResolvedValue(
      ok(record({ status: 'ACTIVE' })),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'customer_not_inactive',
    })
    customers.findAudienceRecord.mockResolvedValue(ok(null))
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'customer_missing',
    })
  })

  it('should honor the opt-outs: an opted-out customer is not enrolled', async () => {
    audience.emailOptOuts.mockResolvedValue(
      ok({ emails: new Set(['maria@acme.com']), personIds: new Set() }),
    )
    audience.whatsappOptOuts.mockResolvedValue(ok(new Set(['5511999990000'])))

    expect(await Service.onInactivated(WS, 'cu1', NOW)).toEqual({
      status: 'skipped',
      reason: 'unreachable',
    })
    expect(customers.enrollWithRecipient).not.toHaveBeenCalled()
  })

  it('should enroll through the remaining channel when only one is opted out', async () => {
    audience.emailOptOuts.mockResolvedValue(
      ok({ emails: new Set(['maria@acme.com']), personIds: new Set() }),
    )
    await Service.onInactivated(WS, 'cu1', NOW)
    expect(customers.enrollWithRecipient).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: expect.objectContaining({
          emailStatus: 'SKIPPED',
          emailSkipReason: 'opted_out',
          whatsappStatus: 'PENDING',
        }),
      }),
    )
  })

  it('should skip a customer with no contact at all', async () => {
    customers.findAudienceRecord.mockResolvedValue(
      ok(
        record({
          person: { id: 'p1', name: 'Sem contato', emails: [], phones: [] },
        }),
      ),
    )
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toMatchObject({
      reason: 'unreachable',
    })
  })

  it('should never throw: a failure is logged and swallowed', async () => {
    customers.enrollWithRecipient.mockResolvedValue(err(databaseError('boom')))
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toBeNull()

    settings.resolve.mockRejectedValue(new Error('crash'))
    expect(await Service.onInactivated(WS, 'cu1', NOW)).toBeNull()
  })
})
