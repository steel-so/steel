import type { CrmMailingListMemberDTO } from '@/types/crm-email-marketing'

export type MemberStatus = CrmMailingListMemberDTO['status']
export type MemberTemperature = NonNullable<
  CrmMailingListMemberDTO['temperature']
>

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  ACTIVE: 'Ativo',
  INACTIVE: 'Inativo',
  BLOCKED: 'Bloqueado',
}

export const MEMBER_STATUS_HINTS: Record<MemberStatus, string> = {
  ACTIVE: 'Recebe as campanhas que usam esta lista.',
  INACTIVE: 'Continua na lista, mas não recebe campanhas por enquanto.',
  BLOCKED: 'Nunca recebe campanhas desta lista.',
}

export const MEMBER_STATUS_STYLES: Record<MemberStatus, string> = {
  ACTIVE:
    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  INACTIVE:
    'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  BLOCKED: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
}

export const MEMBER_STATUS_DOTS: Record<MemberStatus, string> = {
  ACTIVE: 'bg-emerald-500',
  INACTIVE: 'bg-amber-500',
  BLOCKED: 'bg-red-500',
}

export const TEMPERATURE_LABELS: Record<MemberTemperature, string> = {
  COLD: 'Frio',
  WARM: 'Morno',
  HOT: 'Quente',
}

export const TEMPERATURE_STYLES: Record<MemberTemperature, string> = {
  COLD: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
  WARM: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  HOT: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400',
}

export const MEMBER_STATUSES = Object.keys(
  MEMBER_STATUS_LABELS,
) as MemberStatus[]
export const TEMPERATURES = Object.keys(
  TEMPERATURE_LABELS,
) as MemberTemperature[]

export function ratingTone(rating: number | null): string {
  if (rating === null) return 'border-border text-muted-foreground'
  if (rating >= 8)
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
  if (rating >= 5)
    return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
  return 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400'
}

export function memberLocation(
  member: Pick<CrmMailingListMemberDTO, 'city' | 'state'>,
): string | null {
  if (member.city && member.state) return `${member.city} - ${member.state}`
  return member.city ?? member.state
}

export function initials(name: string | null, fallback: string): string {
  const source = (name?.trim() || fallback).replace(/@.*/, '')
  const parts = source.split(/[\s._-]+/).filter(Boolean)
  const letters = (parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')
  return letters.toUpperCase()
}
