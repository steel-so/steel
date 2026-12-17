import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden, whatsappQualityBlocked } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('../crm-campaign.service', () => ({
  CrmCampaignService: {
    get: vi.fn(),
    audiencePreview: vi.fn(),
    launch: vi.fn(),
  },
}))
vi.mock('../whatsapp-usage.service', () => ({
  WhatsAppUsageService: { get: vi.fn() },
}))
vi.mock('@/src/repositories/crm-campaign-lookup.repository', () => ({
  CrmCampaignLookupRepository: {
    findConnection: vi.fn(),
    findWhatsAppTemplate: vi.fn(),
  },
}))
vi.mock('@/src/lib/whatsapp/campaign-quality-gate', () => ({
  assertCampaignSendAllowed: vi.fn(),
}))
vi.mock('@/src/lib/whatsapp/meta-number-quality', () => ({
  metaNumberQualityOf: vi.fn(),
}))

import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { assertCampaignSendAllowed } from '@/src/lib/whatsapp/campaign-quality-gate'
import { metaNumberQualityOf } from '@/src/lib/whatsapp/meta-number-quality'
import { CrmCampaignLookupRepository } from '@/src/repositories/crm-campaign-lookup.repository'
import {
  CAMPAIGN_OPT_IN_NOTICE,
  CrmCampaignLaunchService,
} from '../crm-campaign-launch.service'
import { CrmCampaignService } from '../crm-campaign.service'
import { WhatsAppUsageService } from '../whatsapp-usage.service'

const get = vi.mocked(CrmCampaignService.get)
const preview = vi.mocked(CrmCampaignService.audiencePreview)
const launch = vi.mocked(CrmCampaignService.launch)
const usage = vi.mocked(WhatsAppUsageService.get)
const findConnection = vi.mocked(CrmCampaignLookupRepository.findConnection)
const findTemplate = vi.mocked(CrmCampaignLookupRepository.findWhatsAppTemplate)
const gate = vi.mocked(assertCampaignSendAllowed)
const numberQuality = vi.mocked(metaNumberQualityOf)

const DECLARED = { confirmLegalBasis: true }

const reach = (reachable: number, optedOut = 0) => ({
  reachable,
  optedOut,
  missing: 0,
})

const campaign = (over: Record<string, unknown> = {}) =>
  ({
    id: 'camp-1',
    name: 'Clínicas',
    status: 'DRAFT',
    issues: [],
    audience: { mailingListIds: ['l1'], allPeople: false, leadStages: [] },
    whatsappEnabled: true,
    whatsappConnectionId: 'conn-1',
    whatsappTemplateId: 'tpl-1',
    whatsappLegalBasis: 'LEGITIMATE_INTEREST',
    emailEnabled: false,
    emailSubject: null,
    emailFrom: null,
    emailLegalBasis: null,
    sendWindowStartHour: 9,
    sendWindowEndHour: 18,
    sendWeekdaysOnly: true,
    sendIntervalSeconds: 30,
    scheduledAt: null,
    ...over,
  }) as never

const emailCampaign = () =>
  campaign({
    whatsappEnabled: false,
    whatsappConnectionId: null,
    whatsappTemplateId: null,
    whatsappLegalBasis: null,
    emailEnabled: true,
    emailSubject: 'Novidades',
    emailFrom: 'contato@clinica.com',
    emailLegalBasis: 'CONSENT',
  })

beforeEach(() => {
  vi.resetAllMocks()
  get.mockResolvedValue(ok(campaign()))
  findConnection.mockResolvedValue(
    ok({ id: 'conn-1', provider: 'META' } as never),
  )
  findTemplate.mockResolvedValue(
    ok({ name: 'boas_vindas', quality: 'GREEN' } as never),
  )
  gate.mockResolvedValue(ok(undefined))
  numberQuality.mockResolvedValue('YELLOW')
  preview.mockResolvedValue(
    ok({ total: 12, email: reach(0), whatsapp: reach(10, 2) }),
  )
  usage.mockResolvedValue(ok({ messages: { used: 100, limit: 1000 } } as never))
  launch.mockResolvedValue(
    ok({ id: 'camp-1', name: 'Clínicas', status: 'SENDING' } as never),
  )
})

