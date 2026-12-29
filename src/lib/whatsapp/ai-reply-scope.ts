import type { AiToolSpec } from '@/src/lib/ai'
import type { AiToolContext } from '@/src/lib/ai/tools/types'
import {
  ZAP_CONTACT_PHONE_PARAM,
  ZAP_CONVERSATION_ID_PARAM,
} from '@/src/lib/ai-actions/zap-tools'
import { ok, type Result } from '@/src/lib/result'
import { formatWaId, isWhatsAppPhone } from '@/src/lib/whatsapp/phone'
import { connectorParamsOf } from '@/src/mappers/ai-action.mapper'
import { AiActionService } from '@/src/services/ai-action.service'
import { SdContactService } from '@/src/services/sd-contact.service'

/** The customer of the conversation, as the server knows them. */
export interface ZapToolCustomer {
  waId: string
  name: string | null
}

type Args = Record<string, unknown>

const DESCRIPTION_MAX = 19_000
const CUSTOMER_TICKET_TYPES = ['INCIDENT', 'SERVICE_REQUEST']

/** What the model may fill in; the rest of the tool's schema is hidden. */
const MODEL_ARGS: Record<string, readonly string[]> = {
  sd_create_ticket: [
    'practice',
    'title',
    'description',
    'category',
    'subcategory',
    'service',
  ],
  crm_create_lead: ['name', 'emails', 'company', 'jobTitle', 'city'],
}

function pick(args: Args, keys: readonly string[]): Args {
  return Object.fromEntries(
    Object.entries(args).filter(([key]) => keys.includes(key)),
  )
}

/** Hides from the model the arguments the server fills in or refuses. */
export function scopeZapToolSpec(spec: AiToolSpec): AiToolSpec {
  const keys = MODEL_ARGS[spec.name]
  if (!keys) return spec
  const { properties, required } = spec.parameters as {
    properties?: Args
    required?: string[]
  }
  return {
    ...spec,
    parameters: {
      ...spec.parameters,
      properties: pick(properties ?? {}, keys),
      required: (required ?? []).filter((key) => keys.includes(key)),
    },
  }
}

async function ticketArgs(
  ctx: AiToolContext,
  args: Args,
  customer: ZapToolCustomer,
): Promise<Result<Args>> {
  const contact = isWhatsAppPhone(customer.waId)
    ? await SdContactService.findByChannel(ctx.workspaceId, {
        whatsapp: customer.waId,
      })
    : ok(null)
  if (!contact.ok) return contact
  const primary = contact.value?.customers[0]
  const reported =
    typeof args.description === 'string'
      ? args.description.slice(0, DESCRIPTION_MAX)
      : ''
  const author = `Contato do WhatsApp: ${customer.name ?? 'sem nome'} (${formatWaId(customer.waId)})`
  return ok({
    ...pick(args, MODEL_ARGS.sd_create_ticket),
    practice: CUSTOMER_TICKET_TYPES.includes(String(args.practice))
      ? args.practice
      : 'INCIDENT',
    description: [reported, author].filter(Boolean).join('\n\n'),
    ...(contact.value && { contact: contact.value.id }),
    ...(primary?.kind === 'CLIENT' && { customer: primary.id }),
    ...(primary?.kind === 'COMPANY' && { company: primary.id }),
  })
}

function leadArgs(args: Args, customer: ZapToolCustomer): Args {
  return {
    ...pick(args, MODEL_ARGS.crm_create_lead),
    phones: isWhatsAppPhone(customer.waId) ? [customer.waId] : [],
    source: 'WhatsApp',
  }
}

/** Declared `contactPhone` / `conversationId` never come from the model. */
async function connectorArgs(
  ctx: AiToolContext,
  args: Args,
  customer: ZapToolCustomer,
  kind: 'LOOKUP' | 'ACTION',
): Promise<Result<Args>> {
  const connector = await AiActionService.describe(
    ctx,
    String(args.connector ?? ''),
    kind,
  )
  if (!connector.ok) return connector
  const declared = connectorParamsOf(connector.value.params).map((p) => p.name)
  const {
    [ZAP_CONTACT_PHONE_PARAM]: _phone,
    [ZAP_CONVERSATION_ID_PARAM]: _conversation,
    ...params
  } = (args.params ?? {}) as Args
  if (
    declared.includes(ZAP_CONTACT_PHONE_PARAM) &&
    isWhatsAppPhone(customer.waId)
  ) {
    params[ZAP_CONTACT_PHONE_PARAM] = customer.waId
  }
  if (declared.includes(ZAP_CONVERSATION_ID_PARAM) && ctx.conversationId) {
    params[ZAP_CONVERSATION_ID_PARAM] = ctx.conversationId
  }
  return ok({ connector: args.connector, params })
}

/**
 * The arguments a call really runs with (ADR 0093): the model says what the
 * customer wants, the server says who the customer is. Also what gets stored
 * when the call waits for approval.
 */
export async function scopeZapToolArgs(
  toolName: string,
  ctx: AiToolContext,
  args: Args,
  customer: ZapToolCustomer,
): Promise<Result<Args>> {
  switch (toolName) {
    case 'sd_create_ticket':
      return ticketArgs(ctx, args, customer)
    case 'crm_create_lead':
      return ok(leadArgs(args, customer))
    case 'act_lookup':
      return connectorArgs(ctx, args, customer, 'LOOKUP')
    case 'act_run':
      return connectorArgs(ctx, args, customer, 'ACTION')
    default:
      return ok({})
  }
}
