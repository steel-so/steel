'use client'

import { useCallback, useEffect, useState } from 'react'

/** Selected record kept in `?selected=<id>`; updates the URL without navigation. */
export function useSelectedRecord() {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setSelectedId(params.get('selected') ?? params.get('record'))
  }, [])

  const select = useCallback((id: string | null) => {
    setSelectedId(id)
    const url = new URL(window.location.href)
    if (id) url.searchParams.set('selected', id)
    else url.searchParams.delete('selected')
    url.searchParams.delete('record')
    window.history.replaceState(window.history.state, '', url)
  }, [])

  return [selectedId, select] as const
}
