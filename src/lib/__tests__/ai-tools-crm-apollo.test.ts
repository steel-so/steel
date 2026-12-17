import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CRM_APOLLO_TOOLS,
  crmApolloCheckDuplicatesTool,
  crmApolloEstimateCostTool,
  crmApolloPreviewCampaignTool,
} from '@/src/lib/ai/tools/crm/apollo'
import { CRM_AI_TOOLS } from '@/src/lib/ai/tools/crm'
import { err, ok } from '@/src/lib/result'
import { CrmApolloCampaignService } from '@/src/services/crm-apollo-campaign.service'
import {
  ctx,
  dbErr,
  expectErr,
  expectOk,
  forbiddenErr,
  run,
  WS,
} from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-apollo-campaign.service', () => ({
  CrmApolloCampaignService: {
    preview: vi.fn(),
    checkDuplicates: vi.fn(),
    estimateCost: vi.fn(),
  },
}))

const svc = vi.mocked(CrmApolloCampaignService)

const previewDto = {
  totalEntries: 340,
  creditsSpent: 0 as const,
  sample: [],
  applied: {
    segment: { slug: 'saude', name: 'Saúde' },
    segmentNotFound: false,
    keywords: ['odontologia'],
    droppedKeywords: [],
    naicsCodes: [],
    sicCodes: [],
    cities: ['Curitiba, Brazil'],
    employeeRanges: [],
    titles: [],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CRM Apollo tools registry', () => {
  it('registers only READ CRM tools prefixed crm_apollo_', () => {
    expect(CRM_APOLLO_TOOLS.length).toBeGreaterThan(0)
    for (const tool of CRM_APOLLO_TOOLS) {
      expect(tool.name).toMatch(/^crm_apollo_[a-z_]+$/)
      expect(tool.kind).toBe('READ')
      expect(tool.module).toBe('CRM')
      expect(tool.preview).toBeUndefined()
      expect(tool.permission).toEqual({ resource: 'leads', action: 'CREATE' })
    }
    const names = CRM_AI_TOOLS.map((t) => t.name)
    for (const tool of CRM_APOLLO_TOOLS) expect(names).toContain(tool.name)
  })
})

describe('crm_apollo_preview_campaign', () => {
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
        sampleSize: 5,
      }),
    )
    expect(out.data).toEqual(previewDto)
    expect(out.summary).toContain('340')
    expect(out.summary).toContain('0 crédito')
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
