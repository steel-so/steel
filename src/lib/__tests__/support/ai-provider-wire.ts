/**
 * Fakes of the OpenAI Responses and Anthropic Messages endpoints, for tests
 * that check what an `AiProvider` really sends and how it reads the answer.
 */

export interface WireAnswer {
  text?: string
  refusal?: string
  toolCalls?: { id: string; name: string; arguments: string }[]
  /** Opaque reasoning the provider wants back on the next round. */
  reasoning?: string
  stop?: 'max_tokens'
  usage?: { input: number; output: number; read?: number; write?: number }
}

export interface WireRequest {
  url: string
  body: any
  signal: AbortSignal | undefined
}

export interface ProviderWire {
  json(answer: WireAnswer): unknown
  /** Events of a complete stream of the same answer. */
  events(answer: WireAnswer): Record<string, unknown>[]
  /** Event the provider sends when it fails in the middle of a stream. */
  failure(code: string, message: string): Record<string, unknown>
  error(message: string): unknown
}

const DEFAULT_USAGE: NonNullable<WireAnswer['usage']> = { input: 10, output: 5 }

function openAiOutput(answer: WireAnswer) {
  return [
    ...(answer.reasoning
      ? [
          {
            type: 'reasoning',
            id: 'rs_1',
            summary: [],
            encrypted_content: answer.reasoning,
          },
        ]
      : []),
    ...(answer.text !== undefined || answer.refusal !== undefined
      ? [
          {
            type: 'message',
            id: 'msg_1',
            role: 'assistant',
            status: 'completed',
            content: [
              answer.refusal === undefined
                ? {
                    type: 'output_text',
                    text: answer.text,
                    annotations: [],
                    logprobs: [],
                  }
                : { type: 'refusal', refusal: answer.refusal },
            ],
          },
        ]
      : []),
    ...(answer.toolCalls ?? []).map((call, index) => ({
      type: 'function_call',
      id: `fc_${index}`,
      call_id: call.id,
      name: call.name,
      arguments: call.arguments,
      status: 'completed',
    })),
  ]
}

function openAiResponse(answer: WireAnswer) {
  const usage = answer.usage ?? DEFAULT_USAGE
  return {
    id: 'resp_1',
    object: 'response',
    created_at: 1_798_000_000,
    model: 'gpt-6-luna',
    status: answer.stop === 'max_tokens' ? 'incomplete' : 'completed',
    error: null,
    incomplete_details:
      answer.stop === 'max_tokens' ? { reason: 'max_output_tokens' } : null,
    output: openAiOutput(answer),
    usage: {
      input_tokens: usage.input,
      input_tokens_details: {
        cached_tokens: usage.read ?? 0,
        cache_write_tokens: usage.write ?? 0,
      },
      output_tokens: usage.output,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: usage.input + usage.output,
    },
  }
}

const openAiWire: ProviderWire = {
  json: openAiResponse,
  events(answer) {
    const response = openAiResponse(answer)
    const items = response.output.flatMap((item, output_index) => {
      const added = {
        type: 'response.output_item.added',
        output_index,
        item: {
          ...item,
          ...('content' in item && { content: [] }),
          ...('arguments' in item && { arguments: '' }),
        },
      }
      const done = { type: 'response.output_item.done', output_index, item }
      if ('arguments' in item) {
        const base = { item_id: item.id, output_index }
        return [
          added,
          {
            type: 'response.function_call_arguments.delta',
            ...base,
            delta: item.arguments,
          },
          {
            type: 'response.function_call_arguments.done',
            ...base,
            arguments: item.arguments,
          },
          done,
        ]
      }
      if (!('content' in item)) return [added, done]
      const base = { item_id: item.id, output_index, content_index: 0 }
      const isText = answer.refusal === undefined
      const kind = isText ? 'output_text' : 'refusal'
      const full = (isText ? answer.text : answer.refusal) ?? ''
      const half = Math.ceil(full.length / 2)
      return [
        added,
        ...[full.slice(0, half), full.slice(half)].map((delta) => ({
          type: `response.${kind}.delta`,
          ...base,
          delta,
          ...(isText && { logprobs: [] }),
        })),
        done,
      ]
    })
    return [
      {
        type: 'response.created',
        response: {
          ...response,
          status: 'in_progress',
          output: [],
          usage: null,
        },
      },
      ...items,
      {
        type:
          answer.stop === 'max_tokens'
            ? 'response.incomplete'
            : 'response.completed',
        response,
      },
    ].map((event, sequence_number) => ({ ...event, sequence_number }))
  },
  failure: (code, message) => ({
    type: 'response.failed',
    sequence_number: 9,
    response: {
      ...openAiResponse({}),
      status: 'failed',
      error: { code, message },
    },
  }),
  error: (message) => ({
    error: { message, type: 'api_error', param: null, code: null },
  }),
}

