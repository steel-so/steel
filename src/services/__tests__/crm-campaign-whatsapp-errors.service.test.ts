import type { CrmCampaign } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmCampaign,
  createFakeCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { whatsappQualityBlocked } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/services/crm-campaign-send.service')
vi.mock('@/src/cache/crm-campaign-dispatch.cache', () => ({
  CrmCampaignDispatchCache: { isHeld: vi.fn(), hold: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmCampaignDispatchCache } from '@/src/cache/crm-campaign-dispatch.cache'
import {
  CrmCampaignRecipientRepository,
  CrmCampaignRepository,
} from '@/src/repositories/crm-campaign.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CRM_CAMPAIGN_RESEND_MAX } from '@/src/schemas/crm-campaign.schema'
import {
  assertCampaignWhatsAppQuality,
  CrmCampaignSendService,
} from '../crm-campaign-send.service'
import { CrmCampaignWhatsAppErrorsService } from '../crm-campaign-whatsapp-errors.service'

const membership = vi.mocked(MembershipRepository)
const campaigns = vi.mocked(CrmCampaignRepository)
const recipients = vi.mocked(CrmCampaignRecipientRepository)
const send = vi.mocked(CrmCampaignSendService)
const cache = vi.mocked(CrmCampaignDispatchCache)

const WS = 'ws1'
const ACTOR = 'u1'
const NOW = new Date('2026-10-09T13:00:00.000Z')

function member(role: 'OWNER' | 'MEMBER' | 'VIEWER' = 'MEMBER') {
  membership.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role, userId: ACTOR, workspaceId: WS })),
  )
}

function campaign(overrides?: Partial<CrmCampaign>): CrmCampaign {
  return createFakeCrmCampaign({
    id: 'c1',
    workspaceId: WS,
    status: 'SENDING',
    whatsappEnabled: true,
    sendIntervalSeconds: 30,
    ...overrides,
  })
}

const failedRow = (id: string, error: string) =>
  createFakeCrmCampaignRecipient({
    id,
    campaignId: 'c1',
    whatsappStatus: 'FAILED',
    whatsappError: error,
  })

beforeEach(() => {
  vi.clearAllMocks()
  member()
  vi.mocked(assertCampaignWhatsAppQuality).mockResolvedValue(ok(undefined))
  campaigns.findById.mockResolvedValue(ok(campaign()))
  campaigns.transition.mockImplementation(async (_id, _from, data) =>
    ok(campaign(data as Partial<CrmCampaign>)),
  )
  recipients.listResendable.mockResolvedValue(
    ok({
      rows: [failedRow('r1', '131049: x'), failedRow('r2', '131026: y')],
      total: 2,
    }),
  )
  recipients.requeueFailedWhatsApp.mockResolvedValue(ok(2))
  cache.isHeld.mockResolvedValue(false)
  send.enqueueDispatch.mockResolvedValue(ok(undefined) as never)
})

