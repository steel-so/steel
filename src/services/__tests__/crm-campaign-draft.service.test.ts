import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'
import { SaveCrmCampaignDraftSchema } from '@/src/schemas/crm-campaign.schema'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('../crm-campaign.service', () => ({
  CrmCampaignService: { create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { CrmCampaignDraftService } from '../crm-campaign-draft.service'
import { CrmCampaignService } from '../crm-campaign.service'

const create = vi.mocked(CrmCampaignService.create)
const update = vi.mocked(CrmCampaignService.update)
const remove = vi.mocked(CrmCampaignService.remove)

const detail = (over: Record<string, unknown> = {}) =>
  ({
    id: 'camp-1',
    name: 'Clínicas',
    status: 'DRAFT',
    whatsappEnabled: true,
    audience: { mailingListIds: ['list-1'], allPeople: false, leadStages: [] },
    issues: [{ step: 'content', message: 'Escolha o template' }],
    ...over,
  }) as never

const parse = (raw: Record<string, unknown>) =>
  SaveCrmCampaignDraftSchema.parse(raw)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SaveCrmCampaignDraftSchema', () => {
  it('needs name and channel to create', () => {
    expect(SaveCrmCampaignDraftSchema.safeParse({ name: 'X' }).success).toBe(
      false,
    )
    expect(
      SaveCrmCampaignDraftSchema.safeParse({ name: 'X', channel: 'EMAIL' })
        .success,
    ).toBe(true)
  })

  it('accepts an edit by campaignId alone and refuses form + url together', () => {
    expect(
      SaveCrmCampaignDraftSchema.safeParse({ campaignId: 'c1' }).success,
    ).toBe(true)
    expect(
      SaveCrmCampaignDraftSchema.safeParse({
        campaignId: 'c1',
        formId: 'f1',
        externalUrl: 'https://exemplo.com.br',
      }).success,
    ).toBe(false)
  })
})

describe('CrmCampaignDraftService.save', () => {
  it('creates a DRAFT and fills it, sending nothing', async () => {
    create.mockResolvedValue(ok(detail({ issues: [] })))
    update.mockResolvedValue(ok(detail()))

    const out = expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({
          name: 'Clínicas',
          channel: 'WHATSAPP',
          mailingListIds: ['list-1'],
          whatsappTemplateId: 'tpl-1',
          externalUrl: 'https://exemplo.com.br/oferta',
          sendIntervalSeconds: 30,
        }),
      ),
    )

    expect(create).toHaveBeenCalledWith('u1', 'ws-1', { name: 'Clínicas' })
    expect(update).toHaveBeenCalledWith(
      'u1',
      'ws-1',
      'camp-1',
      expect.objectContaining({
        whatsappEnabled: true,
        emailEnabled: false,
        firstChannel: 'WHATSAPP',
        audience: {
          mailingListIds: ['list-1'],
          allPeople: false,
          leadStages: [],
        },
        whatsappTemplateId: 'tpl-1',
        destinationType: 'EXTERNAL_URL',
        externalUrl: 'https://exemplo.com.br/oferta',
        sendIntervalSeconds: 30,
      }),
    )
    // Never scheduled/launched from here.
    const dto = update.mock.calls[0][3] as Record<string, unknown>
    expect(dto).not.toHaveProperty('scheduledAt')
    expect(out).toMatchObject({
      id: 'camp-1',
      status: 'DRAFT',
      created: true,
      channel: 'WHATSAPP',
      mailingListIds: ['list-1'],
    })
    expect(out.issues).toHaveLength(1)
  })

  it('sets the e-mail channel and leaves the link out when none is given', async () => {
    create.mockResolvedValue(ok(detail()))
    update.mockResolvedValue(ok(detail({ whatsappEnabled: false })))

    const out = expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'N', channel: 'EMAIL', emailSubject: 'Olá' }),
      ),
    )

    const dto = update.mock.calls[0][3] as Record<string, unknown>
    expect(dto).toMatchObject({
      emailEnabled: true,
      whatsappEnabled: false,
      firstChannel: 'EMAIL',
      emailSubject: 'Olá',
    })
    expect(dto).not.toHaveProperty('destinationType')
    expect(out.channel).toBe('EMAIL')
  })

  it('updates an existing draft without creating another', async () => {
    update.mockResolvedValue(ok(detail()))

    const out = expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ campaignId: 'camp-9', whatsappText: 'Oi {first_name}' }),
      ),
    )

    expect(create).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith(
      'u1',
      'ws-1',
      'camp-9',
      expect.objectContaining({ whatsappText: 'Oi {first_name}' }),
    )
    expect(out.created).toBe(false)
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_campaign_draft',
        action: 'update',
      }),
    )
  })

  it('refuses without CRM permission and creates nothing', async () => {
    create.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'N', channel: 'EMAIL' }),
      ),
      'FORBIDDEN',
    )
    expect(update).not.toHaveBeenCalled()
    expect(auditMutation).not.toHaveBeenCalled()
  })

  it('removes the new draft when its first save is refused', async () => {
    create.mockResolvedValue(ok(detail()))
    update.mockResolvedValue(err(forbidden()))
    remove.mockResolvedValue(ok(undefined))

    expectErr(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'N', channel: 'EMAIL' }),
      ),
      'FORBIDDEN',
    )
    expect(remove).toHaveBeenCalledWith('u1', 'ws-1', 'camp-1')
  })

  it('does not remove a draft it did not create when the edit fails', async () => {
    update.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ campaignId: 'camp-9', emailSubject: 'x' }),
      ),
      'FORBIDDEN',
    )
    expect(remove).not.toHaveBeenCalled()
  })

  it('audits and logs counts only, never the message text or link', async () => {
    update.mockResolvedValue(ok(detail()))
    await CrmCampaignDraftService.save(
      'u1',
      'ws-1',
      parse({
        campaignId: 'camp-1',
        whatsappText: 'texto-secreto',
        externalUrl: 'https://exemplo.com.br/privado',
      }),
    )
    const logged = JSON.stringify([
      vi.mocked(auditMutation).mock.calls,
      vi.mocked(logger.info).mock.calls,
    ])
    expect(logged).not.toContain('texto-secreto')
    expect(logged).not.toContain('privado')
  })
})
