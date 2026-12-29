import { addAiUsage } from './quota'
import type {
  AiChatRequest,
  AiChatResponse,
  AiMessage,
  AiProvider,
  AiToolCall,
  AiUsageTokens,
} from './types'

type Step<E, T> = Promise<T> | AsyncGenerator<E, T, undefined>

export interface ToolLoopRound {
  /** From 0; a resumed run starts where it stopped. */
  round: number
  /** The model was told to answer in text: a call it still makes is refused. */
  forceText: boolean
}

export type ToolLoopRequest = Pick<
  AiChatRequest,
  'system' | 'tools' | 'reasoningEffort'
> & { forceText?: boolean }

export interface ToolLoopOptions<E = never> {
  call: { provider: AiProvider; model: { model: string } }
  /** The conversation. Answers and tool results are appended to it. */
  messages: AiMessage[]
  /** What the model calls cost is added here, also when the loop throws. */
  usage: AiUsageTokens
  /** Model calls allowed; the last one can only answer in text. */
  maxRounds: number
  firstRound?: number
  /** Cancels the model call; no other round starts once it is aborted. */
  signal?: AbortSignal
  /** What this round sends. `null` ends the loop before the model is called. */
  prepare: (
    round: number,
  ) => ToolLoopRequest | null | Promise<ToolLoopRequest | null>
  /** Calls the model; the default waits for the whole answer. */
  ask?: (request: AiChatRequest) => Step<E, AiChatResponse>
  /**
   * For an answer that is of no use: what to say as the user before asking
   * again. The useless answer is dropped.
   */
  insist?: (response: AiChatResponse, round: ToolLoopRound) => string | null
  /**
   * The answer arrived and no tool ran yet. It is already in `messages`, so
   * this is where a run that can be resumed saves itself.
   */
  onAnswer?: (response: AiChatResponse, round: ToolLoopRound) => Promise<void>
  /** Runs one tool call and returns what the model reads. */
  execute: (toolCall: AiToolCall, round: ToolLoopRound) => Step<E, string>
  /** The result of a call is in `messages`. */
  onToolResult?: (toolCall: AiToolCall) => Promise<void>
  /** The answer and all its tool results are in `messages`. */
  onRoundEnd?: (response: AiChatResponse) => Promise<void>
  /** Asked after the tools of a round, e.g. when a person has to decide. */
  shouldStop?: () => boolean
}

export interface ToolLoopResult {
  /** `rounds`: no text answer within the allowed model calls. */
  end: 'answered' | 'stopped' | 'rounds'
  /** Text of the last answer. */
  text: string
}

async function* settle<E, T>(step: Step<E, T>): AsyncGenerator<E, T> {
  return Symbol.asyncIterator in step ? yield* step : await step
}

/** Answers tool calls in order: a later one may depend on an earlier one. */
export async function* answerToolCalls<E = never>(
  options: Pick<ToolLoopOptions<E>, 'messages' | 'execute' | 'onToolResult'>,
  toolCalls: AiToolCall[],
  round: ToolLoopRound,
): AsyncGenerator<E, void> {
  for (const toolCall of toolCalls) {
    const content = yield* settle(options.execute(toolCall, round))
    options.messages.push({
      role: 'tool',
      toolCallId: toolCall.id,
      name: toolCall.name,
      content,
    })
    await options.onToolResult?.(toolCall)
  }
}

/**
 * The only tool loop of Steel (ADR 0100): asks the model, runs the tools it
 * called one at a time, and repeats until it answers in text. What a tool may
 * do, what is saved and what is shown belong to the caller.
 */
export async function* toolLoop<E = never>(
  options: ToolLoopOptions<E>,
): AsyncGenerator<E, ToolLoopResult> {
  const { call, messages, maxRounds } = options
  const ask = options.ask ?? ((request) => call.provider.chat(request))
  let text = ''

  for (let round = options.firstRound ?? 0; round < maxRounds; round++) {
    if (options.signal?.aborted) return { end: 'stopped', text }
    const prepared = await options.prepare(round)
    if (!prepared) return { end: 'stopped', text }

    const { tools, forceText: force, ...request } = prepared
    const current = { round, forceText: force || round === maxRounds - 1 }
    const response = yield* settle(
      ask({
        model: call.model.model,
        ...request,
        messages: [...messages],
        cache: true,
        ...(tools?.length && {
          tools,
          toolChoice: current.forceText ? 'none' : 'auto',
        }),
        ...(options.signal && { signal: options.signal }),
      }),
    )
    addAiUsage(options.usage, response.usage)
    const insistence = options.insist?.(response, current)
    if (insistence) {
      messages.push({ role: 'user', content: insistence })
      continue
    }
    text = response.text
    messages.push(response.message)
    await options.onAnswer?.(response, current)

    yield* answerToolCalls(options, response.toolCalls, current)
    await options.onRoundEnd?.(response)
    if (options.shouldStop?.()) return { end: 'stopped', text }
    if (response.toolCalls.length === 0) return { end: 'answered', text }
    if (current.forceText) break
  }
  return { end: 'rounds', text }
}

/** `toolLoop` for a caller with nothing to stream. */
export async function runToolLoop(
  options: ToolLoopOptions,
): Promise<ToolLoopResult> {
  const { value } = await toolLoop(options).next()
  return value
}

/** `answerToolCalls` for a caller with nothing to stream. */
export async function runToolCalls(
  ...args: Parameters<typeof answerToolCalls<never>>
): Promise<void> {
  await answerToolCalls(...args).next()
}
