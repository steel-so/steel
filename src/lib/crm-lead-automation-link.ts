import { logger } from '@/lib/axiom/logger'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadAutomationService } from '@/src/services/crm-lead-automation.service'

/**
 * Bridge from the marketing touchpoints (campaign, newsletter, cadence,
 * WhatsApp button, form CTA) to the lead funnel: a real "Quero saber mais"
 * click fires `LEARN_MORE_CLICK` for the lead behind the recipient. It is
 * fire-and-forget and never throws, so it can never break the host flow.
 */

export type LearnMoreSource =
  | 'campaign_click'
  | 'newsletter_click'
  | 'whatsapp_button'
  | 'form_cta'
  | 'cadence_click'

export type LearnMoreClick = {
  workspaceId: string
  source: LearnMoreSource
  /** The click/recipient/submission id: makes the trigger idempotent. */
  refId: string
  leadId?: string | null
  emails?: Array<string | null | undefined>
  phones?: Array<string | null | undefined>
}

function normalizedEmails(values: LearnMoreClick['emails']): string[] {
  const emails = (values ?? [])
    .map((value) => value?.trim().toLowerCase() ?? '')
    .filter(Boolean)
  return [...new Set(emails)]
}

function normalizedPhones(values: LearnMoreClick['phones']): string[] {
  const phones = (values ?? [])
    .map((value) => value?.replace(/\D/g, '') ?? '')
    .filter(Boolean)
  return [...new Set(phones)]
}

/** The lead id as given, else the oldest open lead sharing a contact. */
export async function resolveLeadIdForClick(
  click: Pick<LearnMoreClick, 'workspaceId' | 'leadId' | 'emails' | 'phones'>,
): Promise<string | null> {
  if (click.leadId) return click.leadId
  const emails = normalizedEmails(click.emails)
  const phones = normalizedPhones(click.phones)
  if (emails.length === 0 && phones.length === 0) return null
  const found = await CrmLeadRepository.findOpenByContacts(click.workspaceId, {
    emails,
    phones,
  })
  return found.ok ? (found.value?.id ?? null) : null
}

function logFailure(click: LearnMoreClick, reason: string) {
  logger.warn('crm.lead_automation.learn_more_failed', {
    workspaceId: click.workspaceId,
    source: click.source,
    refId: click.refId,
    reason,
  })
}

async function fire(click: LearnMoreClick): Promise<void> {
  const leadId = await resolveLeadIdForClick(click)
  if (!leadId) return
  const result = await CrmLeadAutomationService.trigger({
    workspaceId: click.workspaceId,
    leadId,
    event: 'LEARN_MORE_CLICK',
    source: click.source,
    refId: click.refId,
  })
  if (!result.ok) logFailure(click, result.error.code)
}

export function triggerLearnMoreClick(click: LearnMoreClick): void {
  void fire(click).catch((error: unknown) =>
    logFailure(click, error instanceof Error ? error.message : String(error)),
  )
}
