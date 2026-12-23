import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
vi.mock('../crm-mailing-list.service', () => ({
  CrmMailingListService: { list: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { CrmCampaignDraftService } from '../crm-campaign-draft.service'
import { CrmCampaignService } from '../crm-campaign.service'
import { CrmMailingListService } from '../crm-mailing-list.service'

const listLists = vi.mocked(CrmMailingListService.list)
const lst = (id: string, name: string, archivedAt: string | null = null) =>
  ({ id, name, archivedAt }) as never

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
  listLists.mockResolvedValue(
    ok([lst('list-1', 'Clínicas Curitiba'), lst('list-old', 'Antiga', 'x')]),
  )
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

  it('creates with channels instead of channel', () => {
    expect(
      SaveCrmCampaignDraftSchema.safeParse({
        name: 'X',
        channels: ['EMAIL', 'WHATSAPP'],
      }).success,
    ).toBe(true)
    expect(
      SaveCrmCampaignDraftSchema.safeParse({
        name: 'X',
        channels: ['EMAIL', 'EMAIL'],
      }).success,
    ).toBe(false)
  })

  it('turns text channels into the list of channels', () => {
    const channelsOf = (channels: string) =>
      SaveCrmCampaignDraftSchema.parse({ name: 'X', channels }).channels
    expect(channelsOf('email, whatsapp')).toEqual(['EMAIL', 'WHATSAPP'])
    expect(channelsOf('WHATSAPP')).toEqual(['WHATSAPP'])
    expect(channelsOf('["EMAIL","WHATSAPP"]')).toEqual(['EMAIL', 'WHATSAPP'])
  })

  it('refuses a channels text that is a broken JSON array', () => {
    expect(
      SaveCrmCampaignDraftSchema.safeParse({ name: 'X', channels: '["EMAIL"' })
        .success,
    ).toBe(false)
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
  it('refuses an unknown list id with the workspace lists, before creating anything', async () => {
    const result = await CrmCampaignDraftService.save(
      'u1',
      'ws-1',
      parse({ name: 'X', channel: 'EMAIL', mailingListIds: ['inventado'] }),
    )

    const error = expectErr(result, 'VALIDATION_ERROR')
    expect(error.message).toContain('Nunca invente ids')
    expect(error.message).toContain('“Clínicas Curitiba” (id list-1)')
    // Archived lists are valid ids but not suggested.
    expect(error.message).not.toContain('Antiga')
    expect(error.details).toEqual({
      availableLists: [{ id: 'list-1', name: 'Clínicas Curitiba' }],
    })
    expect(listLists).toHaveBeenCalledWith('u1', 'ws-1', {
      archived: 'include',
    })
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('says so when the workspace has no list at all', async () => {
    listLists.mockResolvedValue(ok([]))

    const error = expectErr(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ campaignId: 'c1', mailingListIds: ['x'] }),
      ),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('Não há listas')
  })

  it('does not look up lists when none is given, and propagates list errors', async () => {
    create.mockResolvedValue(ok(detail()))
    update.mockResolvedValue(ok(detail()))
    expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'X', channel: 'EMAIL' }),
      ),
    )
    expect(listLists).not.toHaveBeenCalled()

    listLists.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'X', channel: 'EMAIL', mailingListIds: ['list-1'] }),
      ),
      'FORBIDDEN',
    )
    expect(create).toHaveBeenCalledTimes(1)
  })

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

  it('turns both channels on and sends the first listed first', async () => {
    create.mockResolvedValue(ok(detail()))
    update.mockResolvedValue(
      ok(detail({ emailEnabled: true, whatsappEnabled: true })),
    )

    const out = expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'N', channels: ['WHATSAPP', 'EMAIL'] }),
      ),
    )

    const dto = update.mock.calls[0][3] as Record<string, unknown>
    expect(dto).toMatchObject({
      emailEnabled: true,
      whatsappEnabled: true,
      firstChannel: 'WHATSAPP',
    })
    expect(dto).not.toHaveProperty('scheduledAt')
    expect(out.channels).toEqual(['EMAIL', 'WHATSAPP'])
  })

  it('keeps one channel when channels lists only one', async () => {
    create.mockResolvedValue(ok(detail()))
    update.mockResolvedValue(ok(detail({ whatsappEnabled: false })))

    expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({ name: 'N', channels: ['EMAIL'] }),
      ),
    )

    expect(update.mock.calls[0][3]).toMatchObject({
      emailEnabled: true,
      whatsappEnabled: false,
      firstChannel: 'EMAIL',
    })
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
        entity: 'crm_campaign',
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
    expect(logged).toContain('"actorId"')
    expect(logged).not.toContain('texto-secreto')
    expect(logged).not.toContain('privado')
  })
})

