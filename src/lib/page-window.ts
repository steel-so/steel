/**
 * Opt-in offset paging of the heavy list routes. Without `?limit=` a route
 * answers the whole list, as before; with it, the body is the same array cut to
 * one page and `X-Next-Offset` says where the next one starts.
 */

export const PAGE_MAX = 1000
export const NEXT_OFFSET_HEADER = 'X-Next-Offset'

export interface PageWindow {
  limit: number
  offset: number
}

/** What the repository is asked for: one row past the page tells if more exist. */
export interface QueryWindow {
  skip: number
  take: number
}

function toInt(value: string | null): number {
  return value && /^\d+$/.test(value) ? Number(value) : 0
}

export function parsePageWindow(params: URLSearchParams): PageWindow | null {
  const limit = toInt(params.get('limit'))
  if (limit < 1) return null
  return {
    limit: Math.min(limit, PAGE_MAX),
    offset: toInt(params.get('offset')),
  }
}

export function toQueryWindow(
  page: PageWindow | null,
): QueryWindow | undefined {
  return page ? { skip: page.offset, take: page.limit + 1 } : undefined
}

/**
 * Following pages spend their own quota: loading one long list must not use up
 * the requests the rest of the screen needs.
 */
export function pageLimiterKey(
  userId: string,
  page: PageWindow | null,
): string {
  return page && page.offset > 0 ? `pages:${userId}` : `user:${userId}`
}

export function pageUrl(url: string, offset: number): string {
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}limit=${PAGE_MAX}&offset=${offset}`
}

export function readNextOffset(response: Response): number | null {
  const next = toInt(response.headers?.get?.(NEXT_OFFSET_HEADER) ?? null)
  return next > 0 ? next : null
}

/** A row that moved between two page requests can come back twice. */
export function appendPage<T>(items: T[], page: T[]): T[] {
  const seen = new Set(items.map((item) => (item as { id?: unknown }).id))
  return items.concat(
    page.filter((item) => !seen.has((item as { id?: unknown }).id)),
  )
}
