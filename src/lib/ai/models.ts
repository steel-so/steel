/**
 * Catálogo de provedores/modelos de IA oferecidos pela plataforma. Módulo
 * isomórfico (sem SDK, sem env) — importado pelo schema Zod, pelos services
 * e pela UI de ajustes. Um modelo é identificado por uma `AiModelKey` no
 * formato `"<provider>:<model>"`, que é o valor persistido no banco.
 */
export const AI_PROVIDERS = ['openai', 'anthropic'] as const
export type AiProviderId = (typeof AI_PROVIDERS)[number]

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)',
}

/** Funcionalidades de produto que consomem IA. */
export const AI_FEATURES = [
  'CRM_ASSISTANT',
  'WHATSAPP_REPLY',
  'WHATSAPP_SENTIMENT',
] as const
export type AiFeature = (typeof AI_FEATURES)[number]

export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  CRM_ASSISTANT: 'Steel AI (assistente)',
  WHATSAPP_REPLY: 'Resposta automática do WhatsApp',
  WHATSAPP_SENTIMENT: 'Análise de sentimento do WhatsApp',
}

/** Provider list price in US$ per 1 million tokens. */
export interface AiModelPricing {
  inputUsdPer1M: number
  outputUsdPer1M: number
  /** Price of input tokens served from the provider cache, when it reports them. */
  cachedInputUsdPer1M?: number
  /** Price of input tokens written to the provider cache, when it charges them. */
  cacheWriteUsdPer1M?: number
  /** A call with more input than this pays more for all its tokens. */
  longContext?: { aboveInputTokens: number; input: number; output: number }
}

export interface AiModelDefinition {
  key: string
  provider: AiProviderId
  model: string
  label: string
  /** Absent only for definitions built outside the catalog (tests, legacy). */
  pricing?: AiModelPricing
  /** The model accepts a reasoning effort (low / medium / high). */
  reasoningEffort?: boolean
  /** The model can answer without reasoning. */
  reasoningOff?: boolean
}

/** Closed list of reasoning efforts an agent may ask for. */
export const AI_REASONING_EFFORTS = ['low', 'medium', 'high'] as const
export type AiReasoningEffort = (typeof AI_REASONING_EFFORTS)[number]

export const AI_REASONING_EFFORT_LABELS: Record<AiReasoningEffort, string> = {
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
}

/*
 * Prices (standard tier, text, US$ per 1M tokens), OpenAI checked on
 * 2026-12-29 and Anthropic on 2026-10-06:
 * - OpenAI: https://developers.openai.com/api/docs/pricing ("short context"
 *   input / cached input / cache write / output).
 * - Anthropic: platform.claude.com pricing (model table cached 2026-09-25 in
 *   the official claude-api reference); cache reads cost 0.1x the input and
 *   writes 1.25x (5 minutes).
 * Update this table when a provider changes prices — `AiUsage.costUsd` is
 * frozen at call time, so past usage keeps the price it was charged with.
 */
const OPENAI_LONG_CONTEXT = {
  aboveInputTokens: 272_000,
  input: 2,
  output: 1.5,
} as const

