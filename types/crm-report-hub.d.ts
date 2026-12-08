export interface CrmReportEntryDTO {
  id: string
  /** Registry id of the report (`campaigns`, `sales-performance`). */
  reportKey: string
  name: string
  description: string
  isDefault: boolean
  /** Provisioned by the platform: cannot be deleted, only duplicated. */
  isSystem: boolean
  /** Serialized filters the entry opens with (no dates for rolling periods). */
  filters: Record<string, string>
  createdAt: string
}

export interface CrmReportOptionDTO {
  id: string
  name: string
}

export interface CrmReportFilterOptionsDTO {
  campaigns: CrmReportOptionDTO[]
  users: CrmReportOptionDTO[]
  teams: CrmReportOptionDTO[]
  products: CrmReportOptionDTO[]
  segments: string[]
  origins: string[]
  stages: { value: string; label: string }[]
}

export interface CrmReportSavedViewDTO {
  reportKey: string
  filters: Record<string, string>
  updatedAt: string
}
