/**
 * DTOs of the Apollo.io lead import. The API key never appears here: the
 * connection only exposes whether it exists and its last 4 characters.
 */

export type CrmApolloImportStatusDTO =
  | 'QUEUED'
  | 'RUNNING'
  | 'DONE'
  | 'FAILED'
  | 'PAUSED_RATE_LIMIT'

export type CrmApolloImportSourceDTO = 'SEARCH' | 'LIST'

export interface CrmApolloRateLimitDTO {
  minuteLeft: number | null
  hourLeft: number | null
  dayLeft: number | null
}

export interface CrmApolloConnectionDTO {
  connected: boolean
  status: 'ACTIVE' | 'ERROR' | 'DISCONNECTED' | null
  statusError: string | null
  /** `••••abcd` — last 4 characters of the key. */
  keyHint: string | null
  lastCheckedAt: string | null
  defaultMailingListId: string | null
  /** false when the public URL is not HTTPS (Apollo refuses the callback). */
  phoneRevealAvailable: boolean
}

export interface CrmApolloPersonDTO {
  id: string
  /** Apollo hides the surname before enrichment (`Ro***s`). */
  name: string
  title: string | null
  organizationName: string | null
  hasEmail: boolean
  /** `MAYBE`: Apollo only confirms after enrichment. */
  directPhone: 'YES' | 'MAYBE' | 'NO'
  /** Already imported from Apollo into this workspace (by Apollo person id). */
  alreadyImported: boolean
}

export interface CrmApolloSearchResultDTO {
  totalEntries: number
  page: number
  perPage: number
  totalPages: number
  people: CrmApolloPersonDTO[]
  rateLimit: CrmApolloRateLimitDTO
}

/** Total of people after each filter of a search (0-credit counts). */
export interface CrmApolloFunnelDTO {
  steps: Array<{ label: string; totalEntries: number }>
}

export interface CrmApolloSegmentDTO {
  slug: string
  name: string
}

export interface CrmApolloSegmentResolveDTO {
  /** null when the text matched no reviewed segment. */
  segment: CrmApolloSegmentDTO | null
  keywords: string[]
  /** People matching the suggestion (0-credit count); null if unavailable. */
  totalEntries: number | null
}

export interface CrmApolloLabelDTO {
  id: string
  name: string
  count: number
}

export interface CrmApolloContactDTO {
  id: string
  personId: string | null
  name: string
  email: string | null
  emailStatus: string | null
  title: string | null
  organizationName: string | null
  linkedinUrl: string | null
  city: string | null
  /** Already imported from Apollo into this workspace (by person id). */
  alreadyImported: boolean
}

export interface CrmApolloContactsResultDTO {
  totalEntries: number
  page: number
  perPage: number
  totalPages: number
  contacts: CrmApolloContactDTO[]
  rateLimit: CrmApolloRateLimitDTO
}

export interface CrmApolloImportDTO {
  id: string
  status: CrmApolloImportStatusDTO
  source: CrmApolloImportSourceDTO
  /** Human summary of the filters or of the saved list. */
  filters: unknown
  mailingListId: string | null
  requestedCount: number
  createdCount: number
  skippedCount: number
  failedCount: number
  creditsConsumed: number
  revealPhones: boolean
  phonesRequested: number
  phonesReceived: number
  /** Skip counts by reason (`no_email`, `opted_out`, ...). */
  skipReasons: Record<string, number>
  error: string | null
  createdById: string
  startedAt: string | null
  finishedAt: string | null
  createdAt: string
}

/** One person of a campaign preview sample: no e-mail, phone or Apollo id. */
export interface CrmApolloCampaignSampleDTO {
  /** First name + obfuscated surname, as Apollo returns before enrichment. */
  name: string
  title: string | null
  organizationName: string | null
  hasEmail: boolean
  directPhone: 'YES' | 'MAYBE' | 'NO'
  alreadyImported: boolean
}

