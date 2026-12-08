import { logger } from '@/lib/axiom/logger'
import { resolveTriggerContext } from '@/src/lib/crm-workflow/emit'
import {
  buildTriggerPayload,
  type CrmTriggerChannel,
  triggerDedupeKey,
  triggerWaitMs,
} from '@/src/lib/crm-workflow/triggers'
import { ok, type Result } from '@/src/lib/result'
import { CrmWorkflowRepository } from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowTriggerRepository } from '@/src/repositories/crm-workflow-trigger.repository'
import {
  startSystemTriggerRun,
  systemTriggerOf,
} from './crm-workflow-system-trigger.service'

const DAY_MS = 86_400_000

/**
 * How far behind the wait a scan still looks. The scan runs every 15 minutes;
 * the overlap lets a worker that was down for hours catch up, and the
 * (workflow, message) claim keeps the repeated look from firing twice.
 */
export const NO_RESPONSE_OVERLAP_MS = 6 * 3_600_000

const SCAN_BATCH = 500

/** Delivery claims older than this are pruned by the daily scan. */
export const DELIVERY_RETENTION_MS = 180 * DAY_MS

export type TriggerScanResult = {
  workflows: number
  candidates: number
  started: number
}

/**
 * The messages a "no response" workflow looks at: sent at least `wait` ago,
 * not older than the overlap, and never before the workflow went live (a new
 * workflow does not fire for the backlog).
 */
export function noResponseWindow(
  now: Date,
  waitMs: number,
  activeSince: Date,
): { sentAfter: Date; sentBefore: Date } {
  const sentBefore = new Date(now.getTime() - waitMs)
  const floor = sentBefore.getTime() - NO_RESPONSE_OVERLAP_MS
  return {
    sentBefore,
    sentAfter: new Date(Math.max(floor, activeSince.getTime())),
  }
}

/** Whole days left until `endDate`, never below zero. */
export function contractDaysLeft(now: Date, endDate: Date): number {
  return Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / DAY_MS))
}

type Message = {
  id: string
  channel: CrmTriggerChannel
  source: 'chat' | 'email-log'
  conversationId?: string
  personId: string | null
  phone?: string
  sentAt: Date
  subject?: string | null
}

async function listUnanswered(
  workspaceId: string,
  window: { sentAfter: Date; sentBefore: Date },
  channel: CrmTriggerChannel | undefined,
): Promise<Message[]> {
  const base = { workspaceId, ...window, limit: SCAN_BATCH }
  const messages: Message[] = []
  if (!channel || channel === 'WHATSAPP') {
    const found =
      await CrmWorkflowTriggerRepository.listUnansweredWhatsApp(base)
    if (found.ok) {
      messages.push(
        ...found.value.map((row) => ({
          id: row.id,
          channel: 'WHATSAPP' as const,
          source: 'chat' as const,
          conversationId: row.conversationId,
          personId: row.personId,
          phone: row.waId,
          sentAt: row.sentAt,
        })),
      )
    }
  }
  if (!channel || channel === 'EMAIL') {
    const found = await CrmWorkflowTriggerRepository.listUnansweredEmail(base)
    if (found.ok) {
      messages.push(
        ...found.value.map((row) => ({
          id: row.id,
          channel: 'EMAIL' as const,
          source: 'email-log' as const,
          personId: row.personId,
          sentAt: row.sentAt,
          subject: row.subject,
        })),
      )
    }
  }
  return messages
}

