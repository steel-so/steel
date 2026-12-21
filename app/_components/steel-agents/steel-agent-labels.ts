import type {
  SteelAgentDTO,
  SteelAgentEventDTO,
  SteelAgentRunStatusDTO,
  SteelAgentRunStepStatusDTO,
  SteelAgentTriggerTypeDTO,
  SteelAgentVersionStatusDTO,
} from '@/types/steel-agent'

/** pt-BR labels shared by the Steel Agents screens. */

export const RUN_STATUS_LABEL: Record<SteelAgentRunStatusDTO, string> = {
  QUEUED: 'Na fila',
  RUNNING: 'Executando',
  WAITING_APPROVAL: 'Aguardando aprovação',
  SUCCEEDED: 'Concluída',
  FAILED: 'Falhou',
  SKIPPED: 'Não executada',
}

export const RUN_STATUS_VARIANT: Record<
  SteelAgentRunStatusDTO,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  QUEUED: 'outline',
  RUNNING: 'secondary',
  WAITING_APPROVAL: 'default',
  SUCCEEDED: 'secondary',
  FAILED: 'destructive',
  SKIPPED: 'outline',
}

export const STEP_STATUS_LABEL: Record<SteelAgentRunStepStatusDTO, string> = {
  OK: 'Concluída',
  FAILED: 'Falhou',
  PENDING: 'Aguardando aprovação',
  APPROVED: 'Aprovada',
  REJECTED: 'Rejeitada',
  EXPIRED: 'Expirou',
  SIMULATED: 'Simulada',
}

/** Badge of a "Testar agente" run (writes simulated, nothing changed). */
export const TEST_RUN_LABEL = 'Teste'

export const TRIGGER_LABEL: Record<SteelAgentTriggerTypeDTO, string> = {
  SCHEDULE: 'Agenda',
  EVENT: 'Evento',
  MANUAL: 'Manual',
}

export const CRON_PRESETS: { cron: string; label: string }[] = [
  { cron: '0 * * * *', label: 'A cada hora' },
  { cron: '0 8 * * *', label: 'Todo dia às 8h' },
  { cron: '0 8 * * 1-5', label: 'Dias úteis às 8h' },
  { cron: '0 18 * * 1-5', label: 'Dias úteis às 18h' },
  { cron: '0 9 * * 1', label: 'Segundas às 9h' },
  { cron: '0 8 1 * *', label: 'Dia 1 de cada mês às 8h' },
]

const WEEKDAYS = [
  'Domingos',
  'Segundas',
  'Terças',
  'Quartas',
  'Quintas',
  'Sextas',
  'Sábados',
]

/** "0 9 * * 1-5" → "Dias úteis às 09:00"; unknown shapes keep the raw cron. */
export function describeCron(cron: string | null | undefined): string {
  const raw = `Cron ${cron ?? ''}`
  const parts = (cron ?? '').trim().split(/\s+/)
  if (parts.length !== 5) return raw
  const [minute, hour, dayOfMonth, month, weekday] = parts
  if (!/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(hour)) return raw
  if (month !== '*') return raw
  const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`
  if (dayOfMonth === '*' && weekday === '*') return `Todo dia às ${time}`
  if (dayOfMonth === '*' && weekday === '1-5') return `Dias úteis às ${time}`
  if (dayOfMonth === '*' && /^[0-6]$/.test(weekday)) {
    return `${WEEKDAYS[Number(weekday)]} às ${time}`
  }
  if (/^\d{1,2}$/.test(dayOfMonth) && weekday === '*') {
    return `Dia ${Number(dayOfMonth)} de cada mês às ${time}`
  }
  return raw
}

export const TIMEZONES = [
  'America/Sao_Paulo',
  'America/Manaus',
  'America/Cuiaba',
  'America/Belem',
  'America/Fortaleza',
  'America/Recife',
  'America/Rio_Branco',
  'America/Noronha',
  'UTC',
] as const

/** One line describing when the agent runs. */
export function describeTrigger(
  agent: Pick<SteelAgentDTO, 'triggerType' | 'cron' | 'timezone' | 'eventKey'>,
  events: SteelAgentEventDTO[] = [],
): string {
  if (agent.triggerType === 'SCHEDULE') {
    const preset = CRON_PRESETS.find((p) => p.cron === agent.cron)
    return `${preset?.label ?? describeCron(agent.cron)} (${agent.timezone})`
  }
  if (agent.triggerType === 'EVENT') {
    const event = events.find((e) => e.key === agent.eventKey)
    return `Quando: ${event?.label ?? agent.eventKey ?? '—'}`
  }
  return 'Só pelo botão "Executar agora"'
}

/** Short "when" of a routine: the frequency or the event, no timezone. */
export function routineWhenLabel(
  agent: Pick<SteelAgentDTO, 'triggerType' | 'cron' | 'eventKey'>,
  events: SteelAgentEventDTO[] = [],
): string {
  if (agent.triggerType === 'SCHEDULE') {
    const preset = CRON_PRESETS.find((p) => p.cron === agent.cron)
    return preset?.label ?? describeCron(agent.cron)
  }
  const event = events.find((e) => e.key === agent.eventKey)
  return `Quando: ${event?.label ?? agent.eventKey ?? '—'}`
}

/** Date/time in the agent timezone (never the browser's). */
export function formatAgentDate(iso: string | null, timezone: string): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  }
}

/**
 * Next run of an agent as text, or null when nothing is scheduled: a paused
 * agent or one without a next run has none. Shared by the header and the
 * routine card so both agree.
 */
export function nextRunLabel(
  agent: Pick<SteelAgentDTO, 'enabled' | 'nextRunAt' | 'timezone'>,
): string | null {
  if (!agent.enabled || !agent.nextRunAt) return null
  return formatAgentDate(agent.nextRunAt, agent.timezone)
}

export const VERSION_STATUS_LABEL: Record<SteelAgentVersionStatusDTO, string> =
  {
    PENDING_EVAL: 'Em avaliação',
    REJECTED: 'Reprovada',
    PUBLISHED: 'Publicada',
    CHALLENGER: 'Teste A/B',
    SUPERSEDED: 'Substituída',
    DISCARDED: 'Descartada',
  }

export const VERSION_STATUS_VARIANT: Record<
  SteelAgentVersionStatusDTO,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  PENDING_EVAL: 'outline',
  REJECTED: 'destructive',
  PUBLISHED: 'default',
  CHALLENGER: 'secondary',
  SUPERSEDED: 'outline',
  DISCARDED: 'outline',
}

/** "80%" from a 0..1 rate, "—" when there is none. */
export function formatRate(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`
}

/** USD with enough digits for fractions of a cent per run. */
export function formatUsd(value: number | null): string {
  if (value === null) return '—'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value)
}
