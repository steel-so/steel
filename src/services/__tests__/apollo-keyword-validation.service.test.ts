import type { ApolloKeyword } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeApolloIntegration } from '@/src/__tests__/factories/crm-apollo.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { crmApolloRateLimited } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/services/sd-integration-credentials')
vi.mock('@/src/lib/integrations/apollo-client', () => ({
  ApolloClient: { searchPeople: vi.fn() },
}))
vi.mock('@/src/repositories/apollo-keyword.repository')
vi.mock('@/src/repositories/workspace-integration.repository')

import { ApolloClient } from '@/src/lib/integrations/apollo-client'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { WorkspaceIntegrationRepository } from '@/src/repositories/workspace-integration.repository'
import { decryptSdIntegrationToken } from '@/src/services/sd-integration-credentials'
import { ApolloKeywordValidationService } from '../apollo-keyword-validation.service'

const keywords = vi.mocked(ApolloKeywordRepository)
const integrations = vi.mocked(WorkspaceIntegrationRepository)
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
  integrations.findAnyByKind.mockResolvedValue(ok(createFakeApolloIntegration()))
  vi.mocked(decryptSdIntegrationToken).mockResolvedValue(ok('key'))
})

describe('ApolloKeywordValidationService.run', () => {
  it('counts each due keyword with a 1-person search and records it', async () => {
    search.mockResolvedValueOnce(reply(900)).mockResolvedValueOnce(reply(0))
    const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
    expect(outcome).toEqual({ checked: 2, stopped: null })
    const [key, filters, page, perPage] = search.mock.calls[0]
    expect(key).toBe('key')
    expect(filters).toMatchObject({
      keywords: 'term a',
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

  it('stops with no_key when no workspace has Apollo connected', async () => {
    integrations.findAnyByKind.mockResolvedValue(ok(null))
    const outcome = expectOk(await ApolloKeywordValidationService.run(NOW))
    expect(outcome).toEqual({ checked: 0, stopped: 'no_key' })
    expect(search).not.toHaveBeenCalled()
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

  it('asks only for keywords not counted in the last 7 days', async () => {
    search.mockResolvedValue(reply(1))
    await ApolloKeywordValidationService.run(NOW)
    const [limit, staleBefore] = keywords.listForValidation.mock.calls[0]
    expect(limit).toBe(40)
    expect(staleBefore).toEqual(new Date('2026-12-09T12:00:00Z'))
  })
})
