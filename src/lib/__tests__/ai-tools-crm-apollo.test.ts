import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CRM_APOLLO_TOOLS,
  crmApolloCheckDuplicatesTool,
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
  CrmApolloCampaignService: { preview: vi.fn(), checkDuplicates: vi.fn() },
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
