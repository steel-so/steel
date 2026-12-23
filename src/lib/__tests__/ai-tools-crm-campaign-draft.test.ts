import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALWAYS_CONFIRM_TOOL_NAMES } from '@/src/lib/ai/tools/always-confirm'
import { CRM_AI_TOOLS } from '@/src/lib/ai/tools/crm'
import { crmCampaignSaveDraftTool } from '@/src/lib/ai/tools/crm/campaign-draft'
import { notFound } from '@/src/errors'
import { toolErrorSummary } from '@/src/lib/ai/tools/tool-result'
import { err, ok } from '@/src/lib/result'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmMailingListRepository } from '@/src/repositories/crm-mailing-list.repository'
import { WhatsAppTemplateRepository } from '@/src/repositories/whatsapp-template.repository'
import { CrmCampaignDraftService } from '@/src/services/crm-campaign-draft.service'
import {
  ctx,
  expectErr,
  expectOk,
  forbiddenErr,
  previewOf,
  run,
  WS,
} from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-campaign-draft.service', () => ({
  CrmCampaignDraftService: { save: vi.fn() },
}))

vi.mock('@/src/repositories/crm-campaign.repository', () => ({
  CrmCampaignRepository: { findById: vi.fn(), listByWorkspace: vi.fn() },
}))
vi.mock('@/src/repositories/crm-mailing-list.repository', () => ({
  CrmMailingListRepository: { findById: vi.fn() },
}))
vi.mock('@/src/repositories/whatsapp-template.repository', () => ({
  WhatsAppTemplateRepository: { findById: vi.fn() },
}))

const save = vi.mocked(CrmCampaignDraftService.save)
const findList = vi.mocked(CrmMailingListRepository.findById)
const findCampaign = vi.mocked(CrmCampaignRepository.findById)
const listCampaigns = vi.mocked(CrmCampaignRepository.listByWorkspace)
const findTemplate = vi.mocked(WhatsAppTemplateRepository.findById)

const saved = {
  id: 'camp-1',
  name: 'Clínicas Curitiba',
  status: 'DRAFT' as const,
  created: true,
  channel: 'WHATSAPP' as const,
  channels: ['WHATSAPP' as const],
  mailingListIds: ['list-1'],
  issues: [{ step: 'content' as const, message: 'Escolha o template' }],
}

const args = {
  name: 'Clínicas Curitiba',
  channel: 'WHATSAPP',
  mailingListIds: ['list-1'],
}

beforeEach(() => {
  vi.clearAllMocks()
  findList.mockResolvedValue(err(notFound('CrmMailingList')))
  findTemplate.mockResolvedValue(ok(null))
  findCampaign.mockResolvedValue(err(notFound('CrmCampaign')))
  listCampaigns.mockResolvedValue(ok([]))
})

