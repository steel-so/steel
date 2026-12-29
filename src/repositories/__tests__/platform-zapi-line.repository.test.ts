import { beforeEach, describe, expect, it } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { PlatformZapiLineRepository } from '../platform-zapi-line.repository'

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
  describe('upsertCredentials()', () => {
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
})
