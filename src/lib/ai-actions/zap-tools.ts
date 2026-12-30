/**
 * The only tools the WhatsApp auto-reply may use (ADR 0093). The person typing
 * is a stranger, so none of these takes a record of the workspace as argument:
 * who the customer is comes from the conversation (`ai-reply-scope.ts`).
 */
export const ZAP_TOOL_NAMES = [
  'act_lookup',
  'act_run',
  'sd_create_ticket',
  'crm_create_lead',
] as const
export type ZapToolName = (typeof ZAP_TOOL_NAMES)[number]

export function isZapToolName(name: string): name is ZapToolName {
  return (ZAP_TOOL_NAMES as readonly string[]).includes(name)
}

/** Connector parameters filled by the server in the WhatsApp auto-reply. */
export const ZAP_CONTACT_PHONE_PARAM = 'contactPhone'
export const ZAP_CONVERSATION_ID_PARAM = 'conversationId'
