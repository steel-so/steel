import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STEEL_AI_TOOLS } from '@/src/lib/ai/tools'
import { ALWAYS_CONFIRM_TOOL_NAMES } from '@/src/lib/ai/tools/always-confirm'
import { CRM_AI_TOOLS } from '@/src/lib/ai/tools/crm'
import {
  CRM_APOLLO_TOOLS,
  crmApolloCheckDuplicatesTool,
  crmApolloEstimateCostTool,
  crmApolloPreviewCampaignTool,
  crmApolloProposeImportTool,
  inheritApolloSpec,
} from '@/src/lib/ai/tools/crm/apollo'
import { err, ok } from '@/src/lib/result'
import { AiMessageRepository } from '@/src/repositories/ai-conversation.repository'
import { CrmApolloCampaignService } from '@/src/services/crm-apollo-campaign.service'
import {
  ctx,
  dbErr,
  expectErr,
  expectOk,
  forbiddenErr,
  previewOf,
  run,
  WS,
} from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-apollo-campaign.service', () => ({
  CrmApolloCampaignService: {
    preview: vi.fn(),
    checkDuplicates: vi.fn(),
    estimateCost: vi.fn(),
    planImport: vi.fn(),
    runImport: vi.fn(),
  },
}))

vi.mock('@/src/repositories/ai-conversation.repository', () => ({
  AiMessageRepository: { lastToolCallArguments: vi.fn() },
}))

const svc = vi.mocked(CrmApolloCampaignService)
const messages = vi.mocked(AiMessageRepository)

const previewDto = {
  totalEntries: 340,
  creditsSpent: 0 as const,
  sample: [],
  funnel: [],
  applied: {
    segment: { slug: 'saude', name: 'Saúde' },
    segmentNotFound: false,
    keywords: ['odontologia'],
    droppedKeywords: [],
    cities: ['Curitiba, Brazil'],
    employeeRanges: [],
    titles: [],
    seniorities: [],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CRM Apollo tools registry', () => {
  it('registers CRM tools prefixed crm_apollo_: reads plus one confirmed write', () => {
    expect(CRM_APOLLO_TOOLS.length).toBeGreaterThan(0)
    for (const tool of CRM_APOLLO_TOOLS) {
      expect(tool.name).toMatch(/^crm_apollo_[a-z_]+$/)
      expect(tool.module).toBe('CRM')
      expect(tool.permission).toEqual({ resource: 'leads', action: 'CREATE' })
      if (tool.kind === 'READ') expect(tool.preview).toBeUndefined()
    }
    const writes = CRM_APOLLO_TOOLS.filter((t) => t.kind !== 'READ')
    expect(writes.map((t) => t.name)).toEqual(['crm_apollo_propose_import'])
    const names = CRM_AI_TOOLS.map((t) => t.name)
    for (const tool of CRM_APOLLO_TOOLS) expect(names).toContain(tool.name)
  })

  it('keeps every always-confirm tool registered as a write', () => {
    for (const name of ALWAYS_CONFIRM_TOOL_NAMES) {
      const tool = STEEL_AI_TOOLS.find((t) => t.name === name)
      expect(tool, name).toBeDefined()
      expect(tool?.kind, name).not.toBe('READ')
    }
    expect(ALWAYS_CONFIRM_TOOL_NAMES.has('crm_apollo_propose_import')).toBe(
      true,
    )
  })
})

