export type CampaignCustomFieldValues = Record<string, string>

export function customFieldContextKey(entity: string, key: string): string {
  return `${entity}:${key}`
}

export function formatCustomFieldValue(
  type: string,
  value: unknown,
): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  if (type === 'DATE' && typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    if (match) return `${match[3]}/${match[2]}/${match[1]}`
  }
  const text = String(value).trim()
  return text === '' ? null : text
}
