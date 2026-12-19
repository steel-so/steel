import type { ApolloKeyword } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeApolloIntegration } from '@/src/__tests__/factories/crm-apollo.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import {
  crmApolloForbidden,
  crmApolloInvalidKey,
  crmApolloRateLimited,
  crmApolloRequestFailed,
} from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/integrations/apollo-catalog-key', () => ({
  getApolloCatalogApiKey: vi.fn(),
}))
vi.mock('@/src/lib/integrations/apollo-client', () => ({
  ApolloClient: { searchPeople: vi.fn() },
}))
vi.mock('@/src/repositories/apollo-keyword.repository')
vi.mock('@/src/repositories/workspace-integration.repository')
vi.mock('@/src/services/sd-integration-credentials')

import { logger } from '@/lib/axiom/logger'
import { ApolloClient } from '@/src/lib/integrations/apollo-client'
import { getApolloCatalogApiKey } from '@/src/lib/integrations/apollo-catalog-key'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { WorkspaceIntegrationRepository } from '@/src/repositories/workspace-integration.repository'
import {
  ApolloKeywordValidationService,
  rotate,
} from '../apollo-keyword-validation.service'
import { decryptSdIntegrationToken } from '../sd-integration-credentials'

const keywords = vi.mocked(ApolloKeywordRepository)
const catalogKey = vi.mocked(getApolloCatalogApiKey)
const integrations = vi.mocked(WorkspaceIntegrationRepository)
const decrypt = vi.mocked(decryptSdIntegrationToken)
const ws = (n: number) =>
  createFakeApolloIntegration({
    id: `int-${n}`,
    workspaceId: `ws-${n}`,
    encryptedToken: `int-${n}`,
  })
const search = vi.mocked(ApolloClient.searchPeople)

const NOW = new Date('2026-12-16T12:00:00Z')
const kw = (id: string): ApolloKeyword => ({
  id,
  term: `term ${id}`,
  normalizedTerm: `term ${id}`,
  segmentId: null,
  origin: 'SEED',
  lastCount: null,
  lastCountAt: null,
  status: 'PENDING',
  createdAt: NOW,
  updatedAt: NOW,
})
const reply = (totalEntries: number, minuteLeft: number | null = 50) =>
  ok({
    data: { totalEntries, people: [] },
    rateLimit: { minuteLeft, hourLeft: null, dayLeft: null },
  })

beforeEach(() => {
  vi.clearAllMocks()
  keywords.listForValidation.mockResolvedValue(ok([kw('a'), kw('b')]))
  keywords.recordCount.mockResolvedValue(ok(kw('x')))
  keywords.inactivateLowSpecificity.mockResolvedValue(ok(0))
  catalogKey.mockReturnValue('env-key')
  integrations.listValidByKind.mockResolvedValue(ok([]))
  integrations.markError.mockResolvedValue(ok(undefined))
  decrypt.mockImplementation(async (i) => ok(`key-of-${i.encryptedToken}`))
})