describe('crm_apollo_preview_campaign', () => {
  it('tells the model when to use the e-mail filter', () => {
    const properties = (
      crmApolloPreviewCampaignTool.parameters as {
        properties: Record<string, { description: string }>
      }
    ).properties
    expect(properties.onlyWithEmail.description).toContain('só quem tem e-mail')
    expect(properties.onlyWithEmail.description).toContain('MESMOS filtros')
  })

  it('passes the workspace and actor of the context to the service', async () => {
    svc.preview.mockResolvedValue(ok(previewDto))

    const out = expectOk(
      await run(crmApolloPreviewCampaignTool, {
        segment: 'clínicas',
        cities: ['Curitiba, Brazil'],
      }),
    )

    expect(svc.preview).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({
        segment: 'clínicas',
        cities: ['Curitiba, Brazil'],
        sampleSize: 10,
      }),
    )
    expect(out.data).toEqual(previewDto)
    expect(out.summary).toContain('340')
    expect(out.summary).toContain('0 crédito')
  })

  it('summarizes the applied filters and the total per step', async () => {
    svc.preview.mockResolvedValue(
      ok({
        ...previewDto,
        funnel: [
          { label: 'Cidade', totalEntries: 900 },
          { label: 'Cargos', totalEntries: 340 },
        ],
        applied: { ...previewDto.applied, titles: ['Dono'] },
      }),
    )
    const out = expectOk(await run(crmApolloPreviewCampaignTool, {}))
    expect(out.summary).toContain('cidades Curitiba, Brazil')
    expect(out.summary).toContain('cargos Dono')
    expect(out.summary).toContain('Cidade: 900 → Cargos: 340')
  })

  it('names the segment, not a profession, for "dentistas em Curitiba"', async () => {
    svc.preview.mockResolvedValue(
      ok({ ...previewDto, totalEntries: 73314, funnel: [] }),
    )
    const out = expectOk(
      await run(crmApolloPreviewCampaignTool, {
        segment: 'dentistas',
        cities: ['Curitiba, Brazil'],
      }),
    )
    expect(out.summary).toContain('segmento Saúde')
    expect(out.summary).toContain('sem filtro de cargo')
    expect(out.summary).toContain('pessoas no segmento')
  })

  it('tells the model to use the real segment name, not the user term', async () => {
    svc.preview.mockResolvedValue(
      ok({ ...previewDto, totalEntries: 73309, funnel: [] }),
    )
    const out = expectOk(
      await run(crmApolloPreviewCampaignTool, {
        segment: 'clínicas odontológicas',
        cities: ['Curitiba, Brazil'],
      }),
    )
    expect(out.summary).toContain('"N pessoas no segmento Saúde"')
    expect(out.summary).not.toContain('segmento X')
  })

  it('says there is no role filter when none was applied', async () => {
    svc.preview.mockResolvedValue(ok(previewDto))
    const out = expectOk(await run(crmApolloPreviewCampaignTool, {}))
    expect(out.summary).toContain('sem filtro de cargo')
  })

  it('clamps sampleSize to the maximum', () => {
    const parsed = expectOk(
      crmApolloPreviewCampaignTool.parse({ segment: 'x', sampleSize: 500 }),
    )
    expect(parsed.sampleSize).toBe(10)
  })

  it('rejects invalid employee ranges', () => {
    expectErr(
      crmApolloPreviewCampaignTool.parse({ employeeRanges: ['grande'] }),
      'VALIDATION_ERROR',
    )
  })

  it('propagates service errors', async () => {
    svc.preview.mockResolvedValue(err(forbiddenErr))
    expectErr(await run(crmApolloPreviewCampaignTool, {}), 'FORBIDDEN')

    svc.preview.mockResolvedValue(err(dbErr))
    expectErr(await run(crmApolloPreviewCampaignTool, {}), 'DATABASE_ERROR')
  })
})

describe('crm_apollo_check_duplicates', () => {
  const dto = {
    sample: {
      totalEntries: 1000,
      checked: 50,
      alreadyImported: 10,
      new: 40,
      estimatedNewTotal: 800,
      matchedBy: 'apollo_id' as const,
    },
    provided: null,
  }

  it('forwards filters and keys with the context identity', async () => {
    svc.checkDuplicates.mockResolvedValue(ok(dto))

    const out = expectOk(
      await run(crmApolloCheckDuplicatesTool, {
        segment: 'clínicas',
        emails: ['a@b.com'],
      }),
    )

    expect(svc.checkDuplicates).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({
        segment: 'clínicas',
        emails: ['a@b.com'],
        sampleSize: 50,
      }),
    )
    expect(out.data).toEqual(dto)
    expect(out.summary).toContain('40 novo(s)')
  })

  it('summarizes a keys-only check', async () => {
    svc.checkDuplicates.mockResolvedValue(
      ok({
        sample: null,
        provided: {
          emails: { total: 1, existing: 0, new: 1 },
          phones: { total: 0, existing: 0, new: 0 },
          domains: { total: 0, existing: 0, new: 0 },
          invalid: 0,
          ignoredGenericDomains: [],
        },
      }),
    )

    const out = expectOk(
      await run(crmApolloCheckDuplicatesTool, { emails: ['a@b.com'] }),
    )
    expect(out.summary).toBe('Duplicados conferidos')
  })

  it('limits each key list', () => {
    expectErr(
      crmApolloCheckDuplicatesTool.parse({
        emails: Array.from({ length: 201 }, (_, i) => `a${i}@b.com`),
      }),
      'VALIDATION_ERROR',
    )
  })

  it('propagates service errors', async () => {
    svc.checkDuplicates.mockResolvedValue(err(forbiddenErr))
    expectErr(await run(crmApolloCheckDuplicatesTool, {}), 'FORBIDDEN')
  })
})

