import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/whatsapp-ai-media.repository')
vi.mock('../authz', () => ({ assertModulePrivileged: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/whatsapp/ai-media', () => ({
  aiMediaKeyFromName: vi.fn(),
  classifyAiMedia: vi.fn(),
}))
vi.mock('@/src/lib/whatsapp/media', () => ({ persistOutboundMedia: vi.fn() }))
vi.mock('@/src/mappers/whatsapp-ai-media.mapper', () => ({
  toWhatsAppAiMediaDTO: vi.fn((row: { id: string }) => ({ dto: row.id })),
}))

import { auditMutation } from '@/lib/axiom/audit'
import {
  aiMediaKeyFromName,
  classifyAiMedia,
} from '@/src/lib/whatsapp/ai-media'
import { persistOutboundMedia } from '@/src/lib/whatsapp/media'
import { WhatsAppAiMediaRepository as Repo } from '@/src/repositories/whatsapp-ai-media.repository'
import { assertModulePrivileged } from '../authz'
import { WhatsAppAiMediaService as Service } from '../whatsapp-ai-media.service'

const dbErr = () => err(databaseError('x'))
const row = (id = 'm1') => ({ id, key: 'promo' }) as never

const input = (over: Record<string, unknown> = {}) =>
  ({
    name: 'Promo',
    whenToSend: 'quando pedir',
    contentType: 'image/png; charset=binary',
    fileName: 'a.png',
    byteSize: 100,
    readBody: vi.fn().mockResolvedValue(Buffer.from('x')),
    ...over,
  }) as never

describe('WhatsAppAiMediaService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModulePrivileged).mockResolvedValue(ok({} as never))
  })

  describe('every operation', () => {
    it.each([
      ['list', () => Service.list('u', 'w')],
      ['create', () => Service.create('u', 'w', input())],
      ['update', () => Service.update('u', 'w', 'm1', {})],
      ['remove', () => Service.remove('u', 'w', 'm1')],
    ])('%s requires COMMUNICATION admin', async (_name, call) => {
      vi.mocked(assertModulePrivileged).mockResolvedValue(err(forbidden('no')))
      expectErr(await call(), 'FORBIDDEN')
      expect(assertModulePrivileged).toHaveBeenCalledWith(
        'u',
        'w',
        'COMMUNICATION',
      )
    })
  })

  describe('list', () => {
    it('maps rows and propagates errors', async () => {
      vi.mocked(Repo.listByWorkspace).mockResolvedValueOnce(dbErr())
      expectErr(await Service.list('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(Repo.listByWorkspace).mockResolvedValueOnce(
        ok([row('a'), row('b')]),
      )
      expect(expectOk(await Service.list('u', 'w'))).toEqual([
        { dto: 'a' },
        { dto: 'b' },
      ])
    })
  })

  describe('create', () => {
    beforeEach(() => {
      vi.mocked(aiMediaKeyFromName).mockReturnValue('promo')
      vi.mocked(classifyAiMedia).mockReturnValue({
        ok: true,
        mediaType: 'IMAGE',
      } as never)
      vi.mocked(persistOutboundMedia).mockResolvedValue(
        ok({ url: 'https://cdn/x.png' }) as never,
      )
      vi.mocked(Repo.create).mockResolvedValue(ok(row()))
    })

    it('rejects names without a key', async () => {
      vi.mocked(aiMediaKeyFromName).mockReturnValue('')
      expectErr(await Service.create('u', 'w', input()), 'VALIDATION_ERROR')
    })

    it('rejects unsupported media', async () => {
      vi.mocked(classifyAiMedia).mockReturnValue({
        ok: false,
        message: 'Tipo inválido',
      } as never)
      expect(expectErr(await Service.create('u', 'w', input())).message).toBe(
        'Tipo inválido',
      )
    })

    it('propagates storage and persistence errors', async () => {
      vi.mocked(persistOutboundMedia).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.create('u', 'w', input()), 'DATABASE_ERROR')
      vi.mocked(Repo.create).mockResolvedValueOnce(dbErr())
      expectErr(await Service.create('u', 'w', input()), 'DATABASE_ERROR')
      expect(auditMutation).not.toHaveBeenCalled()
    })

    it('stores the file with a clean mime type and creates the record', async () => {
      expect(expectOk(await Service.create('u', 'w', input()))).toEqual({
        dto: 'm1',
      })
      expect(persistOutboundMedia).toHaveBeenCalledWith({
        workspaceId: 'w',
        body: Buffer.from('x'),
        contentType: 'image/png',
      })
      expect(Repo.create).toHaveBeenCalledWith({
        workspaceId: 'w',
        key: 'promo',
        name: 'Promo',
        whenToSend: 'quando pedir',
        mediaUrl: 'https://cdn/x.png',
        mediaType: 'IMAGE',
        mimeType: 'image/png',
        fileName: 'a.png',
        sizeBytes: 100,
        createdById: 'u',
      })
      expect(auditMutation).toHaveBeenCalled()
    })
  })

  describe('update', () => {
    it('propagates errors and audits the changed fields', async () => {
      vi.mocked(Repo.update).mockResolvedValueOnce(dbErr())
      expectErr(await Service.update('u', 'w', 'm1', {}), 'DATABASE_ERROR')
      vi.mocked(Repo.update).mockResolvedValueOnce(ok(row()))
      expectOk(await Service.update('u', 'w', 'm1', { active: false } as never))
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          meta: { workspaceId: 'w', fields: ['active'] },
        }),
      )
    })
  })

  describe('remove', () => {
    it('propagates lookup errors and misses', async () => {
      vi.mocked(Repo.findById).mockResolvedValueOnce(dbErr())
      expectErr(await Service.remove('u', 'w', 'm1'), 'DATABASE_ERROR')
      vi.mocked(Repo.findById).mockResolvedValueOnce(ok(null))
      expectErr(await Service.remove('u', 'w', 'm1'), 'RESOURCE_NOT_FOUND')
    })

    it('propagates delete errors and deletes', async () => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(row()))
      vi.mocked(Repo.delete).mockResolvedValueOnce(dbErr())
      expectErr(await Service.remove('u', 'w', 'm1'), 'DATABASE_ERROR')
      vi.mocked(Repo.delete).mockResolvedValueOnce(ok(undefined) as never)
      expectOk(await Service.remove('u', 'w', 'm1'))
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'delete', targetId: 'm1' }),
      )
    })
  })
})
