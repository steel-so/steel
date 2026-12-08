import type { CrmReportEntry, CrmReportSavedView } from '@prisma/client'
import type { ReportDefinition } from '@/src/lib/crm-reports/types'
import type {
  CrmReportEntryDTO,
  CrmReportSavedViewDTO,
} from '@/types/crm-report-hub'

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}

export function toCrmReportEntryDTO(
  entry: CrmReportEntry,
  definition: Pick<ReportDefinition, 'description'>,
): CrmReportEntryDTO {
  return {
    id: entry.id,
    reportKey: entry.reportKey,
    name: entry.name,
    description: definition.description,
    isDefault: entry.isDefault,
    isSystem: entry.isSystem,
    filters: toStringRecord(entry.filters),
    createdAt: entry.createdAt.toISOString(),
  }
}

export function toCrmReportSavedViewDTO(
  view: CrmReportSavedView,
): CrmReportSavedViewDTO {
  return {
    reportKey: view.reportKey,
    filters: toStringRecord(view.filters),
    updatedAt: view.updatedAt.toISOString(),
  }
}
