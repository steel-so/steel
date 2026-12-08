import type {
  CrmWorkflowInFlightPolicy,
  CrmWorkflowRunStatus,
  CrmWorkflowRunStepStatus,
  CrmWorkflowStatus,
} from '@prisma/client'
import { Prisma } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/**
 * What the runner asks the database between steps: is the automation still
 * allowed to run, can this process take over a waiting run, what did the steps
 * so far do. Kept apart from the main repository so the runner can treat a
 * failure here as "carry on" without touching the run bookkeeping.
 */

export interface WorkflowGate {
  workflowId: string
  status: CrmWorkflowStatus
  inFlightPolicy: CrmWorkflowInFlightPolicy
  deleted: boolean
  runStatus: CrmWorkflowRunStatus
}

export interface StepOutcome {
  id: string
  nodeId: string
  nodeType: string
  status: CrmWorkflowRunStepStatus
  attempts: number
  output: unknown
}

export interface OverdueDelay {
  runId: string
  stepId: string
}

export const CrmWorkflowGateRepository = {
  async findGate(runId: string): Promise<Result<WorkflowGate | null>> {
    try {
      const run = await prisma.crmWorkflowRun.findUnique({
        where: { id: runId },
        select: {
          status: true,
          workflow: {
            select: {
              id: true,
              status: true,
              inFlightPolicy: true,
              deletedAt: true,
            },
          },
        },
      })
      if (!run) return ok(null)
      return ok({
        workflowId: run.workflow.id,
        status: run.workflow.status,
        inFlightPolicy: run.workflow.inFlightPolicy,
        deleted: run.workflow.deletedAt !== null,
        runStatus: run.status,
      })
    } catch (error) {
      return err(dbError('Failed to read the CRM workflow gate', error))
    }
  },

  /**
   * Takes over a run waiting on `stepId` (a delay or a held run). Only one
   * caller wins: the job and the sweep may both fire for the same delay.
   */
  async claimWaiting(
    runId: string,
    stepId: string | null,
  ): Promise<Result<boolean>> {
    try {
      const claimed = await prisma.crmWorkflowRun.updateMany({
        where: {
          id: runId,
          status: 'WAITING',
          waitingStepId: stepId,
        },
        data: {
          status: 'RUNNING',
          held: false,
          waitingStepId: null,
          state: Prisma.DbNull,
        },
      })
      return ok(claimed.count === 1)
    } catch (error) {
      return err(dbError('Failed to claim the waiting CRM workflow run', error))
    }
  },

  /** Parks a running run because its automation was paused with HOLD. */
  async markHeld(
    runId: string,
    state: Prisma.InputJsonValue,
  ): Promise<Result<void>> {
    try {
      await prisma.crmWorkflowRun.update({
        where: { id: runId },
        data: { status: 'WAITING', held: true, state, waitingStepId: null },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to hold the CRM workflow run', error))
    }
  },

  /** Holds a run that is waiting on a delay: the delay stays recorded. */
  async markDelayHeld(runId: string): Promise<Result<void>> {
    try {
      await prisma.crmWorkflowRun.updateMany({
        where: { id: runId, status: 'WAITING' },
        data: { held: true },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to hold the delayed CRM workflow run', error))
    }
  },

  async listSteps(runId: string): Promise<Result<StepOutcome[]>> {
    try {
      const steps = await prisma.crmWorkflowRunStep.findMany({
        where: { runId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          nodeId: true,
          nodeType: true,
          status: true,
          attempts: true,
          output: true,
        },
      })
      return ok(steps)
    } catch (error) {
      return err(dbError('Failed to list the CRM workflow run steps', error))
    }
  },

  /**
   * Delay steps whose time is up for `graceMs` and whose run is still waiting
   * on them: the delayed job was lost (Redis flushed, queue wiped). The tick
   * resumes them; the claim keeps it from racing the job.
   */
  async listOverdueDelays(
    now: Date,
    graceMs: number,
    limit: number,
  ): Promise<Result<OverdueDelay[]>> {
    try {
      const steps = await prisma.crmWorkflowRunStep.findMany({
        where: {
          nodeType: 'delay',
          status: 'RUNNING',
          run: { status: 'WAITING', held: false },
        },
        select: {
          id: true,
          runId: true,
          output: true,
          run: { select: { waitingStepId: true } },
        },
        orderBy: { createdAt: 'asc' },
        take: limit * 5,
      })
      const cutoff = now.getTime() - graceMs
      const overdue = steps
        .filter((step) => {
          if (step.run.waitingStepId !== step.id) return false
          const resumeAt = (step.output as { resumeAt?: string } | null)
            ?.resumeAt
          const at = resumeAt ? Date.parse(resumeAt) : Number.NaN
          return Number.isFinite(at) && at <= cutoff
        })
        .slice(0, limit)
        .map((step) => ({ runId: step.runId, stepId: step.id }))
      return ok(overdue)
    } catch (error) {
      return err(dbError('Failed to list overdue CRM workflow delays', error))
    }
  },
}
