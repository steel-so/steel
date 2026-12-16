/** Segment of the global Apollo catalog, as the admin screen sees it. */
export interface AdminApolloSegmentDTO {
  id: string
  slug: string
  name: string
  synonyms: string[]
  naicsCodes: string[]
  sicCodes: string[]
  /** `false` = pending review: it does not show in the search picker. */
  active: boolean
  keywordCount: number
  activeKeywordCount: number
  updatedAt: string
}

export interface AdminApolloKeywordDTO {
  id: string
  term: string
  origin: 'SEED' | 'HARVEST' | 'MANUAL'
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'DISABLED'
  /** Total people in Apollo for this keyword (0-credit count). */
  lastCount: number | null
  lastCountAt: string | null
}
