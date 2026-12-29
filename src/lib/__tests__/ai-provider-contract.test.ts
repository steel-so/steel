import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import { describe, expect, it } from 'vitest'
import { createAnthropicProvider } from '../ai/anthropic-provider'
import { isFailoverError } from '../ai/guardrails/failover'
import { createOpenAiProvider } from '../ai/openai-provider'
import {
  createSdkAnthropicProvider,
  createSdkOpenAiProvider,
} from '../ai/sdk-provider'
import type {
  AiChatRequest,
  AiChatResponse,
  AiMessage,
  AiProvider,
} from '../ai/types'
import {
  fakeFetch,
  jsonReply,
  networkError,
  PROVIDER_WIRES,
  streamReply,
  type WireAnswer,
} from './support/ai-provider-wire'

type Fetch = typeof globalThis.fetch

interface Adapter {
  name: string
  id: 'openai' | 'anthropic'
  model: string
  create(fetch: Fetch): AiProvider
}

const ADAPTERS: Adapter[] = [
  {
    name: 'openai',
    id: 'openai',
    model: 'gpt-6-luna',
    create: (fetch) =>
      createOpenAiProvider(new OpenAI({ apiKey: 'k', fetch, maxRetries: 0 })),
  },
  {
    name: 'anthropic',
    id: 'anthropic',
    model: 'claude-sonnet-5',
    create: (fetch) =>
      createAnthropicProvider(
        new Anthropic({ apiKey: 'k', fetch, maxRetries: 0 }),
      ),
  },
  {
    name: 'openai (ai sdk)',
    id: 'openai',
    model: 'gpt-6-luna',
    create: (fetch) => createSdkOpenAiProvider({ apiKey: 'k', fetch }),
  },
  {
    name: 'anthropic (ai sdk)',
    id: 'anthropic',
    model: 'claude-sonnet-5',
    create: (fetch) => createSdkAnthropicProvider({ apiKey: 'k', fetch }),
  },
]

const CASES = ADAPTERS.flatMap((adapter) =>
  (['chat', 'stream'] as const).map((mode) => ({ ...adapter, mode })),
)

const PARAMETERS = {
  type: 'object',
  properties: { q: { type: 'string' } },
  required: ['q'],
}
const TOOL = {
  name: 'lead_search',
  description: 'Busca leads',
  parameters: PARAMETERS,
}
const QUESTION: AiMessage[] = [{ role: 'user', content: 'Oi' }]

