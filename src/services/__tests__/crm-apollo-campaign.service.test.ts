import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden } from '@/src/errors'
import { APOLLO_SENIORITIES } from '@/src/lib/integrations/apollo'
import { err, ok } from '@/src/lib/result'
import {
  ApolloCampaignPreviewSchema,
  ApolloCostEstimateSchema,
  ApolloDuplicateCheckSchema,
} from '@/src/schemas/crm-apollo-campaign.schema'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/integrations/apollo-webhook', () => ({
  APOLLO_PHONE_CREDITS: 8,
  isApolloPhoneRevealAvailable: vi.fn(() => true),
}))
vi.mock('../authz')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('../apollo-segment.service')
vi.mock('../crm-apollo.service', () => ({
  CrmApolloService: { search: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import {
  SENIORITY_BY_ROLE,
  splitTitlesBySeniority,
} from '@/src/lib/integrations/apollo-search-strategy'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { ApolloSegmentService } from '../apollo-segment.service'
import { assertModuleMember } from '../authz'
import { CrmApolloCampaignService } from '../crm-apollo-campaign.service'
import { CrmApolloService } from '../crm-apollo.service'

const resolve = vi.mocked(ApolloSegmentService.resolve)
const search = vi.mocked(CrmApolloService.search)
const member = vi.mocked(assertModuleMember)
const matchKeys = vi.mocked(CrmLeadRepository.findMatchingContactKeys)
const listActive = vi.mocked(ApolloSegmentService.listActive)
const ACTIVE_SEGMENTS = [
  { slug: 'saude', name: 'Saúde' },
  { slug: 'educacao', name: 'Educação' },
]

const RATE = { minuteLeft: 1, hourLeft: 1, dayLeft: 1 }
const person = (n: number, alreadyImported = false) => ({
  id: `apollo_${n}`,
  name: `Ana Si***a ${n}`,
  title: 'Diretora',
  organizationName: 'Clínica Sorriso',
  hasEmail: true,
  directPhone: 'MAYBE' as 'YES' | 'MAYBE' | 'NO',
  alreadyImported,
})
const searchResult = (people = [person(1), person(2, true)], total = 340) => ({
  totalEntries: total,
  page: 1,
  perPage: 5,
  totalPages: 1,
  people,
  rateLimit: RATE,
})
const spec = (over: Record<string, unknown> = {}) =>
  ApolloCampaignPreviewSchema.parse({ segment: 'clinicas', ...over })

beforeEach(() => {
  vi.clearAllMocks()
  resolve.mockResolvedValue(
    ok({
      keywords: ['dental clinic', 'odontologia'],
      naicsCodes: ['621210'],
      sicCodes: ['8021'],
      segments: [{ slug: 'saude', name: 'Saúde' }],
    }),
  )
  listActive.mockResolvedValue(ok(ACTIVE_SEGMENTS))
  search.mockResolvedValue(ok(searchResult()))
  member.mockResolvedValue(ok({} as never))
  matchKeys.mockResolvedValue(
    ok({ emails: new Set(), phones: new Set(), domains: new Set() }),
  )
})

describe('CrmApolloCampaignService.preview', () => {
  it('searches with catalog keywords plus city, size and title', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({
          cities: ['Curitiba, Brazil'],
          employeeRanges: ['11,50'],
          titles: ['Diretor'],
        }),
      ),
    )

    expect(search).toHaveBeenCalledWith('u1', 'ws1', {
      filters: expect.objectContaining({
        keywordTags: ['dental clinic', 'odontologia'],
        organizationLocations: ['Curitiba, Brazil'],
        employeeRanges: ['11,50'],
        personTitles: [],
        seniorities: ['director'],
        includeSimilarTitles: true,
      }),
      page: 1,
      perPage: 10,
    })
    expect(result.totalEntries).toBe(340)
    expect(result.creditsSpent).toBe(0)
    expect(result.applied.segment).toEqual({ slug: 'saude', name: 'Saúde' })
  })

  it('keeps only requested keywords that are ACTIVE and reports the rest', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ keywords: ['Odontología', 'pet shop'] }),
      ),
    )

    expect(result.applied.keywords).toEqual(['odontologia'])
    expect(result.applied.droppedKeywords).toEqual(['pet shop'])
    expect(search.mock.calls[0][2].filters.keywordTags).toEqual(['odontologia'])
  })

  it('refuses a missing segment and lists the active ones, with no search', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )
    const error = expectErr(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ keywords: ['x'], cities: ['Curitiba, Brazil'] }),
      ),
      'VALIDATION_ERROR',
    )

    expect(error.message).toContain('Segmento “clinicas” não encontrado')
    expect(error.message).toContain('Saúde (saude)')
    expect(error.message).toContain('Educação (educacao)')
    expect(error.details).toMatchObject({
      availableSegments: ACTIVE_SEGMENTS,
      applied: {
        segment: null,
        segmentNotFound: true,
        cities: ['Curitiba, Brazil'],
      },
    })
    expect(listActive).toHaveBeenCalledWith(15)
    expect(search).not.toHaveBeenCalled()
  })

  it('refuses a missing segment even with a strong title filter', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )

    expectErr(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ titles: ['Diretor'] }),
      ),
      'VALIDATION_ERROR',
    )
    expect(search).not.toHaveBeenCalled()
  })

  it('sends decision roles as seniorities with similar titles on', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({
          titles: ['Gerente', 'Diretor', 'Proprietário', 'Sócio', 'Contador'],
        }),
      ),
    )

    expect(search).toHaveBeenCalledWith('u1', 'ws1', {
      filters: expect.objectContaining({
        personTitles: ['Accountant'],
        seniorities: ['manager', 'director', 'owner', 'partner'],
        includeSimilarTitles: true,
      }),
      page: 1,
      perPage: expect.any(Number),
    })
    expect(result.applied.seniorities).toEqual([
      'manager',
      'director',
      'owner',
      'partner',
    ])
    expect(result.applied.titles).toEqual(['Contador'])
  })

  it('builds a funnel with one 0-credit count per filter stage', async () => {
    search.mockImplementation(async (_actor, _ws, dto) => {
      const { filters } = dto
      let total = 9000
      if (filters.keywordTags.length > 0) total = 2000
      if (filters.seniorities.length > 0) total = 91
      return ok(searchResult(undefined, total))
    })
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ cities: ['Santos, Brazil'], titles: ['Diretor'] }),
      ),
    )

    expect(result.funnel.map((step) => step.label)).toEqual([
      'Cidade',
      'Palavras-chave do segmento',
      'Cargos de decisão',
    ])
    expect(result.funnel.map((step) => step.totalEntries)).toEqual([
      9000, 2000, 91,
    ])
    expect(result.totalEntries).toBe(91)
    for (const [, , dto] of search.mock.calls.slice(1)) {
      expect(dto.perPage).toBe(1)
    }
  })

  it('stops the funnel at the first failed count and keeps what succeeded', async () => {
    search
      .mockResolvedValueOnce(ok(searchResult(undefined, 91)))
      .mockResolvedValueOnce(ok(searchResult(undefined, 9000)))
      .mockResolvedValueOnce(
        err({ code: 'APOLLO_RATE_LIMITED', message: 'x' } as never),
      )
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ cities: ['Santos, Brazil'], titles: ['Diretor'] }),
      ),
    )
    // The real search + Cidade (ok) + Palavras-chave (rate limited): 3 calls.
    expect(search).toHaveBeenCalledTimes(3)
    expect(result.funnel.map((step) => step.label)).toEqual(['Cidade'])
  })

  it('keeps a catalog keyword with a comma as one term', async () => {
    resolve.mockResolvedValue(
      ok({
        keywords: ['health, wellness & fitness'],
        naicsCodes: [],
        sicCodes: [],
        segments: [{ slug: 'saude', name: 'Saúde' }],
      }),
    )
    search.mockResolvedValue(ok(searchResult()))
    await CrmApolloCampaignService.preview('u1', 'ws1', spec({}))
    expect(search.mock.calls[0][2].filters.keywordTags).toEqual([
      'health, wellness & fitness',
    ])
  })

  it('maps roles only to seniorities the modal enum knows', () => {
    const known = new Set<string>(APOLLO_SENIORITIES.map((s) => s.value))
    for (const seniority of Object.values(SENIORITY_BY_ROLE)) {
      expect(known.has(seniority)).toBe(true)
    }
    expect(splitTitlesBySeniority(['Presidente', 'Diretor'])).toEqual({
      seniorities: ['director'],
      titles: ['President'],
      originals: ['Presidente'],
    })
  })

  it('refuses city or size alone when no segment was asked for', async () => {
    const error = expectErr(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({
          segment: undefined,
          cities: ['Curitiba, Brazil'],
          employeeRanges: ['11,50'],
        }),
      ),
      'VALIDATION_ERROR',
    )

    expect(error.message).toContain('não roda só com cidade ou porte')
    expect(error.message).toContain('Saúde (saude)')
    expect(search).not.toHaveBeenCalled()
  })

  it('allows a title with no segment when none was requested', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ segment: undefined, titles: ['Diretor'] }),
      ),
    )

    expect(search).toHaveBeenCalledTimes(1)
    expect(result.applied.titles).toEqual([])
    expect(result.applied.seniorities).toEqual(['director'])
  })

  it('says so when the catalog has no active segment', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )
    listActive.mockResolvedValue(ok([]))
    const error = expectErr(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
      'VALIDATION_ERROR',
    )

    expect(error.message).toContain('Não há segmentos ativos')
  })

  it('also refuses duplicates and cost for a missing segment', async () => {
    resolve.mockResolvedValue(
      ok({ keywords: [], naicsCodes: [], sicCodes: [], segments: [] }),
    )
    const dup = ApolloDuplicateCheckSchema.parse({ segment: 'clinicas' })
    const cost = ApolloCostEstimateSchema.parse({ segment: 'clinicas' })

    expectErr(
      await CrmApolloCampaignService.checkDuplicates('u1', 'ws1', dup),
      'VALIDATION_ERROR',
    )
    expectErr(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', cost),
      'VALIDATION_ERROR',
    )
    expect(search).not.toHaveBeenCalled()
  })

  it('returns a sample without Apollo ids or contact data', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
    )

    expect(result.sample).toHaveLength(2)
    for (const entry of result.sample) {
      expect(Object.keys(entry).sort()).toEqual([
        'alreadyImported',
        'directPhone',
        'hasEmail',
        'name',
        'organizationName',
        'title',
      ])
    }
  })

  it('caps the sample at sampleSize', async () => {
    search.mockResolvedValue(
      ok(searchResult([person(1), person(2), person(3)])),
    )
    const result = expectOk(
      await CrmApolloCampaignService.preview(
        'u1',
        'ws1',
        spec({ sampleSize: 2 }),
      ),
    )

    expect(result.sample).toHaveLength(2)
  })

  it('propagates authorization and connection errors', async () => {
    search.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
      'FORBIDDEN',
    )
  })

  it('logs counts only, without filters or person data', async () => {
    await CrmApolloCampaignService.preview(
      'u1',
      'ws1',
      spec({ cities: ['Curitiba, Brazil'] }),
    )

    const [event, fields] = vi.mocked(logger.info).mock.calls[0]
    expect(event).toBe('crm.apollo.campaign_preview')
    const serialized = JSON.stringify(fields)
    expect(serialized).toContain('"workspaceId":"ws1"')
    expect(serialized).toContain('"actorId":"u1"')
    expect(serialized).not.toContain('Curitiba')
    expect(serialized).not.toContain('Ana')
    expect(serialized).not.toContain('Clínica')
  })
})

