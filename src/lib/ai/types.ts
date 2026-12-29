import type { AiProviderId, AiReasoningEffort } from './models'

/**
 * Abstração de chat independente de provedor. Cobre exatamente o que as
 * funcionalidades do produto usam hoje: system prompt, histórico com texto
 * e imagens, tool calling, saída JSON com schema e contagem de tokens. `chatStream` entrega o texto
 * token a token (Steel AI) e termina com a mesma resposta que `chat`.
 */

export type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; url: string }
  | AiDocumentPart

/**
 * A whole PDF sent natively (Anthropic `document` block, OpenAI
 * `input_file`): the model reads the text and the page images. `data` is
 * the file in base64, without the `data:` prefix. Callers that may hit a
 * model without PDF input check `acceptsPdfInput` first and send the
 * extracted text instead.
 */
export interface AiDocumentPart {
  type: 'document'
  mediaType: 'application/pdf'
  data: string
  filename?: string
}

export interface AiToolCall {
  id: string
  name: string
  arguments: Record<string, unknown>
}

/**
 * Turno do assistente. `raw` guarda o conteúdo nativo do provedor que o
 * gerou (blocos de thinking, itens de reasoning) —
 * reenviado sem alteração na rodada seguinte do loop de tools, como os dois
 * provedores exigem. Ignorado se o histórico for enviado a outro provedor.
 * `format` marca o conteúdo gravado pelo AI SDK; sem ele, é o formato da API
 * do provedor. Cada adaptador só reenvia o formato que ele mesmo grava.
 */
export interface AiAssistantMessage {
  role: 'assistant'
  content: string
  toolCalls?: AiToolCall[]
  raw?: { provider: AiProviderId; format?: 'ai-sdk'; content: unknown }
}

export type AiMessage =
  | { role: 'user'; content: string | AiContentPart[] }
  | AiAssistantMessage
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface AiToolSpec {
  name: string
  description: string
  /** JSON Schema de um objeto. */
  parameters: Record<string, unknown>
}

export interface AiChatRequest {
  model: string
  system?: string
  messages: AiMessage[]
  tools?: AiToolSpec[]
  /** `none` mantém as tools declaradas mas força resposta em texto. */
  toolChoice?: 'auto' | 'none'
  /** Força saída JSON aderente ao schema (structured outputs). */
  jsonSchema?: { name: string; schema: Record<string, unknown> }
  maxTokens?: number
  /**
   * Reasoning effort. Sent only when the provider adapter knows the model
   * accepts it (see `aiReasoningPlan`); ignored otherwise.
   */
  reasoningEffort?: AiReasoningEffort
  /**
   * More calls will start with these same tools, system and messages: worth
   * paying the provider to keep them. The old Claude adapter never does.
   */
  cache?: boolean
  /** Tries again after a transient failure (AI SDK adapters; default 2). */
  maxRetries?: number
  /** Cancels the call at the provider. */
  signal?: AbortSignal
}

export interface AiUsageTokens {
  /** Every input token, cached ones included. */
  inputTokens: number
  outputTokens: number
  /** Part of `inputTokens` served from the provider cache, when reported. */
  cachedInputTokens?: number
  /** Part of `inputTokens` written to the provider cache, when reported. */
  cacheWriteInputTokens?: number
  /**
   * US$ above the normal price of these tokens, for the calls that went over
   * the model's long-context limit. It depends on the size of each call, so
   * it cannot be told from a total.
   */
  longContextUsd?: number
}

export type AiStopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal'

export interface AiChatResponse {
  text: string
  toolCalls: AiToolCall[]
  /** Pronto para ser anexado ao histórico da próxima rodada. */
  message: AiAssistantMessage
  usage: AiUsageTokens
  stopReason: AiStopReason
}

/**
 * Event of a streamed chat: text deltas as they arrive, then exactly one
 * `done` carrying the same response `chat` would return (tool calls, `raw`
 * and usage included).
 */
export type AiStreamChunk =
  | { type: 'text'; delta: string }
  | { type: 'done'; response: AiChatResponse }

export interface AiProvider {
  readonly id: AiProviderId
  chat(request: AiChatRequest): Promise<AiChatResponse>
  chatStream(request: AiChatRequest): AsyncIterable<AiStreamChunk>
}

export function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      // Argumentos malformados do modelo — segue com objeto vazio; a tool
      // valida o payload e devolve erro legível pro modelo tentar de novo.
    }
  }
  return {}
}