describe.each(CASES)('AiProvider contract — $name $mode', (adapter) => {
  const wire = PROVIDER_WIRES[adapter.id]
  const isOpenAi = adapter.id === 'openai'

  const reply = (answer: WireAnswer) =>
    adapter.mode === 'chat'
      ? jsonReply(wire.json(answer))
      : streamReply(wire.events(answer))

  async function call(
    provider: AiProvider,
    request: Partial<AiChatRequest> = {},
  ): Promise<{ response: AiChatResponse; deltas: string[] }> {
    const full = {
      model: adapter.model,
      messages: QUESTION,
      maxRetries: 0,
      ...request,
    }
    if (adapter.mode === 'chat') {
      return { response: await provider.chat(full), deltas: [] }
    }
    const deltas: string[] = []
    const responses: AiChatResponse[] = []
    for await (const chunk of provider.chatStream(full)) {
      if (chunk.type === 'text') deltas.push(chunk.delta)
      else responses.push(chunk.response)
    }
    expect(responses).toHaveLength(1)
    return { response: responses[0], deltas }
  }

  /** One call answered by `answer`: the result and the body that was sent. */
  async function exchange(
    answer: WireAnswer,
    request: Partial<AiChatRequest> = {},
  ) {
    const { fetch, requests } = fakeFetch([reply(answer)])
    const result = await call(adapter.create(fetch), request)
    return { ...result, body: requests[0].body }
  }

  it('should answer with text, usage and a message for the history', async () => {
    const { response, deltas } = await exchange({
      text: 'Olá, tudo bem?',
      usage: { input: 100, output: 7, read: 20, write: 70 },
    })
    expect(response).toMatchObject({
      text: 'Olá, tudo bem?',
      toolCalls: [],
      stopReason: 'end',
      message: { role: 'assistant', content: 'Olá, tudo bem?' },
      usage: {
        inputTokens: 100,
        outputTokens: 7,
        cachedInputTokens: 20,
        cacheWriteInputTokens: 70,
      },
    })
    if (adapter.mode === 'stream') {
      expect(deltas.length).toBeGreaterThan(1)
      expect(deltas.join('')).toBe('Olá, tudo bem?')
    }
  })

  it('should send the system prompt and the messages', async () => {
    const { body } = await exchange({ text: 'ok' }, { system: 'Seja breve.' })
    expect(body.model).toBe(adapter.model)
    const sent = JSON.stringify(body)
    expect(sent).toContain('Seja breve.')
    expect(sent).toContain('Oi')
  })

  it('should cap the output as asked, and Claude at 16,000 by default', async () => {
    const cap = (body: Record<string, unknown>) =>
      isOpenAi ? body.max_output_tokens : body.max_tokens
    const free = await exchange({ text: 'ok' })
    expect(cap(free.body)).toBe(isOpenAi ? undefined : 16_000)
    const capped = await exchange({ text: 'ok' }, { maxTokens: 6_000 })
    expect(cap(capped.body)).toBe(6_000)
  })

  it('should not reason on a short call', async () => {
    const { body } = await exchange({ text: 'ok' }, { maxTokens: 60 })
    if (isOpenAi) expect(body.reasoning.effort).toBe('none')
    else expect(body.thinking).toEqual({ type: 'disabled' })
  })

  it('should send the reasoning effort and never ask for its summary', async () => {
    const { body } = await exchange({ text: 'ok' }, { reasoningEffort: 'high' })
    if (isOpenAi) expect(body.reasoning).toEqual({ effort: 'high' })
    else expect(body.output_config).toEqual({ effort: 'high' })
  })

  it('should declare the tools without strict mode and honor tool choice none', async () => {
    const { body } = await exchange(
      { text: 'ok' },
      { tools: [TOOL], toolChoice: 'none' },
    )
    expect(body.tools).toHaveLength(1)
    const [tool] = body.tools
    expect(tool).toMatchObject({
      name: 'lead_search',
      description: 'Busca leads',
    })
    expect(tool.strict ?? false).toBe(false)
    expect(isOpenAi ? tool.parameters : tool.input_schema).toMatchObject(
      PARAMETERS,
    )
    expect(body.tool_choice).toEqual(isOpenAi ? 'none' : { type: 'none' })
  })

  it('should pay for the cache only when more calls will read it', async () => {
    const request = { system: 'Seja breve.', tools: [TOOL] }
    const once = await exchange({ text: 'ok' }, request)
    const loop = await exchange({ text: 'ok' }, { ...request, cache: true })
    if (isOpenAi) {
      expect(once.body.prompt_cache_options).toEqual({ mode: 'explicit' })
      expect(loop.body.prompt_cache_options).toBeUndefined()
      return
    }
    expect(JSON.stringify(once.body)).not.toContain('cache_control')
    if (!adapter.name.includes('ai sdk')) return
    const mark = { type: 'ephemeral' }
    expect(loop.body.system.at(-1)).toMatchObject({ cache_control: mark })
    expect(loop.body.cache_control).toEqual(mark)
  })

  it('should return the tool calls with parsed arguments', async () => {
    const { response } = await exchange(
      {
        text: 'Vou buscar.',
        toolCalls: [
          { id: 'c1', name: 'lead_search', arguments: '{"q":"Ana"}' },
          { id: 'c2', name: 'lead_search', arguments: '{"q":"Bia"}' },
        ],
      },
      { tools: [TOOL] },
    )
    const toolCalls = [
      { id: 'c1', name: 'lead_search', arguments: { q: 'Ana' } },
      { id: 'c2', name: 'lead_search', arguments: { q: 'Bia' } },
    ]
    expect(response).toMatchObject({
      text: 'Vou buscar.',
      stopReason: 'tool_use',
      toolCalls,
      message: { toolCalls },
    })
  })

  it('should send its own turn back whole after the history was stored as JSON', async () => {
    const { fetch, requests } = fakeFetch([
      reply({
        reasoning: 'opaque-reasoning',
        text: 'Vou buscar.',
        toolCalls: [
          { id: 'c1', name: 'lead_search', arguments: '{"q":"Ana"}' },
        ],
      }),
      reply({ text: 'Achei.' }),
    ])
    const provider = adapter.create(fetch)
    const first = await call(provider, { tools: [TOOL] })
    const stored = JSON.parse(JSON.stringify(first.response.message))
    const { response } = await call(provider, {
      tools: [TOOL],
      messages: [
        ...QUESTION,
        stored,
        {
          role: 'tool',
          toolCallId: 'c1',
          name: 'lead_search',
          content: '1 lead',
        },
      ],
    })
    expect(response.text).toBe('Achei.')
    const sent = JSON.stringify(requests[1].body)
    const order = ['opaque-reasoning', 'Vou buscar.', '"c1"', '1 lead'].map(
      (part) => sent.indexOf(part),
    )
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(sent).not.toContain('item_reference')
  })

  it.each(['other provider', 'other adapter'])(
    'should replay a turn stored by the %s as text and tool calls',
    async (origin) => {
      const { body } = await exchange(
        { text: 'ok' },
        {
          tools: [TOOL],
          messages: [
            ...QUESTION,
            {
              role: 'assistant',
              content: 'Vou buscar.',
              toolCalls: [
                { id: 'c1', name: 'lead_search', arguments: { q: 'A' } },
              ],
              raw:
                origin === 'other provider'
                  ? {
                      provider: isOpenAi ? 'anthropic' : 'openai',
                      content: [{ type: 'foreign-block' }],
                    }
                  : {
                      provider: adapter.id,
                      ...(!adapter.name.includes('ai sdk') && {
                        format: 'ai-sdk' as const,
                      }),
                      content: [{ type: 'foreign-block' }],
                    },
            },
            {
              role: 'tool',
              toolCallId: 'c1',
              name: 'lead_search',
              content: '1 lead',
            },
          ],
        },
      )
      const sent = JSON.stringify(body)
      expect(sent).not.toContain('foreign-block')
      for (const part of ['Vou buscar.', '"c1"', 'lead_search', '1 lead']) {
        expect(sent).toContain(part)
      }
    },
  )

  it('should send images by address and inline, and a PDF with its name', async () => {
    const { body } = await exchange(
      { text: 'ok' },
      {
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Veja' },
              { type: 'image', url: 'https://files.test/a.png' },
              { type: 'image', url: 'data:image/png;base64,QUJD' },
              {
                type: 'document',
                mediaType: 'application/pdf',
                data: 'UERG',
                filename: 'contrato.pdf',
              },
            ],
          },
        ],
      },
    )
    const sent = JSON.stringify(body)
    for (const part of [
      'https://files.test/a.png',
      'QUJD',
      'UERG',
      'contrato.pdf',
    ]) {
      expect(sent).toContain(part)
    }
  })

  it('should ask for JSON with the provider schema mode, not with a tool', async () => {
    const schema = { ...PARAMETERS, additionalProperties: false }
    const { body, response } = await exchange(
      { text: '{"q":"Ana"}' },
      { jsonSchema: { name: 'busca', schema } },
    )
    expect(response.text).toBe('{"q":"Ana"}')
    expect(body.tools).toBeUndefined()
    const format = isOpenAi ? body.text.format : body.output_config.format
    expect(format).toMatchObject({ type: 'json_schema', schema })
    if (isOpenAi) expect(format).toMatchObject({ name: 'busca', strict: true })
  })

  it('should return broken JSON as text for the caller to judge', async () => {
    const { response } = await exchange(
      { text: '{"q":"An', stop: 'max_tokens' },
      { jsonSchema: { name: 'busca', schema: PARAMETERS } },
    )
    expect(response).toMatchObject({
      text: '{"q":"An',
      stopReason: 'max_tokens',
    })
  })

  it('should report a refusal without its sentence as the answer', async () => {
    const { response, deltas } = await exchange({
      refusal: 'Não posso ajudar.',
    })
    expect(deltas).toEqual([])
    expect(response.stopReason).toBe('refusal')
    expect(response.text).toBe('')
  })

  it.each([
    [400, 'bad json', false],
    [400, 'Your credit balance is too low', true],
    [401, 'invalid key', true],
    [404, 'model: not here', true],
    [429, 'slow down', true],
    [500, 'boom', true],
    [529, 'overloaded', true],
  ])(
    'should fail on a %i (%s) with its status',
    async (status, text, failover) => {
      const { fetch } = fakeFetch([jsonReply(wire.error(text), status)])
      const error = await call(adapter.create(fetch)).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(Error)
      expect(error).toMatchObject({ status })
      expect(isFailoverError(error)).toBe(failover)
    },
  )

  it('should cancel the request when the caller gives up', async () => {
    const { fetch, requests } = fakeFetch([reply({ text: 'ok' })])
    const caller = new AbortController()
    await call(adapter.create(fetch), { signal: caller.signal })
    const { signal } = requests[0]
    expect(signal).toBeDefined()
    if (adapter.mode === 'chat') {
      caller.abort()
      expect(signal?.aborted).toBe(true)
    }
    caller.abort()
    await expect(
      call(adapter.create(fetch), { signal: caller.signal }),
    ).rejects.toThrow()
    expect(requests).toHaveLength(1)
  })

  it('should fail over when the provider cannot be reached', async () => {
    const { fetch } = fakeFetch([networkError()])
    const error = await call(adapter.create(fetch)).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(isFailoverError(error)).toBe(true)
  })
})

