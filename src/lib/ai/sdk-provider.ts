import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAI } from '@ai-sdk/openai'
import {
  APICallError,
  type AssistantContent,
  customProvider,
  type FilePart,
  generateText,
  type JSONSchema7,
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  type Output,
  RetryError,
  StreamProviderError,
  streamText,
  type TextPart,
  type ToolSet,
  tool,
} from 'ai'
import { AiConnectionError, AiProviderStreamError } from './guardrails/failover'
import { type AiProviderId, aiReasoningPlan } from './models'
import {
  type AiAssistantMessage,
  type AiChatRequest,
  type AiChatResponse,
  type AiContentPart,
  type AiMessage,
  type AiProvider,
  type AiStopReason,
  type AiStreamChunk,
  type AiUsageTokens,
  parseToolArguments,
} from './types'

// A model given as a plain string would go through Vercel's AI Gateway, which
// is not one of our data processors. An empty provider refuses it instead.
globalThis.AI_SDK_DEFAULT_PROVIDER = customProvider({})

/** The SDK would ask Claude for the model maximum (64k to 128k). */
const ANTHROPIC_DEFAULT_MAX_TOKENS = 16_000
const DEFAULT_MAX_RETRIES = 2

const DATA_URL = /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.+)$/i

/** Claude refuses blank text. */
function textPart(text: string): TextPart {
  return { type: 'text', text: text.trim() ? text : '(vazio)' }
}

function userPart(part: AiContentPart): TextPart | FilePart {
  if (part.type === 'text') return textPart(part.text)
  if (part.type === 'document') {
    return {
      type: 'file',
      mediaType: part.mediaType,
      data: part.data,
      filename: part.filename ?? 'documento.pdf',
    }
  }
  const inline = DATA_URL.exec(part.url)
  return inline
    ? { type: 'file', mediaType: inline[1], data: inline[2] }
    : { type: 'file', mediaType: 'image', data: new URL(part.url) }
}

function assistantContent(
  provider: AiProviderId,
  message: AiAssistantMessage,
): AssistantContent {
  if (message.raw?.provider === provider && message.raw.format === 'ai-sdk') {
    return message.raw.content as AssistantContent
  }
  return [
    ...(message.content.trim() ? [textPart(message.content)] : []),
    ...(message.toolCalls ?? []).map((call) => ({
      type: 'tool-call' as const,
      toolCallId: call.id,
      toolName: call.name,
      input: call.arguments,
    })),
  ]
}

function toModelMessages(
  provider: AiProviderId,
  messages: AiMessage[],
): ModelMessage[] {
  const result = messages.flatMap((message): ModelMessage[] => {
    if (message.role === 'user') {
      const parts =
        typeof message.content === 'string'
          ? [textPart(message.content)]
          : message.content.map(userPart)
      return [{ role: 'user', content: parts }]
    }
    if (message.role === 'tool') {
      return [
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: message.toolCallId,
              toolName: message.name,
              output: { type: 'text', value: message.content },
            },
          ],
        },
      ]
    }
    const content = assistantContent(provider, message)
    return content.length > 0 ? [{ role: 'assistant', content }] : []
  })
  // WhatsApp conversations may start with a message of the company, and Claude
  // only accepts a history that starts with the user.
  if (provider === 'anthropic' && result[0]?.role === 'assistant') {
    result.unshift({ role: 'user', content: '(início da conversa)' })
  }
  return result
}

/** Tools without `execute`: the SDK returns the calls and Steel runs them. */
function toToolSet(request: AiChatRequest): ToolSet | undefined {
  if (!request.tools?.length) return undefined
  return Object.fromEntries(
    request.tools.map(({ name, description, parameters }) => [
      name,
      tool({ description, inputSchema: jsonSchema(parameters) }),
    ]),
  )
}

/** Asks for JSON but returns the text as it came: callers parse and judge it. */
function rawJsonOutput({
  name,
  schema,
}: NonNullable<AiChatRequest['jsonSchema']>): Output.Output<string, string> {
  return {
    name: 'raw-json',
    responseFormat: Promise.resolve({
      type: 'json' as const,
      name,
      schema: schema as JSONSchema7,
    }),
    parseCompleteOutput: async ({ text }) => text,
    parsePartialOutput: async ({ text }) => ({ partial: text }),
    createElementStreamTransform: () => undefined,
  }
}

function callOptions(
  provider: AiProviderId,
  model: (id: string) => LanguageModel,
  request: AiChatRequest,
) {
  const { effort, maxTokens } = aiReasoningPlan(
    `${provider}:${request.model}`,
    request,
  )
  const tools = toToolSet(request)
  // Claude caches only what is marked: the tools and the system, which other
  // conversations share, and the history so far.
  const cacheControl =
    provider === 'anthropic' && request.cache
      ? { type: 'ephemeral' as const }
      : undefined
  return {
    model: model(request.model),
    instructions:
      request.system && cacheControl
        ? {
            role: 'system' as const,
            content: request.system,
            providerOptions: { anthropic: { cacheControl } },
          }
        : request.system,
    messages: toModelMessages(provider, request.messages),
    tools,
    toolChoice: tools && request.toolChoice,
    ...(request.jsonSchema && { output: rawJsonOutput(request.jsonSchema) }),
    maxOutputTokens:
      maxTokens ??
      (provider === 'anthropic' ? ANTHROPIC_DEFAULT_MAX_TOKENS : undefined),
    maxRetries: request.maxRetries ?? DEFAULT_MAX_RETRIES,
    providerOptions: {
      openai: {
        // Conversations live in our database, not at OpenAI.
        store: false,
        systemMessageMode: 'system' as const,
        reasoningSummary: null,
        // OpenAI writes every prompt to its cache, at 1.25x the input price,
        // unless told to wait for a mark that never comes.
        ...(!request.cache && {
          promptCacheOptions: { mode: 'explicit' as const },
        }),
        ...(effort && { reasoningEffort: effort === 'off' ? 'none' : effort }),
      },
      anthropic: {
        structuredOutputMode: 'outputFormat' as const,
        toolStreaming: false,
        ...(cacheControl && { cacheControl }),
        ...(effort === 'off'
          ? { thinking: { type: 'disabled' as const } }
          : effort && { effort }),
      },
    },
  }
}

