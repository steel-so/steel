'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { formatFieldErrors, readFieldErrors } from '@/src/lib/api-field-errors'
import { appendPage, pageUrl, readNextOffset } from '@/src/lib/page-window'

export const RATE_LIMITED_MESSAGE =
  'Muitas requisições. Tente de novo em instantes'

const MAX_RATE_LIMIT_WAIT_MS = 5000

// Routes that answer by page (`?limit=`); the others send the whole list.
const PAGED_PATHS = new Set(['crm/companies', 'crm/leads', 'crm/opportunities'])

function rateLimitWaitMs(response: Response): number {
  const header = response.headers?.get?.('Retry-After') ?? null
  const seconds = header === null ? Number.NaN : Number(header)
  const wait = seconds >= 0 ? seconds * 1000 : MAX_RATE_LIMIT_WAIT_MS
  return Math.min(wait, MAX_RATE_LIMIT_WAIT_MS)
}

type ApiResponse<T> = {
  success: boolean
  data?: T
  message?: string
}

/**
 * Busca a lista de um recurso (`/api/workspaces/<workspaceId>/<path>`), com
 * refetch manual. `path` é o caminho completo após `/api/workspaces/<id>/`
 * (ex.: `crm/companies`, `whatsapp/conversations`).
 */
export function useResourceList<T>(workspaceId: string, path: string) {
  const [items, setItems] = useState<T[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isRetrying, setIsRetrying] = useState(false)
  const hasLoaded = useRef(false)

  const refetch = useCallback(async () => {
    if (!workspaceId || !path) return
    setIsLoading(true)
    setError(null)
    try {
      const url = `/api/workspaces/${workspaceId}/${path}`
      const paged = PAGED_PATHS.has(path.split('?')[0])
      let loaded: T[] = []
      let offset: number | null = 0
      while (offset !== null) {
        const target: string = paged ? pageUrl(url, offset) : url
        let response: Response = await fetch(target)
        if (response.status === 429) {
          setIsRetrying(true)
          await new Promise((resolve) =>
            setTimeout(resolve, rateLimitWaitMs(response)),
          )
          response = await fetch(target)
        }
        if (response.status === 429) {
          setError(RATE_LIMITED_MESSAGE)
          return
        }
        const json = (await response.json()) as ApiResponse<T[]>
        if (!response.ok || !json.success || !json.data) {
          setError(json?.message ?? 'Não foi possível carregar os dados.')
          return
        }
        loaded = appendPage(loaded, json.data)
        offset = paged ? readNextOffset(response) : null
        // The first load shows each page as it arrives; a reload keeps the
        // list on screen until it is complete, so it never shrinks.
        if (offset !== null && !hasLoaded.current) {
          setItems(loaded)
          setIsLoading(false)
        }
      }
      setItems(loaded)
      hasLoaded.current = true
    } catch {
      setError('Erro de rede. Tente novamente.')
    } finally {
      setIsRetrying(false)
      setIsLoading(false)
    }
  }, [workspaceId, path])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { items, isLoading, error, refetch, isRetrying }
}

/**
 * Busca a lista de um recurso do CRM
 * (`/api/workspaces/<workspaceId>/crm/<resource>`), com refetch manual.
 */
export function useCrmResourceList<T>(workspaceId: string, resource: string) {
  return useResourceList<T>(workspaceId, resource ? `crm/${resource}` : '')
}

export type MutationResult<T> = {
  ok: boolean
  data?: T
  /** Mensagem legível (com erros por campo concatenados, quando houver). */
  message?: string
}

function readError(json: unknown, status?: number): string {
  if (status === 429) return RATE_LIMITED_MESSAGE
  const data = json as { message?: string; error?: unknown }
  const fieldErrors = readFieldErrors(data?.error)
  if (fieldErrors) return formatFieldErrors(fieldErrors)
  return data?.message ?? 'Não foi possível salvar.'
}

/** Cria um registro (POST). Usado pela linha vazia de criação inline. */
export async function createCrmResource<T>(
  workspaceId: string,
  resource: string,
  payload: Record<string, unknown>,
): Promise<MutationResult<T>> {
  try {
    const response = await fetch(
      `/api/workspaces/${workspaceId}/crm/${resource}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    )
    const json = await response.json().catch(() => null)
    if (!response.ok || !json?.success) {
      return { ok: false, message: readError(json, response.status) }
    }
    return { ok: true, data: json.data as T }
  } catch {
    return { ok: false, message: 'Erro de rede. Tente novamente.' }
  }
}

/** Atualiza um campo (PATCH parcial). Usado pela edição inline (auto-save). */
export async function updateCrmResource<T>(
  workspaceId: string,
  resource: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<MutationResult<T>> {
  try {
    const response = await fetch(
      `/api/workspaces/${workspaceId}/crm/${resource}/${id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      },
    )
    const json = await response.json().catch(() => null)
    if (!response.ok || !json?.success) {
      return { ok: false, message: readError(json, response.status) }
    }
    return { ok: true, data: json.data as T }
  } catch {
    return { ok: false, message: 'Erro de rede. Tente novamente.' }
  }
}

/** Remove (soft-delete) um registro. */
export async function deleteCrmResource(
  workspaceId: string,
  resource: string,
  id: string,
): Promise<MutationResult<unknown>> {
  try {
    const response = await fetch(
      `/api/workspaces/${workspaceId}/crm/${resource}/${id}`,
      { method: 'DELETE' },
    )
    const json = await response.json().catch(() => null)
    if (!response.ok || !json?.success) {
      return { ok: false, message: readError(json, response.status) }
    }
    return { ok: true }
  } catch {
    return { ok: false, message: 'Erro de rede. Tente novamente.' }
  }
}

export type BulkDeleteResult = {
  deleted: string[]
  failed: number
  /** Mensagem da primeira falha, para o toast. */
  message?: string
}

/** Remove vários registros, um DELETE por id; segue após falhas e as conta. */
export async function deleteCrmResources(
  workspaceId: string,
  resource: string,
  ids: string[],
): Promise<BulkDeleteResult> {
  const results = await Promise.all(
    ids.map((id) => deleteCrmResource(workspaceId, resource, id)),
  )
  const deleted = ids.filter((_, index) => results[index].ok)
  const firstFailure = results.find((result) => !result.ok)
  return {
    deleted,
    failed: ids.length - deleted.length,
    message: firstFailure?.message,
  }
}

/** Persiste a nova ordem (drag-drop) de um recurso. Best-effort. */
export async function reorderCrmResource(
  workspaceId: string,
  resource: string,
  orderedIds: string[],
): Promise<void> {
  try {
    await fetch(`/api/workspaces/${workspaceId}/crm/${resource}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds }),
    })
  } catch {
    // A ordem local já está aplicada; falha de rede não bloqueia a UI.
  }
}
