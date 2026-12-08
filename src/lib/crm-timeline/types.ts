export const TIMELINE_ENTITY_TYPES = [
  'LEAD',
  'PERSON',
  'COMPANY',
  'OPPORTUNITY',
  'CUSTOMER',
] as const
export type TimelineEntityType = (typeof TIMELINE_ENTITY_TYPES)[number]

export const TIMELINE_CATEGORIES = [
  'CAPTURE',
  'PROFILE_CHANGE',
  'LIST_MEMBERSHIP',
  'CAMPAIGN_RECEIVED',
  'CONTENT_ACCESSED',
  'CLICK_REPLY',
  'CONVERSATION',
  'SCORE_CHANGE',
  'COMMERCIAL_MOVE',
  'PROPOSAL_NEGOTIATION',
  'SALE_WON_LOST',
  'CANCELLATION',
  'AUTOMATION_REVERTED',
  'COMMS_BLOCK_OPTOUT',
] as const
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number]

export const TIMELINE_ORIGINS = [
  'USER',
  'AUTOMATION',
  'SYSTEM',
  'WEBHOOK',
  'API',
  'IMPORT',
  'AI',
] as const
export type TimelineOrigin = (typeof TIMELINE_ORIGINS)[number]

export type TimelineJson =
  | string
  | number
  | boolean
  | null
  | TimelineJson[]
  | { [key: string]: TimelineJson }

export interface TimelineRef {
  type:
    | TimelineEntityType
    | 'CAMPAIGN'
    | 'FORM'
    | 'NEWSLETTER'
    | 'LIST'
    | 'CONVERSATION'
    | 'DOCUMENT'
  id: string
  label?: string
}

/** One normalized line of a record's history, whatever table it came from. */
export interface TimelineEntry {
  /** Unique and stable: `<sourceId>:<rowId>[:<part>]`. */
  id: string
  sourceId: string
  category: TimelineCategory
  /** Machine key (`field.updated`, `list.added`, `email.opened`...). */
  action: string
  summary: string
  occurredAt: Date
  actorId: string | null
  /** Display name; filled from the user table when only `actorId` is known. */
  actorLabel: string | null
  origin: TimelineOrigin
  /** Channel or reference of where it happened (`form:<id>`, `whatsapp`...). */
  source: string | null
  before: TimelineJson | null
  after: TimelineJson | null
  /** Short text (message, reply) shown under the summary. */
  snippet?: string | null
  /** Link to the related thing (conversation, campaign, document...). */
  link?: TimelineRef | null
  /** Same fact seen by two sources collapses on this key. */
  dedupeKey?: string
}

export interface TimelineCursor {
  /** ISO of the last entry returned. */
  t: string
  /** Its `id`. */
  i: string
}

export interface TimelineQuery {
  categories?: TimelineCategory[]
  from?: Date
  to?: Date
  cursor?: TimelineCursor | null
  limit: number
  actorId?: string
}

/** Records one entity timeline is built from (resolved once per request). */
export interface TimelineScope {
  workspaceId: string
  entityType: TimelineEntityType
  entityId: string
  leadIds: string[]
  personIds: string[]
  companyIds: string[]
  opportunityIds: string[]
  /** Lower-cased. */
  emails: string[]
  /** Phone digits. */
  waIds: string[]
}

export const TIMELINE_MAX_LIMIT = 100
export const TIMELINE_DEFAULT_LIMIT = 30
