/**
 * Rules shared by every "Ligar" and "WhatsApp" button of the platform: which
 * record a button belongs to, which internal route opens its conversation and
 * when the button has to be off (and why). Pure, so each rule is unit-tested.
 */

export type ContactTarget =
  | { leadId: string }
  | { personId: string }
  | { companyId: string }
  | { opportunityId: string }
  /** A bare number with no CRM record, e.g. a ServiceDesk directory row. */
  | { phone: string; name?: string }

export type ContactIntent = 'whatsapp' | 'call'

export interface ContactOpenOptions {
  /** Which phone of the record; defaults to its first usable one. */
  phone?: string
  /** Which WhatsApp number to use; defaults to the best connected one. */
  connectionId?: string
  intent?: ContactIntent
}

export interface ContactOpenRequest {
  url: string
  body: Record<string, unknown>
}

export interface OpenedContactConversation {
  conversationId: string
  contactId: string
  connectionId: string
  phone: string
  optedOut: boolean
}

const api = (workspaceId: string) =>
  `/api/workspaces/${encodeURIComponent(workspaceId)}`

/** Internal route and body that open (or reuse) the conversation of a target. */
export function buildOpenRequest(
  workspaceId: string,
  target: ContactTarget,
  options: ContactOpenOptions = {},
): ContactOpenRequest {
  const extras = {
    ...(options.connectionId ? { connectionId: options.connectionId } : {}),
    ...(options.intent === 'call' ? { intent: 'call' } : {}),
  }
  const phone = options.phone ? { phone: options.phone } : {}

  if ('leadId' in target) {
    return {
      url: `${api(workspaceId)}/crm/leads/${encodeURIComponent(target.leadId)}/whatsapp`,
      body: { ...phone, ...extras },
    }
  }
  if ('phone' in target) {
    return {
      url: `${api(workspaceId)}/whatsapp/conversations/open`,
      body: {
        phone: options.phone ?? target.phone,
        ...(target.name ? { name: target.name } : {}),
        ...extras,
      },
    }
  }
  return {
    url: `${api(workspaceId)}/customer-360/whatsapp`,
    body: { ...target, ...phone, ...extras },
  }
}

/** Where the platform shows a conversation. Never leaves the app. */
export const conversationHref = (slug: string, conversationId: string) =>
  `/${slug}/zap?conversa=${conversationId}`

export const NO_CONNECTION_MESSAGE =
  'Nenhum número de WhatsApp conectado. Peça a um administrador para conectar um número em Ajustes > WhatsApp.'

export const OPTED_OUT_MESSAGE =
  'Este contato pediu para não receber transmissões. A conversa foi aberta, mas evite envios em massa.'

export type ActionBlock =
  | 'no-module'
  | 'no-permission'
  | 'no-phone'
  | 'no-connection'

export type ActionAvailability =
  | { enabled: true; reason: null; hint: null }
  | { enabled: false; reason: ActionBlock; hint: string }

const HINTS: Record<ActionBlock, string> = {
  'no-module': 'O módulo Comunicação não está habilitado neste workspace',
  'no-permission': 'Você não tem permissão para iniciar conversas',
  'no-phone': 'Este cadastro não tem telefone',
  'no-connection':
    'Nenhum número de WhatsApp conectado. Conecte um em Ajustes > WhatsApp',
}

const ENABLED: ActionAvailability = { enabled: true, reason: null, hint: null }

const blocked = (reason: ActionBlock): ActionAvailability => ({
  enabled: false,
  reason,
  hint: HINTS[reason],
})

export interface ConnectionLike {
  id: string
  label: string
  phoneNumber: string
  status: string
}

/** Connected numbers, the only ones a chooser may offer. */
export function connectedConnections<T extends ConnectionLike>(
  connections: T[] | undefined,
): T[] {
  return (connections ?? []).filter((c) => c.status === 'CONNECTED')
}

export interface WhatsAppAvailabilityInput {
  modules: string[]
  canCreateConversations: boolean
  hasPhone: boolean
  /** `undefined` while unknown (loading, or the user cannot list them). */
  connections: ConnectionLike[] | undefined
}

/**
 * Whether a "WhatsApp" button works right now, and why not. An unknown
 * connection list never blocks: the server answers with the real reason.
 */
export function whatsappAvailability(
  input: WhatsAppAvailabilityInput,
): ActionAvailability {
  if (!input.modules.includes('COMMUNICATION')) return blocked('no-module')
  if (!input.canCreateConversations) return blocked('no-permission')
  if (!input.hasPhone) return blocked('no-phone')
  if (
    input.connections &&
    connectedConnections(input.connections).length === 0
  ) {
    return blocked('no-connection')
  }
  return ENABLED
}

export interface CallSetupInput {
  webPhoneEnabled: boolean
  hasPabxExtension: boolean
}

export const NO_SOFTPHONE_HINT =
  'Configure seu ramal e device no perfil para ligar'

/**
 * A call is anchored on the contact's conversation, so it is linked to the
 * record and its history: it has the same gates as the chat. What it adds is
 * a way to place it (browser phone or PABX extension), which is a setup
 * hint, not a block: the click still explains what is missing.
 */
export function callSetupHint(input: CallSetupInput): string | null {
  return input.webPhoneEnabled || input.hasPabxExtension
    ? null
    : NO_SOFTPHONE_HINT
}