describe.each(ADAPTERS)(
  'AiProvider contract — $name broken streams',
  (adapter) => {
    const wire = PROVIDER_WIRES[adapter.id]
    const request = { model: adapter.model, messages: QUESTION, maxRetries: 0 }
    const events = wire.events({ text: 'Olá, tudo bem?' })
    const firstDelta = events.findIndex((e) => String(e.type).endsWith('delta'))

    async function drain(reply: Response) {
      const { fetch } = fakeFetch([reply])
      const types: string[] = []
      try {
        for await (const chunk of adapter.create(fetch).chatStream(request)) {
          types.push(chunk.type)
        }
      } catch (error) {
        return { types, error }
      }
      return { types, error: null }
    }

    it('should fail over when the provider reports an outage mid-answer', async () => {
      const { types, error } = await drain(
        streamReply([
          ...events.slice(0, firstDelta + 1),
          wire.failure('overloaded_error', 'Overloaded'),
        ]),
      )
      expect(types).toEqual(['text'])
      expect(isFailoverError(error)).toBe(true)
    })

    it('should not present a cut stream as a finished answer', async () => {
      const { types, error } = await drain(
        streamReply(events.slice(0, firstDelta + 1)),
      )
      expect(types).toEqual(['text'])
      expect(error).toBeInstanceOf(Error)
    })

    it('should cancel the request when the reader leaves', async () => {
      const { fetch, requests } = fakeFetch([streamReply(events)])
      for await (const chunk of adapter.create(fetch).chatStream(request)) {
        expect(chunk.type).toBe('text')
        break
      }
      expect(requests[0].signal?.aborted).toBe(true)
    })
  },
)