describe('CrmCampaignLaunchService.plan', () => {
  it('builds the final summary of a WhatsApp draft without launching', async () => {
    const plan = expectOk(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
    )

    expect(plan).toMatchObject({
      campaignId: 'camp-1',
      channels: ['WHATSAPP'],
      lists: 1,
      messages: 10,
      whatsappTemplate: 'boas_vindas',
      planRemaining: 900,
      numberQuality: 'YELLOW',
      templateQuality: 'GREEN',
      sendWindowStartHour: 9,
      scheduledAt: null,
    })
    expect(plan.reach.whatsapp?.optedOut).toBe(2)
    expect(plan.reach.email).toBeNull()
    expect(launch).not.toHaveBeenCalled()
    expect(gate).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'CRM_CAMPAIGN',
    )
  })

  it('also plans an e-mail draft, with no plan limit and no Meta lookups', async () => {
    get.mockResolvedValue(ok(emailCampaign()))
    preview.mockResolvedValue(
      ok({ total: 5, email: reach(5, 1), whatsapp: reach(0) }),
    )

    const plan = expectOk(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
    )

    expect(plan).toMatchObject({
      channels: ['EMAIL'],
      emailSubject: 'Novidades',
      emailFrom: 'contato@clinica.com',
      planRemaining: null,
      numberQuality: null,
      whatsappTemplate: null,
    })
    expect(findConnection).not.toHaveBeenCalled()
    expect(usage).not.toHaveBeenCalled()
  })

  it('refuses a campaign that is not a DRAFT', async () => {
    get.mockResolvedValue(ok(campaign({ status: 'SENDING' })))
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'CRM_CAMPAIGN_LOCKED',
    )
  })

  it('refuses a draft with issues', async () => {
    const issues = [{ step: 'content', message: 'Falta template' }]
    get.mockResolvedValue(ok(campaign({ issues })))
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'CRM_CAMPAIGN_INCOMPLETE',
    )
  })

  it('refuses when the number or template is RED (ADR 0070)', async () => {
    gate.mockResolvedValue(err(whatsappQualityBlocked('NUMBER')))
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'WHATSAPP_QUALITY_BLOCKED',
    )
  })

  it('refuses when nobody is reachable (opt-outs already removed)', async () => {
    preview.mockResolvedValue(
      ok({ total: 3, email: reach(0), whatsapp: reach(0, 3) }),
    )
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'CRM_CAMPAIGN_NO_RECIPIENTS',
    )
  })

  it('refuses when the recipients exceed the WhatsApp monthly limit', async () => {
    usage.mockResolvedValue(
      ok({ messages: { used: 995, limit: 1000 } } as never),
    )
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'VALIDATION_ERROR',
    )
  })

  it('treats an unlimited plan as no remaining cap', async () => {
    usage.mockResolvedValue(ok({ messages: { used: 5, limit: null } } as never))
    const plan = expectOk(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
    )
    expect(plan.planRemaining).toBeNull()
  })

  it('only reports a schedule that is still in the future', async () => {
    const now = new Date('2026-12-16T12:00:00Z')
    get.mockResolvedValue(
      ok(campaign({ scheduledAt: '2026-12-17T12:00:00.000Z' })),
    )
    expect(
      expectOk(await CrmCampaignLaunchService.plan('u1', 'ws-1', 'c', now))
        .scheduledAt,
    ).toBe('2026-12-17T12:00:00.000Z')

    get.mockResolvedValue(
      ok(campaign({ scheduledAt: '2026-12-15T12:00:00.000Z' })),
    )
    expect(
      expectOk(await CrmCampaignLaunchService.plan('u1', 'ws-1', 'c', now))
        .scheduledAt,
    ).toBeNull()
  })

  it('propagates the domain refusal (permission, other workspace)', async () => {
    get.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'FORBIDDEN',
    )
  })
})

describe('CAMPAIGN_OPT_IN_NOTICE', () => {
  it('warns that consent is guidance and that messages carry the unsubscribe link', () => {
    expect(CAMPAIGN_OPT_IN_NOTICE).toContain('não prova de consentimento')
    expect(CAMPAIGN_OPT_IN_NOTICE).toContain('link de descadastro')
    expect(CAMPAIGN_OPT_IN_NOTICE).toContain('opt-out')
  })
})