export const AI_MODEL_CATALOG = [
  {
    key: 'openai:gpt-6-luna',
    provider: 'openai',
    model: 'gpt-6-luna',
    reasoningEffort: true,
    reasoningOff: true,
    label: 'GPT-6 Luna',
    pricing: {
      inputUsdPer1M: 0.1,
      outputUsdPer1M: 0.5,
      cachedInputUsdPer1M: 0.01,
      cacheWriteUsdPer1M: 0.125,
      longContext: OPENAI_LONG_CONTEXT,
    },
  },
  {
    key: 'openai:gpt-6.1-terra',
    provider: 'openai',
    model: 'gpt-6.1-terra',
    reasoningEffort: true,
    reasoningOff: true,
    label: 'GPT-6.1 Terra',
    pricing: {
      inputUsdPer1M: 1,
      outputUsdPer1M: 5,
      cachedInputUsdPer1M: 0.05,
      cacheWriteUsdPer1M: 1.25,
      longContext: OPENAI_LONG_CONTEXT,
    },
  },
  {
    key: 'openai:gpt-6.2-sol',
    provider: 'openai',
    model: 'gpt-6.2-sol',
    reasoningEffort: true,
    label: 'GPT-6.2 Sol',
    pricing: {
      inputUsdPer1M: 2,
      outputUsdPer1M: 10,
      cachedInputUsdPer1M: 0.1,
      cacheWriteUsdPer1M: 2.5,
      longContext: OPENAI_LONG_CONTEXT,
    },
  },
  {
    key: 'anthropic:claude-haiku-4-5',
    provider: 'anthropic',
    model: 'claude-haiku-4-5',
    label: 'Claude Haiku 4.5',
    pricing: {
      inputUsdPer1M: 1,
      outputUsdPer1M: 5,
      cachedInputUsdPer1M: 0.1,
      cacheWriteUsdPer1M: 1.25,
    },
  },
  {
    key: 'anthropic:claude-sonnet-5',
    provider: 'anthropic',
    model: 'claude-sonnet-5',
    reasoningEffort: true,
    reasoningOff: true,
    label: 'Claude Sonnet 5',
    pricing: {
      inputUsdPer1M: 2,
      outputUsdPer1M: 10,
      cachedInputUsdPer1M: 0.2,
      cacheWriteUsdPer1M: 2.5,
    },
  },
  {
    key: 'anthropic:claude-opus-5',
    provider: 'anthropic',
    model: 'claude-opus-5',
    reasoningEffort: true,
    reasoningOff: true,
    label: 'Claude Opus 5',
    pricing: {
      inputUsdPer1M: 5,
      outputUsdPer1M: 25,
      cachedInputUsdPer1M: 0.5,
      cacheWriteUsdPer1M: 6.25,
    },
  },
] as const satisfies readonly AiModelDefinition[]

export type AiModelKey = (typeof AI_MODEL_CATALOG)[number]['key']

export const AI_MODEL_KEYS = AI_MODEL_CATALOG.map((m) => m.key) as [
  AiModelKey,
  ...AiModelKey[],
]

/**
 * @deprecated Old fixed cost rule (1000 tokens = US$ 4,00), replaced by the
 * per-model price × platform margin (ADR 0019). Only the default of the
 * legacy `usd_per_1k_tokens` column.
 */
export const DEFAULT_USD_PER_1K_TOKENS = 4

/**
 * Pricing for a model outside the catalog (removed from it, or a call
 * built by hand): the most expensive catalog price, so an unknown model is
 * never under-charged.
 */
export const FALLBACK_AI_MODEL_PRICING: AiModelPricing = AI_MODEL_CATALOG.map(
  (m): AiModelPricing => m.pricing,
).reduce((max, p) =>
  p.inputUsdPer1M + p.outputUsdPer1M > max.inputUsdPer1M + max.outputUsdPer1M
    ? p
    : max,
)

/** Default platform margin over the provider price (1 = at cost). */
export const DEFAULT_AI_COST_MARGIN = 1
export const MIN_AI_COST_MARGIN = 0.1
export const MAX_AI_COST_MARGIN = 100

/**
 * Cota mensal padrão por workspace: US$ 50,00 de custo real (preço do
 * provedor × margem da plataforma). O admin do workspace pode alterar em
 * Ajustes > Steel IA.
 */
export const DEFAULT_MONTHLY_QUOTA_USD = 50

/** Teto aceito para a cota configurável (evita valores absurdos por engano). */
export const MAX_MONTHLY_QUOTA_USD = 1_000_000

const CATALOG_BY_KEY = new Map<string, AiModelDefinition>(
  AI_MODEL_CATALOG.map((m) => [m.key, m]),
)

export function findAiModel(key: string): AiModelDefinition | undefined {
  return CATALOG_BY_KEY.get(key)
}

export function isAiModelKey(key: string): key is AiModelKey {
  return CATALOG_BY_KEY.has(key)
}

/** Price of a model: catalog first, then its own, then the fallback. */
export function aiModelPricing(model: {
  key: string
  pricing?: AiModelPricing
}): AiModelPricing {
  return (
    CATALOG_BY_KEY.get(model.key)?.pricing ??
    model.pricing ??
    FALLBACK_AI_MODEL_PRICING
  )
}

