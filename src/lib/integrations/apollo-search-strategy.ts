/**
 * One strategy for every Apollo people search (ADR 0086): the "Importar da
 * Apollo" modal and the Steel AI preview both end in `buildApolloSearchBody`,
 * which applies it, so the same input gives the same Apollo request. Pure:
 * no I/O. No NAICS/SIC (they AND with the keywords and shrink the total).
 */

/**
 * Role words that mean a decision level, not a literal job title. Apollo
 * matches them better as a seniority (with similar titles on).
 */
export const SENIORITY_BY_ROLE: Record<string, string> = {
  proprietario: 'owner',
  proprietaria: 'owner',
  dono: 'owner',
  dona: 'owner',
  owner: 'owner',
  fundador: 'founder',
  fundadora: 'founder',
  founder: 'founder',
  ceo: 'c_suite',
  cfo: 'c_suite',
  coo: 'c_suite',
  cto: 'c_suite',
  cmo: 'c_suite',
  socio: 'partner',
  socia: 'partner',
  partner: 'partner',
  diretor: 'director',
  diretora: 'director',
  director: 'director',
  gerente: 'manager',
  manager: 'manager',
  vp: 'vp',
  'vice-presidente': 'vp',
  'vice presidente': 'vp',
  'vice president': 'vp',
  head: 'head',
  'c-level': 'c_suite',
  'c level': 'c_suite',
  clevel: 'c_suite',
  'c-suite': 'c_suite',
  'c suite': 'c_suite',
}

/**
 * Decision makers, as the user sees them (pt-BR). Each one is searched in
 * English on Apollo (its seniority value), with similar titles on.
 */
export const DECISION_MAKER_ROLES = [
  { label: 'Proprietário', seniority: 'owner' },
  { label: 'C-level', seniority: 'c_suite' },
  { label: 'VP', seniority: 'vp' },
  { label: 'Diretor', seniority: 'director' },
  { label: 'Fundador', seniority: 'founder' },
  { label: 'Sócio', seniority: 'partner' },
  { label: 'Head', seniority: 'head' },
] as const

export const DECISION_MAKER_SENIORITIES: string[] = DECISION_MAKER_ROLES.map(
  (role) => role.seniority,
)

const ROLE_EN: Record<string, string> = {
  proprietario: 'Owner',
  proprietaria: 'Owner',
  dono: 'Owner',
  dona: 'Owner',
  fundador: 'Founder',
  fundadora: 'Founder',
  socio: 'Partner',
  socia: 'Partner',
  diretor: 'Director',
  diretora: 'Director',
  gerente: 'Manager',
  presidente: 'President',
  'vice-presidente': 'Vice President',
  coordenador: 'Coordinator',
  coordenadora: 'Coordinator',
  supervisor: 'Supervisor',
  supervisora: 'Supervisor',
  head: 'Head',
  vp: 'VP',
  consultor: 'Consultant',
  consultora: 'Consultant',
  analista: 'Analyst',
  especialista: 'Specialist',
  administrador: 'Administrator',
  administradora: 'Administrator',
  engenheiro: 'Engineer',
  engenheira: 'Engineer',
  dentista: 'Dentist',
  medico: 'Physician',
  medica: 'Physician',
  advogado: 'Lawyer',
  advogada: 'Lawyer',
  contador: 'Accountant',
  contadora: 'Accountant',
}

const AREA_EN: Record<string, string> = {
  ti: 'IT',
  tecnologia: 'Technology',
  'tecnologia da informacao': 'Information Technology',
  vendas: 'Sales',
  comercial: 'Sales',
  marketing: 'Marketing',
  financas: 'Finance',
  financeiro: 'Finance',
  operacoes: 'Operations',
  'recursos humanos': 'Human Resources',
  rh: 'Human Resources',
  compras: 'Procurement',
  logistica: 'Logistics',
  producao: 'Production',
  produtos: 'Product',
  produto: 'Product',
  juridico: 'Legal',
  administrativo: 'Administrative',
  suprimentos: 'Supply Chain',
  engenharia: 'Engineering',
  qualidade: 'Quality',
  'atendimento ao cliente': 'Customer Service',
  'relacionamento com o cliente': 'Customer Success',
}

