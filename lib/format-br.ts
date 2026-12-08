const TIME_ZONE = 'America/Sao_Paulo'

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
})

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: TIME_ZONE,
})

const brlFormat = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

type DateInput = string | number | Date

/** `dd/MM/yyyy` in São Paulo time, never the browser's timezone. */
export function formatDateBr(value: DateInput): string {
  return dateFormat.format(new Date(value))
}

/** `dd/MM/yyyy HH:mm` in São Paulo time, never the browser's timezone. */
export function formatDateTimeBr(value: DateInput): string {
  return dateTimeFormat.format(new Date(value)).replace(', ', ' ')
}

/** `R$ 1.234,56`. */
export function formatBrl(value: number): string {
  return brlFormat.format(value)
}