function anthropicMessage(answer: WireAnswer) {
  const usage = answer.usage ?? DEFAULT_USAGE
  const read = usage.read ?? 0
  const write = usage.write ?? 0
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5',
    content: [
      ...(answer.reasoning
        ? [{ type: 'thinking', thinking: '', signature: answer.reasoning }]
        : []),
      ...(answer.text === undefined
        ? []
        : [{ type: 'text', text: answer.text }]),
      ...(answer.toolCalls ?? []).map((call) => ({
        type: 'tool_use',
        id: call.id,
        name: call.name,
        input: JSON.parse(call.arguments),
      })),
    ],
    stop_reason:
      answer.refusal !== undefined
        ? 'refusal'
        : (answer.stop ?? (answer.toolCalls?.length ? 'tool_use' : 'end_turn')),
    stop_sequence: null,
    usage: {
      input_tokens: usage.input - read - write,
      cache_read_input_tokens: read,
      cache_creation_input_tokens: write,
      output_tokens: usage.output,
    },
  }
}

function anthropicBlockEvents(
  block: ReturnType<typeof anthropicMessage>['content'][number],
  index: number,
) {
  const delta = (value: Record<string, unknown>) => ({
    type: 'content_block_delta',
    index,
    delta: value,
  })
  const stop = { type: 'content_block_stop', index }
  const start = (content_block: Record<string, unknown>) => ({
    type: 'content_block_start',
    index,
    content_block,
  })
  if ('signature' in block) {
    return [
      start({ ...block, signature: '' }),
      delta({ type: 'signature_delta', signature: block.signature }),
      stop,
    ]
  }
  if ('input' in block) {
    return [
      start({ ...block, input: {} }),
      delta({
        type: 'input_json_delta',
        partial_json: JSON.stringify(block.input),
      }),
      stop,
    ]
  }
  const text = block.text ?? ''
  const half = Math.ceil(text.length / 2)
  return [
    start({ type: 'text', text: '' }),
    delta({ type: 'text_delta', text: text.slice(0, half) }),
    delta({ type: 'text_delta', text: text.slice(half) }),
    stop,
  ]
}

const anthropicWire: ProviderWire = {
  json: anthropicMessage,
  events(answer) {
    const message = anthropicMessage(answer)
    return [
      {
        type: 'message_start',
        message: {
          ...message,
          content: [],
          stop_reason: null,
          usage: { ...message.usage, output_tokens: 0 },
        },
      },
      ...message.content.flatMap(anthropicBlockEvents),
      {
        type: 'message_delta',
        delta: { stop_reason: message.stop_reason, stop_sequence: null },
        usage: { output_tokens: message.usage.output_tokens },
      },
      { type: 'message_stop' },
    ]
  },
  failure: (code, message) => ({
    type: 'error',
    error: { type: code, message },
  }),
  error: (message) => ({
    type: 'error',
    error: { type: 'api_error', message },
  }),
}

export const PROVIDER_WIRES = { openai: openAiWire, anthropic: anthropicWire }

export function jsonReply(body: unknown, status = 200): Response {
  return Response.json(body, { status })
}

export function streamReply(events: Record<string, unknown>[]): Response {
  const text = events
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('')
  return new Response(text, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

/** What Node's `fetch` throws when it cannot connect. */
export function networkError(): Error {
  const cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:9'), {
    code: 'ECONNREFUSED',
  })
  return new TypeError('fetch failed', { cause })
}

/** A `fetch` that answers from a queue and keeps every request it got. */
export function fakeFetch(replies: (Response | Error)[]) {
  const requests: WireRequest[] = []
  const queue = [...replies]
  const fetch = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    init?.signal?.throwIfAborted()
    requests.push({
      url: String(input instanceof Request ? input.url : input),
      body: JSON.parse(String(init?.body)),
      signal: init?.signal ?? undefined,
    })
    const reply = queue.shift()
    if (!reply) throw new Error('fakeFetch: no reply left')
    if (reply instanceof Error) throw reply
    return reply
  }
  return { fetch: fetch as typeof globalThis.fetch, requests }
}
