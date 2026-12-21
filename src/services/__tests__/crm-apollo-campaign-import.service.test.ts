import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import {
  APOLLO_AI_IMPORT_MAX_CONTACTS,
  APOLLO_AI_IMPORT_MAX_CREDITS,
  APOLLO_AI_IMPORT_MAX_PAGES,
} from '@/src/lib/integrations/apollo-ai-import'
import { err, ok } from '@/src/lib/result'
import { ApolloProposeImportSchema } from '@/src/schemas/crm-apollo-campaign.schema'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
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
  CrmApolloService: { search: vi.fn(), createImport: vi.fn() },
}))
vi.mock('../crm-mailing-list.service', () => ({
  CrmMailingListService: { create: vi.fn(), remove: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { isApolloPhoneRevealAvailable } from '@/src/lib/integrations/apollo-webhook'
import { ApolloSegmentService } from '../apollo-segment.service'
import { assertModuleMember } from '../authz'
import { CrmApolloCampaignService } from '../crm-apollo-campaign.service'
import { CrmApolloService } from '../crm-apollo.service'
import { CrmMailingListService } from '../crm-mailing-list.service'

const search = vi.mocked(CrmApolloService.search)
const createImport = vi.mocked(CrmApolloService.createImport)
const createList = vi.mocked(CrmMailingListService.create)
const removeList = vi.mocked(CrmMailingListService.remove)
const member = vi.mocked(assertModuleMember)

const RATE = { minuteLeft: 1, hourLeft: 1, dayLeft: 1 }

/**
 * Apollo pages of `total` people; ids `p<n>`; every `existingEvery`-th
 * person is already a lead.
 */
function paged(total: number, existingEvery = 0) {
  return async (
    _actor: string,
    _ws: string,
    dto: { page: number; perPage: number },
  ) => {
    const start = (dto.page - 1) * dto.perPage
    const end = Math.min(start + dto.perPage, total)
    const people = []
    for (let n = start + 1; n <= end; n++) {
      people.push({
        id: `p${n}`,
        name: `Ana Si***a ${n}`,
        title: 'Diretora',
        organizationName: 'Clínica',
        hasEmail: true,
        directPhone: 'NO' as const,
        alreadyImported: existingEvery > 0 && n % existingEvery === 0,
      })
    }
    return ok({
      totalEntries: total,
      page: dto.page,
      perPage: dto.perPage,
      totalPages: Math.ceil(total / dto.perPage),
      people,
      rateLimit: RATE,
    })
  }
}

const input = (over: Record<string, unknown> = {}) =>
  ApolloProposeImportSchema.parse({
    segment: 'clinicas',
    cities: ['Curitiba, Brazil'],
    quantity: 50,
    listName: 'Clínicas Curitiba',
    ...over,
  })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(ApolloSegmentService.resolve).mockResolvedValue(
    ok({
      keywords: ['odontologia'],
      naicsCodes: ['621210'],
      sicCodes: [],
      segments: [{ slug: 'saude', name: 'Saúde' }],
    }),
  )
  search.mockImplementation(paged(300))
  member.mockResolvedValue(ok({} as never))
  vi.mocked(isApolloPhoneRevealAvailable).mockReturnValue(true)
  createList.mockResolvedValue(
    ok({ id: 'list_1', name: 'Clínicas Curitiba' } as never),
  )
  removeList.mockResolvedValue(ok(undefined))
  createImport.mockResolvedValue(ok({ id: 'imp_1' } as never))
})

describe('CrmApolloCampaignService.planImport', () => {
  it('plans from a 0-credit search and shows the estimate with its ceiling', async () => {
    const plan = expectOk(
      await CrmApolloCampaignService.planImport('u1', 'ws1', input()),
    )

    expect(plan).toMatchObject({
      creditsSpent: 0,
      listName: 'Clínicas Curitiba',
      totalEntries: 300,
      quantity: 50,
      estimatedNew: 50,
      revealPhones: false,
      isEstimate: true,
      ceilingCredits: 50,
      limits: {
        maxContacts: APOLLO_AI_IMPORT_MAX_CONTACTS,
        maxCredits: APOLLO_AI_IMPORT_MAX_CREDITS,
      },
    })
    expect(plan.credits.max).toBe(450)
    expect(plan.message).toContain('Estimativa')
    expect(plan.message).toContain('teto de 50')
    expect(plan.message).toContain('50 novos × 1, sem celular')
    expect(createImport).not.toHaveBeenCalled()
    expect(createList).not.toHaveBeenCalled()
  })

  it('uses new x 9 for the ceiling and the message only with phones', async () => {
    const plan = expectOk(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ quantity: 100, revealPhones: true }),
      ),
    )

    expect(plan.ceilingCredits).toBe(900)
    expect(plan.message).toContain('teto de 900')
    expect(plan.message).toContain('100 novos × 9, com celular')
  })

  it('allows exactly the credit cap and refuses one person above it', async () => {
    search.mockImplementation(paged(500))

    // Without phones the cap never binds below 200 contacts (200 x 1).
    const noPhones = expectOk(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ quantity: 200 }),
      ),
    )
    expect(noPhones.ceilingCredits).toBe(200)

    // With phones: 111 x 9 = 999 passes, 112 x 9 = 1008 is refused.
    expectOk(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ quantity: 111, revealPhones: true }),
      ),
    )
    expectErr(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ quantity: 112, revealPhones: true }),
      ),
      'VALIDATION_ERROR',
    )
  })

  it('asks for the search instead of importing when the call has no segment, keyword or title', async () => {
    vi.mocked(ApolloSegmentService.listActive).mockResolvedValue(ok([]))
    const error = expectErr(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ segment: undefined, cities: ['Curitiba, Brazil'] }),
      ),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('Informe qual segmento ou cargo buscar')
    expect(search).not.toHaveBeenCalled()
    expect(createList).not.toHaveBeenCalled()
  })

  it('requires the right to create mailing lists before any search', async () => {
    member.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.planImport('u1', 'ws1', input()),
      'FORBIDDEN',
    )
    expect(member).toHaveBeenCalledWith('u1', 'ws1', 'CRM', {
      resource: 'email',
      action: 'CREATE',
    })
    expect(search).not.toHaveBeenCalled()
  })

  it('refuses the plan with list rights but no leads VIEW, without searching', async () => {
    member.mockImplementation(async (_actor, _ws, _module, required) =>
      required?.resource === 'leads' && required.action === 'VIEW'
        ? err(forbidden())
        : ok({} as never),
    )

    const refused = expectErr(
      await CrmApolloCampaignService.planImport('u1', 'ws1', input()),
      'FORBIDDEN',
    )
    expect(refused.message).toMatch(/ver leads/)
    expect(search).not.toHaveBeenCalled()
  })

  it('refuses a quantity above the AI import ceiling without searching', async () => {
    const result = await CrmApolloCampaignService.planImport(
      'u1',
      'ws1',
      input({ quantity: APOLLO_AI_IMPORT_MAX_CONTACTS + 1 }),
    )

    expectErr(result, 'VALIDATION_ERROR')
    expect(search).not.toHaveBeenCalled()
  })

  it('refuses when the worst-case credits pass the ceiling', async () => {
    search.mockImplementation(paged(500))

    // 150 new people with phones: 150 x 9 = 1350 > 1000.
    const withPhones = await CrmApolloCampaignService.planImport(
      'u1',
      'ws1',
      input({ quantity: 150, revealPhones: true }),
    )
    expectErr(withPhones, 'VALIDATION_ERROR')

    // The same quantity without phones is 150 credits at most.
    const without = expectOk(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ quantity: 150 }),
      ),
    )
    expect(without.ceilingCredits).toBe(150)
  })

  it('refuses when every person was already imported from Apollo', async () => {
    search.mockImplementation(paged(300, 1))

    expectErr(
      await CrmApolloCampaignService.planImport('u1', 'ws1', input()),
      'VALIDATION_ERROR',
    )
  })

  it('refuses phone reveal when HTTPS delivery is unavailable', async () => {
    vi.mocked(isApolloPhoneRevealAvailable).mockReturnValue(false)

    expectErr(
      await CrmApolloCampaignService.planImport(
        'u1',
        'ws1',
        input({ revealPhones: true }),
      ),
      'VALIDATION_ERROR',
    )
  })

  it('propagates search errors', async () => {
    search.mockResolvedValue(err(databaseError()))

    expectErr(
      await CrmApolloCampaignService.planImport('u1', 'ws1', input()),
      'DATABASE_ERROR',
    )
  })
})