describe('ApolloKeywordValidationService.run', () => {
  it('counts each due keyword with a 1-person search and records it', async () => {
    search.mockResolvedValueOnce(reply(900)).mockResolvedValueOnce(reply(0))
    const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
    expect(outcome).toEqual({ checked: 2, stopped: null })
    const [key, filters, page, perPage] = search.mock.calls[0]
    expect(key).toBe('env-key')
    expect(filters).toMatchObject({
      keywordTags: ['term a'],
      organizationLocations: ['Brazil'],
    })
    expect([page, perPage]).toEqual([1, 1])
    expect(keywords.recordCount).toHaveBeenNthCalledWith(1, 'a', 900, NOW)
    expect(keywords.recordCount).toHaveBeenNthCalledWith(2, 'b', 0, NOW)
  })

  it('does nothing when no keyword is due', async () => {
    keywords.listForValidation.mockResolvedValue(ok([]))
    const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
    expect(outcome).toEqual({ checked: 0, stopped: null })
    expect(search).not.toHaveBeenCalled()
  })

  it('asks only for keywords not counted in the last 7 days', async () => {
    search.mockResolvedValue(reply(1))
    await ApolloKeywordValidationService.run(NOW)
    const [limit, staleBefore] = keywords.listForValidation.mock.calls[0]
    expect(limit).toBe(40)
    expect(staleBefore).toEqual(new Date('2026-12-09T12:00:00Z'))
  })

  describe('env key fallback', () => {
    it('uses the env key and never reads the workspaces', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1)]))
      search.mockResolvedValue(reply(5))
      await ApolloKeywordValidationService.run(NOW)
      expect(search.mock.calls.every(([key]) => key === 'env-key')).toBe(true)
      expect(integrations.listValidByKind).not.toHaveBeenCalled()
    })

    it('ends the tick when the minute window is nearly exhausted', async () => {
      search.mockResolvedValueOnce(reply(10, 2))
      const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
      expect(outcome).toEqual({ checked: 1, stopped: 'rate_limited' })
      expect(search).toHaveBeenCalledTimes(1)
    })

    it('ends the tick on a 429 without recording that keyword', async () => {
      search.mockResolvedValueOnce(err(crmApolloRateLimited(30)))
      const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
      expect(outcome).toEqual({ checked: 0, stopped: 'rate_limited' })
      expect(keywords.recordCount).not.toHaveBeenCalled()
    })
  })

  describe('workspace keys', () => {
    beforeEach(() => catalogKey.mockReturnValue(null))

    it('is a no-op with a warning when there is no key at all', async () => {
      const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
      expect(outcome).toEqual({ checked: 0, stopped: 'no_key' })
      expect(search).not.toHaveBeenCalled()
      expect(logger.warn).toHaveBeenCalledWith(
        'apollo.keyword_validation.no_key',
        expect.anything(),
      )
    })

    it('rotates the first workspace from one tick to the next', async () => {
      integrations.listValidByKind.mockResolvedValue(
        ok([ws(1), ws(2), ws(3)]),
      )
      search.mockResolvedValue(reply(1))
      const tick = (n: number) => new Date(n * 20 * 60 * 1000)
      const firstKey = async (n: number) => {
        search.mockClear()
        await ApolloKeywordValidationService.run(tick(n))
        return search.mock.calls[0][0]
      }
      expect(await firstKey(3)).toBe('key-of-int-1')
      expect(await firstKey(4)).toBe('key-of-int-2')
      expect(await firstKey(5)).toBe('key-of-int-3')
    })

    it('uses a small batch per workspace key and moves on', async () => {
      keywords.listForValidation.mockResolvedValue(
        ok(Array.from({ length: 25 }, (_, i) => kw(`k${i}`))),
      )
      integrations.listValidByKind.mockResolvedValue(
        ok([ws(1), ws(2), ws(3)]),
      )
      search.mockResolvedValue(reply(1))
      const outcome = expectOk(
        await ApolloKeywordValidationService.run(new Date(0)),
      )
      expect(outcome.checked).toBe(25)
      const used = search.mock.calls.map(([key]) => key)
      expect(used.filter((k) => k === 'key-of-int-1')).toHaveLength(10)
      expect(used.filter((k) => k === 'key-of-int-2')).toHaveLength(10)
      expect(used.filter((k) => k === 'key-of-int-3')).toHaveLength(5)
    })

    it.each([
      ['401', crmApolloInvalidKey()],
      ['403', crmApolloForbidden()],
      ['429', crmApolloRateLimited(30)],
    ])('passes to the next workspace after a %s', async (_code, failure) => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1), ws(2)]))
      search.mockResolvedValueOnce(err(failure)).mockResolvedValue(reply(7))
      const outcome = expectOk(
        await ApolloKeywordValidationService.run(new Date(0)),
      )
      expect(outcome).toEqual({ checked: 2, stopped: null })
      expect(search.mock.calls[0][0]).toBe('key-of-int-1')
      expect(search.mock.calls[1][0]).toBe('key-of-int-2')
      expect(keywords.recordCount).toHaveBeenCalledTimes(2)
    })

    it('flags a rejected (401) workspace key as invalid and keeps going', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1), ws(2)]))
      search
        .mockResolvedValueOnce(err(crmApolloInvalidKey()))
        .mockResolvedValue(reply(7))
      await ApolloKeywordValidationService.run(new Date(0))
      expect(integrations.markError).toHaveBeenCalledTimes(1)
      expect(integrations.markError.mock.calls[0][0]).toBe('int-1')
    })

    it('does not flag the integration on a 429 or 403', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1), ws(2)]))
      search
        .mockResolvedValueOnce(err(crmApolloRateLimited(30)))
        .mockResolvedValueOnce(err(crmApolloForbidden()))
        .mockResolvedValue(reply(7))
      await ApolloKeywordValidationService.run(new Date(0))
      expect(integrations.markError).not.toHaveBeenCalled()
    })

    it('reports key_rejected when every workspace key fails', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1), ws(2)]))
      search.mockResolvedValue(err(crmApolloInvalidKey()))
      const outcome = expectOk(
        await ApolloKeywordValidationService.run(new Date(0)),
      )
      expect(outcome).toEqual({ checked: 0, stopped: 'key_rejected' })
    })

    it('skips a workspace whose key cannot be decrypted', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1), ws(2)]))
      decrypt.mockResolvedValueOnce(err(crmApolloInvalidKey()))
      search.mockResolvedValue(reply(1))
      await ApolloKeywordValidationService.run(new Date(0))
      expect(search.mock.calls[0][0]).toBe('key-of-int-2')
    })

    it('never writes a workspace id or key to the catalog or the logs', async () => {
      integrations.listValidByKind.mockResolvedValue(ok([ws(1)]))
      search
        .mockResolvedValueOnce(reply(3))
        .mockResolvedValueOnce(err(crmApolloInvalidKey()))
      await ApolloKeywordValidationService.run(new Date(0))
      const written = JSON.stringify([
        keywords.recordCount.mock.calls,
        keywords.update.mock.calls,
      ])
      expect(written).not.toContain('ws-1')
      expect(written).not.toContain('int-1')
      expect(written).not.toContain('key-of')
      const logged = JSON.stringify([
        vi.mocked(logger.warn).mock.calls,
        vi.mocked(logger.info).mock.calls,
        vi.mocked(logger.error).mock.calls,
      ])
      expect(logged).not.toContain('key-of')
      expect(logged).not.toContain('ws-1')
    })
  })

  describe('edge cases', () => {
    it('propagates a failure reading the due keywords', async () => {
      keywords.listForValidation.mockResolvedValue(err(crmApolloForbidden()))
      const result = await ApolloKeywordValidationService.run(NOW)
      expect(result.ok).toBe(false)
      expect(search).not.toHaveBeenCalled()
    })

    it('is a no-op with a warning when listing workspaces fails', async () => {
      catalogKey.mockReturnValue(null)
      integrations.listValidByKind.mockResolvedValue(
        err(crmApolloForbidden()),
      )
      const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
      expect(outcome).toEqual({ checked: 0, stopped: 'no_key' })
      expect(logger.warn).toHaveBeenCalled()
    })

    it('logs a failed count by code and goes on with the next keyword', async () => {
      search
        .mockResolvedValueOnce(err(crmApolloRequestFailed()))
        .mockResolvedValueOnce(reply(0))
      await ApolloKeywordValidationService.run(NOW)
      expect(search).toHaveBeenCalledTimes(2)
    })

    it('returns the failure when recording a count fails', async () => {
      search.mockResolvedValue(reply(3))
      keywords.recordCount.mockResolvedValue(err(crmApolloForbidden()))
      const result = await ApolloKeywordValidationService.run(NOW)
      expect(result.ok).toBe(false)
    })
  })
})

