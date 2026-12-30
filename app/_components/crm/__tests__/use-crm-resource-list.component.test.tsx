import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createCrmResource,
  RATE_LIMITED_MESSAGE,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'

function limited() {
  return new Response(
    JSON.stringify({ success: false, message: 'Too many requests' }),
    { status: 429, headers: { 'Retry-After': '0' } },
  )
}

function listOf(items: unknown[]) {
  return new Response(JSON.stringify({ success: true, data: items }), {
    status: 200,
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('useCrmResourceList', () => {
  it('retries a 429 once and then loads the list', async () => {
    const spy = vi
      .fn()
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(listOf([{ id: 'l1' }]))
    vi.stubGlobal('fetch', spy)

    const { result } = renderHook(() => useCrmResourceList('ws1', 'leads'))
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    expect(spy).toHaveBeenCalledTimes(2)
    expect(result.current.error).toBeNull()
    expect(result.current.isRetrying).toBe(false)
  })

  it('gives a pt-BR error after a second 429', async () => {
    const spy = vi
      .fn()
      .mockResolvedValueOnce(limited())
      .mockResolvedValueOnce(limited())
    vi.stubGlobal('fetch', spy)

    const { result } = renderHook(() => useCrmResourceList('ws1', 'leads'))
    await waitFor(() => expect(result.current.error).toBe(RATE_LIMITED_MESSAGE))

    expect(spy).toHaveBeenCalledTimes(2)
    expect(result.current.isLoading).toBe(false)
  })

  it('shows the first page and then loads the following ones', async () => {
    const spy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, data: [{ id: 'l1' }] }),
          { status: 200, headers: { 'X-Next-Offset': '1000' } },
        ),
      )
      .mockResolvedValueOnce(listOf([{ id: 'l2' }]))
    vi.stubGlobal('fetch', spy)

    const { result } = renderHook(() => useCrmResourceList('ws1', 'leads'))
    await waitFor(() => expect(result.current.items).toHaveLength(2))

    expect(spy.mock.calls.map(([url]) => url)).toEqual([
      '/api/workspaces/ws1/crm/leads?limit=1000&offset=0',
      '/api/workspaces/ws1/crm/leads?limit=1000&offset=1000',
    ])
  })

  it('does not request anything for an empty resource', () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)

    renderHook(() => useCrmResourceList('ws1', ''))

    expect(spy).not.toHaveBeenCalled()
  })
})

describe('createCrmResource', () => {
  it('returns the rate limit message on a 429', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(limited()))

    const result = await createCrmResource('ws1', 'people', { name: 'Ana' })

    expect(result).toEqual({ ok: false, message: RATE_LIMITED_MESSAGE })
  })
})
