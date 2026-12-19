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
}

/** Splits titles into Apollo seniorities and the literal titles left. */
export function splitTitlesBySeniority(titles: string[]): {
  seniorities: string[]
  titles: string[]
} {
  const seniorities = new Set<string>()
  const rest: string[] = []
  for (const title of titles) {
    const key = title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .trim()
    const seniority = SENIORITY_BY_ROLE[key]
    if (seniority) seniorities.add(seniority)
    else rest.push(title)
  }
  return { seniorities: [...seniorities], titles: rest }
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
      part: { organizationLocations: filters.organizationLocations } as Partial<T>,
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
