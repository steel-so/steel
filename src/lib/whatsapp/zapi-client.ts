import 'server-only'
import { logger } from '@/lib/axiom/logger'
import type {
  WhatsAppOutboundButtons,
  WhatsAppOutboundContact,
  WhatsAppOutboundEdit,
  WhatsAppOutboundMedia,
  WhatsAppOutboundReaction,
  WhatsAppOutboundText,
  WhatsAppQrCode,
  WhatsAppSendResult,
  ZapiProviderClient,
} from './types'

const ZAPI_BASE_URL = 'https://api.z-api.io'

export interface ZapiCredentials {
  instanceId: string
  token: string
  clientToken?: string
}

export async function zapiRequest<T>(
  credentials: ZapiCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${ZAPI_BASE_URL}/instances/${credentials.instanceId}/token/${credentials.token}${path}`
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(credentials.clientToken
        ? { 'Client-Token': credentials.clientToken }
        : {}),
      ...init?.headers,
    },
  })

  const body = await response.json().catch(() => null)

  if (!response.ok) {
    logger.error('whatsapp.zapi.request_failed', {
      // Phone numbers are personal data (LGPD): never log them in full.
      path: path.replace(/\d{8,}/g, (digits) => `${digits.slice(0, 4)}****`),
      status: response.status,
      body,
    })
    throw new Error(zapiErrorMessage(body, response.status))
  }

  return body as T
}

/**
 * pt-BR message for a failed Z-API call. Z-API reports the reason in `error`
 * (not `message`), and the most common one — the account's security token
 * not sent — gets an actionable explanation.
 */
export function zapiErrorMessage(body: unknown, status: number): string {
  const payload =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const reason =
    typeof payload.error === 'string'
      ? payload.error
      : typeof payload.message === 'string'
        ? payload.message
        : null
  if (reason && /client-token/i.test(reason)) {
    return 'A Z-API recusou a chamada: o Client-Token (token de segurança da conta) não foi informado ou está errado. Preencha o Client-Token na conexão.'
  }
  return reason
    ? `A Z-API recusou a chamada (${status}): ${reason}`
    : `Falha na requisição Z-API (${status})`
}

const MEDIA_ENDPOINT_BY_TYPE: Record<WhatsAppOutboundMedia['type'], string> = {
  image: '/send-image',
  audio: '/send-audio',
  video: '/send-video',
  document: '/send-document',
}

const MEDIA_PAYLOAD_KEY_BY_TYPE: Record<WhatsAppOutboundMedia['type'], string> =
  {
    image: 'image',
    audio: 'audio',
    video: 'video',
    document: 'document',
  }

/** Extensão do documento (a Z-API exige em `/send-document/{extensão}`). */
function documentExtension(fileName?: string, mediaUrl?: string): string {
  for (const source of [fileName, mediaUrl]) {
    const path = source?.split(/[?#]/)[0] ?? ''
    const last = path.split('/').pop() ?? ''
    const dot = last.lastIndexOf('.')
    if (dot > 0 && dot < last.length - 1) {
      const ext = last.slice(dot + 1).toLowerCase()
      if (/^[a-z0-9]{1,8}$/.test(ext) && ext !== 'bin') return ext
    }
  }
  return 'pdf'
}

/**
 * Z-API request for a message with buttons. Only reply buttons and no media:
 * `/send-button-list`; anything else (a link, an image): `/send-button-actions`
 * (REPLY and URL mixed — CALL never). Video/document media is not supported
 * by the button endpoints: the caller sends it first as its own message.
 */
export function buildZapiButtons(input: WhatsAppOutboundButtons): {
  path: string
  body: Record<string, unknown>
} {
  const image = input.media?.type === 'image' ? input.media.url : undefined
  const onlyReplies = input.buttons.every((b) => b.type === 'REPLY')
  if (onlyReplies && !image) {
    return {
      path: '/send-button-list',
      body: {
        phone: input.to,
        message: input.text,
        buttonList: {
          buttons: input.buttons.map((b) => ({ id: b.id, label: b.label })),
        },
      },
    }
  }
  return {
    path: '/send-button-actions',
    body: {
      phone: input.to,
      message: input.text,
      ...(image ? { image } : {}),
      buttonActions: input.buttons.map((b) =>
        b.type === 'URL'
          ? { id: b.id, type: 'URL', label: b.label, url: b.url }
          : { id: b.id, type: 'REPLY', label: b.label },
      ),
    },
  }
}

export function createZapiClient(
  credentials: ZapiCredentials,
): ZapiProviderClient {
  return {
    async sendText({
      to,
      text,
      quotedProviderMessageId,
      mentionedWaIds,
    }: WhatsAppOutboundText): Promise<WhatsAppSendResult> {
      const result = await zapiRequest<{ messageId: string }>(
        credentials,
        '/send-text',
        {
          method: 'POST',
          body: JSON.stringify({
            phone: to,
            message: text,
            ...(quotedProviderMessageId
              ? { messageId: quotedProviderMessageId }
              : {}),
            ...(mentionedWaIds?.length ? { mentioned: mentionedWaIds } : {}),
          }),
        },
      )
      return { providerMessageId: result.messageId }
    },

    async editText({
      to,
      providerMessageId,
      text,
    }: WhatsAppOutboundEdit): Promise<void> {
      await zapiRequest(credentials, '/send-text', {
        method: 'POST',
        body: JSON.stringify({
          phone: to,
          message: text,
          editMessageId: providerMessageId,
        }),
      })
    },

    async sendMedia({
      to,
      mediaUrl,
      caption,
      type,
      fileName,
      quotedProviderMessageId,
    }: WhatsAppOutboundMedia): Promise<WhatsAppSendResult> {
      const endpoint =
        type === 'document'
          ? `${MEDIA_ENDPOINT_BY_TYPE.document}/${documentExtension(fileName, mediaUrl)}`
          : MEDIA_ENDPOINT_BY_TYPE[type]
      const result = await zapiRequest<{ messageId: string }>(
        credentials,
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: to,
            [MEDIA_PAYLOAD_KEY_BY_TYPE[type]]: mediaUrl,
            // Áudio não tem legenda na Z-API.
            ...(caption && type !== 'audio' ? { caption } : {}),
            ...(fileName ? { fileName } : {}),
            ...(quotedProviderMessageId
              ? { messageId: quotedProviderMessageId }
              : {}),
          }),
        },
      )
      return { providerMessageId: result.messageId }
    },

    async sendTemplate(): Promise<WhatsAppSendResult> {
      throw new Error('Z-API não suporta templates de mensagem da Meta')
    },

    async sendContact({
      to,
      name,
      waId,
    }: WhatsAppOutboundContact): Promise<WhatsAppSendResult> {
      const result = await zapiRequest<{ messageId: string }>(
        credentials,
        '/send-contact',
        {
          method: 'POST',
          body: JSON.stringify({
            phone: to,
            contactName: name,
            contactPhone: waId,
          }),
        },
      )
      return { providerMessageId: result.messageId }
    },

    async sendButtons(
      input: WhatsAppOutboundButtons,
    ): Promise<WhatsAppSendResult> {
      const { path, body } = buildZapiButtons(input)
      const result = await zapiRequest<{ messageId: string }>(
        credentials,
        path,
        { method: 'POST', body: JSON.stringify(body) },
      )
      return { providerMessageId: result.messageId }
    },

    async sendReaction({
      to,
      providerMessageId,
      emoji,
    }: WhatsAppOutboundReaction): Promise<void> {
      await zapiRequest(credentials, '/send-reaction', {
        method: 'POST',
        body: JSON.stringify({
          phone: to,
          messageId: providerMessageId,
          reaction: emoji,
        }),
      })
    },

    async getConnectionStatus(): Promise<{ connected: boolean }> {
      const result = await zapiRequest<{ connected: boolean }>(
        credentials,
        '/status',
      )
      return { connected: Boolean(result.connected) }
    },

    async getQrCode(): Promise<WhatsAppQrCode> {
      const status = await zapiRequest<{ connected: boolean }>(
        credentials,
        '/status',
      )
      if (status.connected) return { status: 'connected' }

      const qr = await zapiRequest<{ value: string }>(
        credentials,
        '/qr-code/image',
      )
      return { status: 'awaiting_scan', qrCodeBase64: qr.value }
    },
  }
}

export interface ZapiContactInfo {
  name?: string
  phone: string
  imgUrl?: string
  about?: string
}

// Z-API-only: basic profile info for a contact (name, "about" status, and a
// photo URL). Meta's Cloud API has no equivalent — it only exposes the
// business's own profile, never an arbitrary customer's. Useful for name/
// about, but don't rely on `imgUrl` here for a fresh photo — Z-API's own
// docs note it can be a link WhatsApp already expired; use
// getZapiContactProfilePicture for that.
export async function getZapiContactInfo(
  credentials: ZapiCredentials,
  phone: string,
): Promise<ZapiContactInfo | null> {
  const result = await zapiRequest<ZapiContactInfo | null>(
    credentials,
    `/contacts/${encodeURIComponent(phone)}`,
  )
  return result
}

export interface ZapiPhonebookEntry {
  name?: string
  short?: string
  vname?: string
  notify?: string
  phone?: string
}

const ZAPI_PHONEBOOK_PAGE_SIZE = 100
const ZAPI_PHONEBOOK_MAX_PAGES = 500

// Z-API-only: every contact saved in the paired phone's address book.
// Meta's Cloud API cannot list a phone's contacts.
export async function listZapiPhonebook(
  credentials: ZapiCredentials,
): Promise<ZapiPhonebookEntry[]> {
  const all: ZapiPhonebookEntry[] = []
  for (let page = 1; page <= ZAPI_PHONEBOOK_MAX_PAGES; page++) {
    const batch = await zapiRequest<ZapiPhonebookEntry[] | null>(
      credentials,
      `/contacts?page=${page}&pageSize=${ZAPI_PHONEBOOK_PAGE_SIZE}`,
    )
    if (!batch || batch.length === 0) break
    all.push(...batch)
    if (batch.length < ZAPI_PHONEBOOK_PAGE_SIZE) break
  }
  return all
}

// Z-API-only: returns a fresh (non-expired) URL for the contact's current
// WhatsApp profile photo. This is the endpoint Z-API's own docs point to
// specifically for refreshing a photo link once the one from
// getZapiContactInfo's imgUrl (valid ~48h) has gone stale — note the path is
// `/profile-picture`, not nested under `/contacts/`.
export async function getZapiContactProfilePicture(
  credentials: ZapiCredentials,
  phone: string,
): Promise<string | null> {
  const result = await zapiRequest<{ link?: string } | null>(
    credentials,
    `/profile-picture?phone=${encodeURIComponent(phone)}`,
  )
  return result?.link ?? null
}

// ---------------------------------------------------------------------------
// "Tem zap?" — Z-API number check (list/base hygiene only)
//
// Z-API validates the number on every send, so this must NOT be used as a
// per-message pre-check; it exists to clean a contact base or a broadcast
// list. Meta's Cloud API has no equivalent endpoint, so this is Z-API only.
//   GET  /phone-exists/{phone}      -> [{ exists, phone, lid }]
//   POST /phone-exists-batch        -> [{ exists, inputPhone, outputPhone, lid }]
//        body { phones: string[] }, up to 50,000 per request on Z-API's side.
// ---------------------------------------------------------------------------

/** Numbers per batch call. Z-API accepts 50,000; we stay far below that. */
export const ZAPI_PHONE_CHECK_BATCH_SIZE = 1000
/** Pause between two batch calls, to be gentle with the instance. */
export const ZAPI_PHONE_CHECK_PAUSE_MS = 500
/** Wait before retrying a failed batch call once. */
export const ZAPI_PHONE_CHECK_RETRY_DELAY_MS = 2000

const ZAPI_PHONE_PATTERN = /^\d{10,15}$/

export interface ZapiPhoneCheck {
  /** Digits-only number as we sent it. */
  phone: string
  exists: boolean
  /** Number as WhatsApp formats it (e.g. Brazilian ninth digit). */
  outputPhone: string | null
  lid: string | null
}

export interface ZapiPhonesBatchResult {
  results: ZapiPhoneCheck[]
  /** Numbers whose chunk failed twice or that Z-API did not answer for. */
  failed: string[]
  /** Inputs that are not valid DDI+DDD+number phones (never sent). */
  invalid: string[]
}

export interface ZapiPhonesBatchOptions {
  batchSize?: number
  pauseMs?: number
  retryDelayMs?: number
  /**
   * Called before every chunk goes out (platform throttle). Returning false
   * skips the request: the chunk's numbers are reported in `failed`, i.e.
   * "not checked" — never as "no WhatsApp".
   */
  beforeChunk?: (size: number) => Promise<boolean> | boolean
  /** Called after every chunk, so callers can persist progress. */
  onChunk?: (chunk: {
    results: ZapiPhoneCheck[]
    failed: string[]
  }) => Promise<void> | void
}

const wait = (ms: number) =>
  ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : undefined

function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '')
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/** Single check. Returns null when Z-API answers with an unusable body. */
export async function checkZapiPhoneExists(
  credentials: ZapiCredentials,
  phone: string,
): Promise<ZapiPhoneCheck | null> {
  const digits = digitsOnly(phone)
  if (!ZAPI_PHONE_PATTERN.test(digits)) return null
  const body = await zapiRequest<unknown>(
    credentials,
    `/phone-exists/${encodeURIComponent(digits)}`,
  )
  const item = asRecord(Array.isArray(body) ? body[0] : body)
  if (!item || typeof item.exists !== 'boolean') return null
  return {
    phone: digits,
    exists: item.exists,
    outputPhone: optionalString(item.phone),
    lid: item.exists ? optionalString(item.lid) : null,
  }
}

async function postPhonesChunk(
  credentials: ZapiCredentials,
  phones: string[],
): Promise<{ results: ZapiPhoneCheck[]; unanswered: string[] }> {
  const body = await zapiRequest<unknown>(credentials, '/phone-exists-batch', {
    method: 'POST',
    body: JSON.stringify({ phones }),
  })
  if (!Array.isArray(body)) throw new Error('Resposta inesperada da Z-API')

  const byPhone = new Map<string, ZapiPhoneCheck>()
  body.forEach((raw, index) => {
    const item = asRecord(raw)
    if (!item || typeof item.exists !== 'boolean') return
    // Prefer the echoed input; fall back to position when it is absent.
    const input =
      typeof item.inputPhone === 'string'
        ? digitsOnly(item.inputPhone)
        : body.length === phones.length
          ? phones[index]
          : null
    if (!input) return
    byPhone.set(input, {
      phone: input,
      exists: item.exists,
      outputPhone: optionalString(item.outputPhone),
      lid: item.exists ? optionalString(item.lid) : null,
    })
  })

  const results: ZapiPhoneCheck[] = []
  const unanswered: string[] = []
  for (const phone of phones) {
    const found = byPhone.get(phone)
    if (found) results.push(found)
    else unanswered.push(phone)
  }
  return { results, unanswered }
}

/**
 * Batch check, chunked and paced. Numbers are normalized to digits and
 * de-duplicated; invalid ones are reported, never sent. A chunk that fails is
 * retried once, then its numbers are reported in `failed` while the remaining
 * chunks still run (partial failure tolerated).
 */
export async function checkZapiPhonesBatch(
  credentials: ZapiCredentials,
  phones: string[],
  options: ZapiPhonesBatchOptions = {},
): Promise<ZapiPhonesBatchResult> {
  const batchSize = options.batchSize ?? ZAPI_PHONE_CHECK_BATCH_SIZE
  const pauseMs = options.pauseMs ?? ZAPI_PHONE_CHECK_PAUSE_MS
  const retryDelayMs = options.retryDelayMs ?? ZAPI_PHONE_CHECK_RETRY_DELAY_MS

  const valid: string[] = []
  const invalid: string[] = []
  const seen = new Set<string>()
  for (const raw of phones) {
    const digits = digitsOnly(raw)
    if (!ZAPI_PHONE_PATTERN.test(digits)) {
      invalid.push(raw)
      continue
    }
    if (seen.has(digits)) continue
    seen.add(digits)
    valid.push(digits)
  }

  const results: ZapiPhoneCheck[] = []
  const failed: string[] = []
  for (let start = 0; start < valid.length; start += batchSize) {
    if (start > 0) await wait(pauseMs)
    const chunk = valid.slice(start, start + batchSize)

    let answered: { results: ZapiPhoneCheck[]; unanswered: string[] }
    const allowed = options.beforeChunk
      ? await options.beforeChunk(chunk.length)
      : true
    try {
      if (!allowed) throw new Error('Chunk skipped by the throttle')
      try {
        answered = await postPhonesChunk(credentials, chunk)
      } catch {
        await wait(retryDelayMs)
        answered = await postPhonesChunk(credentials, chunk)
      }
    } catch (error) {
      logger.warn('whatsapp.zapi.phone_check_chunk_failed', {
        size: chunk.length,
        reason: error instanceof Error ? error.message : 'unknown',
      })
      answered = { results: [], unanswered: chunk }
    }

    results.push(...answered.results)
    failed.push(...answered.unanswered)
    await options.onChunk?.({
      results: answered.results,
      failed: answered.unanswered,
    })
  }

  return { results, failed, invalid }
}

// ---------------------------------------------------------------------------
// Instance management (platform verification line, ADR 0069)
//   GET /status      -> { connected, smartphoneConnected, error? }
//   GET /device      -> { phone, name, device: {...} }  (only once paired)
//   GET /disconnect  -> { value: true }
//   GET /restart     -> { value: true }
// ---------------------------------------------------------------------------

export interface ZapiInstanceStatus {
  connected: boolean
  /** Reason Z-API gives while not connected (e.g. "You are not connected."). */
  error: string | null
}

export async function getZapiInstanceStatus(
  credentials: ZapiCredentials,
): Promise<ZapiInstanceStatus> {
  const body = await zapiRequest<unknown>(credentials, '/status')
  const item = asRecord(body)
  return {
    connected: item?.connected === true,
    error: optionalString(item?.error),
  }
}

/** Digits of the number paired to the instance, or null when unknown. */
export async function getZapiInstancePhone(
  credentials: ZapiCredentials,
): Promise<string | null> {
  const body = await zapiRequest<unknown>(credentials, '/device')
  const phone = optionalString(asRecord(body)?.phone)
  const digits = phone ? digitsOnly(phone) : ''
  return digits.length > 0 ? digits : null
}

/** Unpairs the phone: the instance needs a new QR scan afterwards. */
export async function disconnectZapiInstance(
  credentials: ZapiCredentials,
): Promise<void> {
  await zapiRequest<unknown>(credentials, '/disconnect')
}

/** Restarts the instance session (keeps the pairing when it is healthy). */
export async function restartZapiInstance(
  credentials: ZapiCredentials,
): Promise<void> {
  await zapiRequest<unknown>(credentials, '/restart')
}
