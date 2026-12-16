import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.resetModules()
  vi.doUnmock('@/lib/env/server')
})

async function load(env: Record<string, string | undefined>) {
  vi.resetModules()
  vi.doMock('@/lib/env/server', () => env)
  return import('../integrations/apollo-catalog-key')
}

describe('getApolloCatalogApiKey', () => {
  it('returns the configured key', async () => {
    const mod = await load({ APOLLO_CATALOG_API_KEY: 'k' })
    expect(mod.getApolloCatalogApiKey()).toBe('k')
  })

  it('returns null when it is missing or empty', async () => {
    expect(
      (await load({ APOLLO_CATALOG_API_KEY: undefined })).getApolloCatalogApiKey(),
    ).toBeNull()
    expect(
      (await load({ APOLLO_CATALOG_API_KEY: '' })).getApolloCatalogApiKey(),
    ).toBeNull()
  })
})

describe('isApolloActiveHarvestEnabled', () => {
  async function harvest(flag: string | undefined) {
    vi.resetModules()
    vi.doMock('@/lib/env/server', () => ({
      APOLLO_ACTIVE_HARVEST_ENABLED: flag,
    }))
    return import('../integrations/apollo-harvest')
  }

  it('is on only for the string true', async () => {
    expect((await harvest('true')).isApolloActiveHarvestEnabled()).toBe(true)
    expect((await harvest('false')).isApolloActiveHarvestEnabled()).toBe(false)
    expect((await harvest(undefined)).isApolloActiveHarvestEnabled()).toBe(
      false,
    )
  })
})