describe.each(CASES.filter(({ id }) => id === 'anthropic'))(
  'AiProvider contract — $name $mode only',
  (adapter) => {
    const wire = PROVIDER_WIRES.anthropic
    const reply = (answer: WireAnswer) =>
      adapter.mode === 'chat'
        ? jsonReply(wire.json(answer))
        : streamReply(wire.events(answer))

    async function run(answers: WireAnswer[], request: Partial<AiChatRequest>) {
      const { fetch, requests } = fakeFetch(answers.map(reply))
      const provider = adapter.create(fetch)
      const full = {
        model: adapter.model,
        messages: QUESTION,
        maxRetries: 0,
        ...request,
      }
      if (adapter.mode === 'chat') {
        return { response: await provider.chat(full), requests }
      }
      let response: AiChatResponse | undefined
      for await (const chunk of provider.chatStream(full)) {
        if (chunk.type === 'done') response = chunk.response
      }
      return { response, requests }
    }

    it('should let a refusal win over tool calls', async () => {
      const { response } = await run(
        [
          {
            refusal: '',
            toolCalls: [{ id: 'c1', name: 'lead_search', arguments: '{}' }],
          },
        ],
        { tools: [TOOL] },
      )
      expect(response?.stopReason).toBe('refusal')
    })

    it('should start with the user and never send a blank text', async () => {
      const { requests } = await run([{ text: 'ok' }], {
        messages: [
          { role: 'assistant', content: 'Bom dia!' },
          { role: 'user', content: '  ' },
        ],
      })
      const [first, , last] = requests[0].body.messages
      expect(first.role).toBe('user')
      expect(JSON.stringify(first)).toContain('(início da conversa)')
      expect(JSON.stringify(last)).toContain('(vazio)')
    })
  },
)
