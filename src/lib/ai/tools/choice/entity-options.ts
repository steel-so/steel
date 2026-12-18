import type { z } from 'zod'
import { validationError } from '@/src/errors/app-error'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmCampaignChannelEnum } from '@/src/schemas/crm-campaign.schema'
import { CrmEmailTemplateService } from '@/src/services/crm-email-template.service'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import { WhatsAppConnectionService } from '@/src/services/whatsapp-connection.service'
import { WhatsAppTemplateService } from '@/src/services/whatsapp-template.service'
import type { AiToolContext } from '../types'
import {
  DESCRIPTION_MAX,
  foldForSearch,
  LABEL_MAX,
  sanitizeChoiceText,
} from './text'

/**
 * Server-side options of `ask_user_choice` with `kind: 'entity'`. The model
 * only names the entity type (and optionally a search term): ids and labels
 * are read here, from the caller's workspace, through the same domain
 * services the CRM/WhatsApp tools use — so tenant isolation and the user's
 * permissions are those of the service, never of the model.
 *
 * Labels are the record name plus a count (LGPD): never a person's e-mail,
 * phone, name or message text.
 */

/** Extensible: add a type here and a resolver below (segments come later). */
export const CHOICE_ENTITY_TYPES = [
  'mailing_list',
  'whatsapp_template',
  'campaign_channel',
  'whatsapp_connection',
  'email_template',
] as const
export type ChoiceEntityType = (typeof CHOICE_ENTITY_TYPES)[number]

/** Max options a single entity question carries. */
export const ENTITY_OPTIONS_MAX = 50

export interface ChoiceOption {
  id: string
  label: string
  description?: string
}

export interface ResolvedEntityOptions {
  options: ChoiceOption[]
  /** Matches before the cap. */
  total: number
  truncated: boolean
}

const numberFormat = new Intl.NumberFormat('pt-BR')

function countLabel(count: number, singular: string, plural: string): string {
  return `${numberFormat.format(count)} ${count === 1 ? singular : plural}`
}

function option(
  id: string,
  name: string,
  description?: string,
  suffix = '',
): ChoiceOption {
  const clean = sanitizeChoiceText(description, DESCRIPTION_MAX)
  // The name gives way to the suffix (a count), never the other way around.
  const room = Math.max(1, LABEL_MAX - [...suffix].length)
  return {
    id,
    label: `${sanitizeChoiceText(name, room)}${suffix}`,
    ...(clean && { description: clean }),
  }
}

/** Phone-like text: only digits, `+`, spaces, parentheses and hyphens. */
const PHONE_LIKE = /^[\d+\s()-]+$/
const UNNAMED_LIST = 'Lista sem nome'
/** 8+ digits, possibly split by spaces, hyphens or parentheses. */
const LONG_DIGIT_RUN = /\+?\d(?:[\s()-]*\d){7,}/g
const GENERIC_CONNECTION_LABEL = 'Número WhatsApp'

const PROVIDER_LABELS: Record<string, string> = {
  META: 'API oficial',
  ZAPI: 'Z-API',
}

const CAMPAIGN_CHANNEL_LABELS: Record<
  z.output<typeof CrmCampaignChannelEnum>,
  string
> = { WHATSAPP: 'WhatsApp', EMAIL: 'E-mail' }

/** LGPD: a number used as the label is personal data; use a generic name. */
function connectionName(label: string, phoneNumber: string | null): string {
  const text = label.trim()
  if (!text || PHONE_LIKE.test(text) || text === phoneNumber?.trim()) {
    return GENERIC_CONNECTION_LABEL
  }
  const stripped = text.replace(LONG_DIGIT_RUN, ' ').replace(/\s+/g, ' ').trim()
  return stripped || GENERIC_CONNECTION_LABEL
}

type Resolver = (ctx: AiToolContext) => Promise<Result<ChoiceOption[]>>

const RESOLVERS: Record<ChoiceEntityType, Resolver> = {
  async mailing_list(ctx) {
    const lists = await CrmMailingListService.list(
      ctx.actorId,
      ctx.workspaceId,
      { archived: 'exclude' },
    )
    if (!lists.ok) return lists
    return ok(
      lists.value
        .filter((list) => !list.archivedAt)
        .map((list) =>
          option(
            list.id,
            sanitizeChoiceText(list.name, LABEL_MAX) || UNNAMED_LIST,
            undefined,
            ` (${countLabel(list.memberCount, 'contato', 'contatos')})`,
          ),
        ),
    )
  },

  async whatsapp_template(ctx) {
    const templates = await WhatsAppTemplateService.list(
      ctx.actorId,
      ctx.workspaceId,
    )
    if (!templates.ok) return templates
    return ok(
      templates.value
        .filter((template) => template.status === 'APPROVED')
        .map((template) =>
          option(template.id, template.name, template.language),
        ),
    )
  },

  // Fixed list of the campaign channel enum: no database call.
  async campaign_channel() {
    return ok(
      CrmCampaignChannelEnum.options
        .map((channel) => option(channel, CAMPAIGN_CHANNEL_LABELS[channel]))
        .sort(
          (a, b) =>
            (a.id === 'WHATSAPP' ? 0 : 1) - (b.id === 'WHATSAPP' ? 0 : 1),
        ),
    )
  },

  // Visual e-mail templates of the workspace (CRM > e-mail, VIEW permission).
  async email_template(ctx) {
    const templates = await CrmEmailTemplateService.list(
      ctx.actorId,
      ctx.workspaceId,
    )
    if (!templates.ok) return templates
    return ok(
      templates.value.map((template) =>
        option(template.id, template.name || 'Template sem nome'),
      ),
    )
  },

  // WhatsApp numbers (connections) that are connected and can send.
  async whatsapp_connection(ctx) {
    const connections = await WhatsAppConnectionService.list(
      ctx.actorId,
      ctx.workspaceId,
    )
    if (!connections.ok) return connections
    return ok(
      connections.value
        .filter(
          (connection) =>
            connection.provider !== 'WIDGET' &&
            connection.status === 'CONNECTED',
        )
        .map((connection) =>
          option(
            connection.id,
            connectionName(connection.label, connection.phoneNumber),
            `WhatsApp · ${PROVIDER_LABELS[connection.provider] ?? connection.provider}`,
          ),
        ),
    )
  },
}

/**
 * Options of an entity question, filtered by the optional `search` (name
 * contains, case/accent-insensitive) and capped at `ENTITY_OPTIONS_MAX`.
 * Service errors (no module access, no permission) are returned as-is.
 */
export async function resolveEntityOptions(
  ctx: AiToolContext,
  entityType: ChoiceEntityType,
  search?: string,
): Promise<Result<ResolvedEntityOptions>> {
  const resolver = RESOLVERS[entityType]
  if (!resolver) {
    return err(validationError('Tipo de entidade não suportado'))
  }
  const resolved = await resolver(ctx)
  if (!resolved.ok) return resolved
  const term = search ? foldForSearch(search) : ''
  const matching = term
    ? resolved.value.filter((o) => foldForSearch(o.label).includes(term))
    : resolved.value
  return ok({
    options: matching.slice(0, ENTITY_OPTIONS_MAX),
    total: matching.length,
    truncated: matching.length > ENTITY_OPTIONS_MAX,
  })
}
