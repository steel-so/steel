'use client'

import { useMemo, useState } from 'react'

/** Client-side text search for lists rendered by `CrmRecordTable`. */
export function useRecordSearch<T>(rows: T[], searchText: (row: T) => string) {
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      needle
        ? rows.filter((row) => searchText(row).toLowerCase().includes(needle))
        : rows,
    [rows, needle, searchText],
  )
  return { search, setSearch, filtered }
}
