import { describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WhatsAppQuickReplyRepository } from '../whatsapp-quick-reply.repository'

describe('WhatsAppQuickReplyRepository', () => {
  describe('create()', () => {
    it('should return WHATSAPP_QUICK_REPLY_CONFLICT for a duplicate shortcut in the same workspace', async () => {
      const workspace = await seedWorkspace()
      await WhatsAppQuickReplyRepository.create({
        workspaceId: workspace.id,
        shortcut: 'saudacao',
        title: 'Saudação',
        body: 'Olá!',
      })

      const result = await WhatsAppQuickReplyRepository.create({
        workspaceId: workspace.id,
        shortcut: 'saudacao',
        title: 'Outra',
        body: 'Oi!',
      })

      expectErr(result, 'WHATSAPP_QUICK_REPLY_CONFLICT')
    })
  })

  describe('findById()', () => {
    it('should find a quick reply only within its workspace', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      const created = expectOk(
        await WhatsAppQuickReplyRepository.create({
          workspaceId: workspace.id,
          shortcut: '/oi',
          title: 'Saudação',
          body: 'Olá!',
        }),
      )

      expect(
        expectOk(
          await WhatsAppQuickReplyRepository.findById(created.id, workspace.id),
        )?.shortcut,
      ).toBe('/oi')
      expect(
        expectOk(
          await WhatsAppQuickReplyRepository.findById(created.id, other.id),
        ),
      ).toBeNull()
    })
  })

  describe('update()', () => {
    it('should return WHATSAPP_QUICK_REPLY_CONFLICT when renaming onto a taken shortcut', async () => {
      const workspace = await seedWorkspace()
      expectOk(
        await WhatsAppQuickReplyRepository.create({
          workspaceId: workspace.id,
          shortcut: '/a',
          title: 'A',
          body: 'a',
        }),
      )
      const b = expectOk(
        await WhatsAppQuickReplyRepository.create({
          workspaceId: workspace.id,
          shortcut: '/b',
          title: 'B',
          body: 'b',
        }),
      )

      expectErr(
        await WhatsAppQuickReplyRepository.update(b.id, { shortcut: '/a' }),
        'WHATSAPP_QUICK_REPLY_CONFLICT',
      )
    })
  })
})