export const CrmWorkflowTriggerScanService = {
  /**
   * "No response in time": for every ACTIVE workflow with that trigger, finds
   * the last message sent to a contact that nobody answered for the configured
   * wait and starts the workflow once per workflow and message.
   */
  async scanNoResponse(now: Date): Promise<Result<TriggerScanResult>> {
    const list = await CrmWorkflowRepository.findAllActive()
    if (!list.ok) return list

    const result: TriggerScanResult = {
      workflows: 0,
      candidates: 0,
      started: 0,
    }
    for (const workflow of list.value) {
      const found = systemTriggerOf(workflow)
      if (!found || found.trigger.type !== 'no-response') continue
      const trigger = found.trigger
      result.workflows++

      try {
        const waitMs = triggerWaitMs(trigger)
        const window = noResponseWindow(
          now,
          waitMs,
          workflow.activeVersion?.updatedAt ?? workflow.updatedAt,
        )
        const messages = await listUnanswered(
          workflow.workspaceId,
          window,
          trigger.channel,
        )
        result.candidates += messages.length

        const keyOf = (message: Message) =>
          triggerDedupeKey(trigger.type, `${message.channel}:${message.id}`)
        const claimed = await CrmWorkflowTriggerRepository.listClaimed(
          workflow.id,
          messages.map(keyOf),
        )
        const seen = claimed.ok ? claimed.value : new Set<string>()

        for (const message of messages) {
          if (seen.has(keyOf(message))) continue
          const context = await resolveTriggerContext({
            workspaceId: workflow.workspaceId,
            refId: `${message.channel}:${message.id}`,
            personId: message.personId,
            phone: message.phone,
          })
          const payload = buildTriggerPayload('no-response', {
            workspaceId: workflow.workspaceId,
            refId: `${message.channel}:${message.id}`,
            entityId: message.id,
            ...context,
            channel: message.channel,
            source: message.source,
            occurredAt: new Date(message.sentAt.getTime() + waitMs),
            data: {
              messageId: message.id,
              conversationId: message.conversationId ?? null,
              subject: message.subject ?? null,
              sentAt: message.sentAt.toISOString(),
              waitedMinutes: Math.round(waitMs / 60_000),
            },
          })
          const started = await startSystemTriggerRun({
            workflow,
            definition: found.definition,
            trigger,
            payload,
          })
          if (started) result.started++
        }
      } catch (error) {
        logger.warn('crm.workflow.no_response_scan_failed', {
          component: 'CrmWorkflowTriggerScanService',
          workflowId: workflow.id,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return ok(result)
  },

  /**
   * "Contract near its end": for every ACTIVE workflow with that trigger,
   * finds the active contracts of its workspace ending within `daysBefore` days
   * and starts the workflow once per workflow, contract and end date (a renewed
   * contract, with a new end date, fires again).
   */
  async scanContractExpiry(now: Date): Promise<Result<TriggerScanResult>> {
    const list = await CrmWorkflowRepository.findAllActive()
    if (!list.ok) return list

    const result: TriggerScanResult = {
      workflows: 0,
      candidates: 0,
      started: 0,
    }
    for (const workflow of list.value) {
      const found = systemTriggerOf(workflow)
      if (!found || found.trigger.type !== 'contract-expiring') continue
      const trigger = found.trigger
      result.workflows++

      try {
        const horizon = new Date(now.getTime() + trigger.daysBefore * DAY_MS)
        const contracts =
          await CrmWorkflowTriggerRepository.listExpiringContracts(
            workflow.workspaceId,
            now,
            horizon,
            SCAN_BATCH,
          )
        if (!contracts.ok) continue
        result.candidates += contracts.value.length

        for (const contract of contracts.value) {
          const refId = `${contract.id}:${contract.endDate.toISOString().slice(0, 10)}`
          const context = await resolveTriggerContext({
            workspaceId: workflow.workspaceId,
            refId,
            leadId: contract.sourceLeadId,
            personId: contract.personId,
          })
          const payload = buildTriggerPayload('contract-expiring', {
            workspaceId: workflow.workspaceId,
            refId,
            entityId: contract.id,
            ...context,
            source: 'system',
            occurredAt: now,
            data: {
              customerId: contract.customerId,
              contractId: contract.id,
              contractName: contract.name,
              endDate: contract.endDate.toISOString(),
              daysLeft: contractDaysLeft(now, contract.endDate),
              value: contract.value,
              autoRenew: contract.autoRenew,
              companyId: contract.companyId,
            },
          })
          const started = await startSystemTriggerRun({
            workflow,
            definition: found.definition,
            trigger,
            payload,
          })
          if (started) result.started++
        }
      } catch (error) {
        logger.warn('crm.workflow.contract_scan_failed', {
          component: 'CrmWorkflowTriggerScanService',
          workflowId: workflow.id,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return ok(result)
  },

  /** Drops the old claims; a message or contract that old never fires again. */
  async pruneDeliveries(now: Date): Promise<Result<number>> {
    return CrmWorkflowTriggerRepository.pruneDeliveries(
      new Date(now.getTime() - DELIVERY_RETENTION_MS),
    )
  },
}
