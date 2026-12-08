import type { Job } from 'bullmq'
import { Cron } from 'croner'
import { logger } from '@/lib/axiom/logger'
import {
  parseCrmWorkflowDefinition,
  triggerTypeToPrisma,
} from '@/src/mappers/crm-workflow.mapper'
import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
} from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowGateRepository } from '@/src/repositories/crm-workflow-gate.repository'
import { CrmWorkflowRunService } from '@/src/services/crm-workflow-run.service'
import {
  resumeCrmWorkflowAfterDelay,
  runCrmWorkflow,
} from '@/src/services/crm-workflow-runner'
import { CrmWorkflowScheduleJob } from '../jobs'

type TickResult = {
  considered: number
  dispatched: number
  errors: number
}

/**
 * Tick do scheduler — 1x por minuto (ver `CrmWorkflowScheduleCron`). Itera
 * todos os workflows ACTIVE, filtra os que têm trigger `on-a-schedule`, e
 * dispara aqueles cuja "última hora prevista de execução" (`previousRun`) é
 * posterior ao `lastRunAt` registrado — idempotente mesmo se o tick rodar
 * duas vezes no mesmo minuto.
 *
 * Tolerância: ignora `previousRun` mais antigo que 5 minutos — caso o worker
 * fique parado, não disparamos um backlog acumulado.
 */
const TOLERANCE_MS = 5 * 60 * 1000

async function runTick(now = new Date()): Promise<TickResult> {
  let considered = 0
  let dispatched = 0
  let errors = 0

  const workflows = await CrmWorkflowRepository.findAllActive()
  if (!workflows.ok) return { considered: 0, dispatched: 0, errors: 1 }

  for (const wf of workflows.value) {
    if (!wf.activeVersion) continue
    const definition = parseCrmWorkflowDefinition(wf.activeVersion.definition)
    const trigger = definition.trigger.data
    if (trigger?.type !== 'on-a-schedule') continue
    considered++

    try {
      const cron = new Cron(trigger.cron, { timezone: trigger.timezone })
      const [prev] = cron.previousRuns(1, now)
      if (!prev) continue
      if (now.getTime() - prev.getTime() > TOLERANCE_MS) continue
      if (wf.lastRunAt && prev <= wf.lastRunAt) continue

      const payload = { scheduledFor: prev.toISOString() }
      const run = await CrmWorkflowRunRepository.create({
        workflowId: wf.id,
        versionId: wf.activeVersion.id,
        triggerType: triggerTypeToPrisma('on-a-schedule'),
        triggerPayload: payload,
        startedById: null,
      })
      if (!run.ok) {
        errors++
        continue
      }

      // Marca antes de rodar pra evitar disparo duplo se o tick concorrer.
      await CrmWorkflowRepository.update(wf.id, {
        updatedById: wf.createdById,
        lastRunAt: prev,
      })

      // Fire-and-forget — erros do runner ficam no próprio CrmWorkflowRun.
      void runCrmWorkflow({
        runId: run.value.id,
        workspaceId: wf.workspaceId,
        actingUserId: wf.createdById,
        definition,
        triggerType: 'on-a-schedule',
        triggerPayload: payload,
        testMode: false,
      }).catch(() => {
        /* persistido no run */
      })
      dispatched++
    } catch {
      errors++
    }
  }
  return { considered, dispatched, errors }
}

/** Delays whose job was lost (Redis flushed): resumed one minute after due. */
const DELAY_GRACE_MS = 60_000
const DELAY_SWEEP_LIMIT = 50

export async function sweepOverdueDelays(now = new Date()): Promise<number> {
  const overdue = await CrmWorkflowGateRepository.listOverdueDelays(
    now,
    DELAY_GRACE_MS,
    DELAY_SWEEP_LIMIT,
  )
  if (!overdue.ok) return 0
  let resumed = 0
  for (const item of overdue.value) {
    try {
      const outcome = await resumeCrmWorkflowAfterDelay({
        runId: item.runId,
        stepId: item.stepId,
      })
      if (outcome === 'resumed') resumed++
    } catch (cause) {
      logger.error('queue.crm_workflow_schedule.sweep_failed', {
        component: 'Worker',
        runId: item.runId,
        cause: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }
  return resumed
}

export async function processCrmWorkflowSchedule(
  job: Job,
): Promise<TickResult> {
  switch (job.name) {
    case CrmWorkflowScheduleJob.RunTick: {
      const result = await runTick()
      const resumedDelays = await sweepOverdueDelays()
      logger.info('queue.crm_workflow_schedule.tick_completed', {
        resumedDelays,
        component: 'Worker',
        jobId: job.id,
        considered: result.considered,
        dispatched: result.dispatched,
        errors: result.errors,
      })
      return result
    }
    case CrmWorkflowScheduleJob.CleanupRuns: {
      const cleaned = await CrmWorkflowRunService.cleanup()
      if (!cleaned.ok) throw new Error(cleaned.error.message)
      logger.info('queue.crm_workflow_schedule.cleanup_completed', {
        component: 'Worker',
        jobId: job.id,
        ...cleaned.value,
      })
      return {
        considered: cleaned.value.workspaces,
        dispatched: cleaned.value.deleted,
        errors: 0,
      }
    }
    default:
      throw new Error(
        `Unknown crm-workflow-schedule job: ${job.name} (id=${job.id ?? 'unknown'})`,
      )
  }
}
