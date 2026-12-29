import { describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WhatsAppUsageRepository } from '../whatsapp-usage.repository'

describe('WhatsAppUsageRepository', () => {
  describe('increment()', () => {
    it('should create the month row and count each metric separately', async () => {
      const workspace = await seedWorkspace()

      const first = expectOk(
        await WhatsAppUsageRepository.increment(
          workspace.id,
          '2026-10',
          'messages',
        ),
      )
      expect(first.outboundMessages).toBe(1)
      expect(first.conversations).toBe(0)

      expectOk(
        await WhatsAppUsageRepository.increment(
          workspace.id,
          '2026-10',
          'messages',
        ),
      )
      const third = expectOk(
        await WhatsAppUsageRepository.increment(
          workspace.id,
          '2026-10',
          'conversations',
        ),
      )
      expect(third.id).toBe(first.id)
      expect(third.outboundMessages).toBe(2)
      expect(third.conversations).toBe(1)
    })

    it('should keep each month apart', async () => {
      const workspace = await seedWorkspace()
      expectOk(
        await WhatsAppUsageRepository.increment(
          workspace.id,
          '2026-10',
          'messages',
        ),
      )
      const next = expectOk(
        await WhatsAppUsageRepository.increment(
          workspace.id,
          '2026-11',
          'messages',
        ),
      )
      expect(next.outboundMessages).toBe(1)
    })

    it('should count concurrent increments without losing any', async () => {
      const workspace = await seedWorkspace()
      await Promise.all(
        Array.from({ length: 10 }, () =>
          WhatsAppUsageRepository.increment(
            workspace.id,
            '2026-10',
            'messages',
          ),
        ),
      )
      const row = expectOk(
        await WhatsAppUsageRepository.find(workspace.id, '2026-10'),
      )
      expect(row?.outboundMessages).toBe(10)
    })
  })
})