describe('crm_apollo_estimate_cost', () => {
  const dto = {
    creditsSpent: 0 as const,
    totalEntries: 400,
    quantity: 400,
    estimatedNew: 300,
    perPersonCredits: 1,
    perPhoneCredits: 8,
    revealPhones: false,
    phoneRevealAvailable: true,
    isEstimate: true as const,
    credits: { expected: 300, maxWithoutPhones: 300, max: 2700 },
    message: 'Estimativa (não é valor exato): teto de 2700 créditos Apollo',
    balance: {
      known: false as const,
      credits: null,
      message: 'Saldo de créditos desconhecido',
    },
    sampleChecked: 4,
  }

  it('returns the estimate and says the balance is unknown', async () => {
    svc.estimateCost.mockResolvedValue(ok(dto))

    const out = expectOk(
      await run(crmApolloEstimateCostTool, {
        segment: 'clínicas',
        quantity: 100,
        revealPhones: true,
      }),
    )

    expect(svc.estimateCost).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ quantity: 100, revealPhones: true }),
    )
    expect(out.data).toEqual(dto)
    expect(out.summary).toContain('Estimativa')
    expect(out.summary).toContain('teto de 2700')
    expect(out.summary).toContain('saldo desconhecido')
  })

  it('tells the model to say estimate and show the ceiling', () => {
    expect(crmApolloEstimateCostTool.description).toContain('ESTIMATIVA')
    expect(crmApolloEstimateCostTool.description).toContain('novos × 9')
    expect(crmApolloEstimateCostTool.description).toContain('novos × 1')
  })

  it('shows the balance when it is known', async () => {
    svc.estimateCost.mockResolvedValue(
      ok({ ...dto, balance: { known: true, credits: 1200 } }),
    )

    const out = expectOk(
      await run(crmApolloEstimateCostTool, { titles: ['CEO'] }),
    )
    expect(out.summary).toContain('saldo 1200')
  })

  it('rejects a quantity above the import limit', () => {
    expectErr(
      crmApolloEstimateCostTool.parse({ segment: 'x', quantity: 1001 }),
      'VALIDATION_ERROR',
    )
  })

  it('propagates service errors', async () => {
    svc.estimateCost.mockResolvedValue(err(forbiddenErr))
    expectErr(await run(crmApolloEstimateCostTool, {}), 'FORBIDDEN')
  })
})

