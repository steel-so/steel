import {
  CRM_LEAD_STAGE_LABELS,
  type CrmLeadStageValue,
} from '@/src/lib/crm-funnel'
import { percentage } from './stats'

/** The ladder a lead climbs; LOST is an exit, not a rung. */
export const FUNNEL_PATH = [
  'RECEIVED',
  'QUALIFIED',
  'IN_SERVICE',
  'DEMO_SCHEDULED',
  'DEMO_DONE',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'AWAITING_APPROVAL',
  'WON',
] as const satisfies readonly CrmLeadStageValue[]

export interface FunnelLead {
  id: string
  stage: CrmLeadStageValue
}

export interface FunnelEvent {
  leadId: string
  fromStage: CrmLeadStageValue
  toStage: CrmLeadStageValue
  createdAt: Date
}

export interface FunnelRow {
  stage: CrmLeadStageValue
  label: string
  /** Leads that got to this stage or any later one. */
  reached: number
  /** Share of the leads that entered the funnel. */
  reachedPct: number | null
  /** Leads that got to the next stage or beyond. */
  nextReached: number | null
  conversion: number | null
  dropOff: number | null
  dropOffPct: number | null
  /** Leads that ended LOST having stopped at this stage. */
  lostHere: number
}

export interface FunnelResult {
  rows: FunnelRow[]
  total: number
  won: number
  lost: number
  overallConversion: number | null
}

const pathIndex = (stage: CrmLeadStageValue): number =>
  (FUNNEL_PATH as readonly string[]).indexOf(stage)

/**
 * How far a lead went, from its stage events (every `from`/`to` counts as
 * visited, in whatever order they were recorded) or, without events, from its
 * current stage: a lead sitting in a stage is assumed to have passed every
 * stage before it.
 */
export function leadFunnelDepth(
  lead: FunnelLead,
  events: readonly FunnelEvent[],
): { depth: number; lost: boolean } {
  const lost = lead.stage === 'LOST'
  if (events.length === 0) {
    return { depth: lost ? 0 : Math.max(pathIndex(lead.stage), 0), lost }
  }
  let depth = Math.max(pathIndex(lead.stage), 0)
  for (const event of events) {
    depth = Math.max(
      depth,
      pathIndex(event.fromStage),
      pathIndex(event.toStage),
    )
  }
  return { depth, lost }
}

export function computeFunnel(
  leads: readonly FunnelLead[],
  events: readonly FunnelEvent[],
): FunnelResult {
  const eventsByLead = new Map<string, FunnelEvent[]>()
  for (const event of events) {
    const list = eventsByLead.get(event.leadId) ?? []
    list.push(event)
    eventsByLead.set(event.leadId, list)
  }

  const reachedCount = FUNNEL_PATH.map(() => 0)
  const lostAt = FUNNEL_PATH.map(() => 0)
  let lost = 0
  for (const lead of leads) {
    const { depth, lost: isLost } = leadFunnelDepth(
      lead,
      eventsByLead.get(lead.id) ?? [],
    )
    for (let index = 0; index <= depth; index++) reachedCount[index]++
    if (isLost) {
      lost++
      lostAt[depth]++
    }
  }

  const total = leads.length
  const rows: FunnelRow[] = FUNNEL_PATH.map((stage, index) => {
    const next = index < FUNNEL_PATH.length - 1 ? reachedCount[index + 1] : null
    return {
      stage,
      label: CRM_LEAD_STAGE_LABELS[stage],
      reached: reachedCount[index],
      reachedPct: percentage(reachedCount[index], total),
      nextReached: next,
      conversion: next === null ? null : percentage(next, reachedCount[index]),
      dropOff: next === null ? null : reachedCount[index] - next,
      dropOffPct:
        next === null
          ? null
          : percentage(reachedCount[index] - next, reachedCount[index]),
      lostHere: lostAt[index],
    }
  })
  rows.push({
    stage: 'LOST',
    label: CRM_LEAD_STAGE_LABELS.LOST,
    reached: lost,
    reachedPct: percentage(lost, total),
    nextReached: null,
    conversion: null,
    dropOff: null,
    dropOffPct: null,
    lostHere: 0,
  })

  const won = reachedCount[FUNNEL_PATH.length - 1]
  return { rows, total, won, lost, overallConversion: percentage(won, total) }
}

/** Earliest time each lead entered `stage`. */
export function firstEntryByLead(
  events: readonly FunnelEvent[],
  stage: CrmLeadStageValue,
): Map<string, Date> {
  const first = new Map<string, Date>()
  for (const event of events) {
    if (event.toStage !== stage) continue
    const current = first.get(event.leadId)
    if (!current || event.createdAt < current) {
      first.set(event.leadId, event.createdAt)
    }
  }
  return first
}