const check = (over: Record<string, unknown> = {}) =>
  ApolloDuplicateCheckSchema.parse(over)

describe('CrmApolloCampaignService.checkDuplicates', () => {
  it('counts new vs already imported people of the Apollo sample', async () => {
    search.mockResolvedValue(
      ok(
        searchResult(
          [person(1, true), person(2), person(3), person(4)],
          1000,
        ),
      ),
    )

    const result = expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ segment: 'clinicas' }),
      ),
    )

    expect(result.sample).toEqual({
      totalEntries: 1000,
      checked: 4,
      alreadyImported: 1,
      new: 3,
      estimatedNewTotal: 750,
      matchedBy: 'apollo_id',
    })
    expect(result.provided).toBeNull()
    expect(search.mock.calls[0][2].perPage).toBe(50)
  })

  it('matches supplied e-mails, phones and domains in this workspace only', async () => {
    matchKeys.mockResolvedValue(
      ok({
        emails: new Set(['ana@clinica.com']),
        phones: new Set(['41999990000']),
        domains: new Set(['clinica.com', 'outra.com']),
      }),
    )

    const result = expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({
          emails: ['Ana@Clinica.com', 'novo@x.com', 'ana@clinica.com', 'lixo'],
          phones: ['(41) 99999-0000', '123'],
          domains: ['https://www.clinica.com/contato', 'outra.com', 'novo.com'],
        }),
      ),
    )

    expect(matchKeys).toHaveBeenCalledWith('ws1', {
      emails: ['ana@clinica.com', 'novo@x.com'],
      phones: ['41999990000'],
      domains: ['clinica.com', 'outra.com', 'novo.com'],
    })
    expect(search).not.toHaveBeenCalled()
    expect(result.sample).toBeNull()
    expect(result.provided).toEqual({
      emails: { total: 2, existing: 1, new: 1 },
      phones: { total: 1, existing: 1, new: 0 },
      domains: { total: 3, existing: 2, new: 1 },
      invalid: 2,
      ignoredGenericDomains: [],
    })
  })

  it('ignores generic mail providers in the domain check and says so', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({
          domains: ['gmail.com', 'https://www.Hotmail.com', 'clinica.com'],
        }),
      ),
    )

    expect(matchKeys).toHaveBeenCalledWith('ws1', {
      emails: [],
      phones: [],
      domains: ['clinica.com'],
    })
    expect(result.provided?.domains.total).toBe(1)
    expect(result.provided?.ignoredGenericDomains).toEqual([
      'gmail.com',
      'hotmail.com',
    ])
    expect(result.provided?.notice).toContain('gmail.com, hotmail.com')
  })

  it('answers with the notice even when only generic domains were given', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ domains: ['uol.com.br'] }),
      ),
    )

    expect(result.provided?.domains).toEqual({ total: 0, existing: 0, new: 0 })
    expect(result.provided?.ignoredGenericDomains).toEqual(['uol.com.br'])
  })

  it('never returns the supplied keys or lead data', async () => {
    matchKeys.mockResolvedValue(
      ok({
        emails: new Set(['ana@clinica.com']),
        phones: new Set(),
        domains: new Set(),
      }),
    )
    const result = expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ emails: ['ana@clinica.com'] }),
      ),
    )

    expect(JSON.stringify(result)).not.toContain('ana@')
  })

  it('requires something to check', async () => {
    expectErr(
      await CrmApolloCampaignService.checkDuplicates('u1', 'ws1', check()),
      'VALIDATION_ERROR',
    )
  })

  it('stops on authorization failure before any lookup', async () => {
    member.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ emails: ['a@b.com'] }),
      ),
      'FORBIDDEN',
    )
    expect(matchKeys).not.toHaveBeenCalled()
    expect(search).not.toHaveBeenCalled()
  })

  it('needs leads VIEW to match typed keys against the workspace leads', async () => {
    member.mockResolvedValueOnce(ok({} as never))
    member.mockResolvedValueOnce(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ emails: ['a@b.com'] }),
      ),
      'FORBIDDEN',
    )
    expect(member).toHaveBeenLastCalledWith('u1', 'ws1', 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    expect(matchKeys).not.toHaveBeenCalled()
  })

  it('propagates repository and search errors', async () => {
    matchKeys.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ emails: ['a@b.com'] }),
      ),
      'FORBIDDEN',
    )

    search.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        check({ segment: 'clinicas' }),
      ),
      'FORBIDDEN',
    )
  })

  it('logs counts only', async () => {
    await CrmApolloCampaignService.checkDuplicates(
      'u1',
      'ws1',
      check({ emails: ['ana@clinica.com'], phones: ['41999990000'] }),
    )

    const calls = vi.mocked(logger.info).mock.calls
    const [event, fields] = calls[calls.length - 1]
    expect(event).toBe('crm.apollo.duplicate_check')
    const serialized = JSON.stringify(fields)
    expect(serialized).not.toContain('ana@')
    expect(serialized).not.toContain('41999990000')
  })
})

