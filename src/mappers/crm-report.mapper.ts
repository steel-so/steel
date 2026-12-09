import type { CrmReport } from '@prisma/client'
import type {
  CrmReportQuery,
  CrmReportSource,
} from '@/src/schemas/crm-report.schema'
import type {
  CrmReportDTO,
  CrmReportFilter,
  CrmReportSort,
} from '@/types/crm-report'

/** Chaves antigas de relatórios salvos → chave atual da fonte (lead: `status` → `stage`). */
const LEGACY_FIELD_RENAMES: Partial<
  Record<CrmReportSource, Record<string, string>>
> = { lead: { status: 'stage' } }

function renameLegacyField(source: CrmReportSource, field: string): string {
  return LEGACY_FIELD_RENAMES[source]?.[field] ?? field
}

/**
 * Relatórios salvos com a chave antiga de um campo (ex.: `status` do lead,
 * hoje `stage`) apontam para uma coluna que não existe mais: renomeia em
 * colunas, agrupamento, ordenação e filtros do modo JOIN.
 */
export function renameLegacyFields(query: CrmReportQuery): CrmReportQuery {
  if (query.mode !== 'join') return query
  const sourceOf = new Map(query.datasets.map((d) => [d.alias, d.source]))
  const rename = (key: string) => {
    const dot = key.indexOf('.')
    if (dot < 0) return key
    const alias = key.slice(0, dot)
    const source = sourceOf.get(alias)
    return source
      ? `${alias}.${renameLegacyField(source, key.slice(dot + 1))}`
      : key
  }
  return {
    ...query,
    datasets: query.datasets.map((dataset) => ({
      ...dataset,
      filters: dataset.filters.map((filter) => ({
        ...filter,
        field: renameLegacyField(dataset.source, filter.field),
      })),
    })),
    columns: [...new Set(query.columns.map(rename))],
    group: query.group
      ? {
          by: query.group.by.map(rename),
          aggregations: query.group.aggregations.map((a) =>
            a.field ? { ...a, field: rename(a.field) } : a,
          ),
        }
      : undefined,
    sort: query.sort
      ? { ...query.sort, field: rename(query.sort.field) }
      : undefined,
  }
}

/**
 * Sintetiza uma `CrmReportQuery` (modo join, dataset único) a partir dos
 * campos legados de um relatório antigo — garante que relatórios criados
 * antes do "mega relatório" continuem funcionando sem migração de dados.
 */
export function legacyToQuery(report: CrmReport): CrmReportQuery {
  const source = report.source as CrmReportSource
  const columns = (report.columns as string[]) ?? []
  const filters = (report.filters as unknown as CrmReportFilter[]) ?? []
  const sort = (report.sort as CrmReportSort | null) ?? null
  const groupBy = report.groupBy

  // Em modo agrupado a contagem usa o alias "count" (comportamento legado).
  const namespacedSort = sort
    ? {
        field: sort.field === 'count' ? 'count' : `${source}.${sort.field}`,
        direction: sort.direction,
      }
    : undefined

  return {
    mode: 'join',
    datasets: [{ alias: source, source, filters }],
    joins: [],
    columns: columns.map((c) => `${source}.${c}`),
    group: groupBy
      ? {
          by: [`${source}.${groupBy}`],
          aggregations: [{ fn: 'count', alias: 'count' }],
        }
      : undefined,
    sort: namespacedSort,
  }
}

/** `Prisma.CrmReport` → `CrmReportDTO` (Json → tipos; datas em ISO). */
export function toCrmReportDTO(report: CrmReport): CrmReportDTO {
  return {
    id: report.id,
    workspaceId: report.workspaceId,
    module: report.module,
    name: report.name,
    source: report.source,
    columns: (report.columns as string[]) ?? [],
    filters: (report.filters as unknown as CrmReportFilter[]) ?? [],
    groupBy: report.groupBy,
    sort: (report.sort as CrmReportSort | null) ?? null,
    query: renameLegacyFields(
      (report.query as CrmReportQuery | null) ?? legacyToQuery(report),
    ),
    position: report.position,
    createdById: report.createdById,
    updatedById: report.updatedById,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
  }
}
