import type { AiModelPricing } from './models'
import type { AiUsageTokens } from './types'

/**
 * Matemática da cota de IA (pura, sem I/O). Regra de custo (ADR 0019):
 * custo = (entrada fora do cache × preço de entrada + entrada lida do cache ×
 * preço de leitura + entrada gravada no cache × preço de gravação + saída ×
 * preço de saída) / 1.000.000 × margem da plataforma, com o preço oficial do
 * modelo (`AI_MODEL_CATALOG`).
 */

/** Arredonda para 6 casas (precisão da coluna `ai_usage.cost_usd`). */
function roundMicros(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

/** Cache reads and writes are disjoint subsets of `inputTokens`. */
function listPrice(pricing: AiModelPricing, usage: AiUsageTokens) {
  const input = Math.max(0, usage.inputTokens)
  const cached = Math.min(input, Math.max(0, usage.cachedInputTokens ?? 0))
  const written = Math.min(
    input - cached,
    Math.max(0, usage.cacheWriteInputTokens ?? 0),
  )
  const writePrice = pricing.cacheWriteUsdPer1M ?? pricing.inputUsdPer1M
  const cachedPrice = pricing.cachedInputUsdPer1M ?? pricing.inputUsdPer1M
  return {
    inputUsd:
      ((input - cached - written) * pricing.inputUsdPer1M +
        cached * cachedPrice +
        written * writePrice) /
      1_000_000,
    outputUsd:
      (Math.max(0, usage.outputTokens) * pricing.outputUsdPer1M) / 1_000_000,
  }
}

/**
 * Real cost in US$ of one call or of a total. Cache tokens without a price of
 * their own are billed as regular input.
 */
export function priceAiUsage(
  pricing: AiModelPricing,
  usage: AiUsageTokens,
  margin = 1,
): number {
  const { inputUsd, outputUsd } = listPrice(pricing, usage)
  return roundMicros(
    (inputUsd + outputUsd + (usage.longContextUsd ?? 0)) * Math.max(0, margin),
  )
}

/** Usage of ONE call, with what the long-context price adds to it. */
export function withLongContextPrice(
  pricing: AiModelPricing,
  usage: AiUsageTokens,
): AiUsageTokens {
  const tier = pricing.longContext
  if (!tier || usage.inputTokens <= tier.aboveInputTokens) return usage
  const { inputUsd, outputUsd } = listPrice(pricing, usage)
  return {
    ...usage,
    longContextUsd: inputUsd * (tier.input - 1) + outputUsd * (tier.output - 1),
  }
}

/** Adds one provider call's usage to a running total (in place). */
export function addAiUsage(total: AiUsageTokens, delta: AiUsageTokens): void {
  total.inputTokens += delta.inputTokens
  total.outputTokens += delta.outputTokens
  if (delta.cachedInputTokens) {
    total.cachedInputTokens =
      (total.cachedInputTokens ?? 0) + delta.cachedInputTokens
  }
  if (delta.cacheWriteInputTokens) {
    total.cacheWriteInputTokens =
      (total.cacheWriteInputTokens ?? 0) + delta.cacheWriteInputTokens
  }
  if (delta.longContextUsd) {
    total.longContextUsd = (total.longContextUsd ?? 0) + delta.longContextUsd
  }
}

/** Início do ciclo mensal (1º dia do mês corrente, 00:00 UTC). */
export function currentPeriodStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

/**
 * A cota é checada antes da chamada: bloqueia quando o consumido já
 * alcançou a cota. A chamada em andamento pode ultrapassar um pouco o
 * limite (o custo só é conhecido depois da resposta) — aceitável.
 */
export function isQuotaExceeded(usedUsd: number, quotaUsd: number): boolean {
  return usedUsd >= quotaUsd
}

export function remainingUsd(usedUsd: number, quotaUsd: number): number {
  return Math.max(0, Math.round((quotaUsd - usedUsd) * 100) / 100)
}
