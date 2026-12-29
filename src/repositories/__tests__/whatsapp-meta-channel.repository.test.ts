import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppMetaChannelRepository } from '../whatsapp-meta-channel.repository'

describe('WhatsAppMetaChannelRepository connections', () => {
  it('lists coexistence connections, not plain WhatsApp ones', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const plain = await prisma.whatsAppConnection.create({
      data: {
        workspaceId: workspace.id,
        provider: 'ZAPI',
        label: 'Zap',
        phoneNumber: '5511999990000',
        zapiInstanceId: 'inst-meta-channel',
        encryptedZapiToken: 'enc:token',
        createdById: user.id,
      },
    })
    const coexisting = await prisma.whatsAppConnection.create({
      data: {
        workspaceId: workspace.id,
        provider: 'META',
        label: 'Coex',
        phoneNumber: '5511999990001',
        metaPhoneNumberId: 'pn-coex',
        coexistence: true,
        createdById: user.id,
      },
    })

    const list = expectOk(
      await WhatsAppMetaChannelRepository.listCoexistenceConnections(
        workspace.id,
      ),
    )
    const ids = list.map((c) => c.id)
    expect(ids).toContain(coexisting.id)
    expect(ids).not.toContain(plain.id)
  })
})
