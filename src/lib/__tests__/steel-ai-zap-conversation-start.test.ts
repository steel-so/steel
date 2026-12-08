import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/api-v1.service')

import { ApiV1Service } from '@/src/services/api-v1.service'
import { zapConversationStartTool as tool } from '../ai/tools/whatsapp/messages'
import { ctx, previewOf } from './zap-ai-fixtures'

const api = vi.mocked(ApiV1Service)

beforeEach(() => {
  vi.resetAllMocks()
})

describe('zap_conversation_start', () => {
  it('should be a non destructive CREATE gated by conversations:CREATE', () => {
    expect(tool.kind).toBe('CREATE')
    expect(tool.permission).toEqual({
      resource: 'conversations',
      action: 'CREATE',
    })
  })

  describe('parse()', () => {
    it('should accept exactly one of to or contactId', () => {
      expect(expectOk(tool.parse({ to: ' +5511999990000 ' })).to).toBe(
        '+5511999990000',
      )
      expect(expectOk(tool.parse({ contactId: 'ct1' })).contactId).toBe('ct1')
    })

    it('should reject both, neither or a malformed number', () => {
      expectErr(tool.parse({}))
      expectErr(tool.parse({ to: '+5511999990000', contactId: 'ct1' }))
      expectErr(tool.parse({ to: 'abc' }))
    })
  })

  describe('preview()', () => {
    it('should show the number when `to` is given', async () => {
      const preview = expectOk(
        await previewOf(tool)(ctx, { to: '+5511999990000' }),
      )

      expect(preview.fields).toEqual([
        { label: 'Número', after: '+5511999990000' },
      ])
    })

    it('should show the contact when only `contactId` is given', async () => {
      const preview = expectOk(await previewOf(tool)(ctx, { contactId: 'ct1' }))

      expect(preview.fields).toEqual([{ label: 'Contato', after: 'ct1' }])
    })
  })

  describe('execute()', () => {
    it('should return the opened conversation id', async () => {
      api.startWhatsAppConversation.mockResolvedValue(ok('conv1'))

      const result = expectOk(await tool.execute(ctx, { to: '+5511999990000' }))

      expect(result.data).toEqual({ conversationId: 'conv1' })
      expect(api.startWhatsAppConversation).toHaveBeenCalledWith('u1', 'ws1', {
        to: '+5511999990000',
      })
    })

    it('should propagate a service failure', async () => {
      api.startWhatsAppConversation.mockResolvedValue(err(databaseError('x')))

      expectErr(await tool.execute(ctx, { contactId: 'ct1' }), 'DATABASE_ERROR')
    })
  })
})