describe('CrmCampaignLaunchService.launch', () => {
  it('revalidates and then calls the existing launch', async () => {
    const out = expectOk(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
    )

    expect(get).toHaveBeenCalledTimes(1)
    expect(launch).toHaveBeenCalledWith('u1', 'ws-1', 'camp-1')
    expect(out).toEqual({
      id: 'camp-1',
      name: 'Clínicas',
      status: 'SENDING',
      messages: 10,
    })
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_campaign',
        action: 'accept',
        targetId: 'camp-1',
        meta: expect.objectContaining({
          messages: 10,
          channels: ['WHATSAPP'],
          via: 'ai_launch_confirmation',
          legalBasisDeclared: {
            by: 'u1',
            whatsappLegalBasis: 'LEGITIMATE_INTEREST',
            emailLegalBasis: null,
          },
        }),
      }),
    )
  })

  it('does not launch without the legal-basis declaration', async () => {
    for (const declaration of [undefined, {}, { confirmLegalBasis: false }]) {
      expectErr(
        await CrmCampaignLaunchService.launch(
          'u1',
          'ws-1',
          'camp-1',
          declaration,
        ),
        'VALIDATION_ERROR',
      )
    }
    expect(get).not.toHaveBeenCalled()
    expect(launch).not.toHaveBeenCalled()
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failure',
        reason: 'LEGAL_BASIS_NOT_DECLARED',
      }),
    )
  })

  it('refuses to plan when the active channel has no legal basis', async () => {
    get.mockResolvedValue(
      ok(
        campaign({
          issues: [
            {
              step: 'audience',
              message: 'Informe a base legal (LGPD) do envio por WhatsApp',
            },
          ],
          whatsappLegalBasis: null,
        }),
      ),
    )

    expectErr(
      await CrmCampaignLaunchService.plan('u1', 'ws-1', 'camp-1'),
      'CRM_CAMPAIGN_INCOMPLETE',
    )
    expectErr(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
      'CRM_CAMPAIGN_INCOMPLETE',
    )
    expect(launch).not.toHaveBeenCalled()
  })

  it('revalidates the open issues on the confirmation and does not launch', async () => {
    get.mockResolvedValue(
      ok(campaign({ issues: [{ step: 'content', message: 'Falta template' }] })),
    )

    expectErr(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
      'CRM_CAMPAIGN_INCOMPLETE',
    )
    expect(launch).not.toHaveBeenCalled()
  })

  it('does not launch when the state changed since the proposal', async () => {
    gate.mockResolvedValue(err(whatsappQualityBlocked('TEMPLATE', 'boas')))

    expectErr(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
      'WHATSAPP_QUALITY_BLOCKED',
    )
    expect(launch).not.toHaveBeenCalled()
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failure',
        reason: 'WHATSAPP_QUALITY_BLOCKED',
      }),
    )
  })

  it('does not launch a second time once the campaign left DRAFT', async () => {
    get.mockResolvedValue(ok(campaign({ status: 'SENDING' })))

    expectErr(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
      'CRM_CAMPAIGN_LOCKED',
    )
    expect(launch).not.toHaveBeenCalled()
  })

  it('propagates and audits a refusal of the existing launch', async () => {
    launch.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
      'FORBIDDEN',
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failure', reason: 'FORBIDDEN' }),
    )
  })

  it('launches an e-mail campaign through the same path', async () => {
    get.mockResolvedValue(ok(emailCampaign()))
    preview.mockResolvedValue(
      ok({ total: 5, email: reach(5), whatsapp: reach(0) }),
    )

    const out = expectOk(
      await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED),
    )

    expect(out.messages).toBe(5)
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it('logs who launched, the workspace and the counts, without personal data', async () => {
    await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED)
    const [event, fields] = vi.mocked(logger.info).mock.calls.at(-1) ?? []
    expect(event).toBe('crm.campaign.ai_launch_confirmed')
    expect(fields).toMatchObject({ workspaceId: 'ws-1', actorId: 'u1' })
    expect(String((fields as { detail: string }).detail)).toContain(
      '"messages":10',
    )
    expect(JSON.stringify(fields)).not.toMatch(/@|\+55|waId|Clínicas/)
  })

  it('never puts personal data in the audit trail', async () => {
    await CrmCampaignLaunchService.launch('u1', 'ws-1', 'camp-1', DECLARED)
    const meta = JSON.stringify(vi.mocked(auditMutation).mock.calls)
    expect(meta).not.toMatch(/@|\+55|waId/)
  })
})
