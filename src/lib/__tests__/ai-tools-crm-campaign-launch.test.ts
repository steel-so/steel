import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { campaignStartedAt } from '@/src/lib/ai/campaign/draft-focus'
import { ALWAYS_CONFIRM_TOOL_NAMES } from '@/src/lib/ai/tools/always-confirm'
import { CRM_AI_TOOLS } from '@/src/lib/ai/tools/crm'
import { crmCampaignProposeLaunchTool } from '@/src/lib/ai/tools/crm/campaign-launch'
import { err, ok } from '@/src/lib/result'
import { crmCampaignNotFound } from '@/src/errors/app-error'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmCampaignService } from '@/src/services/crm-campaign.service'
import { CrmCampaignLaunchService } from '@/src/services/crm-campaign-launch.service'
import {
  ctx,
  expectErr,
  expectOk,
  forbiddenErr,
  previewOf,
  run,
  WS,
} from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-campaign-launch.service', () => ({
  CAMPAIGN_OPT_IN_NOTICE: 'Orientação, não prova de consentimento.',
  CrmCampaignLaunchService: { plan: vi.fn(), launch: vi.fn() },
}))

vi.mock('@/src/lib/ai/campaign/draft-focus', () => ({
  campaignStartedAt: vi.fn(),
}))

vi.mock('@/src/repositories/crm-campaign.repository', () => ({
  CrmCampaignRepository: {
    listByWorkspace: vi.fn(),
  },
}))

vi.mock('@/src/services/crm-campaign.service', () => ({
  CrmCampaignService: { list: vi.fn(), get: vi.fn() },
}))

const workspaceCampaigns = vi.mocked(CrmCampaignRepository.listByWorkspace)
const listCampaigns = vi.mocked(CrmCampaignService.list)
const getCampaign = vi.mocked(CrmCampaignService.get)
const plan = vi.mocked(CrmCampaignLaunchService.plan)
const launch = vi.mocked(CrmCampaignLaunchService.launch)

const planDto = {
  campaignId: 'camp-1',
  name: 'Clínicas',
  channels: ['WHATSAPP' as const],
  lists: 1,
  messages: 10,
  reach: {
    email: null,
    whatsapp: { reachable: 10, optedOut: 2, missing: 0 },
  },
  whatsappTemplate: 'boas_vindas',
  emailSubject: null,
  emailFrom: null,
  sendWindowStartHour: 9,
  sendWindowEndHour: 18,
  sendWeekdaysOnly: true,
  sendIntervalSeconds: 30,
  scheduledAt: null,
  planRemaining: 900,
  numberQuality: 'YELLOW' as const,
  templateQuality: 'GREEN' as const,
  emailLegalBasis: null,
  whatsappLegalBasis: 'LEGITIMATE_INTEREST' as const,
}

type Fields = { label: string; after?: string | null }[] | undefined

const fieldOf = (fields: Fields, label: string) =>
  fields?.find((f) => f.label === label)?.after

beforeEach(() => {
  vi.clearAllMocks()
  getCampaign.mockResolvedValue(ok({ scheduledAt: null } as never))
})

