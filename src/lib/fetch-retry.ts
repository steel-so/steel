/** Tentativas extras após um 429, além da primeira chamada. */
export const RATE_LIMIT_MAX_RETRIES = 3

const BASE_BACKOFF_MS = 1_000
const MAX_WAIT_MS = 15_000

/** Espera antes da nova tentativa: `Retry-After` quando existe, senão backoff. */
export function rateLimitDelayMs(
  attempt: number,
  retryAfter: string | null,
): number {
  const seconds = Number(retryAfter)
  if (retryAfter && Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1_000, MAX_WAIT_MS)
  }
  return Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_WAIT_MS)
}

function isIdempotent(init?: RequestInit): boolean {
  const method = (init?.method ?? 'GET').toUpperCase()
  return method === 'GET' || method === 'HEAD'
}

/**
 * `fetch` que repete leituras (GET/HEAD) respondidas com 429, até
 * `RATE_LIMIT_MAX_RETRIES` vezes, respeitando `Retry-After`. Escritas e
 * outros status passam direto: quem chama decide o que fazer com o erro.
 */
export async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  let res = await fetch(input, init)
  if (!isIdempotent(init)) return res
  for (
    let attempt = 0;
    res.status === 429 && attempt < RATE_LIMIT_MAX_RETRIES;
    attempt++
  ) {
    const wait = rateLimitDelayMs(attempt, res.headers.get('Retry-After'))
    await new Promise((resolve) => setTimeout(resolve, wait))
    res = await fetch(input, init)
  }
  return res
}