const estimate = (over: Record<string, unknown> = {}) =>
  ApolloCostEstimateSchema.parse({ segment: 'clinicas', ...over })

describe('CrmApolloCampaignService.estimateCost', () => {
  const people = [
    { ...person(1, true), directPhone: 'NO' as const },
    { ...person(2), directPhone: 'YES' as const },
    { ...person(3), directPhone: 'NO' as const },
    { ...person(4), directPhone: 'MAYBE' as const },
  ]

  beforeEach(() => {
    search.mockResolvedValue(ok(searchResult(people, 400)))
  })

  it('estimates credits from the new share of the sample, with no spend', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', estimate()),
    )

    expect(search.mock.calls[0][2].perPage).toBe(100)
    expect(result).toMatchObject({
      creditsSpent: 0,
      totalEntries: 400,
      quantity: 400,
      estimatedNew: 300,
      sampleChecked: 4,
      isEstimate: true,
      credits: { expected: 300, maxWithoutPhones: 300, max: 2700 },
    })
    expect(result.message).toContain('Estimativa')
    expect(result.message).toContain('teto de 2700')
    expect(result.message).toContain('300 novos × 9')
  })

  it('adds 8 credits per phone when phones are revealed', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.estimateCost(
        'u1',
        'ws1',
        estimate({ quantity: 100, revealPhones: true }),
      ),
    )

    // 75 new people; half of the sample may have a phone (37.5 -> 38).
    expect(result.estimatedNew).toBe(75)
    expect(result.credits).toEqual({
      expected: 75 + 38 * 8,
      maxWithoutPhones: 75,
      max: 75 * 9,
    })
  })

  it('reports the balance as explicitly unknown', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', estimate()),
    )

    expect(result.balance).toMatchObject({ known: false, credits: null })
    expect(result.balance.known === false && result.balance.message).toContain(
      'desconhecido',
    )
  })

  it('propagates search errors (not connected, forbidden)', async () => {
    search.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', estimate()),
      'FORBIDDEN',
    )
  })

  it('logs counts only', async () => {
    await CrmApolloCampaignService.estimateCost('u1', 'ws1', estimate())

    const calls = vi.mocked(logger.info).mock.calls
    const [event, fields] = calls[calls.length - 1]
    expect(event).toBe('crm.apollo.cost_estimate')
    expect(JSON.stringify(fields)).not.toContain('Ana')
  })
})