describe('crm_campaign_save_draft', () => {
  it('never accepts the sender or the legal basis (only the service default fills them)', () => {
    const forged = {
      ...args,
      emailFrom: 'x@evil.com',
      emailLegalBasis: 'CONSENT',
      whatsappLegalBasis: 'CONSENT',
    }
    const parsed = expectOk(crmCampaignSaveDraftTool.parse(forged))

    expect(parsed).not.toHaveProperty('emailFrom')
    expect(parsed).not.toHaveProperty('emailLegalBasis')
    expect(parsed).not.toHaveProperty('whatsappLegalBasis')
    const props = Object.keys(
      (crmCampaignSaveDraftTool.parameters as { properties: object })
        .properties,
    )
    for (const name of ['emailFrom', 'emailLegalBasis', 'whatsappLegalBasis']) {
      expect(props).not.toContain(name)
    }
  })

  it('tells the model never to invent list ids', () => {
    expect(crmCampaignSaveDraftTool.description).toContain('NUNCA invente')
    expect(crmCampaignSaveDraftTool.description).toContain('mailingListId')
  })

  it('is a registered, non-destructive write with a preview', () => {
    expect(CRM_AI_TOOLS).toContain(crmCampaignSaveDraftTool)
    expect(crmCampaignSaveDraftTool.kind).toBe('CREATE')
    expect(crmCampaignSaveDraftTool.annotations?.destructiveHint).toBe(false)
    expect(typeof crmCampaignSaveDraftTool.preview).toBe('function')
    // It sends nothing, so it follows the normal Autopilot rules.
    expect(ALWAYS_CONFIRM_TOOL_NAMES.has('crm_campaign_save_draft')).toBe(false)
  })

  it('needs name and channel to create, but only the id to edit', () => {
    expectErr(
      crmCampaignSaveDraftTool.parse({ name: 'X' }),
      'VALIDATION_ERROR',
    )
    expectOk(crmCampaignSaveDraftTool.parse({ campaignId: 'camp-1' }))
    expectErr(
      crmCampaignSaveDraftTool.parse({ ...args, channel: 'SMS' }),
      'VALIDATION_ERROR',
    )
  })

  it('previews the draft without saving anything', async () => {
    const preview = expectOk(await previewOf(crmCampaignSaveDraftTool, args))

    expect(save).not.toHaveBeenCalled()
    expect(preview.title).toContain('Clínicas Curitiba')
    expect(preview.summary).toContain('nada é enviado')
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields).toMatchObject({ Canal: 'WhatsApp', Listas: 'list-1' })
  })

  it('shows list and template names in the preview, falling back to ids', async () => {
    findList.mockImplementation(async (id) =>
      id === 'list-1'
        ? ok({ id, name: 'Clínicas' } as never)
        : err(notFound('CrmMailingList')),
    )
    findTemplate.mockResolvedValue(ok({ name: 'hello_world' } as never))
    const preview = expectOk(
      await previewOf(crmCampaignSaveDraftTool, {
        ...args,
        mailingListIds: ['list-1', 'list-9'],
        whatsappTemplateId: 'tpl-1',
      }),
    )
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields.Listas).toBe('Clínicas, list-9')
    expect(fields['Template WhatsApp']).toBe('hello_world')
  })

  it('turns a text channels into a list instead of failing', () => {
    const texts = ['EMAIL', 'email, whatsapp', '["EMAIL","WHATSAPP"]']
    for (const channels of texts) {
      const parsed = expectOk(
        crmCampaignSaveDraftTool.parse({ ...args, channels }),
      )
      expect(Array.isArray(parsed.channels)).toBe(true)
    }
    expectErr(
      crmCampaignSaveDraftTool.parse({ ...args, channels: 'SMS' }),
      'VALIDATION_ERROR',
    )
  })

  it('accepts an e-mail draft with subject and template (not WhatsApp-only)', async () => {
    const emailArgs = {
      name: 'Newsletter',
      channel: 'EMAIL',
      emailSubject: 'Novidades',
      emailTemplateId: 'etpl-1',
      mailingListIds: ['list-1'],
    }
    const preview = expectOk(
      await previewOf(crmCampaignSaveDraftTool, emailArgs),
    )
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields).toMatchObject({
      Canal: 'E-mail',
      'Assunto do e-mail': 'Novidades',
    })

    save.mockResolvedValue(
      ok({
        ...saved,
        channel: 'EMAIL' as const,
        channels: ['EMAIL' as const],
        issues: [],
      }),
    )
    expectOk(await run(crmCampaignSaveDraftTool, emailArgs))
    expect(save).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ channel: 'EMAIL', emailSubject: 'Novidades' }),
    )
  })

  it('accepts a multichannel draft (channels) and shows both channels', async () => {
    const bothArgs = {
      name: 'Boas-vindas',
      channels: ['EMAIL', 'WHATSAPP'],
      mailingListIds: ['list-1'],
    }
    const preview = expectOk(
      await previewOf(crmCampaignSaveDraftTool, bothArgs),
    )
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields).toMatchObject({ Canal: 'E-mail e WhatsApp' })

    save.mockResolvedValue(
      ok({
        ...saved,
        channel: 'EMAIL' as const,
        channels: ['EMAIL' as const, 'WHATSAPP' as const],
      }),
    )
    expectOk(await run(crmCampaignSaveDraftTool, bothArgs))
    expect(save).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ channels: ['EMAIL', 'WHATSAPP'] }),
    )
  })

  it('refuses a repeated or unknown channel in channels', () => {
    expectErr(
      crmCampaignSaveDraftTool.parse({
        ...args,
        channels: ['EMAIL', 'EMAIL'],
      }),
      'VALIDATION_ERROR',
    )
    expectErr(
      crmCampaignSaveDraftTool.parse({ ...args, channels: ['SMS'] }),
      'VALIDATION_ERROR',
    )
  })

  it('saves with the context identity and lists what is still missing', async () => {
    save.mockResolvedValue(ok(saved))

    const out = expectOk(await run(crmCampaignSaveDraftTool, args))

    expect(save).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ name: 'Clínicas Curitiba', channel: 'WHATSAPP' }),
    )
    expect(out.data).toEqual(saved)
    expect(out.summary).toContain('Rascunho criado')
    expect(out.summary).toContain('Escolha o template')
    expect(out.summary).toContain('etapa Conteúdo')
    expect(out.summary).toContain('CRM > E-mail > Campanhas')
    expect(out.summary).toContain('PRÓXIMO PASSO')
    expect(out.summary).toContain('ask_user_choice')
    expect(out.target).toMatchObject({ type: 'crm_campaign', id: 'camp-1' })
  })

  it('says the draft is ready when nothing is missing', async () => {
    save.mockResolvedValue(ok({ ...saved, created: false, issues: [] }))

    const out = expectOk(
      await run(crmCampaignSaveDraftTool, { campaignId: 'camp-1' }),
    )

    expect(out.summary).toContain('Rascunho atualizado')
    expect(out.summary).toContain('Pronto para iniciar')
  })

  it('propagates the service refusal (permission, locked campaign)', async () => {
    save.mockResolvedValue(err(forbiddenErr))
    expectErr(await run(crmCampaignSaveDraftTool, args), 'FORBIDDEN')
  })
})

