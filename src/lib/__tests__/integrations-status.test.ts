import { beforeEach, describe, expect, it, vi } from 'vitest'

const { upsert, warn } = vi.hoisted(() => ({
  upsert: vi.fn(),
  warn: vi.fn(),
}))

vi.mock('@/src/lib/prisma', () => ({
  prisma: { integrationSyncState: { upsert } },
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn, info: vi.fn(), error: vi.fn() },
}))

import { recordIntegrationSync } from '@/src/lib/integrations/status'

const NOW = new Date('2026-12-18T12:00:00.000Z')

describe('recordIntegrationSync', () => {
  beforeEach(() => {
    upsert.mockReset()
    warn.mockReset()
    upsert.mockResolvedValue({})
  })

  it('stamps lastSyncAt and clears the error on success', async () => {
    await recordIntegrationSync('SOCIAL', 'c1', { ok: true }, NOW)
    expect(upsert).toHaveBeenCalledWith({
      where: { kind_targetId: { kind: 'SOCIAL', targetId: 'c1' } },
      create: {
        kind: 'SOCIAL',
        targetId: 'c1',
        lastAttemptAt: NOW,
        lastError: null,
        lastSyncAt: NOW,
      },
      update: { lastAttemptAt: NOW, lastError: null, lastSyncAt: NOW },
    })
  })

  it('keeps the previous success on failure and stores the reason', async () => {
    await recordIntegrationSync(
      'WHATSAPP',
      'w1',
      { ok: false, error: 'Token inválido' },
      NOW,
    )
    const args = upsert.mock.calls[0][0]
    expect(args.update).toEqual({
      lastAttemptAt: NOW,
      lastError: 'Token inválido',
    })
    expect(args.update).not.toHaveProperty('lastSyncAt')
  })

  it('truncates long errors and names a missing one', async () => {
    await recordIntegrationSync(
      'SOCIAL',
      'c1',
      { ok: false, error: 'x'.repeat(900) },
      NOW,
    )
    expect(upsert.mock.calls[0][0].update.lastError).toHaveLength(500)
    await recordIntegrationSync('SOCIAL', 'c1', { ok: false }, NOW)
    expect(upsert.mock.calls[1][0].update.lastError).toBe('Falha sem detalhes')
  })

  it('never throws when the database fails', async () => {
    upsert.mockRejectedValue(new Error('db down'))
    await expect(
      recordIntegrationSync('SOCIAL', 'c1', { ok: true }, NOW),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(
      'integrations.record_sync_failed',
      expect.objectContaining({ kind: 'SOCIAL', targetId: 'c1' }),
    )
  })
})