interface SdkResult {
  text: string
  finishReason: string
  rawFinishReason: string | undefined
  toolCalls: { toolCallId: string; toolName: string; input: unknown }[]
  usage: {
    inputTokens: number | undefined
    outputTokens: number | undefined
    inputTokenDetails: {
      cacheReadTokens: number | undefined
      cacheWriteTokens: number | undefined
    }
  }
  responseMessages: ModelMessage[]
}

function toUsage({
  inputTokens,
  outputTokens,
  inputTokenDetails: { cacheReadTokens, cacheWriteTokens },
}: SdkResult['usage']): AiUsageTokens {
  return {
    inputTokens: inputTokens ?? 0,
    outputTokens: outputTokens ?? 0,
    ...(cacheReadTokens && { cachedInputTokens: cacheReadTokens }),
    ...(cacheWriteTokens && { cacheWriteInputTokens: cacheWriteTokens }),
  }
}

function toChatResponse(
  provider: AiProviderId,
  result: SdkResult,
): AiChatResponse {
  const { finishReason, rawFinishReason } = result
  if (finishReason === 'interrupted') {
    throw new AiProviderStreamError(
      'The provider ended without a complete answer',
      'no_response',
    )
  }
  if (finishReason === 'error') {
    throw new AiProviderStreamError(
      'The provider ended with an error',
      rawFinishReason,
    )
  }

  const toolCalls = result.toolCalls.map((call) => ({
    id: call.toolCallId,
    name: call.toolName,
    arguments: parseToolArguments(call.input),
  }))
  const refused = finishReason === 'content-filter'
  const text = refused ? '' : result.text.trim()
  const stopReason: AiStopReason = refused
    ? 'refusal'
    : toolCalls.length > 0
      ? 'tool_use'
      : finishReason === 'length'
        ? 'max_tokens'
        : 'end'
  const native = result.responseMessages.find((m) => m.role === 'assistant')
  return {
    text,
    toolCalls,
    message: {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 && { toolCalls }),
      ...(native && {
        raw: { provider, format: 'ai-sdk', content: native.content },
      }),
    },
    usage: toUsage(result.usage),
    stopReason,
  }
}

function toProviderError(error: unknown): unknown {
  if (RetryError.isInstance(error)) return toProviderError(error.lastError)
  if (APICallError.isInstance(error)) {
    return error.statusCode === undefined
      ? new AiConnectionError(error)
      : Object.assign(new Error(error.message, { cause: error }), {
          status: error.statusCode,
        })
  }
  if (StreamProviderError.isInstance(error)) {
    return new AiProviderStreamError(
      error.message,
      error.type ?? (error.code === undefined ? undefined : `${error.code}`),
    )
  }
  return error
}

function isRefusalEvent(event: unknown): boolean {
  return (event as { type?: unknown } | null)?.type === 'response.refusal.delta'
}

function createSdkProvider(
  id: AiProviderId,
  model: (modelId: string) => LanguageModel,
): AiProvider {
  return {
    id,
    async chat(request) {
      try {
        const result = await generateText({
          ...callOptions(id, model, request),
          abortSignal: request.signal,
        })
        return toChatResponse(id, result)
      } catch (error) {
        throw toProviderError(error)
      }
    },

    async *chatStream(request): AsyncIterable<AiStreamChunk> {
      const reader = new AbortController()
      try {
        const result = streamText({
          ...callOptions(id, model, request),
          abortSignal: request.signal
            ? AbortSignal.any([request.signal, reader.signal])
            : reader.signal,
          // The error is thrown below; the default prints it to the console.
          onError: () => {},
          include: { rawChunks: id === 'openai' },
        })
        // The SDK streams OpenAI's refusal sentence as answer text; only the
        // raw event before it tells them apart.
        let refusing = false
        for await (const part of result.stream) {
          if (part.type === 'raw') {
            refusing = isRefusalEvent(part.rawValue)
          } else if (part.type === 'text-delta' && part.text && !refusing) {
            yield { type: 'text', delta: part.text }
          } else if (part.type === 'error') {
            throw part.error
          } else if (part.type === 'abort') {
            throw new DOMException('The call was cancelled', 'AbortError')
          }
        }
        const step = await result.finalStep
        yield {
          type: 'done',
          response: toChatResponse(id, {
            text: step.text,
            finishReason: step.finishReason,
            rawFinishReason: step.rawFinishReason,
            toolCalls: step.toolCalls,
            usage: step.usage,
            responseMessages: await result.responseMessages,
          }),
        }
      } catch (error) {
        throw toProviderError(error)
      } finally {
        reader.abort()
      }
    },
  }
}

type Fetch = typeof globalThis.fetch

export function createSdkOpenAiProvider(options: {
  apiKey: string
  fetch?: Fetch
}): AiProvider {
  const openai = createOpenAI(options)
  return createSdkProvider('openai', (id) => openai.responses(id))
}

export function createSdkAnthropicProvider(options: {
  apiKey: string
  fetch?: Fetch
}): AiProvider {
  const anthropic = createAnthropic(options)
  return createSdkProvider('anthropic', (id) => anthropic(id))
}
