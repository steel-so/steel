import { useCallback, useEffect, useState } from 'react'
import type {
  CrmPriceListDTO,
  CrmResolvedPriceDTO,
} from '@/types/crm-price-list'

type ApiResponse<T> = { success: boolean; data?: T; message?: string }

function baseUrl(workspaceId: string): string {
  return `/api/workspaces/${workspaceId}/crm/price-lists`
}

/** Price lists of the workspace; `enabled=false` skips the request. */
export function useCrmPriceLists(workspaceId: string, enabled = true) {
  const [lists, setLists] = useState<CrmPriceListDTO[]>([])
  const [isLoading, setIsLoading] = useState(enabled)

  const refetch = useCallback(async () => {
    if (!enabled) return
    setIsLoading(true)
    try {
      const res = await fetch(baseUrl(workspaceId))
      const json = (await res.json()) as ApiResponse<CrmPriceListDTO[]>
      setLists(res.ok && json.success && json.data ? json.data : [])
    } catch {
      setLists([])
    } finally {
      setIsLoading(false)
    }
  }, [workspaceId, enabled])

  useEffect(() => {
    refetch()
  }, [refetch])

  return { lists, isLoading, refetch }
}

/**
 * Default unit prices for the picker. Never throws: on failure the caller
 * falls back to the catalog price it already holds.
 */
export async function resolveCrmPrices(
  workspaceId: string,
  priceListId: string | undefined,
  productIds: string[],
): Promise<CrmResolvedPriceDTO[]> {
  const params = new URLSearchParams({ productIds: productIds.join(',') })
  if (priceListId) params.set('priceListId', priceListId)
  try {
    const res = await fetch(`${baseUrl(workspaceId)}/resolve?${params}`)
    const json = (await res.json()) as ApiResponse<CrmResolvedPriceDTO[]>
    return res.ok && json.success && json.data ? json.data : []
  } catch {
    return []
  }
}

type MutationResult = { ok: boolean; message?: string }

async function send(url: string, init: RequestInit): Promise<MutationResult> {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
    const json = (await res.json().catch(() => ({}))) as ApiResponse<unknown>
    return {
      ok: init.method === 'DELETE' ? res.ok : res.ok && json.success,
      message: json.message,
    }
  } catch {
    return { ok: false, message: 'Falha de conexão. Tente novamente.' }
  }
}

export function createCrmPriceList(
  workspaceId: string,
  input: { name: string; currency?: string },
) {
  return send(baseUrl(workspaceId), {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function deleteCrmPriceList(workspaceId: string, priceListId: string) {
  return send(`${baseUrl(workspaceId)}/${priceListId}`, { method: 'DELETE' })
}

export function replaceCrmPriceListItems(
  workspaceId: string,
  priceListId: string,
  items: { productId: string; price: number }[],
) {
  return send(`${baseUrl(workspaceId)}/${priceListId}/items`, {
    method: 'PUT',
    body: JSON.stringify({ items }),
  })
}
