import { NEXT_OFFSET_HEADER, type PageWindow } from '@/src/lib/page-window'
import { successResponse } from '@/utils/http-response'

export function pageResponse<T>(items: T[], page: PageWindow | null) {
  if (!page) return successResponse(items)

  const response = successResponse(items.slice(0, page.limit))
  if (items.length > page.limit) {
    response.headers.set(NEXT_OFFSET_HEADER, String(page.offset + page.limit))
  }
  return response
}
