import 'server-only'
import { logger } from '@/lib/axiom/logger'
import type {
  WhatsAppOutboundButtons,
  WhatsAppOutboundContact,
  WhatsAppOutboundFlow,
  WhatsAppOutboundList,
  WhatsAppOutboundMedia,
  WhatsAppOutboundReaction,
  WhatsAppOutboundTemplate,
  WhatsAppOutboundText,
  WhatsAppProviderClient,
  WhatsAppSendResult,
} from './types'

const META_GRAPH_VERSION = 'v26.0'
export const META_GRAPH_BASE_URL = `https://graph.facebook.com/${META_GRAPH_VERSION}`

export interface MetaCredentials {
  phoneNumberId: string
  wabaId: string
  accessToken: string
}

/** Error of a Graph API call: the message plus the codes callers classify. */
export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
  ) {
    super(message)
    this.name = 'MetaApiError'
  }
}

export async function metaRequest<T>(
  credentials: MetaCredentials,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${META_GRAPH_BASE_URL}${path}`
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      Authorization: `Bearer ${credentials.accessToken}`,
      ...init?.headers,
    },
  })

  const body = await response.json().catch(() => null)

  if (!response.ok) {
    logger.error('whatsapp.meta.request_failed', {
      path,
      status: response.status,
      body,
    })
    // 131062: this message type cannot go to a BSUID recipient.
    if (body?.error?.code === 131062) {
      throw new MetaApiError(
        'Este tipo de mensagem não pode ser enviado a um contato sem telefone (usuário com username)',
        response.status,
        131062,
      )
    }
    throw new MetaApiError(
      body?.error?.message ??
        `Falha na requisição Meta API (${response.status})`,
      response.status,
      typeof body?.error?.code === 'number' ? body.error.code : undefined,
    )
  }

  return body as T
}

const PHONE_HEALTH_FIELDS =
  'display_phone_number,verified_name,status,code_verification_status,health_status'

interface MetaPhoneHealth {
  status?: string
  health_status?: {
    can_send_message?: string
    entities?: {
      can_send_message?: string
      errors?: { error_code?: number; error_description?: string }[]
    }[]
  }
}

/** Result of checking a number against the Graph API. */
export interface WhatsAppConnectionCheck {
  connected: boolean
  /** The check itself failed (bad token, Graph down, number blocked). */
  failed?: boolean
  /** pt-BR reason shown on the connection when it is not usable. */
  error?: string | null
}

/** pt-BR message for the Meta health error codes we know customers hit. */
const META_HEALTH_ERRORS: Record<number, string> = {
  141000:
    'O número não está registrado na Cloud API da Meta. Registre o número (ou reconecte pela Meta) e tente de novo.',
  141006:
    'A conta do WhatsApp Business está sem forma de pagamento. Cadastre uma no Gerenciador da Meta.',
  141008: 'A conta do WhatsApp Business está restrita pela Meta.',
}

/**
 * Turns the phone-number `status` and `health_status` into a usable /
 * not-usable verdict with a pt-BR reason.
 */
export function evaluateMetaPhoneHealth(
  phone: MetaPhoneHealth,
): WhatsAppConnectionCheck {
  const errors = (phone.health_status?.entities ?? []).flatMap(
    (entity) => entity.errors ?? [],
  )
  const known = errors.find(
    (e) => e.error_code !== undefined && META_HEALTH_ERRORS[e.error_code],
  )
  const reason = known?.error_code
    ? META_HEALTH_ERRORS[known.error_code]
    : (errors[0]?.error_description ?? null)
  const blocked = phone.health_status?.can_send_message === 'BLOCKED'
  const status = phone.status ?? 'UNKNOWN'

  if (
    blocked ||
    ['BANNED', 'RESTRICTED', 'FLAGGED', 'DELETED'].includes(status)
  ) {
    return {
      connected: false,
      failed: true,
      error: reason ?? `A Meta bloqueou o número (status ${status}).`,
    }
  }
  if (status === 'CONNECTED') return { connected: true, error: null }
  return {
    connected: false,
    error:
      reason ??
      'O número ainda não está ativo na Cloud API da Meta (aguardando registro ou verificação).',
  }
}

/** Body limit of an interactive message on the Cloud API. */
export const META_INTERACTIVE_BODY_MAX = 1024

/**
 * Interactive message for a quick reply with buttons. Reply buttons go as
 * `interactive.type=button`; a lone link as `cta_url`. Meta cannot mix reply
 * and link buttons outside templates, so links that don't fit are appended
 * to the body text (the UI says so).
 */
export function buildMetaInteractive(input: WhatsAppOutboundButtons): {
  interactive: Record<string, unknown>
  body: string
} {
  const replies = input.buttons.filter((b) => b.type === 'REPLY')
  const links = input.buttons.filter((b) => b.type === 'URL')
  const ctaLink = replies.length === 0 ? links[0] : undefined
  const appended = links.filter((link) => link !== ctaLink)
  const body = [
    input.text,
    ...appended.map((link) => `${link.label}: ${link.url}`),
  ].join('\n\n')
  const header = input.media
    ? {
        type: input.media.type,
        [input.media.type]: {
          link: input.media.url,
          ...(input.media.type === 'document' && input.media.fileName
            ? { filename: input.media.fileName }
            : {}),
        },
      }
    : undefined

  const interactive: Record<string, unknown> = ctaLink
    ? {
        type: 'cta_url',
        body: { text: body },
        action: {
          name: 'cta_url',
          parameters: { display_text: ctaLink.label, url: ctaLink.url },
        },
      }
    : {
        type: 'button',
        body: { text: body },
        action: {
          buttons: replies.map((reply) => ({
            type: 'reply',
            reply: { id: reply.id, title: reply.label },
          })),
        },
      }
  if (header) interactive.header = header
  return { interactive, body }
}

/** Row title / description / button limits of an interactive list. */
export const META_LIST_TITLE_MAX = 24
export const META_LIST_DESCRIPTION_MAX = 72
export const META_LIST_BUTTON_MAX = 20
export const META_LIST_ROWS_MAX = 10

/**
 * Interactive list message (`interactive.type=list`): one section with up to
 * 10 rows. Titles over 24 characters are cut and the full text moves to the
 * row description, so a long option never goes out unreadable.
 */
export function buildMetaListMessage(
  input: WhatsAppOutboundList,
): Record<string, unknown> {
  const rows = input.rows.slice(0, META_LIST_ROWS_MAX).map((row) => {
    const long = row.title.length > META_LIST_TITLE_MAX
    const description = row.description ?? (long ? row.title : undefined)
    return {
      id: row.id,
      title: long
        ? `${row.title.slice(0, META_LIST_TITLE_MAX - 1).trimEnd()}…`
        : row.title,
      ...(description
        ? { description: description.slice(0, META_LIST_DESCRIPTION_MAX) }
        : {}),
    }
  })
  return {
    type: 'list',
    body: { text: input.text },
    action: {
      button: input.buttonLabel.slice(0, META_LIST_BUTTON_MAX),
      sections: [{ title: 'Opções', rows }],
    },
  }
}

/**
 * Interactive message that opens a Flow. `mode: 'draft'` lets the team test a
 * flow that is not published yet.
 */
export function buildMetaFlowMessage(
  input: WhatsAppOutboundFlow,
): Record<string, unknown> {
  return {
    type: 'flow',
    body: { text: input.bodyText },
    action: {
      name: 'flow',
      parameters: {
        flow_message_version: '3',
        flow_token: input.flowToken,
        flow_id: input.flowId,
        flow_cta: input.ctaLabel,
        flow_action: 'navigate',
        flow_action_payload: {
          screen: input.screen,
          // Meta rejects an empty `data` object, so it only goes when filled.
          ...(input.data && Object.keys(input.data).length > 0
            ? { data: input.data }
            : {}),
        },
        ...(input.draft ? { mode: 'draft' } : {}),
      },
    },
  }
}

/** Uploads a voice note to Meta and returns its media id. */
async function uploadVoiceNote(
  credentials: MetaCredentials,
  voiceNote: Buffer,
): Promise<string> {
  const type = 'audio/ogg; codecs=opus'
  const form = new FormData()
  form.append('messaging_product', 'whatsapp')
  form.append('type', type)
  form.append(
    'file',
    new Blob([new Uint8Array(voiceNote)], { type }),
    'audio.ogg',
  )
  const uploaded = await metaRequest<{ id: string }>(
    credentials,
    `/${credentials.phoneNumberId}/media`,
    { method: 'POST', body: form },
  )
  return uploaded.id
}

const PHONE_DIGITS = /^\d+$/

/**
 * Cloud API addressee: a phone number goes in `to`; anything else is a
 * business-scoped user ID (`BR.123…`, the contact has no phone for us) and
 * goes in `recipient`. Both can never be sent together (`to` would win).
 */
export function metaRecipient(
  address: string,
): { to: string } | { recipient: string } {
  return PHONE_DIGITS.test(address) ? { to: address } : { recipient: address }
}

export function createMetaClient(
  credentials: MetaCredentials,
): WhatsAppProviderClient {
  const messagesPath = `/${credentials.phoneNumberId}/messages`
  const marketingMessagesPath = `/${credentials.phoneNumberId}/marketing_messages`

  return {
    async sendText({
      to,
      text,
      quotedProviderMessageId,
    }: WhatsAppOutboundText): Promise<WhatsAppSendResult> {
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(to),
            type: 'text',
            text: { body: text },
            ...(quotedProviderMessageId
              ? { context: { message_id: quotedProviderMessageId } }
              : {}),
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendMedia({
      to,
      mediaUrl,
      voiceNote,
      caption,
      type,
      fileName,
      quotedProviderMessageId,
    }: WhatsAppOutboundMedia): Promise<WhatsAppSendResult> {
      // Cloud API: áudio não aceita legenda; documento leva o nome do arquivo.
      const media = {
        ...(voiceNote
          ? { id: await uploadVoiceNote(credentials, voiceNote) }
          : { link: mediaUrl }),
        ...(caption && type !== 'audio' ? { caption } : {}),
        ...(fileName && type === 'document' ? { filename: fileName } : {}),
      }
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(to),
            type,
            [type]: media,
            ...(quotedProviderMessageId
              ? { context: { message_id: quotedProviderMessageId } }
              : {}),
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendTemplate({
      to,
      templateName,
      language,
      components,
      marketingLite,
    }: WhatsAppOutboundTemplate): Promise<WhatsAppSendResult> {
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        marketingLite ? marketingMessagesPath : messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(to),
            type: 'template',
            template: {
              name: templateName,
              language: { code: language },
              ...(components ? { components } : {}),
            },
            ...(marketingLite?.cloudApiFallback
              ? { product_policy: 'CLOUD_API_FALLBACK' }
              : {}),
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendContact({
      to,
      name,
      waId,
    }: WhatsAppOutboundContact): Promise<WhatsAppSendResult> {
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(to),
            type: 'contacts',
            contacts: [
              {
                name: { formatted_name: name, first_name: name },
                phones: [{ phone: waId, type: 'CELL' }],
              },
            ],
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendButtons(
      input: WhatsAppOutboundButtons,
    ): Promise<WhatsAppSendResult> {
      const { interactive, body } = buildMetaInteractive(input)
      if (body.length > META_INTERACTIVE_BODY_MAX) {
        throw new Error(
          `Mensagem com botões aceita até ${META_INTERACTIVE_BODY_MAX} caracteres na Meta`,
        )
      }
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(input.to),
            type: 'interactive',
            interactive,
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendList(input: WhatsAppOutboundList): Promise<WhatsAppSendResult> {
      if (input.text.length > META_INTERACTIVE_BODY_MAX) {
        throw new Error(
          `Lista aceita até ${META_INTERACTIVE_BODY_MAX} caracteres no texto na Meta`,
        )
      }
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(input.to),
            type: 'interactive',
            interactive: buildMetaListMessage(input),
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendFlow(input: WhatsAppOutboundFlow): Promise<WhatsAppSendResult> {
      const result = await metaRequest<{ messages: { id: string }[] }>(
        credentials,
        messagesPath,
        {
          method: 'POST',
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            ...metaRecipient(input.to),
            type: 'interactive',
            interactive: buildMetaFlowMessage(input),
          }),
        },
      )
      return { providerMessageId: result.messages[0].id }
    },

    async sendReaction({
      to,
      providerMessageId,
      emoji,
    }: WhatsAppOutboundReaction): Promise<void> {
      await metaRequest(credentials, messagesPath, {
        method: 'POST',
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          ...metaRecipient(to),
          type: 'reaction',
          reaction: { message_id: providerMessageId, emoji },
        }),
      })
    },

    async getConnectionStatus(): Promise<WhatsAppConnectionCheck> {
      try {
        const phone = await metaRequest<MetaPhoneHealth>(
          credentials,
          `/${credentials.phoneNumberId}?fields=${PHONE_HEALTH_FIELDS}`,
          { method: 'GET' },
        )
        return evaluateMetaPhoneHealth(phone)
      } catch (cause) {
        return {
          connected: false,
          failed: true,
          error: `Não foi possível validar o número na Meta: ${
            cause instanceof Error ? cause.message : 'erro desconhecido'
          }`,
        }
      }
    },
  }
}