describe('crm_campaign_save_draft scheduling', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-23T15:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  type Preview = { fields?: { label: string; after?: string | null }[] }
  const fieldsOf = (preview: Preview) =>
    Object.fromEntries((preview.fields ?? []).map((f) => [f.label, f.after]))

  it('tells the model how to send the date, and asks instead of guessing', () => {
    const props = (
      crmCampaignSaveDraftTool.parameters as {
        properties: Record<string, { description?: string }>
      }
    ).properties
    expect(Object.keys(props)).toContain('scheduledAt')
    expect(props.scheduledAt.description).toContain('ISO 8601')
    expect(props.scheduledAt.description).toContain('-03:00')
    expect(props.scheduledAt.description).toContain('pergunte')
    expect(crmCampaignSaveDraftTool.description).toContain('scheduledAt')
  })

  it('shows the start in São Paulo time in the preview', async () => {
    const preview = expectOk(
      await previewOf(crmCampaignSaveDraftTool, {
        ...args,
        scheduledAt: '2026-12-24T12:00:00Z',
      }),
    )

    expect(save).not.toHaveBeenCalled()
    expect(fieldsOf(preview).Início).toBe('24/12/2026 09:00 (Brasília)')
    expect(preview.summary).toContain('nada é enviado agora')
  })

  it('has no start field when the call carries no date', async () => {
    const preview = expectOk(await previewOf(crmCampaignSaveDraftTool, args))

    expect(fieldsOf(preview)).not.toHaveProperty('Início')
  })

  it('refuses a past date in the preview, telling the model to ask', async () => {
    const error = expectErr(
      await previewOf(crmCampaignSaveDraftTool, {
        ...args,
        scheduledAt: '2026-12-22T09:00:00-03:00',
      }),
      'VALIDATION_ERROR',
    )

    expect(error.message).toContain('Pergunte ao usuário')
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses a date with no offset or in no ISO form at parse time', () => {
    for (const scheduledAt of ['2026-12-24T09:00:00', 'amanhã 9h']) {
      const error = expectErr(
        crmCampaignSaveDraftTool.parse({ ...args, scheduledAt }),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('pergunte')
    }
  })

  it('passes the date to the service and says it only schedules on confirm', async () => {
    save.mockResolvedValue(ok({ ...saved, issues: [] }))
    const scheduledAt = '2026-12-24T09:00:00-03:00'

    const out = expectOk(
      await run(crmCampaignSaveDraftTool, { ...args, scheduledAt }),
    )

    expect(save).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ scheduledAt }),
    )
    expect(out.summary).toContain(
      'Início guardado: 24/12/2026 09:00 (Brasília)',
    )
    expect(out.summary).toContain('crm_campaign_propose_launch')
  })

  it('without a date the launch still starts on confirm (no schedule text)', async () => {
    save.mockResolvedValue(ok({ ...saved, issues: [] }))

    const out = expectOk(await run(crmCampaignSaveDraftTool, args))

    expect(save.mock.calls[0][2]).not.toHaveProperty('scheduledAt')
    expect(out.summary).not.toContain('Início guardado')
  })
})

