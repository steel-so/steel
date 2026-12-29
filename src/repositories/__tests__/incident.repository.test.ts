import { describe, expect, it } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { IncidentRepository } from '@/src/repositories/incident.repository'

describe('IncidentRepository', () => {
  describe('create() + findOpenByComponent()', () => {
    it('should persist a new incident with INVESTIGATING update', async () => {
      const startedAt = new Date('2025-04-01T10:00:00.000Z')

      const result = await IncidentRepository.create({
        componentKey: 'database',
        severity: 'PARTIAL_OUTAGE',
        title: 'DB indisponível',
        startedAt,
        initialMessage: 'Investigando',
      })

      const incident = expectOk(result)
      expect(incident.componentKey).toBe('database')
      expect(incident.severity).toBe('PARTIAL_OUTAGE')

      const updates = await prisma.incidentUpdate.findMany({
        where: { incidentId: incident.id },
      })
      expect(updates).toHaveLength(1)
      expect(updates[0]?.event).toBe('INVESTIGATING')
      expect(updates[0]?.message).toBe('Investigando')
    })

    it('should return open incident when one exists', async () => {
      const created = await IncidentRepository.create({
        componentKey: 'cache',
        severity: 'DEGRADED',
        title: 'Cache lento',
        startedAt: new Date(),
        initialMessage: '...',
      })
      const incident = expectOk(created)

      const result = await IncidentRepository.findOpenByComponent('cache')

      const found = expectOk(result)
      expect(found?.id).toBe(incident.id)
    })
  })

  describe('close()', () => {
    it('should set resolvedAt and append RESOLVED update', async () => {
      const created = await IncidentRepository.create({
        componentKey: 'app',
        severity: 'DEGRADED',
        title: 'fim',
        startedAt: new Date('2025-04-02T08:00:00.000Z'),
        initialMessage: '...',
      })
      const incident = expectOk(created)
      const resolvedAt = new Date('2025-04-02T09:00:00.000Z')

      const result = await IncidentRepository.close(
        incident.id,
        resolvedAt,
        'tudo certo',
      )

      expectOk(result)
      const refreshed = await prisma.incident.findUnique({
        where: { id: incident.id },
        include: { updates: { orderBy: { postedAt: 'asc' } } },
      })
      expect(refreshed?.resolvedAt?.toISOString()).toBe(
        resolvedAt.toISOString(),
      )
      expect(refreshed?.updates.at(-1)?.event).toBe('RESOLVED')
      expect(refreshed?.updates.at(-1)?.message).toBe('tudo certo')
    })
  })

  describe('findInWindow()', () => {
    it('should return incidents started after window or still open', async () => {
      // older, resolved BEFORE window: excluded
      const old = await IncidentRepository.create({
        componentKey: 'app',
        severity: 'DEGRADED',
        title: 'antigo',
        startedAt: new Date('2024-01-01T00:00:00.000Z'),
        initialMessage: '...',
      })
      const oldId = expectOk(old).id
      await IncidentRepository.close(
        oldId,
        new Date('2024-01-01T01:00:00.000Z'),
        'fim',
      )

      // recent: included
      const recent = await IncidentRepository.create({
        componentKey: 'cache',
        severity: 'DEGRADED',
        title: 'recente',
        startedAt: new Date('2025-04-10T00:00:00.000Z'),
        initialMessage: '...',
      })
      const recentId = expectOk(recent).id

      // open: included regardless of date
      const openIncident = await IncidentRepository.create({
        componentKey: 'database',
        severity: 'MAJOR_OUTAGE',
        title: 'aberto',
        startedAt: new Date('2024-06-01T00:00:00.000Z'),
        initialMessage: '...',
      })
      const openId = expectOk(openIncident).id

      const result = await IncidentRepository.findInWindow(
        new Date('2025-04-01T00:00:00.000Z'),
      )
      const list = expectOk(result)
      const ids = list.map((i) => i.id)

      expect(ids).toContain(recentId)
      expect(ids).toContain(openId)
      expect(ids).not.toContain(oldId)
    })
  })
})
