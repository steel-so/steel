import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-google-presence.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-google-sync.service', () => ({ syncMetrics: vi.fn() }))
vi.mock('../crm-google-token', () => ({ googleLocationAccessFor: vi.fn() }))
vi.mock('@/src/lib/google-business/client', () => ({
  fetchSearchKeywords: vi.fn(),
}))
vi.mock('@/src/lib/google-business/metrics', () => ({
  METRICS_SYNC_DAYS: 180,
  buildPerformance: vi.fn(),
  daysBefore: vi.fn(() => new Date('2026-01-01T00:00:00Z')),
  mapKeywords: vi.fn(),
  syncWindow: vi.fn(),
}))

import { fetchSearchKeywords } from '@/src/lib/google-business/client'
import {
  buildPerformance,
  mapKeywords,
  syncWindow,
} from '@/src/lib/google-business/metrics'
import {
  CrmGoogleConnectionRepository,
  CrmGoogleMetricRepository,
} from '@/src/repositories/crm-google-presence.repository'
import { assertModuleMember } from '../authz'
import { CrmGooglePerformanceService as Service } from '../crm-google-performance.service'
import { syncMetrics } from '../crm-google-sync.service'
import { googleLocationAccessFor } from '../crm-google-token'

const NOW = new Date('2026-06-01T12:00:00Z')
const fresh = new Date('2026-06-01T11:00:00Z')
const stale = new Date('2026-05-30T11:00:00Z')

const conn = (lastMetricsSyncAt: Date | null) =>
  ({ id: 'gc1', lastMetricsSyncAt }) as never
const access = (connection: unknown) =>
  ok({ connection, accessToken: 'tok', locationName: 'locations/1' }) as never

describe('CrmGooglePerformanceService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(googleLocationAccessFor).mockResolvedValue(access(conn(fresh)))
    vi.mocked(CrmGoogleMetricRepository.listSince).mockResolvedValue(
      ok([
        {
          date: new Date('2026-05-30T00:00:00Z'),
          impressionsMapsDesktop: 1,
          impressionsMapsMobile: 2,
          impressionsSearchDesktop: 3,
          impressionsSearchMobile: 4,
          callClicks: 5,
          directionRequests: 6,
          websiteClicks: 7,
        },
      ]) as never,
    )
    vi.mocked(buildPerformance).mockReturnValue({ built: true } as never)
  })

  afterEach(() => vi.useRealTimers())

  describe('get', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.get('u', 'w', '30d' as never), 'FORBIDDEN')
    })

    it('propagates a missing connection', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(
        err(databaseError('x')) as never,
      )
      expectErr(await Service.get('u', 'w', '30d' as never))
    })

    it('builds from the cache when it is fresh', async () => {
      expect(expectOk(await Service.get('u', 'w', '30d' as never))).toEqual({
        built: true,
      })
      expect(syncMetrics).not.toHaveBeenCalled()
      expect(buildPerformance).toHaveBeenCalledWith({
        range: '30d',
        syncedAt: fresh,
        rows: [
          {
            date: '2026-05-30',
            impressionsMapsDesktop: 1,
            impressionsMapsMobile: 2,
            impressionsSearchDesktop: 3,
            impressionsSearchMobile: 4,
            callClicks: 5,
            directionRequests: 6,
            websiteClicks: 7,
          },
        ],
      })
    })

    it('surfaces the sync error when there is no cache at all', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(access(conn(null)))
      vi.mocked(syncMetrics).mockResolvedValue(err(databaseError('sync')))
      expectErr(await Service.get('u', 'w', '30d' as never), 'DATABASE_ERROR')
      expect(
        CrmGoogleConnectionRepository.findByWorkspace,
      ).not.toHaveBeenCalled()
    })

    it('refreshes a stale cache and reloads the connection', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(access(conn(stale)))
      vi.mocked(syncMetrics).mockResolvedValue(err(databaseError('sync')))
      vi.mocked(
        CrmGoogleConnectionRepository.findByWorkspace,
      ).mockResolvedValue(ok(conn(fresh)))
      expectOk(await Service.get('u', 'w', '30d' as never))
      expect(CrmGoogleMetricRepository.listSince).toHaveBeenCalledWith(
        'gc1',
        new Date('2026-01-01T00:00:00Z'),
      )
      expect(buildPerformance).toHaveBeenCalledWith(
        expect.objectContaining({ syncedAt: fresh }),
      )
    })

    it('syncs successfully on a first visit', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(access(conn(null)))
      vi.mocked(syncMetrics).mockResolvedValue(ok(undefined) as never)
      vi.mocked(
        CrmGoogleConnectionRepository.findByWorkspace,
      ).mockResolvedValue(ok(conn(fresh)))
      expectOk(await Service.get('u', 'w', '30d' as never))
    })

    it('propagates a reload failure and a vanished connection', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(access(conn(stale)))
      vi.mocked(syncMetrics).mockResolvedValue(ok(undefined) as never)
      vi.mocked(
        CrmGoogleConnectionRepository.findByWorkspace,
      ).mockResolvedValueOnce(err(databaseError('x')))
      expectErr(await Service.get('u', 'w', '30d' as never), 'DATABASE_ERROR')
      vi.mocked(
        CrmGoogleConnectionRepository.findByWorkspace,
      ).mockResolvedValueOnce(ok(null))
      expectErr(await Service.get('u', 'w', '30d' as never))
    })

    it('propagates a metrics read failure', async () => {
      vi.mocked(CrmGoogleMetricRepository.listSince).mockResolvedValue(
        err(databaseError('x')),
      )
      expectErr(await Service.get('u', 'w', '30d' as never), 'DATABASE_ERROR')
    })
  })

  describe('keywords', () => {
    beforeEach(() => {
      vi.mocked(syncWindow).mockReturnValue({
        start: new Date('2026-01-01T00:00:00Z'),
        end: new Date('2026-05-30T00:00:00Z'),
      } as never)
    })

    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.keywords('u', 'w'), 'FORBIDDEN')
    })

    it('propagates a missing location', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(
        err(databaseError('x')) as never,
      )
      expectErr(await Service.keywords('u', 'w'))
    })

    it('propagates a Google failure', async () => {
      vi.mocked(fetchSearchKeywords).mockResolvedValue(
        err(databaseError('g')) as never,
      )
      expectErr(await Service.keywords('u', 'w'), 'DATABASE_ERROR')
    })

    it('fetches the last 3 closed months', async () => {
      vi.mocked(fetchSearchKeywords).mockResolvedValue(ok([{ k: 1 }]) as never)
      vi.mocked(mapKeywords).mockReturnValue([{ keyword: 'x' }] as never)
      expect(expectOk(await Service.keywords('u', 'w'))).toEqual([
        { keyword: 'x' },
      ])
      expect(fetchSearchKeywords).toHaveBeenCalledWith(
        'tok',
        'locations/1',
        new Date('2026-03-01T00:00:00Z'),
        new Date('2026-05-01T00:00:00Z'),
      )
    })
  })
})