describe('crm_campaign_propose_launch', () => {
  it('is a registered customer-facing write on the always-confirm list', () => {
    expect(CRM_AI_TOOLS).toContain(crmCampaignProposeLaunchTool)
    expect(crmCampaignProposeLaunchTool.kind).toBe('ACTION')
    expect(crmCampaignProposeLaunchTool.customerFacing).toBe(true)
    expect(crmCampaignProposeLaunchTool.annotations?.openWorldHint).toBe(true)
    expect(typeof crmCampaignProposeLaunchTool.preview).toBe('function')
    expect(ALWAYS_CONFIRM_TOOL_NAMES.has('crm_campaign_propose_launch')).toBe(
      true,
    )
    expect(crmCampaignProposeLaunchTool.permission).toEqual({
      resource: 'email',
      action: 'EDIT',
    })
  })

  it('parses with no id so the tool can find the draft itself', () => {
    expect(expectOk(crmCampaignProposeLaunchTool.parse({}))).toEqual({})
    expectOk(crmCampaignProposeLaunchTool.parse({ campaignId: 'camp-1' }))
  })

  it('previews the final summary and the opt-in warning without launching', async () => {
    plan.mockResolvedValue(ok(planDto))

    const preview = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )

    expect(plan).toHaveBeenCalledWith(ctx.actorId, WS, 'camp-1')
    expect(launch).not.toHaveBeenCalled()
    expect(preview.title).toContain('10 destinatário(s)')
    expect(preview.summary).toContain('não prova de consentimento')
    const { fields } = preview
    expect(fieldOf(fields, 'Canal')).toBe('WhatsApp')
    expect(fieldOf(fields, 'Destinatários')).toBe('10')
    expect(fieldOf(fields, 'Fora por descadastro')).toBe('2')
    expect(fieldOf(fields, 'Template WhatsApp')).toBe('boas_vindas')
    expect(preview.summary).toContain(
      'Ao confirmar, você declara a base legal Legítimo interesse (WhatsApp) para este envio.',
    )
    expect(fieldOf(fields, 'Janela de envio')).toBe('9h–18h (só dias úteis)')
    expect(fieldOf(fields, 'Início')).toBe('Ao confirmar')
    expect(fieldOf(fields, 'Qualidade do número')).toBe('Média (amarela)')
    expect(fieldOf(fields, 'Limite do plano restante')).toBe(
      '900 mensagem(ns) de WhatsApp no mês',
    )
  })

  it('shows a scheduled start in São Paulo time and says it schedules', async () => {
    plan.mockResolvedValue(
      ok({ ...planDto, scheduledAt: '2026-12-24T12:00:00.000Z' }),
    )

    const preview = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )

    expect(fieldOf(preview.fields, 'Início')).toBe(
      '24/12/2026 09:00 (Brasília)',
    )
    expect(preview.title).toContain('Agendar o disparo')
    expect(preview.title).toContain('24/12/2026 09:00 (Brasília)')
    expect(preview.summary).toContain('AGENDA o envio para 24/12/2026 09:00')
    expect(preview.summary).toContain('não prova de consentimento')
    expect(launch).not.toHaveBeenCalled()
  })

  it('keeps the immediate wording when the plan has no start', async () => {
    plan.mockResolvedValue(ok(planDto))

    const preview = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )

    expect(preview.title).toContain('Iniciar o disparo')
    expect(preview.summary).toContain('ENVIA as mensagens')
  })

  describe('a start that already passed', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-24T13:40:00Z'))
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('refuses the preview and tells the model to ask for a new time', async () => {
      getCampaign.mockResolvedValue(
        ok({ scheduledAt: '2026-12-24T13:30:00.000Z' } as never),
      )

      const error = expectErr(
        await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
        'VALIDATION_ERROR',
      )

      expect(error.message).toContain('já passou')
      expect(error.message).toContain('10:30')
      expect(error.message).toContain('pergunte o novo horário')
      expect(plan).not.toHaveBeenCalled()
    })

    it('refuses to launch after the click and never calls launch()', async () => {
      getCampaign.mockResolvedValue(
        ok({ scheduledAt: '2026-12-24T13:30:00.000Z' } as never),
      )

      const error = expectErr(
        await run(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
        'VALIDATION_ERROR',
      )

      expect(error.message).toContain('já passou')
      expect(launch).not.toHaveBeenCalled()
    })

    it('still launches a future start (and a draft with no start)', async () => {
      plan.mockResolvedValue(ok(planDto))
      launch.mockResolvedValue(
        ok({
          id: 'camp-1',
          name: 'Clínicas',
          status: 'SCHEDULED',
          messages: 3,
        } as never),
      )
      for (const scheduledAt of ['2026-12-24T14:30:00.000Z', null]) {
        getCampaign.mockResolvedValue(ok({ scheduledAt } as never))
        expectOk(
          await run(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
        )
      }

      expect(launch).toHaveBeenCalledTimes(2)
    })
  })

  it('builds the preview from the recomputed plan, never from model text', async () => {
    plan.mockResolvedValue(ok(planDto))
    const forged = { campaignId: 'camp-1', messages: 1, reachable: 1, summary: 'x' }

    const parsed = expectOk(crmCampaignProposeLaunchTool.parse(forged))
    expect(parsed).toEqual({ campaignId: 'camp-1' })

    const preview = expectOk(await previewOf(crmCampaignProposeLaunchTool, forged))

    expect(plan).toHaveBeenCalledWith(ctx.actorId, WS, 'camp-1')
    expect(fieldOf(preview.fields, 'Destinatários')).toBe('10')
    expect(preview.title).toContain('10 destinatário(s)')
  })

  it('recomputes the plan on every preview so a change alters it', async () => {
    plan.mockResolvedValueOnce(ok(planDto))
    plan.mockResolvedValueOnce(
      ok({
        ...planDto,
        messages: 4,
        reach: { email: null, whatsapp: { reachable: 4, optedOut: 8, missing: 0 } },
      }),
    )

    const first = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )
    const second = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )

    expect(plan).toHaveBeenCalledTimes(2)
    expect(first.title).toContain('10 destinatário(s)')
    expect(second.title).toContain('4 destinatário(s)')
  })

  it('never accepts the sender or the legal basis from the model', () => {
    const parsed = expectOk(
      crmCampaignProposeLaunchTool.parse({
        campaignId: 'camp-1',
        emailFrom: 'x@evil.com',
        emailLegalBasis: 'CONSENT',
        whatsappLegalBasis: 'CONSENT',
        confirmLegalBasis: true,
      }),
    )

    expect(parsed).toEqual({ campaignId: 'camp-1' })
    expect(
      Object.keys(
        (crmCampaignProposeLaunchTool.parameters as { properties: object })
          .properties,
      ),
    ).toEqual(['campaignId', 'campaignName'])
  })

  it('previews an e-mail campaign with the subject', async () => {
    plan.mockResolvedValue(
      ok({
        ...planDto,
        channels: ['EMAIL'],
        reach: {
          email: { reachable: 5, optedOut: 0, missing: 0 },
          whatsapp: null,
        },
        messages: 5,
        whatsappTemplate: null,
        emailSubject: 'Novidades',
        emailFrom: 'contato@clinica.com',
        planRemaining: null,
        numberQuality: null,
        templateQuality: null,
        whatsappLegalBasis: null,
        emailLegalBasis: 'CONSENT',
      }),
    )

    const preview = expectOk(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )
    const { fields } = preview

    expect(fieldOf(fields, 'Canal')).toBe('E-mail')
    expect(fieldOf(fields, 'Assunto do e-mail')).toBe('Novidades')
    expect(fieldOf(fields, 'Limite do plano restante')).toBe(
      'Sem limite aplicável',
    )
    expect(fieldOf(fields, 'Base legal (e-mail)')).toBe('Consentimento')
    expect(fieldOf(fields, 'Remetente do e-mail')).toBe('contato@clinica.com')
    expect(preview.summary).toContain('não prova de consentimento')
    expect(preview.summary).toContain(
      'você declara a base legal Consentimento (e-mail)',
    )
    expect(fieldOf(fields, 'Qualidade do número')).toBeUndefined()
  })

  it('lists each pending item and where to fix it when the draft is incomplete', async () => {
    plan.mockResolvedValue(
      err({
        code: 'CRM_CAMPAIGN_INCOMPLETE',
        message: 'Informe o remetente do e-mail',
        details: {
          issues: [
            { step: 'content', message: 'Informe o remetente do e-mail' },
            {
              step: 'audience',
              message: 'Informe a base legal (LGPD) do envio por e-mail',
            },
          ],
        },
      } as never),
    )

    const error = expectErr(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
      'CRM_CAMPAIGN_INCOMPLETE',
    )

    expect(error.message).toContain(
      '- Informe o remetente do e-mail (etapa Conteúdo',
    )
    expect(error.message).toContain(
      '- Informe a base legal (LGPD) do envio por e-mail (etapa Público',
    )
    expect(error.message).toContain(
      'CRM > E-mail > Campanhas > abrir o rascunho',
    )
  })

  it('refuses to propose when a gate fails (nothing is stored)', async () => {
    plan.mockResolvedValue(
      err({ code: 'WHATSAPP_QUALITY_BLOCKED', message: 'RED' }),
    )
    expectErr(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
      'WHATSAPP_QUALITY_BLOCKED',
    )
  })

  it('launches with the context identity after the confirmation', async () => {
    launch.mockResolvedValue(
      ok({ id: 'camp-1', name: 'Clínicas', status: 'SENDING', messages: 10 }),
    )

    const out = expectOk(
      await run(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )

    expect(launch).toHaveBeenCalledWith(ctx.actorId, WS, 'camp-1', {
      confirmLegalBasis: true,
    })
    expect(out.summary).toContain('Disparo iniciado')
    expect(out.target).toMatchObject({ type: 'crm_campaign', id: 'camp-1' })
  })

  it('says scheduled when the campaign starts later', async () => {
    launch.mockResolvedValue(
      ok({ id: 'camp-1', name: 'Clínicas', status: 'SCHEDULED', messages: 3 }),
    )
    const out = expectOk(
      await run(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
    )
    expect(out.summary).toContain('agendado')
  })

  it('propagates the service refusal (permission, already launched)', async () => {
    launch.mockResolvedValue(err(forbiddenErr))
    expectErr(
      await run(crmCampaignProposeLaunchTool, { campaignId: 'camp-1' }),
      'FORBIDDEN',
    )
  })

  it('does not list other drafts when the id is unknown', async () => {
    plan.mockResolvedValue(err(crmCampaignNotFound()))
    listCampaigns.mockResolvedValue(
      ok([
        { id: 'd0', name: 'Rascunho 0', status: 'DRAFT' },
      ] as never),
    )

    const error = expectErr(
      await previewOf(crmCampaignProposeLaunchTool, { campaignId: 'Clínicas' }),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('nunca do nome')
    expect(error.message).toContain('crm_campaign_save_draft')
    expect(error.message).not.toContain('Rascunho 0')
    expect(error.message).not.toContain('d0')
  })

  it('tells the model to use the returned id, never the name', () => {
    expect(crmCampaignProposeLaunchTool.description).toContain(
      'crm_campaign_save_draft',
    )
    expect(crmCampaignProposeLaunchTool.description).toContain(
      'nunca o nome',
    )
  })

  describe('finding the draft without an id from the user', () => {
    const inherit = (args: Record<string, unknown>) =>
      crmCampaignProposeLaunchTool.inheritArgs?.(ctx, args)
    const draftOf = (over: Record<string, unknown>) => ({
      status: 'DRAFT',
      createdById: ctx.actorId,
      updatedAt: new Date(),
      ...over,
    })

    it('keeps the id the model gave', async () => {
      expect(await inherit({ campaignId: 'camp-9' })).toEqual({
        campaignId: 'camp-9',
      })
      expect(workspaceCampaigns).not.toHaveBeenCalled()
    })

    it('uses the only recent draft of the user when there is no id or name', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'camp-7', name: 'A' }),
          draftOf({ id: 'old', name: 'B', updatedAt: new Date(0) }),
          draftOf({ id: 'other', name: 'C', createdById: 'someone-else' }),
        ] as never),
      )

      expect(await inherit({})).toEqual({ campaignId: 'camp-7' })
    })

    it('does not guess with two recent drafts and no name', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'a', name: 'A' }),
          draftOf({ id: 'b', name: 'B' }),
        ] as never),
      )

      expect(await inherit({})).toEqual({})
    })

    it('uses the draft created in this chat when several are recent', async () => {
      vi.mocked(campaignStartedAt).mockResolvedValue(
        new Date('2026-12-22T15:00:00Z'),
      )
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({
            id: 'made-here',
            name: 'Novidades',
            createdAt: new Date('2026-12-22T15:05:00Z'),
          }),
          draftOf({
            id: 'older',
            name: 'Outra',
            createdAt: new Date('2026-12-22T09:00:00Z'),
          }),
        ] as never),
      )

      expect(
        await crmCampaignProposeLaunchTool.inheritArgs?.(
          { ...ctx, conversationId: 'conv-1' },
          {},
        ),
      ).toEqual({ campaignId: 'made-here' })
      expect(campaignStartedAt).toHaveBeenCalledWith({
        conversationId: 'conv-1',
        workspaceId: ctx.workspaceId,
        userId: ctx.actorId,
      })
    })

    it('does not guess a draft when this chat never opened the card', async () => {
      vi.mocked(campaignStartedAt).mockResolvedValue(undefined)
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({
            id: 'other-chat',
            name: 'A',
            createdAt: new Date('2026-12-22T15:05:00Z'),
          }),
          draftOf({
            id: 'b',
            name: 'B',
            createdAt: new Date('2026-12-22T15:06:00Z'),
          }),
        ] as never),
      )

      expect(
        await crmCampaignProposeLaunchTool.inheritArgs?.(
          { ...ctx, conversationId: 'conv-1' },
          {},
        ),
      ).toEqual({})
    })

    it('does not use the chat draft when the user named another one', async () => {
      vi.mocked(campaignStartedAt).mockResolvedValue(
        new Date('2026-12-22T15:00:00Z'),
      )
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({
            id: 'made-here',
            name: 'Novidades',
            createdAt: new Date('2026-12-22T15:05:00Z'),
          }),
        ] as never),
      )

      expect(
        await crmCampaignProposeLaunchTool.inheritArgs?.(
          { ...ctx, conversationId: 'conv-1' },
          { campaignName: 'Nao existe' },
        ),
      ).toEqual({ campaignName: 'Nao existe' })
    })

    it('finds the one draft of the user with the name they said', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'a', name: 'Outra' }),
          draftOf({ id: 'b', name: 'Novidades do Steel Q3' }),
          draftOf({ id: 'c', name: 'Novidades do Steel Q3', status: 'COMPLETED' }),
        ] as never),
      )

      expect(
        await inherit({ campaignName: 'novidades do steel  q3' }),
      ).toEqual({ campaignId: 'b' })
    })

    it('never takes a draft that another member created, even by name', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'x', name: 'Promo', createdById: 'someone-else' }),
        ] as never),
      )

      expect(await inherit({ campaignName: 'Promo' })).toEqual({
        campaignName: 'Promo',
      })
      expect(await inherit({})).toEqual({})
    })

    it('says the user has no draft of their own when only others exist', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'x', name: 'Promo', createdById: 'someone-else' }),
        ] as never),
      )

      const error = expectErr(
        await previewOf(crmCampaignProposeLaunchTool, {}),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('rascunho PRÓPRIO')
      expect(error.message).toContain('não há campanha pendente')
      expect(error.message).toContain('nunca mande "confirmar na tela"')
      expect(error.message).not.toContain('Promo')
    })

    it('treats a name made only of symbols as a name that matches nothing', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([draftOf({ id: 'a', name: 'Promo' })] as never),
      )

      expect(await inherit({ campaignName: '???' })).toEqual({
        campaignName: '???',
      })
    })

    it('asks which one by name when there are three recent drafts', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'a', name: 'Novidades do Steel Q3' }),
          draftOf({ id: 'b', name: 'Teste automação' }),
          draftOf({ id: 'c', name: 'Nova campanha' }),
        ] as never),
      )
      const args = (await inherit({})) ?? {}

      expect(args).toEqual({})
      const error = expectErr(
        await previewOf(crmCampaignProposeLaunchTool, args),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('"Novidades do Steel Q3"')
      expect(error.message).toContain('"Nova campanha"')
      expect(error.message).toContain('pergunte ao usuário qual enviar')
      expect(error.message).toContain('Nunca mande "confirmar na tela"')
      expect(error.message).not.toContain('"a"')
    })

    it('shows the date of each draft, newest first, and forbids renaming', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({
            id: 'a',
            name: 'Nova campanha',
            updatedAt: new Date('2026-12-20T15:00:00Z'),
          }),
          draftOf({
            id: 'b',
            name: 'Nova campanha',
            updatedAt: new Date('2026-12-22T17:05:00Z'),
          }),
        ] as never),
      )
      const error = expectErr(
        await previewOf(crmCampaignProposeLaunchTool, {}),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain(
        '"Nova campanha" (22/12 14:05), "Nova campanha" (20/12 12:00)',
      )
      expect(error.message).toContain('não troque espaços por "_"')
      expect(error.message).toContain('peça para renomear um antes')
    })

    it('does not guess when the name matches no draft or more than one', async () => {
      workspaceCampaigns.mockResolvedValue(
        ok([
          draftOf({ id: 'a', name: 'Promo' }),
          draftOf({ id: 'b', name: 'Promo' }),
        ] as never),
      )

      expect(await inherit({ campaignName: 'Promo' })).toEqual({
        campaignName: 'Promo',
      })
      expect(await inherit({ campaignName: 'Outra' })).toEqual({
        campaignName: 'Outra',
      })
    })

    it('tells the model not to ask for the id when no draft is found', async () => {
      workspaceCampaigns.mockResolvedValue(ok([] as never))
      const args = (await inherit({})) ?? {}

      const error = expectErr(
        await previewOf(crmCampaignProposeLaunchTool, args),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('Não peça o id ao usuário')
      expect(plan).not.toHaveBeenCalled()
      expectErr(
        await run(crmCampaignProposeLaunchTool, args),
        'VALIDATION_ERROR',
      )
      expect(launch).not.toHaveBeenCalled()
    })
  })
})