describe('CrmCampaignWhatsAppErrorsService.resend()', () => {
  it('should send failed rows back to PENDING and queue one dispatch at the campaign pace', async () => {
    const result = expectOk(
      await CrmCampaignWhatsAppErrorsService.resend(
        ACTOR,
        WS,
        'c1',
        { errorCode: '131049' },
        NOW,
      ),
    )
    expect(result).toEqual({
      requeued: 2,
      remaining: 0,
      sendIntervalSeconds: 30,
    })
    expect(recipients.listResendable).toHaveBeenCalledWith(
      'c1',
      { ids: undefined, errorCode: '131049', search: undefined },
      CRM_CAMPAIGN_RESEND_MAX,
    )
    expect(recipients.requeueFailedWhatsApp).toHaveBeenCalledWith('c1', [
      'r1',
      'r2',
    ])
    expect(send.enqueueDispatch).toHaveBeenCalledTimes(1)
    expect(send.enqueueDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1', emailEnabled: false }),
      NOW,
    )
  })

  it('should not start a second pace while a round of the channel is still queued', async () => {
    cache.isHeld.mockResolvedValue(true)
    expectOk(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(recipients.requeueFailedWhatsApp).toHaveBeenCalled()
    expect(send.enqueueDispatch).not.toHaveBeenCalled()
  })

  it('should reopen a completed campaign before queueing', async () => {
    campaigns.findById.mockResolvedValue(ok(campaign({ status: 'COMPLETED' })))
    expectOk(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(campaigns.transition).toHaveBeenCalledWith(
      'c1',
      ['COMPLETED', 'FAILED'],
      expect.objectContaining({ status: 'SENDING', completedAt: null }),
    )
    expect(send.enqueueDispatch).toHaveBeenCalledTimes(1)
  })

  it('should keep a paused campaign paused (rows wait for the resume)', async () => {
    campaigns.findById.mockResolvedValue(ok(campaign({ status: 'PAUSED' })))
    expectOk(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(campaigns.transition).not.toHaveBeenCalled()
    expect(send.enqueueDispatch).not.toHaveBeenCalled()
  })

  it.each(['DRAFT', 'SCHEDULED', 'CANCELED'] as const)(
    'should refuse a %s campaign',
    async (status) => {
      campaigns.findById.mockResolvedValue(ok(campaign({ status })))
      const error = expectErr(
        await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
      )
      expect(error.code).toBe('CRM_CAMPAIGN_LOCKED')
      expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
    },
  )

  it('should refuse a campaign without WhatsApp', async () => {
    campaigns.findById.mockResolvedValue(
      ok(campaign({ whatsappEnabled: false })),
    )
    expectErr(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
  })

  it('should stop when the number or template quality is blocked', async () => {
    vi.mocked(assertCampaignWhatsAppQuality).mockResolvedValue(
      err(whatsappQualityBlocked('NUMBER') as never),
    )
    expectErr(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
  })

  it('should not touch anything when nobody is eligible (delivered, read or replied)', async () => {
    recipients.listResendable.mockResolvedValue(ok({ rows: [], total: 0 }))
    expect(
      expectOk(
        await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
      ).requeued,
    ).toBe(0)
    expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
    expect(send.enqueueDispatch).not.toHaveBeenCalled()
    expect(auditMutation).not.toHaveBeenCalled()
  })

  it('should report what stayed for the next request when the batch cap is hit', async () => {
    recipients.listResendable.mockResolvedValue(
      ok({
        rows: [failedRow('r1', '131049: x'), failedRow('r2', '131049: x')],
        total: 700,
      }),
    )
    expect(
      expectOk(
        await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
      ).remaining,
    ).toBe(698)
  })

  it('should audit once per batch with who, how many and the previous codes', async () => {
    expectOk(
      await CrmCampaignWhatsAppErrorsService.resend(
        ACTOR,
        WS,
        'c1',
        { errorCode: '131049', search: 'ana' },
        NOW,
      ),
    )
    expect(auditMutation).toHaveBeenCalledTimes(1)
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ACTOR,
        targetId: 'c1',
        meta: expect.objectContaining({
          operation: 'resend_failed_whatsapp',
          requeued: 2,
          filter: { errorCode: '131049', search: true, selected: 0 },
          previousCodes: { '131049': 1, '131026': 1 },
        }),
      }),
    )
  })

  it('should not resend a campaign of another workspace', async () => {
    campaigns.findById.mockResolvedValue(
      err({ code: 'NOT_FOUND', message: 'x', statusCode: 404 } as never),
    )
    expectErr(
      await CrmCampaignWhatsAppErrorsService.resend(
        ACTOR,
        'other-ws',
        'c1',
        {},
        NOW,
      ),
    )
    expect(campaigns.findById).toHaveBeenCalledWith('c1', 'other-ws')
    expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
  })

  it('should refuse a viewer', async () => {
    member('VIEWER')
    expectErr(
      await CrmCampaignWhatsAppErrorsService.resend(ACTOR, WS, 'c1', {}, NOW),
    )
    expect(recipients.requeueFailedWhatsApp).not.toHaveBeenCalled()
  })
})

describe('CrmCampaignWhatsAppErrorsService.summary()', () => {
  it('should count by code with percent over the messages sent and the interval', async () => {
    recipients.whatsappErrorBreakdown.mockResolvedValue(
      ok([
        { code: '131049', count: 30 },
        { code: null, count: 10 },
      ]),
    )
    recipients.countWhatsAppReached.mockResolvedValue(ok(200))
    const dto = expectOk(
      await CrmCampaignWhatsAppErrorsService.summary(ACTOR, WS, 'c1'),
    )
    expect(dto.failedCount).toBe(40)
    expect(dto.failedPercent).toBe(20)
    expect(dto.sendIntervalSeconds).toBe(30)
    expect(dto.byCode[0]).toMatchObject({
      code: '131049',
      count: 30,
      percent: 15,
      resendRisky: true,
    })
    expect(dto.byCode[1]).toMatchObject({ code: null, resendRisky: false })
  })
})

describe('CrmCampaignWhatsAppErrorsService.exportCsv()', () => {
  it('should export the phone, escape cells and defuse formulas, with one audit', async () => {
    recipients.listFailedForExport.mockResolvedValue(
      ok([
        createFakeCrmCampaignRecipient({
          name: '=HYPERLINK("x")',
          email: 'a;b@x.com',
          waId: '5511999990000',
          whatsappError: '131049: not delivered',
          whatsappResendCount: 1,
        }),
      ]),
    )
    const { csv, truncated } = expectOk(
      await CrmCampaignWhatsAppErrorsService.exportCsv(
        ACTOR,
        WS,
        'c1',
        '131049',
      ),
    )
    expect(truncated).toBe(false)
    expect(
      csv.startsWith('﻿nome;email;telefone;codigo_erro;erro;reenvios'),
    ).toBe(true)
    expect(csv).toContain(`'=HYPERLINK(""x"")`)
    expect(csv).toContain('"a;b@x.com"')
    expect(csv).toContain('5511999990000;131049;131049: not delivered;1')
    expect(recipients.listFailedForExport).toHaveBeenCalledWith(
      'c1',
      '131049',
      5001,
    )
    expect(auditMutation).toHaveBeenCalledTimes(1)
  })

  it('should cut the file at 5000 rows and flag it as truncated', async () => {
    const row = createFakeCrmCampaignRecipient({ whatsappError: '131049: x' })
    recipients.listFailedForExport.mockResolvedValue(
      ok(Array.from({ length: 5001 }, (_, i) => ({ ...row, name: `n${i}` }))),
    )
    const { csv, truncated } = expectOk(
      await CrmCampaignWhatsAppErrorsService.exportCsv(ACTOR, WS, 'c1'),
    )
    expect(truncated).toBe(true)
    expect(csv.trim().split('\r\n')).toHaveLength(5001)
  })

  it('should not export a campaign of another workspace', async () => {
    campaigns.findById.mockResolvedValue(
      err({ code: 'NOT_FOUND', message: 'x', statusCode: 404 } as never),
    )
    expectErr(
      await CrmCampaignWhatsAppErrorsService.exportCsv(ACTOR, 'other', 'c1'),
    )
    expect(recipients.listFailedForExport).not.toHaveBeenCalled()
  })
})
