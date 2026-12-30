import OpenAI from 'openai'
import { AiConnectionError, AiProviderStreamError } from './guardrails/failover'
import { aiReasoningPlan } from './models'
import {
  type AiChatRequest,
  type AiChatResponse,
  type AiContentPart,
  type AiMessage,
  type AiProvider,
  type AiStreamChunk,
  type AiToolCall,
  parseToolArguments,
} from './types'

type InputItem = OpenAI.Responses.ResponseInputItem

type InputContent = OpenAI.Responses.ResponseInputMessageContentList[number]

function inputPart(part: AiContentPart): InputContent {
  if (part.type === 'text') return { type: 'input_text', text: part.text }
  if (part.type === 'image') {
    return { type: 'input_image', image_url: part.url, detail: 'auto' }
  }
  return {
    type: 'input_file',
    filename: part.filename ?? 'documento.pdf',
    file_data: `data:${part.mediaType};base64,${part.data}`,
  }
}

function toUserContent(
  content: string | AiContentPart[],
): string | OpenAI.Responses.ResponseInputMessageContentList {
  if (typeof content === 'string') return content
  return content.map(inputPart)
}

function toInput(system: string | undefined, messages: AiMessage[]) {
  const input: InputItem[] = []
  if (system) input.push({ role: 'system', content: system })

  for (const message of messages) {
    if (message.role === 'user') {
      input.push({ role: 'user', content: toUserContent(message.content) })
      continue
    }

    if (message.role === 'tool') {
      input.push({
        type: 'function_call_output',
        call_id: message.toolCallId,
        output: message.content,
      })
      continue
    }

    // Assistente: reenvia os itens nativos (function_call, reasoning)
    // quando vieram da própria OpenAI — modelos de
    // raciocínio rejeitam function_call sem o item de reasoning que o gerou.
    if (message.raw?.provider === 'openai' && !message.raw.format) {
      input.push(...(message.raw.content as InputItem[]))
      continue
    }

    if (message.content) {
      input.push({ role: 'assistant', content: message.content })
    }
    for (const call of message.toolCalls ?? []) {
      input.push({
        type: 'function_call',
        call_id: call.id,
        name: call.name,
        arguments: JSON.stringify(call.arguments),
      })
    }
  }

  return input
}

function buildParams(
  request: AiChatRequest,
): OpenAI.Responses.ResponseCreateParamsNonStreaming {
  const tools = (request.tools ?? []).map(
    (tool): OpenAI.Responses.FunctionTool => ({
      type: 'function',
      name: tool.name,
      description: tool.description,
      strict: false,
      parameters: tool.parameters,
    }),
  )

  const { effort, maxTokens } = aiReasoningPlan(
    `openai:${request.model}`,
    request,
  )

  return {
    model: request.model,
    input: toInput(request.system, request.messages),
    ...(tools.length > 0 && { tools }),
    ...(tools.length > 0 &&
      request.toolChoice && { tool_choice: request.toolChoice }),
    ...(request.jsonSchema && {
      text: {
        format: {
          type: 'json_schema' as const,
          name: request.jsonSchema.name,
          schema: request.jsonSchema.schema,
          strict: true,
        },
      },
    }),
    ...(maxTokens && { max_output_tokens: maxTokens }),
    // See the same option in `sdk-provider.ts`.
    ...(!request.cache && {
      prompt_cache_options: { mode: 'explicit' as const },
    }),
    ...(effort && {
      reasoning: { effort: effort === 'off' ? ('none' as const) : effort },
    }),
  }
}

/** Text of the response: `output_text` when present, else the message parts. */
function outputText(response: OpenAI.Responses.Response): string {
  if (typeof response.output_text === 'string') return response.output_text
  return response.output
    .flatMap((item) => (item.type === 'message' ? item.content : []))
    .map((part) => (part.type === 'output_text' ? part.text : ''))
    .join('')
}

function toChatResponse(response: OpenAI.Responses.Response): AiChatResponse {
  const toolCalls: AiToolCall[] = response.output
    .filter(
      (item): item is OpenAI.Responses.ResponseFunctionToolCall =>
        item.type === 'function_call',
    )
    .map((call) => ({
      id: call.call_id,
      name: call.name,
      arguments: parseToolArguments(call.arguments),
    }))

  const refused = response.output.some(
    (item) =>
      item.type === 'message' &&
      item.content.some((part) => part.type === 'refusal'),
  )
  const text = outputText(response)
  const inputDetails = response.usage?.input_tokens_details
  const cachedTokens = inputDetails?.cached_tokens ?? 0
  const cacheWriteTokens = inputDetails?.cache_write_tokens ?? 0

  return {
    text,
    toolCalls,
    message: {
      role: 'assistant',
      content: text,
      ...(toolCalls.length > 0 && { toolCalls }),
      raw: { provider: 'openai', content: response.output },
    },
    usage: {
      inputTokens: response.usage?.input_tokens ?? 0,
      outputTokens: response.usage?.output_tokens ?? 0,
      // Automatic prompt caching: billed at the cached-input price.
      ...(cachedTokens > 0 && { cachedInputTokens: cachedTokens }),
      ...(cacheWriteTokens > 0 && { cacheWriteInputTokens: cacheWriteTokens }),
    },
    stopReason:
      toolCalls.length > 0
        ? 'tool_use'
        : refused
          ? 'refusal'
          : response.incomplete_details?.reason === 'max_output_tokens'
            ? 'max_tokens'
            : 'end',
  }
}

function toProviderError(error: unknown): unknown {
  return error instanceof OpenAI.APIConnectionError
    ? new AiConnectionError(error)
    : error
}

/**
 * Adaptador da OpenAI sobre a Responses API (a mesma que o assistente do
 * CRM já usava). Recebe o client pronto para os testes injetarem um fake.
 */
export function createOpenAiProvider(client: OpenAI): AiProvider {
  return {
    id: 'openai',
    async chat(request: AiChatRequest): Promise<AiChatResponse> {
      try {
        const response = await client.responses.create(buildParams(request), {
          signal: request.signal,
        })
        return toChatResponse(response)
      } catch (error) {
        throw toProviderError(error)
      }
    },

    async *chatStream(request: AiChatRequest): AsyncIterable<AiStreamChunk> {
      let final: OpenAI.Responses.Response | null = null
      try {
        const stream = await client.responses.create(
          { ...buildParams(request), stream: true },
          { signal: request.signal },
        )
        for await (const event of stream) {
          if (event.type === 'response.output_text.delta' && event.delta) {
            yield { type: 'text', delta: event.delta }
          } else if (
            event.type === 'response.completed' ||
            event.type === 'response.incomplete'
          ) {
            final = event.response
          } else if (event.type === 'response.failed') {
            throw new AiProviderStreamError(
              event.response.error?.message ?? 'OpenAI response failed',
              event.response.error?.code,
            )
          } else if (event.type === 'error') {
            throw new AiProviderStreamError(event.message, event.code)
          }
        }
      } catch (error) {
        throw toProviderError(error)
      }
      if (!final) {
        throw new AiProviderStreamError(
          'OpenAI stream ended without a response',
          'no_response',
        )
      }

      yield { type: 'done', response: toChatResponse(final) }
    },
  }
}
