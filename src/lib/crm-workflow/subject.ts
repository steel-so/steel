/**
 * What a run is about, read from the trigger payload. The record triggers
 * send `{ event, entityType?, record }`; the schedule, manual and webhook
 * ones have no record (the run then has no entity).
 */

export interface RunSubject {
  triggerEvent: string | null
  entityType: string | null
  entityId: string | null
  entityLabel: string | null
}

const LABEL_MAX = 120

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function firstOf(value: unknown): string | null {
  return Array.isArray(value) ? asText(value[0]) : null
}

/** A readable name of the record: name, title, company, e-mail or phone. */
export function recordLabel(
  record: Record<string, unknown> | null,
): string | null {
  if (!record) return null
  const label =
    asText(record.name) ??
    asText(record.title) ??
    asText(record.company) ??
    asText(record.email) ??
    firstOf(record.emails) ??
    firstOf(record.phones)
  return label ? label.slice(0, LABEL_MAX) : null
}

const SYSTEM_EVENTS: Record<string, string> = {
  LAUNCH_MANUALLY: 'manual',
  ON_A_SCHEDULE: 'scheduled',
  WEBHOOK: 'webhook',
}

/** `triggerType` is the Prisma enum value (UPPER_SNAKE) or the DTO kebab one. */
export function deriveRunSubject(
  triggerType: string,
  payload: unknown,
): RunSubject {
  const body = asRecord(payload)
  const record = asRecord(body?.record)

  const explicitEvent = asText(body?.event)
  const normalizedType = triggerType.toUpperCase().replaceAll('-', '_')
  const triggerEvent = explicitEvent ?? SYSTEM_EVENTS[normalizedType] ?? null

  const entityType =
    asText(body?.entityType) ?? (record ? asText(body?.entity) : null)
  const entityId = asText(body?.entityId) ?? asText(record?.id)

  return {
    triggerEvent,
    entityType: entityId ? entityType : null,
    entityId,
    entityLabel: recordLabel(record),
  }
}

/** Timeline entity types a run can write its outcome to. */
const TIMELINE_ENTITY: Record<
  string,
  'LEAD' | 'PERSON' | 'COMPANY' | 'OPPORTUNITY' | 'CUSTOMER'
> = {
  lead: 'LEAD',
  person: 'PERSON',
  company: 'COMPANY',
  opportunity: 'OPPORTUNITY',
  customer: 'CUSTOMER',
}

export function timelineEntityOf(
  entityType: string | null,
): 'LEAD' | 'PERSON' | 'COMPANY' | 'OPPORTUNITY' | 'CUSTOMER' | null {
  return entityType ? (TIMELINE_ENTITY[entityType.toLowerCase()] ?? null) : null
}

/** The contact the actions write to or message, read from the run's record. */
export interface RunContact {
  name: string | null
  email: string | null
  phone: string | null
  ownerId: string | null
  personId: string | null
}

export function contactOf(record: unknown): RunContact {
  const r = asRecord(record)
  return {
    name: asText(r?.name) ?? asText(r?.title),
    email: asText(r?.email) ?? firstOf(r?.emails),
    phone: asText(r?.phone) ?? firstOf(r?.phones),
    ownerId: asText(r?.ownerId) ?? asText(r?.assigneeId),
    personId: asText(r?.personId) ?? asText(r?.convertedPersonId),
  }
}
