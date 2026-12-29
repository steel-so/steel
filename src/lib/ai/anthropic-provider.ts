import Anthropic from '@anthropic-ai/sdk'
import { AiConnectionError, AiProviderStreamError } from './guardrails/failover'
import { type AiReasoningEffort, aiReasoningPlan } from './models'
import {
  type AiChatRequest,
  type AiChatResponse,
  type AiContentPart,
  type AiMessage,
  type AiProvider,
  type AiStreamChunk,
  type AiToolCall,
  type AiUsageTokens,
  parseToolArguments,
} from './types'

type MessageParam = Anthropic.MessageParam
type ContentBlockParam = Anthropic.ContentBlockParam
type CreateParams = Anthropic.MessageCreateParamsNonStreaming

/** Teto de saída padrão para requisições não-streaming (evita timeout HTTP). */
const DEFAULT_MAX_TOKENS = 16_000

const DATA_URL =
  /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/

/**
 * Image block: a `data:` URL (private files sent inline) becomes a base64
 * source — Anthropic's `url` source only takes http(s) URLs.
 */
function imageBlock(url: string): ContentBlockParam {
  const inline = DATA_URL.exec(url)
  if (inline) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: inline[1] as 'image/png',
        data: inline[2],
      },
    }
  }
  return { type: 'image', source: { type: 'url', url } }
}

function partBlock(part: AiContentPart): ContentBlockParam {
  if (part.type === 'text') {
    return { type: 'text', text: part.text || '(vazio)' }
  }
  if (part.type === 'image') return imageBlock(part.url)
  return {
    type: 'document',
    source: { type: 'base64', media_type: part.mediaType, data: part.data },
    ...(part.filename && { title: part.filename }),
  }
}

function toUserContent(
  content: string | AiContentPart[],
): string | ContentBlockParam[] {
  if (typeof content === 'string') return content.trim() ? content : '(vazio)'
  return content.map(partBlock)
}

export function toAnthropicMessages(messages: AiMessage[]): MessageParam[] {
  const result: MessageParam[] = []
  let pendingToolResults: ContentBlockParam[] = []

  const flushToolResults = () => {
    if (pendingToolResults.length === 0) return
    // Todos os tool_result de um turno vão numa única mensagem de usuário.
    result.push({ role: 'user', content: pendingToolResults })
    pendingToolResults = []
  }

  for (const message of messages) {
    if (message.role === 'tool') {
      pendingToolResults.push({
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
      })
      continue
    }
    flushToolResults()

    if (message.role === 'user') {
      result.push({ role: 'user', content: toUserContent(message.content) })
      continue
    }

    // Reenvia os blocos nativos sem alteração (thinking, tool_use): a API exige o turno do assistente intacto no loop de tools.
    if (message.raw?.provider === 'anthropic' && !message.raw.format) {
      result.push({
        role: 'assistant',
        content: message.raw.content as ContentBlockParam[],
      })
      continue
    }

    const blocks: ContentBlockParam[] = []
    if (message.content.trim()) {
      blocks.push({ type: 'text', text: message.content })
    }
    for (const call of message.toolCalls ?? []) {
      blocks.push({
        type: 'tool_use',
        id: call.id,
        name: call.name,
        input: call.arguments,
      })
    }
    if (blocks.length > 0) result.push({ role: 'assistant', content: blocks })
  }
  flushToolResults()

  // A conversa precisa começar pelo usuário (históricos de WhatsApp podem
  // começar com uma mensagem enviada pela empresa).
  if (result[0]?.role === 'assistant') {
    result.unshift({ role: 'user', content: '(início da conversa)' })
  }
  return result
}

function buildOutputConfig(
  request: AiChatRequest,
  effort: AiReasoningEffort | undefined,
): Anthropic.OutputConfig | undefined {
  if (!request.jsonSchema && !effort) return undefined
  return {
    ...(effort && { effort }),
    ...(request.jsonSchema && {
      format: { type: 'json_schema', schema: request.jsonSchema.schema },
    }),
  } as Anthropic.OutputConfig
}

function buildParams(request: AiChatRequest): CreateParams {
  const tools = (request.tools ?? []).map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as Anthropic.Tool.InputSchema,
  }))
  const { effort, maxTokens } = aiReasoningPlan(
    `anthropic:${request.model}`,
    request,
  )
  const outputConfig = buildOutputConfig(
    request,
    effort === 'off' ? undefined : effort,
  )
  return {
    model: request.model,
    max_tokens: maxTokens ?? DEFAULT_MAX_TOKENS,
    ...(effort === 'off' && { thinking: { type: 'disabled' as const } }),
    messages: toAnthropicMessages(request.messages),
    ...(request.system && { system: request.system }),
    ...(tools.length > 0 && { tools }),
    ...(tools.length > 0 &&
      request.toolChoice && { tool_choice: { type: request.toolChoice } }),
    ...(outputConfig && { output_config: outputConfig }),
  }
}

function toUsage(usage: Anthropic.Usage): AiUsageTokens {
  const read = usage.cache_read_input_tokens ?? 0
  const written = usage.cache_creation_input_tokens ?? 0
  return {
    inputTokens: usage.input_tokens + read + written,
    outputTokens: usage.output_tokens,
    ...(read > 0 && { cachedInputTokens: read }),
    ...(written > 0 && { cacheWriteInputTokens: written }),
  }
}

/** A failure inside a stream has no HTTP status, only the error type. */
function toProviderError(error: unknown): unknown {
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiConnectionError(error)
  }
  if (
    error instanceof Anthropic.APIError &&
    error.status === undefined &&
    error.type
  ) {
    return new AiProviderStreamError(error.message, error.type)
  }
  return error
}

function toChatResponse({
  content,
  usage,
  stop_reason: stopReason,
}: Anthropic.Message): AiChatResponse {
  const toolCalls: AiToolCall[] = content
    .filter(
      (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
    )
    .map((block) => ({
      id: block.id,
      name: block.name,
      arguments: parseToolArguments(block.input),
    }))

  const text = content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim()

  return {
    text,
    toolCalls,
    message: {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 && { toolCalls }),
      raw: { provider: 'anthropic', content },
    },
    usage: toUsage(usage),
    stopReason:
      stopReason === 'refusal'
        ? 'refusal'
        : toolCalls.length > 0
          ? 'tool_use'
          : stopReason === 'max_tokens'
            ? 'max_tokens'
            : 'end',
  }
}

/**
 * Adaptador do Claude (Anthropic Messages API, sem betas). Recusas dos
 * classificadores de segurança (`stop_reason: 'refusal'`) são devolvidas
 * como `stopReason: 'refusal'` — sem fallback automático para outro modelo
 * (decisão da ADR 0007: comportamento previsível, o chamador decide).
 */
export function createAnthropicProvider(client: Anthropic): AiProvider {
  return {
    id: 'anthropic',
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      try {
        const response = await client.messages.create(buildParams(request), {
          signal: request.signal,
        })
        return toChatResponse(response)
      } catch (error) {
        throw toProviderError(error)
      }
    },

    async *chatStream(request: AiChatRequest): AsyncIterable<AiStreamChunk> {
      try {
        const stream = client.messages.stream(buildParams(request), {
          signal: request.signal,
        })
        for await (const event of stream) {
          if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta' &&
            event.delta.text
          ) {
            yield { type: 'text', delta: event.delta.text }
          }
        }
        yield {
          type: 'done',
          response: toChatResponse(await stream.finalMessage()),
        }
      } catch (error) {
        throw toProviderError(error)
      }
    },
  }
}
