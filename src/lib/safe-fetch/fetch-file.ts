import {
  fetchFailureOf,
  openUntrustedUrl,
  type Resolver,
  readCappedBody,
  type SafeFetchFailure,
  type Transport,
} from './fetch-html'

/**
 * Download of a file from an address the server does not control, under the
 * same URL policy as `fetchHtml`. A file over the limit is refused, not cut.
 */

export const SAFE_FILE_TIMEOUT_MS = 60_000
export const SAFE_FILE_MAX_BYTES = 100 * 1024 * 1024

export type SafeFileResult =
  | { ok: true; body: Buffer; contentType: string }
  | { ok: false; reason: SafeFetchFailure | 'too_large'; status?: number }

export async function fetchFile(
  rawUrl: string,
  options: {
    headers?: Record<string, string>
    transport?: Transport
    resolver?: Resolver
    timeoutMs?: number
    maxBytes?: number
  } = {},
): Promise<SafeFileResult> {
  const signal = AbortSignal.timeout(options.timeoutMs ?? SAFE_FILE_TIMEOUT_MS)
  const opened = await openUntrustedUrl(rawUrl, {
    signal,
    transport: options.transport,
    resolver: options.resolver,
    headers: {
      accept: '*/*',
      'accept-encoding': 'identity',
      'user-agent': 'Steel/1.0',
      ...options.headers,
    },
  })
  if (!opened.ok) return opened

  try {
    const { bytes, truncated } = await readCappedBody(
      opened.response,
      options.maxBytes ?? SAFE_FILE_MAX_BYTES,
    )
    if (truncated) return { ok: false, reason: 'too_large' }
    return {
      ok: true,
      body: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
      contentType:
        opened.response.headers['content-type'] ?? 'application/octet-stream',
    }
  } catch (cause) {
    return { ok: false, reason: fetchFailureOf(cause, signal) }
  }
}
