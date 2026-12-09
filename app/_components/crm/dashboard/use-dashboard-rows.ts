'use client'

import * as React from 'react'
import { fetchWithRetry } from '@/src/lib/fetch-retry'
import type { Row } from './widget-data'

/** Workspace routes answer the rows, either bare or as `{ rows }`. */
type ApiResponse = {
  success: boolean
  data?: Row[] | { rows?: Row[] }
  message?: string
}

type Entry = { at: number; promise: Promise<Row[]> }

/** Janela em que widgets da mesma fonte compartilham a mesma busca. */
const SHARE_MS = 5_000
const cache = new Map<string, Entry>()

async function load(url: string): Promise<Row[]> {
  const response = await fetchWithRetry(url)
  const json = (await response.json()) as ApiResponse
  if (!response.ok || !json.success || !json.data) {
    throw new Error(json?.message ?? 'Não foi possível carregar os dados.')
  }
  return Array.isArray(json.data) ? json.data : (json.data.rows ?? [])
}

/** Busca compartilhada: N widgets da mesma fonte = 1 requisição. */
export function fetchDashboardRows(url: string) {
  const key = url
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < SHARE_MS) return hit.promise
  const promise = load(url)
  cache.set(key, { at: now, promise })
  promise.catch(() => cache.delete(key))
  if (cache.size > 50) {
    for (const [k, entry] of cache) {
      if (now - entry.at >= SHARE_MS) cache.delete(k)
    }
  }
  return promise
}

/** Só para testes: esquece as buscas compartilhadas. */
export function clearDashboardRowsCache() {
  cache.clear()
}

/** Linhas de uma fonte (`/api/workspaces/<id>/<path>`) para os widgets. */
export function useDashboardRows(
  workspaceId: string,
  path: string,
): {
  items: Row[]
  isLoading: boolean
  error: string | null
  reload: () => void
} {
  const [items, setItems] = React.useState<Row[]>([])
  const [isLoading, setIsLoading] = React.useState(Boolean(path))
  const [error, setError] = React.useState<string | null>(null)
  const loadedPath = React.useRef<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  React.useEffect(() => {
    if (!workspaceId || !path) {
      setIsLoading(false)
      return
    }
    let active = true
    const url = `/api/workspaces/${workspaceId}/${path}`
    // Troca de fonte limpa a tela; recarregar a mesma fonte, não.
    if (loadedPath.current !== url || attempt > 0) setIsLoading(true)
    setError(null)
    fetchDashboardRows(url)
      .then((rows) => {
        if (!active) return
        loadedPath.current = url
        setItems(rows)
        setError(null)
      })
      .catch((e: unknown) => {
        if (!active) return
        setError(e instanceof Error ? e.message : 'Erro de rede.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [workspaceId, path, attempt])

  return { items, isLoading, error, reload }
}
