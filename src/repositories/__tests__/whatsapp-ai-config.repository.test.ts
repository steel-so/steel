import { describe, expect, it } from 'vitest'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { WhatsAppAiConfigRepository } from '../whatsapp-ai-config.repository'

describe('WhatsAppAiConfigRepository', () => {
  describe('upsert()', () => {
    it('should create the config and then update it in place', async () => {
      const workspace = await seedWorkspace()

      const created = expectOk(
        await WhatsAppAiConfigRepository.upsert(workspace.id, {
          systemPrompt: 'Seja cordial',
        }),
      )
      expect(created.active).toBe(false)
      expect(created.readMedia).toBe(false)

      const updated = expectOk(
        await WhatsAppAiConfigRepository.upsert(workspace.id, {
          systemPrompt: 'Seja breve',
          active: true,
          readMedia: true,
        }),
      )
      expect(updated.id).toBe(created.id)
      expect(updated.systemPrompt).toBe('Seja breve')
      expect(updated.active).toBe(true)

      const found = expectOk(
        await WhatsAppAiConfigRepository.findByWorkspace(workspace.id),
      )
      expect(found?.id).toBe(created.id)
    })
  })
})
