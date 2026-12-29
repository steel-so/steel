import { describe, expect, it } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { StatusRepository } from '@/src/repositories/status.repository'

describe('StatusRepository', () => {
  describe('aggregateForDay()', () => {
    it('should compute uptime, worst status and avg latency', async () => {
      const baseDay = new Date('2025-05-10T12:00:00.000Z')
      await prisma.healthCheck.createMany({
        data: [
          {
            componentKey: 'database',
            status: 'OPERATIONAL',
            latencyMs: 100,
            error: null,
            checkedAt: baseDay,
          },
          {
            componentKey: 'database',
            status: 'OPERATIONAL',
            latencyMs: 200,
            error: null,
            checkedAt: baseDay,
          },
          {
            componentKey: 'database',
            status: 'DEGRADED',
            latencyMs: 600,
            error: null,
            checkedAt: baseDay,
          },
          {
            componentKey: 'database',
            status: 'MAJOR_OUTAGE',
            latencyMs: 100,
            error: 'down',
            checkedAt: baseDay,
          },
        ],
      })

      const from = new Date('2025-05-10T00:00:00.000Z')
      const to = new Date('2025-05-11T00:00:00.000Z')
      const result = await StatusRepository.aggregateForDay(
        'database',
        from,
        to,
      )

      const agg = expectOk(result)
      expect(agg).not.toBeNull()
      expect(agg?.totalChecks).toBe(4)
      expect(agg?.upChecks).toBe(2)
      expect(agg?.uptimePct).toBe(50)
      expect(agg?.worstStatus).toBe('MAJOR_OUTAGE')
      expect(agg?.avgLatencyMs).toBe(250)
    })

    it('should ignore checks outside window', async () => {
      const insideDay = new Date('2025-06-10T12:00:00.000Z')
      const outsideDay = new Date('2025-06-09T23:00:00.000Z')
      await prisma.healthCheck.createMany({
        data: [
          {
            componentKey: 'cache',
            status: 'OPERATIONAL',
            latencyMs: 50,
            error: null,
            checkedAt: insideDay,
          },
          {
            componentKey: 'cache',
            status: 'MAJOR_OUTAGE',
            latencyMs: 5000,
            error: 'x',
            checkedAt: outsideDay,
          },
        ],
      })

      const from = new Date('2025-06-10T00:00:00.000Z')
      const to = new Date('2025-06-11T00:00:00.000Z')
      const result = await StatusRepository.aggregateForDay('cache', from, to)

      const agg = expectOk(result)
      expect(agg?.totalChecks).toBe(1)
      expect(agg?.worstStatus).toBe('OPERATIONAL')
    })

    it('should return null when there are no checks in window', async () => {
      const from = new Date('2025-05-01T00:00:00.000Z')
      const to = new Date('2025-05-02T00:00:00.000Z')

      const result = await StatusRepository.aggregateForDay('app', from, to)

      expect(expectOk(result)).toBeNull()
    })
  })

  describe('upsertDaily() + findDailies() + findDailiesForKeys()', () => {
    it('should insert and then update the same day', async () => {
      const day = new Date('2025-07-01T00:00:00.000Z')
      const insert = await StatusRepository.upsertDaily('app', day, {
        worstStatus: 'OPERATIONAL',
        totalChecks: 10,
        upChecks: 10,
        uptimePct: 100,
        avgLatencyMs: 50,
      })
      expectOk(insert)

      const update = await StatusRepository.upsertDaily('app', day, {
        worstStatus: 'DEGRADED',
        totalChecks: 12,
        upChecks: 10,
        uptimePct: 83.333,
        avgLatencyMs: 80,
      })
      expectOk(update)

      const all = await prisma.componentDaily.findMany({
        where: { componentKey: 'app', day },
      })
      expect(all).toHaveLength(1)
      expect(all[0]?.worstStatus).toBe('DEGRADED')
      expect(Number(all[0]?.uptimePct)).toBeCloseTo(83.333, 3)
    })
  })

  describe('pruneOldChecks()', () => {
    it('should delete checks older than cutoff and return count', async () => {
      const old = new Date('2024-01-01T00:00:00.000Z')
      const fresh = new Date('2025-09-01T00:00:00.000Z')
      await prisma.healthCheck.createMany({
        data: [
          {
            componentKey: 'app',
            status: 'OPERATIONAL',
            latencyMs: 1,
            error: null,
            checkedAt: old,
          },
          {
            componentKey: 'app',
            status: 'OPERATIONAL',
            latencyMs: 1,
            error: null,
            checkedAt: fresh,
          },
        ],
      })

      const result = await StatusRepository.pruneOldChecks(
        new Date('2025-08-01T00:00:00.000Z'),
      )

      expect(expectOk(result)).toBe(1)
      const remaining = await prisma.healthCheck.findMany()
      expect(remaining).toHaveLength(1)
      expect(remaining[0]?.checkedAt.toISOString()).toBe(fresh.toISOString())
    })
  })

  describe('findRecentChecks()', () => {
    it('returns only the asked components since the cutoff, oldest first', async () => {
      const at = (min: number) => new Date(Date.UTC(2025, 9, 1, 12, min, 0, 0))
      await prisma.healthCheck.createMany({
        data: [
          {
            componentKey: 'database',
            status: 'DEGRADED',
            latencyMs: 1,
            checkedAt: at(3),
          },
          {
            componentKey: 'database',
            status: 'OPERATIONAL',
            latencyMs: 1,
            checkedAt: at(1),
          },
          {
            componentKey: 'cache',
            status: 'MAJOR_OUTAGE',
            latencyMs: 1,
            checkedAt: at(2),
          },
          {
            componentKey: 'email',
            status: 'OPERATIONAL',
            latencyMs: 1,
            checkedAt: at(2),
          },
          {
            componentKey: 'database',
            status: 'MAJOR_OUTAGE',
            latencyMs: 1,
            checkedAt: at(0),
          },
        ],
      })

      const rows = expectOk(
        await StatusRepository.findRecentChecks(['database', 'cache'], at(1)),
      )

      expect(rows).toEqual([
        { componentKey: 'database', status: 'OPERATIONAL', checkedAt: at(1) },
        { componentKey: 'cache', status: 'MAJOR_OUTAGE', checkedAt: at(2) },
        { componentKey: 'database', status: 'DEGRADED', checkedAt: at(3) },
      ])
    })
  })

  describe('findLatestPerComponent()', () => {
    it('should return the latest check per component', async () => {
      const t1 = new Date('2025-10-01T00:00:00.000Z')
      const t2 = new Date('2025-10-01T00:01:00.000Z')
      await prisma.healthCheck.createMany({
        data: [
          {
            componentKey: 'app',
            status: 'OPERATIONAL',
            latencyMs: 50,
            error: null,
            checkedAt: t1,
          },
          {
            componentKey: 'app',
            status: 'DEGRADED',
            latencyMs: 1500,
            error: null,
            checkedAt: t2,
          },
          {
            componentKey: 'cache',
            status: 'OPERATIONAL',
            latencyMs: 5,
            error: null,
            checkedAt: t1,
          },
        ],
      })

      const result = await StatusRepository.findLatestPerComponent()
      const rows = expectOk(result)

      const byKey = Object.fromEntries(rows.map((r) => [r.componentKey, r]))
      expect(byKey.app?.status).toBe('DEGRADED')
      expect(byKey.cache?.status).toBe('OPERATIONAL')
    })
  })
})
