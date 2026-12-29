import { describe, expect, it } from 'vitest'
import {
  ConfirmAiPendingActionSchema,
  CreateAiConversationSchema,
  SendAiMessageSchema,
  UpdateAiConversationSchema,
} from '@/src/schemas/steel-ai.schema'

describe('steel-ai schemas', () => {
  it('leaves mode unset on a new conversation so the server decides', () => {
    expect(CreateAiConversationSchema.parse({})).toEqual({})
    expect(
      CreateAiConversationSchema.parse({ title: ' Plano ', mode: 'AGENT' }),
    ).toEqual({ title: 'Plano', mode: 'AGENT' })
  })

  it('accepts startNew for "Novo chat"', () => {
    expect(
      CreateAiConversationSchema.parse({ agentId: 'a1', startNew: true }),
    ).toEqual({ agentId: 'a1', startNew: true })
  })

  it('rejects an unknown mode', () => {
    expect(CreateAiConversationSchema.safeParse({ mode: 'GOD' }).success).toBe(
      false,
    )
  })

  it('requires at least one field to update a conversation', () => {
    expect(UpdateAiConversationSchema.safeParse({}).success).toBe(false)
    expect(UpdateAiConversationSchema.parse({ pinned: true })).toEqual({
      pinned: true,
    })
    expect(UpdateAiConversationSchema.safeParse({ title: '  ' }).success).toBe(
      false,
    )
  })

  it('validates message content and optional mode switch', () => {
    expect(SendAiMessageSchema.safeParse({ content: '   ' }).success).toBe(
      false,
    )
    expect(
      SendAiMessageSchema.safeParse({ content: 'x'.repeat(8001) }).success,
    ).toBe(false)
    expect(SendAiMessageSchema.parse({ content: 'Oi', mode: 'AGENT' })).toEqual(
      { content: 'Oi', mode: 'AGENT', attachmentIds: [] },
    )
  })

  it('accepts attachments, a model and the Autopilot mode', () => {
    expect(
      SendAiMessageSchema.parse({
        attachmentIds: ['a1'],
        modelKey: 'openai:gpt-6.2-sol',
        mode: 'AUTOPILOT',
      }),
    ).toEqual({
      content: '',
      attachmentIds: ['a1'],
      modelKey: 'openai:gpt-6.2-sol',
      mode: 'AUTOPILOT',
    })
    expect(
      SendAiMessageSchema.safeParse({
        content: 'x',
        attachmentIds: ['1', '2', '3', '4', '5', '6'],
      }).success,
    ).toBe(false)
    expect(UpdateAiConversationSchema.parse({ modelKey: null })).toEqual({
      modelKey: null,
    })
  })

  it('accepts an optional double confirmation flag', () => {
    expect(ConfirmAiPendingActionSchema.parse({})).toEqual({})
    expect(
      ConfirmAiPendingActionSchema.parse({ doubleConfirmed: true }),
    ).toEqual({ doubleConfirmed: true })
    expect(
      ConfirmAiPendingActionSchema.safeParse({ doubleConfirmed: 'sim' })
        .success,
    ).toBe(false)
  })

  it('accepts a choice answer without text and defaults the ids', () => {
    const parsed = SendAiMessageSchema.parse({
      choiceAnswer: { toolCallId: 'call_1', other: 'Telegram' },
    })
    expect(parsed.choiceAnswer).toEqual({
      toolCallId: 'call_1',
      optionIds: [],
      other: 'Telegram',
    })
  })

  it('rejects a choice answer without the question it answers', () => {
    expect(
      SendAiMessageSchema.safeParse({
        content: 'WhatsApp',
        choiceAnswer: { toolCallId: '', optionIds: ['wa'] },
      }).success,
    ).toBe(false)
  })

  it('accepts up to three mentioned agents, ids only', () => {
    const ok = SendAiMessageSchema.parse({
      content: '@Financeiro cobre a fatura',
      mentions: [{ agentId: ' a1 ' }],
    })
    expect(ok.mentions).toEqual([{ agentId: 'a1' }])
    const four = [1, 2, 3, 4].map((n) => ({ agentId: `a${n}` }))
    expect(
      SendAiMessageSchema.safeParse({ content: 'Oi', mentions: four }).success,
    ).toBe(false)
    expect(
      SendAiMessageSchema.safeParse({ content: 'Oi', mentions: [{}] }).success,
    ).toBe(false)
  })
})
