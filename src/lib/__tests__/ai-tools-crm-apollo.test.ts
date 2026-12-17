import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CRM_APOLLO_TOOLS,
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
  CrmApolloCampaignService: { preview: vi.fn() },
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