export interface CrmApolloCampaignPreviewDTO {
  totalEntries: number
  /** Always 0: the people search used here never spends Apollo credits. */
  creditsSpent: 0
  sample: CrmApolloCampaignSampleDTO[]
  /** Total after each filter, cumulative (0 credit). Last step = the total. */
  funnel: Array<{ label: string; totalEntries: number }>
  applied: {
    segment: { slug: string; name: string } | null
    /** True when a segment text was given but matched no active segment. */
    segmentNotFound: boolean
    keywords: string[]
    /** Requested keywords that are not ACTIVE in the catalog for the segment. */
    droppedKeywords: string[]
    cities: string[]
    employeeRanges: string[]
    /** Literal job titles sent to Apollo (decision roles go as seniorities). */
    titles: string[]
    /** Apollo seniorities derived from decision roles (owner, director...). */
    seniorities: string[]
  }
}

export interface CrmApolloDedupeCountDTO {
  total: number
  existing: number
  new: number
}

/** New vs already-existing, as counts only (no lead data is exposed). */
export interface CrmApolloDuplicateCheckDTO {
  /** The Apollo search sample, matched by Apollo person id. */
  sample: {
    totalEntries: number
    checked: number
    alreadyImported: number
    new: number
    /** `new` share of the sample scaled to `totalEntries` (estimate). */
    estimatedNewTotal: number | null
    /** Apollo hides e-mail, phone and domain before enrichment. */
    matchedBy: 'apollo_id'
  } | null
  /** Keys the user supplied, matched against the workspace's leads. */
  provided: {
    emails: CrmApolloDedupeCountDTO
    phones: CrmApolloDedupeCountDTO
    domains: CrmApolloDedupeCountDTO
    /** Supplied values that were not a valid e-mail, phone or domain. */
    invalid: number
    /** Generic mail providers (gmail.com…) skipped in the domain check. */
    ignoredGenericDomains: string[]
    /** Set when something was ignored: show it to the user. */
    notice?: string
  } | null
}

export interface CrmApolloCostEstimateDTO {
  /** Always 0: this is an estimate, nothing was enriched or imported. */
  creditsSpent: 0
  totalEntries: number
  quantity: number
  estimatedNew: number
  perPersonCredits: number
  perPhoneCredits: number
  revealPhones: boolean
  /** Phone reveal needs the Steel to be served over HTTPS. */
  phoneRevealAvailable: boolean
  /** Always true: these are estimates, never an exact charge. */
  isEstimate: true
  credits: {
    expected: number
    /** Ceiling without phones (new x 1). */
    maxWithoutPhones: number
    /** Ceiling with a phone for everyone (new x 9): show this one. */
    max: number
  }
  /** pt-BR text to show the user as is: "estimativa" + the ceiling. */
  message: string
  /**
   * Current Apollo balance. The Apollo API the Steel uses exposes no balance
   * endpoint, so it is explicitly unknown (check it in the Apollo panel).
   */
  balance:
    | { known: true; credits: number }
    | { known: false; credits: null; message: string }
  /** People of the 0-credit sample the estimate scales from. */
  sampleChecked: number
}

/** What an AI-proposed import would do (shown before the human confirms). */
export interface CrmApolloImportPlanDTO {
  /** Always 0: planning never enriches or imports. */
  creditsSpent: 0
  listName: string
  /** Whole search total in Apollo. */
  totalEntries: number
  /** People the import takes (already capped). */
  quantity: number
  estimatedNew: number
  revealPhones: boolean
  /** Always true: an estimate, never an exact charge. */
  isEstimate: true
  credits: CrmApolloCostEstimateDTO['credits']
  /** Worst case that applies to this import (phones only if revealed). */
  ceilingCredits: number
  /** pt-BR text with the "estimativa" and the ceiling, to show as is. */
  message: string
  balance: CrmApolloCostEstimateDTO['balance']
  applied: CrmApolloCampaignPreviewDTO['applied']
  limits: { maxContacts: number; maxCredits: number }
}

/** Outcome of a confirmed AI import (counts and ids only, no people). */
export interface CrmApolloAiImportResultDTO {
  importId: string
  mailingListId: string
  listName: string
  requested: number
  revealPhones: boolean
  /** Worst-case credits the run may spend. */
  ceilingCredits: number
}
