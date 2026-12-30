import { logger } from '@/lib/axiom/logger'
import { type AiModelDefinition, aiModelPricing } from '../models'
import { withLongContextPrice } from '../quota'
import { isExternalToolResult } from '../tools/tool-result'
import type {
  AiChatRequest,
  AiChatResponse,
  AiContentPart,
  AiMessage,
  AiProvider,
  AiStreamChunk,
} from '../types'
import type { AiCircuitBreaker } from './circuit-breaker'
import { failoverReason, isFailoverError, withTimeout } from './failover'
import {
  extractUntrusted,
  injectionVerdict,
  scanPromptInjection,
  UNTRUSTED_CONTENT_POLICY,
} from './injection'
import {
  createPiiVault,
  createStreamUnmasker,
  emptyPiiCounts,
  mapStrings,
  PII_MASKING_INSTRUCTION,
  type PiiCounts,
  type PiiVault,
} from './pii'

/**
 * Wraps the provider of one prepared AI call (ADRs 0041, 0042). Every call
 * site keeps calling `call.provider.chat(...)` / `chatStream(...)`; the
 * wrapper, per request:
 *
 * 1. scans third-party content (tool results and `<untrusted_content>`
 *    blocks) for prompt injection, optionally asking a classifier about the
 *    ambiguous ones, and adds the "third-party content is data" policy;
 * 2. masks personal data with a per-call vault when the policy says so;
 * 3. sends to the chosen model, failing over to the next one on provider
 *    errors and timeouts (circuit breaker in Redis);
 * 4. unmasks the answer (text, streamed deltas and tool arguments).
 */

export interface AiCallTarget {
  model: AiModelDefinition
  provider: AiProvider
}

export interface AiGuardReport {
  /** Distinct values masked in this call, by kind. */
  piiCounts: PiiCounts
  injection: { detected: boolean; signals: string[]; sources: string[] }
  /** Where the third-party content sent to the model came from (ADR 0091). */
  externalSources: string[]
  /** Every switch to a fallback model, in order. */
  failovers: { from: string; to: string; reason: string }[]
}

export interface AiCallGuard {
  readonly report: AiGuardReport
  /** Third-party content tried to instruct the model during this call. */
  tainted(): boolean
}

export interface GuardedProviderOptions {
  primary: AiCallTarget
  /** Tried in order when the current model fails (empty = no failover). */
  fallbacks: AiCallTarget[]
  maskPii: boolean
  /** Optional classifier for text the heuristics find only suspicious. */
  classify?: (text: string) => Promise<boolean>
  breaker?: AiCircuitBreaker
  /** Per provider call (first chunk, for a stream). Only with fallbacks. */
  timeoutMs: number
  /** Called when the answering model changes (keeps `call.model` honest). */
  onModelChange?: (model: AiModelDefinition) => void
  /** Called once per newly detected injection (audit). */
  onInjection?: (detail: { signals: string[]; source: string }) => void
  log?: { workspaceId: string; feature: string }
}

function maskContent(
  content: string | AiContentPart[],
  vault: PiiVault,
): string | AiContentPart[] {
  if (typeof content === 'string') return vault.mask(content)
  return content.map((part) =>
    part.type === 'text' ? { ...part, text: vault.mask(part.text) } : part,
  )
}

function textsOf(message: AiMessage): string[] {
  if (message.role === 'tool') return [message.content]
  if (typeof message.content === 'string') return [message.content]
  return message.content.flatMap((part) =>
    part.type === 'text' ? [part.text] : [],
  )
}

function hasImage(message: AiMessage): boolean {
  return (
    message.role === 'user' &&
    typeof message.content !== 'string' &&
    message.content.some((part) => part.type !== 'text')
  )
}

function appendSystem(system: string | undefined, extra: string): string {
  return system ? `${system}\n\n${extra}` : extra
}

/**
 * With other models to try, the failover is the retry, and the attempt that
 * lost (a timeout) is cancelled instead of being paid for in the background.
 */
function attemptRequest(
  request: AiChatRequest,
  target: AiCallTarget,
  list: AiCallTarget[],
  attempt: AbortController,
): AiChatRequest {
  const own = { ...request, model: target.model.model }
  if (list.length === 1) return own
  return {
    ...own,
    maxRetries: 0,
    signal: request.signal
      ? AbortSignal.any([request.signal, attempt.signal])
      : attempt.signal,
  }
}

