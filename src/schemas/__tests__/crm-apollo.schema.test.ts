import { describe, expect, it } from 'vitest'
import {
  ApolloListContactsSchema,
  ApolloPhoneWebhookSchema,
  ApolloSearchFiltersSchema,
  ApolloSearchSchema,
  ConnectApolloSchema,
  CreateApolloImportSchema,
  hasApolloFilters,
  ListApolloImportsSchema,
  UpdateApolloSettingsSchema,
} from '../crm-apollo.schema'

/** Built at runtime so no literal matches the secret scanners. */
function fakeKey(value: string): string {
  return [...value].join('')
}

describe('ApolloSearchFiltersSchema domains', () => {
  it('normalizes a pasted URL to the bare domain', () => {
    const filters = ApolloSearchFiltersSchema.parse({
      organizationDomains: ['https://www.Empresa.com.br/x', 'outra.io'],
    })
    expect(filters.organizationDomains).toEqual(['empresa.com.br', 'outra.io'])
  })

  it('rejects a value that is not a domain', () => {
    const result = ApolloSearchFiltersSchema.safeParse({
      organizationDomains: ['nao é dominio'],
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'Domínio inválido: use algo como empresa.com.br',
    )
  })
})

describe('ApolloSearchFiltersSchema', () => {
  it('fills the defaults of an empty form', () => {
    const filters = ApolloSearchFiltersSchema.parse({})
    expect(filters.personTitles).toEqual([])
    expect(filters.includeSimilarTitles).toBe(true)
    expect(filters.keywords).toBe('')
    expect(hasApolloFilters(filters)).toBe(false)
  })

  it('rejects unknown seniority, range and e-mail status', () => {
    expect(
      ApolloSearchFiltersSchema.safeParse({ seniorities: ['ceo'] }).success,
    ).toBe(false)
    expect(
      ApolloSearchFiltersSchema.safeParse({ employeeRanges: ['1,2'] }).success,
    ).toBe(false)
    expect(
      ApolloSearchFiltersSchema.safeParse({ emailStatuses: ['maybe'] }).success,
    ).toBe(false)
  })

  it('accepts NAICS prefixes and ranges and 4-digit SIC, refuses the rest', () => {
    const parse = (data: object) => ApolloSearchFiltersSchema.safeParse(data)
    expect(
      parse({ organizationNaicsCodes: ['62', '622110', '31-33'] }).success,
    ).toBe(true)
    expect(parse({ organizationNaicsCodes: ['6'] }).success).toBe(false)
    expect(parse({ organizationNaicsCodes: ['saude'] }).success).toBe(false)
    expect(parse({ organizationSicCodes: ['8062'] }).success).toBe(true)
    expect(parse({ organizationSicCodes: ['806'] }).success).toBe(false)
  })

  it('trims tags and caps their number', () => {
    expect(
      ApolloSearchFiltersSchema.parse({ personTitles: ['  CTO '] })
        .personTitles,
    ).toEqual(['CTO'])
    expect(
      ApolloSearchFiltersSchema.safeParse({
        personTitles: Array.from({ length: 31 }, (_, i) => `t${i}`),
      }).success,
    ).toBe(false)
  })

  it.each([
    ['personTitles', ['CTO']],
    ['seniorities', ['vp']],
    ['personLocations', ['Brazil']],
    ['organizationLocations', ['Brazil']],
    ['organizationDomains', ['acme.com']],
    ['employeeRanges', ['11,50']],
    ['keywords', 'telecom'],
    ['organizationNaicsCodes', ['62211']],
    ['organizationSicCodes', ['8062']],
  ])('counts %s as a filter', (key, value) => {
    expect(
      hasApolloFilters(ApolloSearchFiltersSchema.parse({ [key]: value })),
    ).toBe(true)
  })

  it('does not count the e-mail status alone as a filter', () => {
    expect(
      hasApolloFilters(
        ApolloSearchFiltersSchema.parse({ emailStatuses: ['verified'] }),
      ),
    ).toBe(false)
  })
})

describe('ConnectApolloSchema', () => {
  it('trims a valid key', () => {
    expect(
      ConnectApolloSchema.parse({ apiKey: fakeKey('  abcdefghij123 ') }).apiKey,
    ).toBe('abcdefghij123')
  })

  it('rejects short keys and keys with spaces', () => {
    expect(
      ConnectApolloSchema.safeParse({ apiKey: fakeKey('short') }).success,
    ).toBe(false)
    expect(
      ConnectApolloSchema.safeParse({ apiKey: fakeKey('abcde fghij123') })
        .success,
    ).toBe(false)
  })
})

describe('UpdateApolloSettingsSchema', () => {
  it('accepts an id or null', () => {
    expect(
      UpdateApolloSettingsSchema.safeParse({ defaultMailingListId: 'l1' })
        .success,
    ).toBe(true)
    expect(
      UpdateApolloSettingsSchema.safeParse({ defaultMailingListId: null })
        .success,
    ).toBe(true)
    expect(UpdateApolloSettingsSchema.safeParse({}).success).toBe(false)
  })
})

describe('paging schemas', () => {
  it('defaults the page and the page size', () => {
    const search = ApolloSearchSchema.parse({ filters: {} })
    expect(search.page).toBe(1)
    expect(search.perPage).toBe(25)
    expect(ApolloListContactsSchema.parse({}).perPage).toBe(25)
  })

  it('caps the page size at 100 and the page at 500', () => {
    expect(
      ApolloSearchSchema.safeParse({ filters: {}, perPage: 101 }).success,
    ).toBe(false)
    expect(
      ApolloSearchSchema.safeParse({ filters: {}, page: 501 }).success,
    ).toBe(false)
  })

  it('coerces the history limit from the query string', () => {
    expect(ListApolloImportsSchema.parse({ limit: '5' }).limit).toBe(5)
    expect(ListApolloImportsSchema.parse({}).limit).toBe(20)
    expect(ListApolloImportsSchema.safeParse({ limit: '99' }).success).toBe(
      false,
    )
  })
})

describe('CreateApolloImportSchema', () => {
  it('accepts a search import', () => {
    const parsed = CreateApolloImportSchema.parse({
      source: 'SEARCH',
      filters: { personTitles: ['CTO'] },
      apolloIds: ['a1'],
    })
    expect(parsed.source).toBe('SEARCH')
  })

  it('requires at least one person', () => {
    expect(
      CreateApolloImportSchema.safeParse({
        source: 'SEARCH',
        filters: {},
        apolloIds: [],
      }).success,
    ).toBe(false)
  })

  it('caps one import at 1000 people', () => {
    expect(
      CreateApolloImportSchema.safeParse({
        source: 'SEARCH',
        filters: {},
        apolloIds: Array.from({ length: 1001 }, (_, i) => `a${i}`),
      }).success,
    ).toBe(false)
  })

  it('accepts a list import with its contacts', () => {
    const parsed = CreateApolloImportSchema.parse({
      source: 'LIST',
      labelId: 'l1',
      contacts: [{ id: 'c1', email: 'a@b.com', name: 'Ana' }],
      mailingListId: 'ml1',
    })
    expect(parsed.source).toBe('LIST')
  })

  it('rejects a list import without contacts or with an unknown source', () => {
    expect(
      CreateApolloImportSchema.safeParse({
        source: 'LIST',
        labelId: 'l1',
        contacts: [],
      }).success,
    ).toBe(false)
    expect(
      CreateApolloImportSchema.safeParse({ source: 'CSV', apolloIds: ['a'] })
        .success,
    ).toBe(false)
  })
})

describe('revealPhones and the phone webhook', () => {
  it('defaults revealPhones to false and accepts true', () => {
    const base = { source: 'SEARCH', filters: {}, apolloIds: ['a'] }
    expect(CreateApolloImportSchema.parse(base).revealPhones).toBe(false)
    expect(
      CreateApolloImportSchema.parse({ ...base, revealPhones: true })
        .revealPhones,
    ).toBe(true)
    expect(
      CreateApolloImportSchema.safeParse({ ...base, revealPhones: 'yes' })
        .success,
    ).toBe(false)
  })

  it('parses the documented phone payload and ignores extra fields', () => {
    const parsed = ApolloPhoneWebhookSchema.parse({
      request_id: '1039995589705121900',
      webhook_status: 'success',
      request_type: 'phone',
      webhook_result: {
        credits_consumed: 1,
        people: [
          {
            id: '587cf802f65125cad923a266',
            status: 'success',
            phone_numbers: [
              { sanitized_number: '+15555550164', type_cd: 'other' },
            ],
          },
          { id: 'no-phones' },
        ],
      },
    })
    expect(parsed.webhook_result?.people[0].phone_numbers[0]).toMatchObject({
      sanitized_number: '+15555550164',
    })
    expect(parsed.webhook_result?.people[1].phone_numbers).toEqual([])
    expect(ApolloPhoneWebhookSchema.safeParse({}).success).toBe(true)
    expect(
      ApolloPhoneWebhookSchema.safeParse({
        webhook_result: { people: [{ id: '' }] },
      }).success,
    ).toBe(false)
  })
})
