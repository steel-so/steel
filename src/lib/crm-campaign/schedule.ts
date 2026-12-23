import { validationError } from '@/src/errors'
import { MODEL_NOTE_MARK } from '@/src/lib/ai/tools/tool-result'
import { err, ok, type Result } from '@/src/lib/result'

/**
 * Start date of a campaign scheduled from the AI conversation (ADR 0078).
 * The model converts "amanhã às 9h" to ISO 8601 with an offset; this is the
 * one place that decides whether that date may be stored: far enough ahead
 * for the worker tick (5 min) and not so far that it is probably a typo.
 */
export const CAMPAIGN_SCHEDULE_MIN_MINUTES = 5
export const CAMPAIGN_SCHEDULE_MAX_DAYS = 90

/** The time zone the product speaks in (São Paulo has no DST since 2019). */
export const CAMPAIGN_SCHEDULE_TIME_ZONE = 'America/Sao_Paulo'

const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
const ASK_USER = 'Pergunte ao usuário a data e a hora desejadas; não chute.'

/** For the model only: the chat shows just the sentence before it. */
const MODEL_NOTE = `${MODEL_NOTE_MARK}Nada foi salvo nem agendado: a data anterior, se havia, continua valendo. Diga ao usuário que o horário foi recusado e por quê, e peça outro. ${ASK_USER} Não diga que agendou nem proponha o disparo antes da resposta.`

function refuse(message: string): Result<Date> {
  return err(
    validationError(`${message}${MODEL_NOTE}`, { field: 'scheduledAt' }),
  )
}

/**
 * Checks a campaign start (ISO 8601 with offset) against `now`. Errors are
 * pt-BR and tell the model to ask the user instead of guessing a date.
 */
export function parseCampaignScheduledAt(
  value: string,
  now: Date = new Date(),
): Result<Date> {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return refuse(`Não entendi a data de início (“${value}”).`)
  }
  const at = date.getTime()
  if (at < now.getTime() + CAMPAIGN_SCHEDULE_MIN_MINUTES * MINUTE_MS) {
    const given = formatCampaignStart(date)
    return refuse(
      `Escolha um horário com pelo menos ${CAMPAIGN_SCHEDULE_MIN_MINUTES} minutos de antecedência (informado: ${given}).`,
    )
  }
  if (at > now.getTime() + CAMPAIGN_SCHEDULE_MAX_DAYS * DAY_MS) {
    const given = formatCampaignStart(date)
    return refuse(
      `Escolha uma data em até ${CAMPAIGN_SCHEDULE_MAX_DAYS} dias (informada: ${given}).`,
    )
  }
  return ok(date)
}

/** "24/12/2026 09:00 (Brasília)" for cards and summaries. */
export function formatCampaignStart(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return String(value)
  const text = date.toLocaleString('pt-BR', {
    timeZone: CAMPAIGN_SCHEDULE_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${text.replace(', ', ' ')} (Brasília)`
}