describe('CrmApolloCampaignService.runImport', () => {
  it('imports only new people into a new list using the Apollo import service', async () => {
    search.mockImplementation(paged(300, 4))

    const result = expectOk(
      await CrmApolloCampaignService.runImport(
        'u1',
        'ws1',
        input({ quantity: 120 }),
      ),
    )

    expect(createList).toHaveBeenCalledWith(
      'u1',
      'ws1',
      expect.objectContaining({ name: 'Clínicas Curitiba' }),
    )
    const [actor, ws, dto] = createImport.mock.calls[0]
    expect([actor, ws]).toEqual(['u1', 'ws1'])
    expect(dto).toMatchObject({
      source: 'SEARCH',
      mailingListId: 'list_1',
      revealPhones: false,
      contactMode: 'ALL',
    })
    if (dto.source !== 'SEARCH') throw new Error('expected a SEARCH import')
    expect(dto.apolloIds).toHaveLength(120)
    expect(new Set(dto.apolloIds).size).toBe(120)
    // Every 4th person is already a lead and is never sent to Apollo.
    expect(dto.apolloIds).not.toContain('p4')
    expect(dto.apolloIds).not.toContain('p8')
    // 120 new people need more than one page of 100.
    expect(search.mock.calls.some(([, , d]) => d.page === 2)).toBe(true)
    expect(result).toMatchObject({
      importId: 'imp_1',
      mailingListId: 'list_1',
      requested: 120,
      ceilingCredits: 120,
    })
  })

  it('audits the confirmation and logs counts only', async () => {
    await CrmApolloCampaignService.runImport('u1', 'ws1', input())

    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_apollo_import',
        action: 'confirm',
        actorId: 'u1',
        targetId: 'imp_1',
        meta: expect.objectContaining({
          workspaceId: 'ws1',
          requested: 50,
          mailingListId: 'list_1',
        }),
      }),
    )
    const logged = JSON.stringify([
      ...vi.mocked(logger.info).mock.calls,
      ...vi.mocked(auditMutation).mock.calls,
    ])
    expect(logged).toContain('"actorId":"u1"')
    expect(logged).not.toContain('Ana')
    expect(logged).not.toContain('Curitiba')
    expect(logged).not.toContain('p1"')
  })

  it('reveals phones only when asked and counts them in the ceiling', async () => {
    const result = expectOk(
      await CrmApolloCampaignService.runImport(
        'u1',
        'ws1',
        input({ quantity: 20, revealPhones: true }),
      ),
    )

    expect(createImport.mock.calls[0][2]).toMatchObject({ revealPhones: true })
    expect(result.ceilingCredits).toBe(180)
  })

  it('creates nothing when planning refuses (ceiling or permission)', async () => {
    expectErr(
      await CrmApolloCampaignService.runImport(
        'u1',
        'ws1',
        input({ quantity: APOLLO_AI_IMPORT_MAX_CONTACTS + 1 }),
      ),
      'VALIDATION_ERROR',
    )
    member.mockResolvedValue(err(forbidden()))
    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'FORBIDDEN',
    )
    expect(createList).not.toHaveBeenCalled()
    expect(createImport).not.toHaveBeenCalled()
  })

  it('refuses when no new person is found at run time', async () => {
    search
      .mockImplementationOnce(paged(300))
      .mockImplementation(paged(300, 1))

    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'VALIDATION_ERROR',
    )
    expect(createList).not.toHaveBeenCalled()
  })

  it('removes the new list when the import cannot start', async () => {
    createImport.mockResolvedValue(err(databaseError()))

    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'DATABASE_ERROR',
    )
    expect(removeList).toHaveBeenCalledWith('u1', 'ws1', 'list_1')
    expect(auditMutation).not.toHaveBeenCalled()
  })

  it('stops before importing when the list cannot be created', async () => {
    createList.mockResolvedValue(err(forbidden()))

    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'FORBIDDEN',
    )
    expect(createImport).not.toHaveBeenCalled()
  })
})

