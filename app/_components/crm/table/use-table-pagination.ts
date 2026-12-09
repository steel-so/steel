import { useEffect, useMemo, useState } from 'react'

export const TABLE_PAGE_SIZES = [10, 25, 50, 100]
const DEFAULT_PAGE_SIZE = 25

const pageSizeKey = (storageKey: string) => `crm-table-page-size:${storageKey}`

function readPageSize(storageKey: string): number {
  try {
    const stored = Number(window.localStorage.getItem(pageSizeKey(storageKey)))
    return TABLE_PAGE_SIZES.includes(stored) ? stored : DEFAULT_PAGE_SIZE
  } catch {
    return DEFAULT_PAGE_SIZE
  }
}

/**
 * Client-side paging over an already filtered and sorted list. The page goes
 * back to the first when `resetKey` or the row count changes; the page size is
 * remembered per `storageKey`.
 */
export function useTablePagination<T>(
  rows: T[],
  storageKey: string,
  resetKey = '',
) {
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [pageIndex, setPageIndex] = useState(0)
  useEffect(() => {
    setPageSize(readPageSize(storageKey))
  }, [storageKey])
  const fullResetKey = `${resetKey}|${rows.length}`
  const [seenResetKey, setSeenResetKey] = useState(fullResetKey)
  if (seenResetKey !== fullResetKey) {
    setSeenResetKey(fullResetKey)
    setPageIndex(0)
  }
  const pageCount = Math.max(Math.ceil(rows.length / pageSize), 1)
  const currentPage = Math.min(pageIndex, pageCount - 1)
  const pageRows = useMemo(
    () => rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [rows, currentPage, pageSize],
  )
  const changePageSize = (size: number) => {
    setPageSize(size)
    setPageIndex(0)
    try {
      window.localStorage.setItem(pageSizeKey(storageKey), String(size))
    } catch {
      // storage unavailable: the choice just lasts for this session
    }
  }
  return {
    pageRows,
    totalCount: rows.length,
    show: pageCount > 1 || rows.length > TABLE_PAGE_SIZES[0],
    pageIndex: currentPage,
    pageCount,
    pageSize,
    pageSizes: TABLE_PAGE_SIZES,
    onPageSizeChange: changePageSize,
    onPageChange: setPageIndex,
  }
}

export type TablePaginationState<T> = ReturnType<typeof useTablePagination<T>>

/** Paging for a `useTableView` result: back to page 1 on search or sort. */
export function usePagedTableView<T>(
  view: {
    view: T[]
    search: string
    sort: { key: string; direction: string } | null
  },
  storageKey: string,
) {
  return useTablePagination(
    view.view,
    storageKey,
    `${view.search}|${view.sort?.key}|${view.sort?.direction}`,
  )
}
