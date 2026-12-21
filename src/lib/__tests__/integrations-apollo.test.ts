import { describe, expect, it } from 'vitest'
import {
  type ApolloSearchFilters,
  buildApolloSearchBody,
  isImportableEmailStatus,
  maskApolloKey,
  sanitizeApolloPhones,
} from '../integrations/apollo'
import {
  DECISION_MAKER_ROLES,
  DECISION_MAKER_SENIORITIES,
  titleToEnglish,
} from '../integrations/apollo-search-strategy'

const EMPTY: ApolloSearchFilters = {
  personTitles: [],
  includeSimilarTitles: true,
  seniorities: [],
  personLocations: [],
  organizationLocations: [],
  organizationDomains: [],
  employeeRanges: [],
  keywords: '',
  keywordTags: [],
  emailStatuses: [],
}

describe('buildApolloSearchBody', () => {
  it('sends only paging when no filter is filled', () => {
    expect(buildApolloSearchBody(EMPTY, 1, 25)).toEqual({
      page: 1,
      per_page: 25,
    })
  })

  it('maps every filled filter to the Apollo field', () => {
    expect(
      buildApolloSearchBody(
        {
          personTitles: ['Engenheiro de redes'],
          includeSimilarTitles: false,
          seniorities: ['c_suite'],
          personLocations: ['Brazil'],
          organizationLocations: ['São Paulo, Brazil'],
          organizationDomains: ['acme.com'],
          employeeRanges: ['11,50'],
          keywords: '  telecom , ISP ,, ',
          keywordTags: [],
          emailStatuses: ['verified'],
        },
        3,
        100,
      ),
    ).toEqual({
      page: 3,
      per_page: 100,
      person_titles: ['Engenheiro de redes'],
      include_similar_titles: false,
      person_seniorities: ['c_suite'],
      person_locations: ['Brazil'],
      organization_locations: ['São Paulo, Brazil'],
      q_organization_domains_list: ['acme.com'],
      organization_num_employees_ranges: ['11,50'],
      contact_email_status: ['verified'],
      q_organization_keyword_tags: ['telecom', 'ISP'],
    })
  })

  it('keeps a keyword tag with a comma as one Apollo term', () => {
    const body = buildApolloSearchBody(
      {
        ...EMPTY,
        keywordTags: ['health, wellness & fitness', 'hospital'],
        keywords: 'hospital, clinic',
      },
      1,
      10,
    )
    expect(body.q_organization_keyword_tags).toEqual([
      'health, wellness & fitness',
      'hospital',
      'clinic',
    ])
  })

  it('never sends NAICS or SIC and turns role words into seniorities', () => {
    const body = buildApolloSearchBody(
      { ...EMPTY, personTitles: ['Diretor', 'Médico'], seniorities: ['vp'] },
      1,
      10,
    )
    expect(body).not.toHaveProperty('organization_naics_codes')
    expect(body).not.toHaveProperty('organization_sic_codes')
    expect(body.person_titles).toEqual(['Physician'])
    expect(body.person_seniorities).toEqual(['vp', 'director'])
  })
})

describe('cargos em português, busca em inglês', () => {
  it('respeita a escolha de cargos semelhantes quando há cargo', () => {
    const titles = { ...EMPTY, personTitles: ['Contador'] }
    expect(
      buildApolloSearchBody({ ...titles, includeSimilarTitles: false }, 1, 10)
        .include_similar_titles,
    ).toBe(false)
    expect(
      buildApolloSearchBody({ ...titles, includeSimilarTitles: true }, 1, 10)
        .include_similar_titles,
    ).toBe(true)
  })

  it('traduz cargos conhecidos e mantém o resto como digitado', () => {
    expect(titleToEnglish('Diretor de TI')).toBe('IT Director')
    expect(titleToEnglish('Gerente de Vendas')).toBe('Sales Manager')
    expect(titleToEnglish('Consultor de TI')).toBe('IT Consultant')
    expect(titleToEnglish('Contador')).toBe('Accountant')
    expect(titleToEnglish('Engenheiro de redes')).toBe('Engenheiro de redes')
    expect(titleToEnglish('Director of IT')).toBe('Director of IT')
  })

  it('nunca monta "of" nem combina cargos que não aceitam área', () => {
    expect(titleToEnglish('Dentista de Clínica')).toBe('Dentista de Clínica')
    expect(titleToEnglish('Médico de TI')).toBe('Médico de TI')
    expect(titleToEnglish('Consultor de TI')).not.toContain(' of ')
  })

  it('cargos de decisão viram as senioridades da Apollo (em inglês)', () => {
    const body = buildApolloSearchBody(
      {
        ...EMPTY,
        personTitles: DECISION_MAKER_ROLES.map((role) => role.label),
      },
      1,
      10,
    )
    expect(body).not.toHaveProperty('person_titles')
    expect([...(body.person_seniorities as string[])].sort()).toEqual(
      [...DECISION_MAKER_SENIORITIES].sort(),
    )
  })
})

describe('maskApolloKey', () => {
  it('keeps only the last 4 characters', () => {
    expect(maskApolloKey('abcdefghij1234')).toBe('••••1234')
  })

  it('hides short keys entirely', () => {
    expect(maskApolloKey('abc')).toBe('••••')
  })
})

describe('isImportableEmailStatus', () => {
  it('accepts verified and likely to engage only', () => {
    expect(isImportableEmailStatus('verified')).toBe(true)
    expect(isImportableEmailStatus('likely to engage')).toBe(true)
    expect(isImportableEmailStatus('unverified')).toBe(false)
    expect(isImportableEmailStatus(null)).toBe(false)
  })
})

describe('sanitizeApolloPhones', () => {
  it('keeps +digits, dedupes, drops invalid and out-of-range numbers', () => {
    expect(
      sanitizeApolloPhones([
        { sanitized_number: '+5581999990000' },
        { raw_number: '+55 (81) 99999-0000' },
        { sanitized_number: '+5581888880000', status_cd: 'invalid_number' },
        { sanitized_number: '12345' },
        { sanitized_number: '+1234567890123456' },
        { sanitized_number: null, raw_number: null },
        { sanitized_number: '08000000000' },
      ]),
    ).toEqual(['+5581999990000', '+08000000000'])
  })
})
