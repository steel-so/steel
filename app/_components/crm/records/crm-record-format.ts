const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

export const formatRecordDate = (value: string | null | undefined) =>
  value ? dateFormat.format(new Date(value)) : null

export const formatRecordDateTime = (value: string | null | undefined) =>
  value ? dateTimeFormat.format(new Date(value)) : null

export const formatBrl = (value: number | null | undefined) =>
  value === null || value === undefined
    ? null
    : new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(value)

export const digitsOnly = (value: string) => value.replace(/\D/g, '')

/** Wa.me link for a Brazilian number typed with or without the country code. */
export function whatsappHref(phone: string | undefined): string | undefined {
  if (!phone) return undefined
  const digits = digitsOnly(phone)
  if (digits.length < 10) return undefined
  return `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  )
}

/** Compact "time since" for dense rows: 5min, 2h, 3d, 4sem, 2m. */
export function shortAgo(value: string | null | undefined): string {
  if (!value) return ''
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(value).getTime()) / 60_000),
  )
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `${minutes}min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d`
  if (days < 30) return `${Math.round(days / 7)}sem`
  if (days < 365) return `${Math.round(days / 30)}m`
  return `${Math.round(days / 365)}a`
}

export const isRecent = (
  value: string | null | undefined,
  hours = 48,
): boolean =>
  !!value && Date.now() - new Date(value).getTime() < hours * 3_600_000