const plain = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/**
 * Roles that read well with an area ("Diretor de TI" -> "IT Director").
 * Other roles (Dentista, Médico, Contador...) are never combined with an
 * area: the result would not be a real job title.
 */
const AREA_ROLES = new Set([
  'diretor',
  'diretora',
  'gerente',
  'coordenador',
  'coordenadora',
  'supervisor',
  'supervisora',
  'consultor',
  'consultora',
  'analista',
  'especialista',
])

/**
 * A job title typed in Portuguese, written the way Apollo indexes it
 * ("Diretor de TI" -> "IT Director"). English puts the area before the role,
 * so "X de Y" is only translated when both words are known and the role takes
 * an area; anything else stays as typed (already English, or a term we cannot
 * translate safely).
 */
export function titleToEnglish(title: string): string {
  const key = plain(title)
  const exact = ROLE_EN[key] ?? AREA_EN[key]
  if (exact) return exact
  const match = key.match(/^(\S+)\s+(?:de|da|do|das|dos|em)\s+(.+)$/)
  if (match) {
    const role = ROLE_EN[match[1]]
    const area = AREA_EN[match[2]]
    if (role && area && AREA_ROLES.has(match[1])) return `${area} ${role}`
  }
  return title.trim()
}

/** Splits titles into Apollo seniorities and the literal titles left. */
export function splitTitlesBySeniority(titles: string[]): {
  seniorities: string[]
  /** Literal titles left, in English (what goes to Apollo). */
  titles: string[]
  /** The same titles as the user typed them (what the user sees). */
  originals: string[]
} {
  const seniorities = new Set<string>()
  const rest: string[] = []
  const originals: string[] = []
  for (const title of titles) {
    const key = plain(title)
    const seniority = SENIORITY_BY_ROLE[key]
    if (seniority) seniorities.add(seniority)
    else {
      rest.push(titleToEnglish(title))
      originals.push(title)
    }
  }
  return { seniorities: [...seniorities], titles: rest, originals }
}

/** Role words typed as titles become seniorities (merged with the chosen ones). */
export function normalizeRoles<
  T extends { personTitles: string[]; seniorities: string[] },
>(filters: T): T {
  const split = splitTitlesBySeniority(filters.personTitles)
  return {
    ...filters,
    personTitles: split.titles,
    seniorities: [...new Set([...filters.seniorities, ...split.seniorities])],
  }
}

/** One step of the funnel: a label and the filters it adds on top of the previous. */
export type ApolloFunnelStage<T> = { label: string; part: Partial<T> }

type FunnelFilters = {
  organizationLocations: string[]
  keywords: string
  keywordTags: string[]
  employeeRanges: string[]
  personTitles: string[]
  seniorities: string[]
}

/** Stages of the funnel, cumulative, skipping the filters the search lacks. */
export function apolloFunnelStages<T extends FunnelFilters>(
  filters: T,
): Array<ApolloFunnelStage<T>> {
  const stages: Array<ApolloFunnelStage<T>> = [
    {
      label: 'Cidade',
      part: {
        organizationLocations: filters.organizationLocations,
      } as Partial<T>,
    },
    {
      label: 'Palavras-chave do segmento',
      part: {
        keywords: filters.keywords,
        keywordTags: filters.keywordTags,
      } as Partial<T>,
    },
    {
      label: 'Porte',
      part: { employeeRanges: filters.employeeRanges } as Partial<T>,
    },
    {
      label: 'Cargos de decisão',
      part: {
        personTitles: filters.personTitles,
        seniorities: filters.seniorities,
      } as Partial<T>,
    },
  ]
  return stages.filter(({ part }) =>
    Object.values(part).some((value) =>
      typeof value === 'string'
        ? value !== ''
        : Array.isArray(value) && value.length > 0,
    ),
  )
}