describe('CrmCampaignDraftService.save scheduling', () => {
  const NOW = new Date('2026-12-23T15:00:00Z')

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('only takes an ISO 8601 date with an offset (or null to clear)', () => {
    const ok = (scheduledAt: unknown) =>
      SaveCrmCampaignDraftSchema.safeParse({ campaignId: 'c', scheduledAt })
        .success
    expect(ok('2026-12-24T09:00:00-03:00')).toBe(true)
    expect(ok('2026-12-24T12:00:00Z')).toBe(true)
    expect(ok(null)).toBe(true)
    expect(ok('2026-12-24T09:00:00')).toBe(false)
    expect(ok('amanhã às 9h')).toBe(false)
    expect(ok('')).toBe(false)
  })

  it('stores a future start on the draft (and nothing else changes)', async () => {
    update.mockResolvedValue(ok(detail()))

    expectOk(
      await CrmCampaignDraftService.save(
        'u1',
        'ws-1',
        parse({
          campaignId: 'camp-1',
          scheduledAt: '2026-12-24T09:00:00-03:00',
        }),
      ),
    )

    const [, , , dto] = update.mock.calls[0]
    expect(dto.scheduledAt).toEqual(new Date('2026-12-24T12:00:00Z'))
  })

  it('does not touch the start when the call has no scheduledAt', async () => {
    update.mockResolvedValue(ok(detail()))

    await CrmCampaignDraftService.save(
      'u1',
      'ws-1',
      parse({ campaignId: 'camp-1', emailSubject: 'x' }),
    )

    expect(update.mock.calls[0][3]).not.toHaveProperty('scheduledAt')
  })

  it('clears the start with null', async () => {
    update.mockResolvedValue(ok(detail()))

    await CrmCampaignDraftService.save(
      'u1',
      'ws-1',
      parse({ campaignId: 'camp-1', scheduledAt: null }),
    )

    expect(update.mock.calls[0][3].scheduledAt).toBeNull()
  })

  it.each([
    ['in the past', '2026-12-22T09:00:00-03:00'],
    ['less than 5 minutes ahead', '2026-12-23T15:03:00Z'],
    ['more than 90 days ahead', '2027-04-01T09:00:00-03:00'],
  ])('refuses a start %s before creating anything', async (_label, when) => {
    const result = await CrmCampaignDraftService.save(
      'u1',
      'ws-1',
      parse({ name: 'X', channel: 'EMAIL', scheduledAt: when }),
    )

    const error = expectErr(result, 'VALIDATION_ERROR')
    expect(error.message).toContain('Pergunte ao usuário')
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('accepts a start 5 minutes and 90 days ahead', async () => {
    update.mockResolvedValue(ok(detail()))
    for (const when of ['2026-12-23T15:05:00Z', '2027-03-23T15:00:00Z']) {
      expectOk(
        await CrmCampaignDraftService.save(
          'u1',
          'ws-1',
          parse({ campaignId: 'camp-1', scheduledAt: when }),
        ),
      )
    }
  })
})