export function createGuardedProvider(options: GuardedProviderOptions): {
  provider: AiProvider
  guard: AiCallGuard
} {
  let current = options.primary
  const vault = options.maskPii ? createPiiVault() : null
  const scanned = new Set<string>()
  const report: AiGuardReport = {
    piiCounts: emptyPiiCounts(),
    injection: { detected: false, signals: [], sources: [] },
    externalSources: [],
    failovers: [],
  }

  function readExternal(source: string): void {
    if (!report.externalSources.includes(source)) {
      report.externalSources.push(source)
    }
  }

  async function inspect(text: string, source: string): Promise<void> {
    if (!text || scanned.has(text)) return
    scanned.add(text)
    const scan = scanPromptInjection(text)
    let verdict = injectionVerdict(scan)
    if (verdict === 'suspicious' && options.classify) {
      verdict = (await options.classify(text)) ? 'detected' : 'clean'
      if (verdict === 'detected') scan.signals.push('classifier')
    }
    if (verdict !== 'detected') return
    report.injection.detected = true
    report.injection.signals = [
      ...new Set([...report.injection.signals, ...scan.signals]),
    ]
    if (!report.injection.sources.includes(source)) {
      report.injection.sources.push(source)
    }
    logger.warn('ai.prompt_injection_detected', {
      component: 'AiGuardrails',
      ...options.log,
      source,
      signals: scan.signals,
      score: scan.score,
    })
    options.onInjection?.({ signals: scan.signals, source })
  }

  async function prepare(request: AiChatRequest): Promise<AiChatRequest> {
    let untrustedSeen = false
    for (const block of extractUntrusted(request.system ?? '')) {
      untrustedSeen = true
      readExternal(block.source)
      await inspect(block.text, block.source)
    }
    for (const message of request.messages) {
      if (message.role === 'tool') {
        untrustedSeen = true
        if (isExternalToolResult(message.content)) readExternal('tool_result')
        await inspect(message.content, 'tool_result')
        continue
      }
      if (message.role === 'assistant') continue
      if (hasImage(message)) readExternal('image')
      for (const text of textsOf(message)) {
        for (const block of extractUntrusted(text)) {
          untrustedSeen = true
          readExternal(block.source)
          await inspect(block.text, block.source)
        }
      }
    }

    let system = request.system
    if (untrustedSeen || (request.tools && request.tools.length > 0)) {
      system = appendSystem(system, UNTRUSTED_CONTENT_POLICY)
    }
    if (!vault) return { ...request, system }

    const messages = request.messages.map((message): AiMessage => {
      if (message.role === 'tool') {
        return { ...message, content: vault.mask(message.content) }
      }
      if (message.role === 'assistant') {
        return {
          ...message,
          content: vault.mask(message.content),
          ...(message.toolCalls && {
            toolCalls: message.toolCalls.map((call) => ({
              ...call,
              arguments: mapStrings(call.arguments, vault.mask),
            })),
          }),
        }
      }
      return { ...message, content: maskContent(message.content, vault) }
    })
    system = system === undefined ? undefined : vault.mask(system)
    // Always, not once something was masked: a prompt that changes midway is
    // not read from the provider's cache.
    system = appendSystem(system, PII_MASKING_INSTRUCTION)
    report.piiCounts = vault.counts()
    return { ...request, system, messages }
  }

  function finishResponse(answer: AiChatResponse): AiChatResponse {
    const response = {
      ...answer,
      usage: withLongContextPrice(aiModelPricing(current.model), answer.usage),
    }
    if (!vault || vault.size() === 0) return response
    const toolCalls = response.toolCalls.map((call) => ({
      ...call,
      arguments: mapStrings(call.arguments, vault.unmask),
    }))
    return {
      ...response,
      text: vault.unmask(response.text),
      toolCalls,
      message: {
        ...response.message,
        content: vault.unmask(response.message.content),
        ...(response.message.toolCalls && {
          toolCalls: response.message.toolCalls.map((call) => ({
            ...call,
            arguments: mapStrings(call.arguments, vault.unmask),
          })),
        }),
      },
    }
  }

  /** Current model first; providers with an open breaker go last. */
  async function attempts(): Promise<AiCallTarget[]> {
    const all = [current, ...options.fallbacks].filter(
      (target, index, list) =>
        list.findIndex((t) => t.model.key === target.model.key) === index,
    )
    if (all.length === 1 || !options.breaker) return all
    const open = await Promise.all(
      all.map((target) => options.breaker?.isOpen(target.model.provider)),
    )
    return [
      ...all.filter((_, index) => !open[index]),
      ...all.filter((_, index) => open[index]),
    ]
  }

  function switchTo(target: AiCallTarget, reason: string) {
    if (target.model.key === current.model.key) return
    report.failovers.push({
      from: current.model.key,
      to: target.model.key,
      reason,
    })
    logger.warn('ai.failover', {
      component: 'AiGuardrails',
      ...options.log,
      from: current.model.key,
      to: target.model.key,
      reason,
    })
    current = target
    options.onModelChange?.(target.model)
  }

  async function onFailure(
    request: AiChatRequest,
    target: AiCallTarget,
    error: unknown,
    isLast: boolean,
  ): Promise<string> {
    // Cancelled by the caller: not an outage, and no other model should answer.
    if (request.signal?.aborted) throw error
    if (isLast || !isFailoverError(error)) throw error
    const reason = failoverReason(error)
    await options.breaker?.recordFailure(target.model.provider)
    logger.warn('ai.provider_call_failed', {
      component: 'AiGuardrails',
      ...options.log,
      model: target.model.key,
      reason,
    })
    return reason
  }

  const provider: AiProvider = {
    get id() {
      return current.provider.id
    },

    async chat(request) {
      const prepared = await prepare(request)
      const list = options.fallbacks.length > 0 ? await attempts() : [current]
      let reason = 'unavailable'
      // Ends by returning or by onFailure() rethrowing on the last model.
      for (let index = 0; ; index++) {
        const target = list[index]
        const attempt = new AbortController()
        try {
          const work = target.provider.chat(
            attemptRequest(prepared, target, list, attempt),
          )
          const response =
            list.length > 1
              ? await withTimeout(work, options.timeoutMs)
              : await work
          if (list.length > 1) {
            await options.breaker?.recordSuccess(target.model.provider)
          }
          switchTo(target, reason)
          return finishResponse(response)
        } catch (error) {
          attempt.abort()
          reason = await onFailure(
            prepared,
            target,
            error,
            index === list.length - 1,
          )
        }
      }
    },

    async *chatStream(request) {
      const prepared = await prepare(request)
      const list = options.fallbacks.length > 0 ? await attempts() : [current]
      let reason = 'unavailable'
      for (let index = 0; ; index++) {
        const target = list[index]
        const attempt = new AbortController()
        const iterator = target.provider
          .chatStream(attemptRequest(prepared, target, list, attempt))
          [Symbol.asyncIterator]()
        let first: IteratorResult<AiStreamChunk>
        try {
          const next = iterator.next()
          first =
            list.length > 1
              ? await withTimeout(next, options.timeoutMs)
              : await next
        } catch (error) {
          attempt.abort()
          void iterator.return?.()
          reason = await onFailure(
            prepared,
            target,
            error,
            index === list.length - 1,
          )
          continue
        }
        if (list.length > 1) {
          await options.breaker?.recordSuccess(target.model.provider)
        }
        switchTo(target, reason)

        // From the first chunk on, the answer belongs to this model.
        const unmasker = vault ? createStreamUnmasker(vault) : null
        let step = first
        while (!step.done) {
          const chunk = step.value
          if (chunk.type === 'text') {
            const delta = unmasker ? unmasker.push(chunk.delta) : chunk.delta
            if (delta) yield { type: 'text', delta }
          } else {
            const rest = unmasker?.flush()
            if (rest) yield { type: 'text', delta: rest }
            yield { type: 'done', response: finishResponse(chunk.response) }
          }
          step = await iterator.next()
        }
        return
      }
    },
  }

  return {
    provider,
    guard: {
      report,
      tainted: () => report.injection.detected,
    },
  }
}