describe('CrmApolloCampaignService leads VIEW for already-imported data', () => {
  const withoutView = () =>
    member.mockImplementation(async (_actor, _ws, _module, required) =>
      required?.action === 'VIEW' ? err(forbidden()) : ok({} as never),
    )

  beforeEach(() => {
    search.mockResolvedValue(ok(searchResult([person(1, true), person(2)], 40)))
  })

  it('refuses preview, estimate and the duplicate sample with CREATE but no VIEW', async () => {
    withoutView()

    const refused = [
      await CrmApolloCampaignService.preview('u1', 'ws1', spec()),
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', {
        ...spec(),
        revealPhones: false,
      }),
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        ApolloDuplicateCheckSchema.parse({ segment: 'clinicas' }),
      ),
    ]
    for (const result of refused) {
      expect(expectErr(result, 'FORBIDDEN').message).toMatch(/ver leads/)
    }
    expect(search).not.toHaveBeenCalled()
  })

  it('passes with CREATE and VIEW', async () => {
    member.mockResolvedValue(ok({} as never))

    expectOk(await CrmApolloCampaignService.preview('u1', 'ws1', spec()))
    expectOk(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', {
        ...spec(),
        revealPhones: false,
      }),
    )
    expect(member).toHaveBeenCalledWith('u1', 'ws1', 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
  })
})

describe('read-only prospecting (what a scheduled agent run can call)', () => {
  it('preview, duplicates and estimate only use the free first-page search', async () => {
    // The Apollo service mock exposes `search` alone: reaching an import or
    // an enrichment (credits) would throw instead of passing.
    expectOk(await CrmApolloCampaignService.preview('u1', 'ws1', spec()))
    expectOk(
      await CrmApolloCampaignService.checkDuplicates(
        'u1',
        'ws1',
        ApolloDuplicateCheckSchema.parse({ segment: 'clinicas' }),
      ),
    )
    const estimate = expectOk(
      await CrmApolloCampaignService.estimateCost('u1', 'ws1', {
        ...spec(),
        revealPhones: false,
      }),
    )
    expect(estimate.creditsSpent).toBe(0)
    expect(estimate.isEstimate).toBe(true)
    expect(search).toHaveBeenCalled()
    for (const [, , dto] of search.mock.calls) expect(dto.page).toBe(1)
  })
})
