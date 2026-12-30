import { describe, expect, it, vi } from 'vitest'
import {
  runToolLoop,
  type ToolLoopOptions,
  toolLoop,
} from '@/src/lib/ai/tool-loop'
import type {
  AiChatRequest,
  AiChatResponse,
  AiMessage,
  AiToolCall,
} from '@/src/lib/ai/types'

const call = (name: string): AiToolCall => ({
  id: `id_${name}`,
  name,
  arguments: {},
})

function answer(text: string, toolCalls: AiToolCall[] = []): AiChatResponse {
  return {
    text,
    toolCalls,
    message: { role: 'assistant', content: text, toolCalls },
    usage: { inputTokens: 10, outputTokens: 1 },
    stopReason: toolCalls.length > 0 ? 'tool_use' : 'end',
  }
}

function setup(
  answers: AiChatResponse[],
  options: Partial<ToolLoopOptions> = {},
) {
  const requests: AiChatRequest[] = []
  const messages: AiMessage[] = [{ role: 'user', content: 'oi' }]
  const usage = { inputTokens: 0, outputTokens: 0 }
  const log: string[] = []
  const chat = vi.fn(async (request: AiChatRequest) => {
    requests.push({ ...request, messages: [...request.messages] })
    log.push('model')
    return answers[requests.length - 1]
  })
  const input: ToolLoopOptions = {
    call: {
      provider: { id: 'openai', chat, chatStream: vi.fn() },
      model: { model: 'gpt' },
    },
    messages,
    usage,
    maxRounds: 4,
    prepare: () => ({
      system: 's',
      tools: [{ name: 'a', description: '', parameters: {} }],
    }),
    execute: async (toolCall) => {
      log.push(`start ${toolCall.name}`)
      await Promise.resolve()
      log.push(`end ${toolCall.name}`)
      return `result ${toolCall.name}`
    },
    ...options,
  }
  return { input, requests, messages, usage, log, chat }
}

describe('runToolLoop()', () => {
  it('should run the tools one at a time and send their results back', async () => {
    const { input, requests, messages, usage, log } = setup([
      answer('', [call('a'), call('b')]),
      answer('pronto'),
    ])

    expect(await runToolLoop(input)).toEqual({
      end: 'answered',
      text: 'pronto',
    })
    expect(log).toEqual([
      'model',
      'start a',
      'end a',
      'start b',
      'end b',
      'model',
    ])
    expect(requests[1].messages.slice(2)).toEqual([
      { role: 'tool', toolCallId: 'id_a', name: 'a', content: 'result a' },
      { role: 'tool', toolCallId: 'id_b', name: 'b', content: 'result b' },
    ])
    expect(messages.at(-1)?.content).toBe('pronto')
    expect(usage).toEqual({ inputTokens: 20, outputTokens: 2 })
  })

  it('should let the last round only answer, and refuse a call made anyway', async () => {
    const forced: boolean[] = []
    const { input, requests } = setup(
      [answer('', [call('a')]), answer('quase', [call('a')])],
      {
        maxRounds: 2,
        execute: async (_, { forceText }) => {
          forced.push(forceText)
          return ''
        },
      },
    )

    expect(await runToolLoop(input)).toEqual({ end: 'rounds', text: 'quase' })
    expect(requests.map((r) => r.toolChoice)).toEqual(['auto', 'none'])
    expect(forced).toEqual([false, true])
  })

  it('should keep counting from the round a resumed run stopped at', async () => {
    const { input, requests } = setup([answer('fim')], {
      firstRound: 3,
    })
    await runToolLoop(input)
    expect(requests.map((r) => r.toolChoice)).toEqual(['none'])
  })

  it('should not call the model once prepare says no', async () => {
    const { input, chat } = setup([answer('', [call('a')])], {
      prepare: (round) => (round === 0 ? { system: 's' } : null),
    })
    expect((await runToolLoop(input)).end).toBe('stopped')
    expect(chat).toHaveBeenCalledOnce()
  })

  it('should answer every call of a round before stopping for a person', async () => {
    const { input, messages, chat } = setup(
      [answer('', [call('a'), call('b')])],
      { shouldStop: () => true },
    )
    expect((await runToolLoop(input)).end).toBe('stopped')
    expect(chat).toHaveBeenCalledOnce()
    expect(messages.filter((m) => m.role === 'tool')).toHaveLength(2)
  })

  it('should run no tool when the answer could not be saved', async () => {
    const execute = vi.fn()
    const { input, messages } = setup([answer('', [call('a')])], {
      execute,
      onAnswer: async () => {
        expect(messages.at(-1)?.role).toBe('assistant')
        throw new Error('not saved')
      },
    })
    await expect(runToolLoop(input)).rejects.toThrow('not saved')
    expect(execute).not.toHaveBeenCalled()
  })

  it('should leave the cost of the calls already made when one fails', async () => {
    const { input, usage, chat } = setup([answer('', [call('a')])])
    chat.mockImplementationOnce(async () => answer('', [call('a')]))
    chat.mockRejectedValueOnce(new Error('down'))
    await expect(runToolLoop(input)).rejects.toThrow('down')
    expect(usage.inputTokens).toBe(10)
  })
})

describe('toolLoop()', () => {
  it('should pass on what the model and the tools stream', async () => {
    const { input } = setup([])
    const answers = [answer('', [call('a')]), answer('oi')]
    const loop = toolLoop<string>({
      ...input,
      ask: async function* () {
        yield 'delta'
        return answers.shift() as AiChatResponse
      },
      execute: async function* (toolCall) {
        yield `tool ${toolCall.name}`
        return 'ok'
      },
    })
    const seen: string[] = []
    let next = await loop.next()
    while (!next.done) {
      seen.push(next.value)
      next = await loop.next()
    }
    expect(seen).toEqual(['delta', 'tool a', 'delta'])
    expect(next.value).toEqual({ end: 'answered', text: 'oi' })
  })
})