describe('CrmApolloCampaignService.runImport — repeated and parallel confirms', () => {
  it('replans on every confirmation: a second confirm of the same proposal imports nobody twice', async () => {
    search.mockImplementation(paged(300, 4))
    expectOk(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
    )
    expect(createImport).toHaveBeenCalledTimes(1)

    // After the first import everyone is already imported (same Apollo ids).
    search.mockImplementation(paged(300, 1))
    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'VALIDATION_ERROR',
    )
    expect(createImport).toHaveBeenCalledTimes(1)
    expect(createList).toHaveBeenCalledTimes(1)
  })

  it('never reads past the page ceiling while looking for new people', async () => {
    search
      .mockImplementationOnce(paged(300))
      .mockImplementation(paged(5000, 1))

    expectErr(
      await CrmApolloCampaignService.runImport('u1', 'ws1', input()),
      'VALIDATION_ERROR',
    )
    const pages = search.mock.calls.map(([, , dto]) => dto.page)
    expect(Math.max(...pages)).toBeLessThanOrEqual(APOLLO_AI_IMPORT_MAX_PAGES)
    expect(createImport).not.toHaveBeenCalled()
  })

  it('re-applies the contact and credit ceilings at confirmation time', async () => {
    search.mockImplementation(paged(500))
    expectErr(
      await CrmApolloCampaignService.runImport(
        'u1',
        'ws1',
        input({ quantity: 150, revealPhones: true }),
      ),
      'VALIDATION_ERROR',
    )
    expectErr(
      await CrmApolloCampaignService.runImport(
        'u1',
        'ws1',
        input({ quantity: APOLLO_AI_IMPORT_MAX_CONTACTS + 1 }),
      ),
      'VALIDATION_ERROR',
    )
    expect(createImport).not.toHaveBeenCalled()
  })
})