describe('crm_campaign_save_draft with a campaign named by the user', () => {
  const draft = (id: string, name: string, over: object = {}) =>
    ({
      id,
      name,
      status: 'DRAFT',
      createdById: ctx.actorId,
      updatedAt: new Date('2026-12-23T12:00:00Z'),
      ...over,
    }) as never

  const inherit = (raw: Record<string, unknown>) =>
    crmCampaignSaveDraftTool.inheritArgs?.(ctx, raw)

  it('resolves the named draft, not the one in focus, ignoring case and accents', async () => {
    listCampaigns.mockResolvedValue(
      ok([
        draft('camp-focus', 'Novidades Steel Q3'),
        draft('camp-named', 'QA-Camp 416 Á'),
        draft('camp-other', 'QA-Camp 416 Á', { createdById: 'someone-else' }),
        draft('camp-sent', 'qa camp 416 a', { status: 'RUNNING' }),
      ]),
    )

    expect(await inherit({ campaignName: 'qa-camp 416 a' })).toEqual({
      campaignName: 'qa-camp 416 a',
      campaignId: 'camp-named',
    })
  })

  it('lets the named draft replace the id of the draft in focus', async () => {
    listCampaigns.mockResolvedValue(
      ok([draft('camp-focus', 'Foco'), draft('camp-named', 'Promo')]),
    )

    expect(
      await inherit({ campaignId: 'camp-focus', campaignName: 'Promo' }),
    ).toEqual({ campaignId: 'camp-named', campaignName: 'Promo' })
  })

  it('drops the id and refuses when the name matches no own draft', async () => {
    listCampaigns.mockResolvedValue(ok([draft('camp-focus', 'Foco')]))
    const inherited = await inherit({
      campaignId: 'camp-focus',
      campaignName: 'Promo',
      whatsappText: 'oi',
    })

    expect(inherited?.campaignId).toBeUndefined()
    const error = expectErr(
      await run(crmCampaignSaveDraftTool, inherited ?? {}),
      'VALIDATION_ERROR',
    )
    expect(toolErrorSummary(error)).toBe(
      'Não achei um rascunho seu chamado “Promo”.',
    )
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses two drafts with the same name and asks, hiding tool names from the chat', async () => {
    listCampaigns.mockResolvedValue(
      ok([draft('a', 'Promo'), draft('b', 'promo')]),
    )
    const raw = { campaignName: 'Promo', whatsappText: 'oi' }
    const inherited = await inherit(raw)
    expect(inherited).toEqual(raw)

    const error = expectErr(
      await previewOf(crmCampaignSaveDraftTool, inherited ?? {}),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('mais de uma campanha')
    expect(toolErrorSummary(error)).toBe(
      'Há mais de uma campanha chamada “Promo”.',
    )
    expect(save).not.toHaveBeenCalled()
  })

  it('refuses a name with no draft of the user and lists their drafts for the model', async () => {
    listCampaigns.mockResolvedValue(ok([draft('a', 'Outra campanha')]))
    const error = expectErr(
      await run(crmCampaignSaveDraftTool, { campaignName: 'Promo' }),
      'VALIDATION_ERROR',
    )

    expect(error.message).toContain('"Outra campanha"')
    expect(toolErrorSummary(error)).toBe(
      'Não achei um rascunho seu chamado “Promo”.',
    )
    expect(save).not.toHaveBeenCalled()
  })

  it('shows the name of the campaign being updated on the card', async () => {
    findCampaign.mockResolvedValue(ok({ name: 'QA-Camp 416' } as never))

    const preview = expectOk(
      await previewOf(crmCampaignSaveDraftTool, {
        campaignId: 'camp-named',
        whatsappText: 'Olá',
      }),
    )

    expect(preview.title).toBe('Atualizar o rascunho da campanha “QA-Camp 416”')
    expect(preview.fields).toContainEqual(
      expect.objectContaining({ label: 'Campanha', after: 'QA-Camp 416' }),
    )
    expect(preview.target).toMatchObject({ label: 'QA-Camp 416' })
  })
})
