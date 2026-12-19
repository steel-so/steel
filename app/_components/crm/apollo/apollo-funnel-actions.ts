import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'

const DECISION_SENIORITIES = [
  'owner',
  'founder',
  'c_suite',
  'partner',
  'director',
]
const EMAIL_STATUSES = ['verified', 'likely to engage']

export interface ApolloAdjustment {
  id: 'widen' | 'country' | 'email' | 'roles'
  label: string
  hint: string
  /** The filters after the adjustment, or null when it would change nothing. */
  apply: (filters: ApolloSearchFiltersDTO) => ApolloSearchFiltersDTO | null
}

function same(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value) => b.includes(value))
}

/** "Campinas, Brazil" -> "Brazil"; a bare country is kept as it is. */
function countryOf(location: string): string {
  const parts = location.split(',')
  return (parts[parts.length - 1] ?? location).trim()
}

export const APOLLO_ADJUSTMENTS: ApolloAdjustment[] = [
  {
    id: 'widen',
    label: 'Ampliar a busca',
    hint: 'Tira os cargos e as senioridades.',
    apply: (filters) =>
      filters.personTitles.length === 0 && filters.seniorities.length === 0
        ? null
        : { ...filters, personTitles: [], seniorities: [] },
  },
  {
    id: 'country',
    label: 'Incluir região',
    hint: 'Troca cada cidade pelo país todo.',
    apply: (filters) => {
      const wide = [
        ...new Set(filters.organizationLocations.map(countryOf)),
      ].filter(Boolean)
      return wide.length === 0 ||
        same(wide, filters.organizationLocations)
        ? null
        : { ...filters, organizationLocations: wide }
    },
  },
  {
    id: 'email',
    label: 'Só com e-mail',
    hint: 'Só e-mails verificados ou prováveis de engajar.',
    apply: (filters) =>
      same(filters.emailStatuses, EMAIL_STATUSES)
        ? null
        : { ...filters, emailStatuses: EMAIL_STATUSES },
  },
  {
    id: 'roles',
    label: 'Cargos',
    hint: 'Foca em dono, fundador, C-level, sócio e diretor.',
    apply: (filters) =>
      same(filters.seniorities, DECISION_SENIORITIES)
        ? null
        : { ...filters, seniorities: DECISION_SENIORITIES },
  },
]
