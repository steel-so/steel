import { logger } from '@/lib/axiom/logger'
import {
  buildTriggerPayload,
  type CrmWorkflowSystemTriggerType,
  type CrmWorkflowTriggerPayloadInput,
} from '@/src/lib/crm-workflow/triggers'
import { runAsSystem } from '@/src/lib/db-scope'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { CrmWorkflowSystemTriggerService } from '@/src/services/crm-workflow-system-trigger.service'

type ContactHints = Pick<
  CrmWorkflowTriggerPayloadInput,
  'leadId' | 'personId' | 'email' | 'phone'
>

export type EmitWorkflowTriggerInput = CrmWorkflowTriggerPayloadInput & {
  /** More links used to find the lead when `leadId` is not known. */
  opportunityId?: string | null
  documentId?: string | null
  /**
   * Reads the contact of the event (a conversation, a recipient...). Called
   * only once a workflow listens to the kind, so hot paths such as delivery
   * receipts stay free when nobody uses the trigger.
   */
  lookup?: () => Promise<ContactHints | null>
}

/**
 * Resolves what the host did not know: the lead (by opportunity, document,
 * person, phone or e-mail, like the funnel events) and its converted person.
 */
export async function resolveTriggerContext(
  input: EmitWorkflowTriggerInput,
): Promise<{ leadId: string | null; personId: string | null }> {
  const hints = (await input.lookup?.()) ?? {}
  let leadId = input.leadId ?? hints.leadId ?? null
  let personId = input.personId ?? hints.personId ?? null

  if (!leadId) {
    const found = await CrmLeadFunnelRepository.findLeadId({
      workspaceId: input.workspaceId,
      personId,
      opportunityId: input.opportunityId,
      documentId: input.documentId,
      phone: input.phone ?? hints.phone,
      email: input.email ?? hints.email,
    })
    leadId = found.ok ? found.value : null
  }
  if (leadId && !personId) {
    const lead = await CrmLeadRepository.findById(leadId, input.workspaceId)
    personId = lead.ok ? (lead.value.convertedPersonId ?? null) : null
  }
  return { leadId, personId }
}

/**
 * Entry point of the automation triggers: tells the workflows of the workspace
 * that something happened. Hosts call it as `void emitWorkflowTrigger(...)`.
 *
 * - Fire-and-forget: it never throws and never rejects, so a failure here can
 *   not break the webhook, the visitor's redirect or the form that caused it.
 * - Idempotent: `input.refId` identifies the real-world event; every workflow
 *   starts at most once per event, however many times it is emitted.
 * - Cheap when nobody listens: with no active workflow on this kind nothing
 *   else is read.
 */
export function emitWorkflowTrigger(
  ...args: Parameters<typeof startTriggered>
) {
  return runAsSystem(() => startTriggered(...args))
}

async function startTriggered(
  kind: CrmWorkflowSystemTriggerType,
  input: EmitWorkflowTriggerInput,
): Promise<void> {
  try {
    const candidates = await CrmWorkflowSystemTriggerService.findCandidates(
      input.workspaceId,
      kind,
    )
    if (candidates.length === 0) return

    const context = await resolveTriggerContext(input)
    const { lookup: _lookup, ...base } = input
    const payload = buildTriggerPayload(kind, { ...base, ...context })
    await CrmWorkflowSystemTriggerService.dispatch(candidates, payload)
  } catch (error) {
    logger.warn('crm.workflow.emit_failed', {
      component: 'emitWorkflowTrigger',
      workspaceId: input.workspaceId,
      kind,
      refId: input.refId,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