describe('crm_apollo_propose_import', () => {
  const plan = {
    creditsSpent: 0 as const,
    listName: 'Clínicas Curitiba',
    totalEntries: 340,
    quantity: 50,
    estimatedNew: 40,
    revealPhones: false,
    isEstimate: true as const,
    credits: { expected: 40, maxWithoutPhones: 40, max: 360 },
    ceilingCredits: 40,
    message: 'Estimativa (não é valor exato): teto de 360 créditos Apollo',
    balance: {
      known: false as const,
      credits: null,
      message: 'Saldo desconhecido',
    },
    applied: { ...previewDto.applied },
    limits: { maxContacts: 200, maxCredits: 1000 },
  }
  const args = {
    segment: 'clínicas',
    cities: ['Curitiba, Brazil'],
    quantity: 50,
    listName: 'Clínicas Curitiba',
  }

  it('is a non-destructive CREATE that needs a preview', () => {
    expect(crmApolloProposeImportTool.kind).toBe('CREATE')
    expect(crmApolloProposeImportTool.annotations?.destructiveHint).toBe(false)
    expect(typeof crmApolloProposeImportTool.preview).toBe('function')
    expect(crmApolloProposeImportTool.description).toContain('SEMPRE')
    expect(crmApolloProposeImportTool.description).toContain('ESTIMATIVA')
  })

  it('tells the model to call the tool in the same turn, never a text proposal', () => {
    const text = crmApolloProposeImportTool.description
    expect(text).toContain('CHAME esta ferramenta no mesmo turno')
    expect(text).toContain('nunca descreva a proposta só em texto')
    expect(text).toContain('sem tentar')
    expect(text).toContain('pergunte antes')
  })

  it('requires quantity and listName', () => {
    expectErr(
      crmApolloProposeImportTool.parse({ segment: 'x', listName: 'L' }),
      'VALIDATION_ERROR',
    )
    expectErr(
      crmApolloProposeImportTool.parse({ segment: 'x', quantity: 10 }),
      'VALIDATION_ERROR',
    )
  })

  it('previews quantity, estimate with ceiling and list without importing', async () => {
    svc.planImport.mockResolvedValue(ok(plan))

    const preview = expectOk(await previewOf(crmApolloProposeImportTool, args))

    expect(svc.planImport).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ quantity: 50, listName: 'Clínicas Curitiba' }),
    )
    expect(svc.runImport).not.toHaveBeenCalled()
    expect(preview.title).toContain('50')
    expect(preview.title).toContain('Clínicas Curitiba')
    expect(preview.summary).toContain('Estimativa')
    expect(preview.summary).toContain('teto de 40')
    expect(preview.summary).toContain('40 novos × 1, sem celular')
    expect(preview.summary).not.toContain('teto de 360')
    expect(preview.summary).not.toContain('sem celular o teto')
    expect(preview.summary).toContain('já importadas do Apollo são puladas')
    expect(preview.summary).toContain('podem ser cobrados de novo')
    expect(preview.summary).toContain('depois do enriquecimento')
    expect(preview.summary).not.toContain('ainda não são leads')
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields).toMatchObject({
      Lista: 'Clínicas Curitiba',
      Quantidade: '50',
      Segmento: 'Saúde',
      Cidades: 'Curitiba, Brazil',
      'Revelar celulares': 'Não',
      'Créditos (teto)': '40',
    })
    expect(fields['Saldo Apollo']).toContain('Desconhecido')
  })

  it('builds the preview from the recomputed plan, never from model text', async () => {
    svc.planImport.mockResolvedValue(ok(plan))
    const forged = {
      ...args,
      estimatedNew: 1,
      totalEntries: 1,
      duplicates: 0,
      credits: 1,
      summary: 'Sem duplicados, custo 1 crédito',
    }

    const parsed = expectOk(crmApolloProposeImportTool.parse(forged))
    expect(parsed).not.toHaveProperty('estimatedNew')
    expect(parsed).not.toHaveProperty('credits')
    expect(parsed).not.toHaveProperty('summary')

    const preview = expectOk(
      await previewOf(crmApolloProposeImportTool, forged),
    )

    expect(svc.planImport).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.not.objectContaining({ estimatedNew: 1, credits: 1 }),
    )
    expect(preview.summary).toContain('40 novos × 1')
    expect(preview.summary).not.toContain('Sem duplicados')
  })

  it('recomputes the plan on every preview so a change alters it', async () => {
    svc.planImport.mockResolvedValueOnce(ok(plan))
    svc.planImport.mockResolvedValueOnce(
      ok({ ...plan, estimatedNew: 10, ceilingCredits: 10 }),
    )

    const first = expectOk(await previewOf(crmApolloProposeImportTool, args))
    const second = expectOk(await previewOf(crmApolloProposeImportTool, args))

    expect(svc.planImport).toHaveBeenCalledTimes(2)
    expect(second.summary).not.toBe(first.summary)
    expect(second.summary).toContain('10 novos × 1')
  })

  it('shows the with-phones ceiling (new x 9) only when phones are revealed', async () => {
    svc.planImport.mockResolvedValue(
      ok({ ...plan, revealPhones: true, ceilingCredits: 360 }),
    )

    const preview = expectOk(
      await previewOf(crmApolloProposeImportTool, {
        ...args,
        revealPhones: true,
      }),
    )

    expect(preview.summary).toContain('teto de 360 (40 novos × 9, com celular)')
    const fields = Object.fromEntries(
      (preview.fields ?? []).map((f) => [f.label, f.after]),
    )
    expect(fields).toMatchObject({
      'Revelar celulares': 'Sim',
      'Créditos (teto)': '360',
    })
  })

  it('warns that phone reveal may skip people without a verified e-mail', async () => {
    svc.planImport.mockResolvedValue(ok({ ...plan, revealPhones: true }))
    const withPhones = expectOk(
      await previewOf(crmApolloProposeImportTool, {
        ...args,
        revealPhones: true,
      }),
    )
    expect(withPhones.summary).toContain('só vira lead se o número chegar')

    svc.planImport.mockResolvedValue(ok({ ...plan, revealPhones: false }))
    const emailOnly = expectOk(
      await previewOf(crmApolloProposeImportTool, args),
    )
    expect(emailOnly.summary).not.toContain('só vira lead se o número chegar')
  })

  it('refuses the preview when the plan is refused (ceilings, permission)', async () => {
    svc.planImport.mockResolvedValue(
      err({ code: 'VALIDATION_ERROR', message: 'acima do limite' } as never),
    )
    expectErr(
      await previewOf(crmApolloProposeImportTool, args),
      'VALIDATION_ERROR',
    )
  })

  it('imports only on execute, with the context identity', async () => {
    const result = {
      importId: 'imp_1',
      mailingListId: 'list_1',
      listName: 'Clínicas Curitiba',
      requested: 50,
      revealPhones: false,
      ceilingCredits: 50,
    }
    svc.runImport.mockResolvedValue(ok(result))

    const out = expectOk(await run(crmApolloProposeImportTool, args))

    expect(svc.runImport).toHaveBeenCalledWith(
      ctx.actorId,
      WS,
      expect.objectContaining({ quantity: 50, revealPhones: false }),
    )
    expect(out.data).toEqual(result)
    expect(out.summary).toContain('50')
    expect(out.summary).toContain('Teto de 50 créditos')
    expect(out.summary).toContain('podem ser cobrados de novo')
    expect(out.target).toMatchObject({
      type: 'crm_mailing_list',
      id: 'list_1',
    })
  })

  it('propagates execute errors', async () => {
    svc.runImport.mockResolvedValue(err(forbiddenErr))
    expectErr(await run(crmApolloProposeImportTool, args), 'FORBIDDEN')
  })
})

