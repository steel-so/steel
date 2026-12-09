import { useState } from 'react'
import {
  type RecordSortValue,
  sortRecords,
} from '@/app/_components/crm/records/crm-record-table'
import type { TableSort, TableSortOption } from './table-toolbar'

export type TableViewColumn<T> = {
  key: string
  label: string
  value: (row: T) => RecordSortValue
}

/**
 * Client-side search and sort for the small CRM tables that render their own
 * markup; the rows go through the shared TableToolbar.
 */
export function useTableView<T>(
  rows: T[],
  columns: TableViewColumn<T>[],
  searchText: (row: T) => string,
) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<TableSort | null>(null)
  const needle = search.trim().toLowerCase()
  const searched = needle
    ? rows.filter((row) => searchText(row).toLowerCase().includes(needle))
    : rows
  const column = columns.find((entry) => entry.key === sort?.key)
  const view =
    sort && column
      ? sortRecords(
          searched,
          {
            key: column.key,
            header: column.label,
            cell: () => null,
            sortValue: column.value,
          },
          sort.direction,
        )
      : searched
  const sortOptions: TableSortOption[] = columns.map((entry) => ({
    key: entry.key,
    label: entry.label,
  }))
  const noResults = needle !== '' && rows.length > 0 && searched.length === 0
  const clearSearch = () => setSearch('')
  return {
    search,
    setSearch,
    sort,
    setSort,
    view,
    sortOptions,
    noResults,
    clearSearch,
  }
}
