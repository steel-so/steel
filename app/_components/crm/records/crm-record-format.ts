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
