import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import {
  AI_SDK_PROVIDERS,
  ANTHROPIC_API_KEY,
  OPENAI_API_KEY,
} from '@/lib/env/server'
import { createAnthropicProvider } from './anthropic-provider'
import type { AiProviderId } from './models'
import { createOpenAiProvider } from './openai-provider'
import {
  createSdkAnthropicProvider,
  createSdkOpenAiProvider,
} from './sdk-provider'
import type { AiProvider } from './types'

export * from './models'
export * from './types'

/**
 * Chaves de API são da plataforma (env), não do workspace. Um provedor sem
 * chave configurada aparece como indisponível nos ajustes e nunca é
 * resolvido para uma chamada.
 */
export function isAiProviderConfigured(provider: AiProviderId): boolean {
  return provider === 'openai'
    ? Boolean(OPENAI_API_KEY)
    : Boolean(ANTHROPIC_API_KEY)
}

/** Providers already moved to the AI SDK adapters (`AI_SDK_PROVIDERS`). */
function usesAiSdk(provider: AiProviderId): boolean {
  return (AI_SDK_PROVIDERS ?? '')
    .split(',')
    .some((name) => name.trim() === provider)
}

function createProvider(provider: AiProviderId): AiProvider {
  const sdk = usesAiSdk(provider)
  if (provider === 'openai') {
    const apiKey = OPENAI_API_KEY as string
    return sdk
      ? createSdkOpenAiProvider({ apiKey })
      : createOpenAiProvider(new OpenAI({ apiKey }))
  }
  const apiKey = ANTHROPIC_API_KEY as string
  return sdk
    ? createSdkAnthropicProvider({ apiKey })
    : createAnthropicProvider(new Anthropic({ apiKey }))
}

const cache = new Map<AiProviderId, AiProvider>()

/** Retorna o adaptador do provedor, ou `null` se a chave não estiver configurada. */
export function getAiProvider(provider: AiProviderId): AiProvider | null {
  if (!isAiProviderConfigured(provider)) return null
  const cached = cache.get(provider)
  if (cached) return cached

  const instance = createProvider(provider)
  cache.set(provider, instance)
  return instance
}

/**
 * Client OpenAI cru, só para o que não tem equivalente no Claude
 * (transcrição de áudio na resposta automática do WhatsApp).
 */
export function getOpenAiClient(): OpenAI | null {
  return OPENAI_API_KEY ? new OpenAI({ apiKey: OPENAI_API_KEY }) : null
}
