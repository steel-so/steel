import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  PLATFORM_ZAPI_LINE_ID,
  PlatformZapiLineRepository,
} from '../platform-zapi-line.repository'

const credentials = {
  instanceId: 'instance-1',
  encryptedToken: 'enc:token',
  encryptedClientToken: 'enc:client',
  label: 'Linha da plataforma',
  updatedById: 'admin-1',
}

// Not in the shared TRUNCATE list (no FK to users): clean the singleton row here.
beforeEach(async () => {
  await prisma.platformZapiLine.deleteMany()
})

describe('PlatformZapiLineRepository', () => {
  describe('find()', () => {
    it('should return null when no line is configured', async () => {
      expect(expectOk(await PlatformZapiLineRepository.find())).toBeNull()
    })
  })

  describe('upsertCredentials()', () => {
    it('should create the singleton line as disconnected', async () => {
      const line = expectOk(
        await PlatformZapiLineRepository.upsertCredentials(credentials),
      )

      expect(line.id).toBe(PLATFORM_ZAPI_LINE_ID)
      expect(line.instanceId).toBe('instance-1')
      expect(line.status).toBe('DISCONNECTED')
    })

    it('should replace credentials and reset the connection state', async () => {
      await PlatformZapiLineRepository.upsertCredentials(credentials)
      await PlatformZapiLineRepository.updateStatus({
        status: 'CONNECTED',
        phone: '5511999999999',
        connectedAt: new Date(),
      })

      const line = expectOk(
        await PlatformZapiLineRepository.upsertCredentials({
          ...credentials,
          instanceId: 'instance-2',
          encryptedClientToken: null,
        }),
      )

      expect(line.instanceId).toBe('instance-2')
      expect(line.encryptedClientToken).toBeNull()
      expect(line.status).toBe('DISCONNECTED')
      expect(line.phone).toBeNull()
      expect(line.connectedAt).toBeNull()
      expect(await prisma.platformZapiLine.count()).toBe(1)
    })
  })

  describe('updateStatus()', () => {
    it('should return null when there is no line', async () => {
      const result = expectOk(
        await PlatformZapiLineRepository.updateStatus({ status: 'ERROR' }),
      )

      expect(result).toBeNull()
    })

    it('should save status, phone and connectedAt and stamp the check', async () => {
      await PlatformZapiLineRepository.upsertCredentials(credentials)
      const connectedAt = new Date('2026-10-09T12:00:00.000Z')

      const line = expectOk(
        await PlatformZapiLineRepository.updateStatus(
          { status: 'CONNECTED', phone: '5511999999999', connectedAt },
          'admin-2',
        ),
      )

      expect(line?.status).toBe('CONNECTED')
      expect(line?.phone).toBe('5511999999999')
      expect(line?.connectedAt).toEqual(connectedAt)
      expect(line?.statusCheckedAt).not.toBeNull()
      expect(line?.updatedById).toBe('admin-2')
    })

    it('should keep phone and connectedAt when omitted and clear them with null', async () => {
      await PlatformZapiLineRepository.upsertCredentials(credentials)
      await PlatformZapiLineRepository.updateStatus({
        status: 'CONNECTED',
        phone: '5511999999999',
        connectedAt: new Date(),
      })

      const kept = expectOk(
        await PlatformZapiLineRepository.updateStatus({
          status: 'ERROR',
          statusError: 'boom',
        }),
      )
      const cleared = expectOk(
        await PlatformZapiLineRepository.updateStatus({
          status: 'DISCONNECTED',
          phone: null,
          connectedAt: null,
        }),
      )

      expect(kept?.phone).toBe('5511999999999')
      expect(kept?.statusError).toBe('boom')
      expect(kept?.updatedById).toBe('admin-1')
      expect(cleared?.phone).toBeNull()
      expect(cleared?.connectedAt).toBeNull()
      expect(cleared?.statusError).toBeNull()
    })
  })

  describe('remove()', () => {
    it('should delete the line and be a no-op when absent', async () => {
      await PlatformZapiLineRepository.upsertCredentials(credentials)

      expectOk(await PlatformZapiLineRepository.remove())
      expectOk(await PlatformZapiLineRepository.remove())

      expect(expectOk(await PlatformZapiLineRepository.find())).toBeNull()
    })
  })

  describe('database errors', () => {
    it('should return DATABASE_ERROR on every operation when the database fails', async () => {
      const fail = new Error('db down')
      vi.spyOn(prisma.platformZapiLine, 'findUnique').mockRejectedValueOnce(
        fail,
      )
      vi.spyOn(prisma.platformZapiLine, 'upsert').mockRejectedValueOnce(fail)
      vi.spyOn(prisma.platformZapiLine, 'updateMany').mockRejectedValueOnce(
        fail,
      )
      vi.spyOn(prisma.platformZapiLine, 'deleteMany').mockRejectedValueOnce(
        fail,
      )

      expectErr(await PlatformZapiLineRepository.find(), 'DATABASE_ERROR')
      expectErr(
        await PlatformZapiLineRepository.upsertCredentials(credentials),
        'DATABASE_ERROR',
      )
      expectErr(
        await PlatformZapiLineRepository.updateStatus({ status: 'ERROR' }),
        'DATABASE_ERROR',
      )
      expectErr(await PlatformZapiLineRepository.remove(), 'DATABASE_ERROR')
    })
  })
})