/*
 * Task classes (ADR 0042): every AI feature belongs to one, and each class
 * has its own model — cheap and fast for classification, strong for the
 * assistant and the agents. The workspace picks the model of each class;
 * the global admin sets the defaults for workspaces that did not.
 */
export const AI_TASK_CLASSES = [
  'CLASSIFICATION',
  'CONVERSATION',
  'ASSISTANT',
  'AGENT',
] as const
export type AiTaskClass = (typeof AI_TASK_CLASSES)[number]

export const AI_TASK_CLASS_LABELS: Record<AiTaskClass, string> = {
  CLASSIFICATION: 'Classificação (sentimento, triagem, proteções)',
  CONVERSATION: 'Atendimento automático (WhatsApp e pré-atendimento)',
  ASSISTANT: 'Assistente (Steel AI, copiloto, Wiki, CRM)',
  AGENT: 'Steel Agents',
}

/** Platform default of each task class, for workspaces that did not choose. */
export const DEFAULT_AI_TASK_MODELS: Record<AiTaskClass, AiModelKey> = {
  CLASSIFICATION: 'openai:gpt-6-luna',
  CONVERSATION: 'openai:gpt-6-luna',
  ASSISTANT: 'openai:gpt-6.1-terra',
  AGENT: 'openai:gpt-6.1-terra',
}

export type AiModelTier = 'fast' | 'strong'

/** Tier of each catalog model: the failover prefers one of the same tier. */
export const AI_MODEL_TIER: Record<AiModelKey, AiModelTier> = {
  'openai:gpt-6-luna': 'fast',
  'openai:gpt-6.1-terra': 'strong',
  'openai:gpt-6.2-sol': 'strong',
  'anthropic:claude-haiku-4-5': 'fast',
  'anthropic:claude-sonnet-5': 'strong',
  'anthropic:claude-opus-5': 'strong',
}

export const AI_TASK_CLASS_TIER: Record<AiTaskClass, AiModelTier> = {
  CLASSIFICATION: 'fast',
  CONVERSATION: 'fast',
  ASSISTANT: 'strong',
  AGENT: 'strong',
}

/**
 * How long one provider call of each class may take before it counts as a
 * failure and the failover tries the next model. For a streamed answer it
 * bounds the wait for the first chunk.
 */
export const AI_TASK_TIMEOUT_MS: Record<AiTaskClass, number> = {
  CLASSIFICATION: 30_000,
  CONVERSATION: 60_000,
  ASSISTANT: 120_000,
  AGENT: 120_000,
}

/** Whether the catalog model `key` ("<provider>:<model>") takes an effort. */
export function aiModelSupportsEffort(key: string): boolean {
  return CATALOG_BY_KEY.get(key)?.reasoningEffort === true
}

/** Up to this output cap, a call is sized for the visible answer alone. */
export const SHORT_OUTPUT_MAX_TOKENS = 4_000
/** Extra output for a short call to a model that always reasons. */
export const REASONING_RESERVE_TOKENS = 2_000

/**
 * How a call to `key` reasons and how much it may write. The provider counts
 * reasoning inside the output cap, so a short call answers without it: it
 * could otherwise end before the first visible word.
 */
export function aiReasoningPlan(
  key: string,
  request: { reasoningEffort?: AiReasoningEffort; maxTokens?: number },
): { effort?: AiReasoningEffort | 'off'; maxTokens?: number } {
  const { reasoningEffort: effort, maxTokens } = request
  if (!aiModelSupportsEffort(key)) return { maxTokens }
  if (effort) return { effort, maxTokens }
  if (!maxTokens || maxTokens > SHORT_OUTPUT_MAX_TOKENS) return { maxTokens }
  return CATALOG_BY_KEY.get(key)?.reasoningOff
    ? { effort: 'off', maxTokens }
    : { effort: 'low', maxTokens: maxTokens + REASONING_RESERVE_TOKENS }
}

/** Efforts the catalog model `key` accepts; empty when it takes none. */
export function aiModelEffortLevels(key: string): readonly AiReasoningEffort[] {
  return aiModelSupportsEffort(key) ? AI_REASONING_EFFORTS : []
}

export function isAiReasoningEffort(
  value: unknown,
): value is AiReasoningEffort {
  return (AI_REASONING_EFFORTS as readonly unknown[]).includes(value)
}