describe('inheritApolloSpec()', () => {
  const last = {
    segment: 'clínicas',
    cities: ['Curitiba, Brazil'],
    titles: ['Diretor'],
    onlyWithEmail: true,
  }

  it('should fill the filters of the last search when the call only has quantity and listName', () => {
    expect(
      inheritApolloSpec(last, { quantity: 20, listName: 'Lista' }),
    ).toEqual({ ...last, quantity: 20, listName: 'Lista' })
  })

  it('should keep a call that names its own segment as a new search', () => {
    const args = { segment: 'dentistas', quantity: 5, listName: 'L' }
    expect(inheritApolloSpec(last, args)).toEqual(args)
  })

  it('should let explicit fields override the inherited ones', () => {
    expect(
      inheritApolloSpec(last, {
        cities: ['Santos, Brazil'],
        quantity: 5,
        listName: 'L',
      }),
    ).toMatchObject({ segment: 'clínicas', cities: ['Santos, Brazil'] })
  })

  it('should return the call untouched when there is no previous search', () => {
    const args = { quantity: 5, listName: 'L' }
    expect(inheritApolloSpec(null, args)).toEqual(args)
  })
})

describe('crm_apollo_propose_import inheritArgs', () => {
  const chatCtx = { ...ctx, conversationId: 'conv_1' }

  it('should reuse the preview filters (including onlyWithEmail) of the same chat', async () => {
    messages.lastToolCallArguments.mockResolvedValue(
      ok({
        segment: 'clínicas',
        cities: ['Curitiba, Brazil'],
        onlyWithEmail: true,
      }),
    )
    const result = await crmApolloProposeImportTool.inheritArgs?.(chatCtx, {
      quantity: 20,
      listName: 'Lista',
    })
    expect(messages.lastToolCallArguments).toHaveBeenCalledWith(
      { conversationId: 'conv_1', workspaceId: WS, userId: ctx.actorId },
      expect.arrayContaining(['crm_apollo_preview_campaign']),
    )
    expect(result).toEqual({
      segment: 'clínicas',
      cities: ['Curitiba, Brazil'],
      onlyWithEmail: true,
      quantity: 20,
      listName: 'Lista',
    })
  })

  it('should not read the conversation when the context has no chat', async () => {
    const args = { quantity: 20, listName: 'Lista' }
    expect(await crmApolloProposeImportTool.inheritArgs?.(ctx, args)).toEqual(
      args,
    )
    expect(messages.lastToolCallArguments).not.toHaveBeenCalled()
  })

  it('should not inherit outside the Steel AI chat', async () => {
    const args = { quantity: 20, listName: 'Lista' }
    expect(
      await crmApolloProposeImportTool.inheritArgs?.(
        { ...chatCtx, source: 'whatsapp' },
        args,
      ),
    ).toEqual(args)
    expect(messages.lastToolCallArguments).not.toHaveBeenCalled()
  })

  it('should keep the call as is when the chat has no previous search', async () => {
    messages.lastToolCallArguments.mockResolvedValue(ok(null))
    const args = { quantity: 20, listName: 'Lista' }
    // Left without filters on purpose: planImport then refuses and asks for
    // the search (see the planImport test), it never creates an empty proposal.
    expect(
      await crmApolloProposeImportTool.inheritArgs?.(chatCtx, args),
    ).toEqual(args)
  })

  it('should keep the call when the history read fails', async () => {
    messages.lastToolCallArguments.mockResolvedValue(err(dbErr))
    const args = { quantity: 20, listName: 'Lista' }
    expect(
      await crmApolloProposeImportTool.inheritArgs?.(chatCtx, args),
    ).toEqual(args)
  })
})