describe('rotate', () => {
  it('returns an empty list untouched and rotates by tick', () => {
    expect(rotate([], NOW)).toEqual([])
    const tick = 20 * 60 * 1000
    expect(rotate(['a', 'b', 'c'], new Date(tick))).toEqual(['b', 'c', 'a'])
    expect(rotate(['a', 'b', 'c'], new Date(3 * tick))).toEqual(['a', 'b', 'c'])
  })
})

describe('low-specificity terms', () => {
  it('inactivates them before counting, with no Apollo call for them', async () => {
    keywords.inactivateLowSpecificity.mockResolvedValue(ok(10))
    search.mockResolvedValue(reply(5))
    await ApolloKeywordValidationService.run(NOW)
    expect(keywords.inactivateLowSpecificity).toHaveBeenCalledTimes(1)
    // the due list comes from the repo, which already excludes them
    expect(search).toHaveBeenCalledTimes(2)
    expect(keywords.recordCount).toHaveBeenCalledTimes(2)
  })

  it('cleans up even when there is no key, and survives a failure', async () => {
    catalogKey.mockReturnValue(null)
    keywords.inactivateLowSpecificity.mockResolvedValue(
      err(crmApolloRequestFailed()),
    )
    const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
    expect(outcome.stopped).toBe('no_key')
    expect(logger.warn).toHaveBeenCalledWith(
      'apollo.keyword_validation.low_specificity_failed',
      expect.anything(),
    )
  })
})
