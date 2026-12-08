import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

const mocks = vi.hoisted(() => ({
  measureGoals: vi.fn(),
  notify: vi.fn(),
  admins: vi.fn(),
}))

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/src/lib/crm-goals/evaluate', () => ({
  measureGoals: mocks.measureGoals,
}))
vi.mock('@/src/repositories/crm-goal.repository', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/src/repositories/crm-goal.repository')
  >()),
  CrmGoalRepository: {
    listActiveForEvaluation: vi.fn(),
    listAllForClosing: vi.fn(),
    latestResultStarts: vi.fn(),
    createResults: vi.fn(),
    listSentThresholds: vi.fn(),
    claimAlert: vi.fn(),
    recordAlerts: vi.fn(),
  },
}))
vi.mock('../crm-settings.service', () => ({
  CrmSettingsService: { resolve: vi.fn() },
}))
vi.mock('../crm-notification-helpers', () => ({
  notifyCrmGoalProgress: (input: Record<string, unknown>) =>
    mocks.notify({ kind: 'GOAL_PROGRESS', input }),
  notifyCrmGoalReached: (input: Record<string, unknown>) =>
    mocks.notify({ kind: 'GOAL_REACHED', input: { ...input, threshold: 100 } }),
  notifyCrmGoalAtRisk: (input: Record<string, unknown>) =>
    mocks.notify({ kind: 'GOAL_AT_RISK', input: { ...input, threshold: 0 } }),
}))
vi.mock('../notification-emitter', () => ({
  workspaceAdminIds: mocks.admins,
}))

import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import { CrmGoalRepository } from '@/src/repositories/crm-goal.repository'
import { CrmGoalEvaluationService } from '../crm-goal-evaluation.service'
import { CrmSettingsService } from '../crm-settings.service'

const repo = vi.mocked(CrmGoalRepository)
const settings = vi.mocked(CrmSettingsService)

const WEEK = {
  start: new Date('2026-12-07T03:00:00Z'),
  end: new Date('2026-12-14T03:00:00Z'),
}

function goal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    workspaceId: 'ws1',
    name: null,
    metric: 'PROPOSALS_SENT',
    scope: 'USER',
    ownerUserId: 'u1',
    teamId: null,
    periodicity: 'WEEKLY',
    target: 10,
    customStartsAt: null,
    customEndsAt: null,
    active: true,
    legacyQuotaId: null,
    createdById: 'u1',
    createdAt: new Date('2026-11-01T00:00:00Z'),
    updatedAt: new Date('2026-11-01T00:00:00Z'),
    deletedAt: null,
    owner: { id: 'u1', name: 'Ana', email: 'ana@x.com' },
    team: null,
    ...overrides,
    // biome-ignore lint/suspicious/noExplicitAny: fixture of the repository row
  } as any
}

function measured(entries: Record<string, number>, period = WEEK) {
  mocks.measureGoals.mockResolvedValue(
    new Map(
      Object.entries(entries).map(([id, achieved]) => [
        id,
        { period, achieved, byUser: new Map() },
      ]),
    ),
  )
}

function enableSettings(overrides: Record<string, unknown> = {}) {
  settings.resolve.mockResolvedValue(
    ok({
      leadReopenStage: 'RECEIVED',
      proposalValidityDays: 15,
      notifyProposalExpiry: true,
      goalNotificationsEnabled: true,
      goalAlertThresholds: [50, 80, 100],
      goalNotifyManagers: false,
      ...overrides,
      // biome-ignore lint/suspicious/noExplicitAny: partial settings fixture
    } as any),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.notify.mockResolvedValue(1)
  mocks.admins.mockResolvedValue([])
  repo.listSentThresholds.mockResolvedValue(ok(new Map()))
  repo.claimAlert.mockResolvedValue(ok(true))
  repo.recordAlerts.mockResolvedValue(ok(undefined))
  enableSettings()
})

describe('CrmGoalEvaluationService.evaluateAlerts()', () => {
  const now = new Date('2026-12-09T15:00:00Z')

  it('announces 80% listing what is missing on every unmet goal', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(
      ok([goal(), goal({ id: 'g2', metric: 'MEETINGS_DONE', target: 3 })]),
    )
    measured({ g1: 8, g2: 2 })

    const result = expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(result.alerts).toBe(2)
    const proposals = mocks.notify.mock.calls
      .map(([call]) => call)
      .find((call) => call.input.goalId === 'g1')
    expect(proposals).toMatchObject({
      kind: 'GOAL_PROGRESS',
      input: {
        workspaceId: 'ws1',
        recipientIds: ['u1'],
        threshold: 80,
        periodKey: String(WEEK.start.getTime()),
        text: {
          title: 'Você atingiu 80% da meta semanal!',
          body: 'Faltam 2 propostas e 1 reunião para concluir',
        },
      },
    })
    expect(repo.recordAlerts).toHaveBeenCalledWith([
      expect.objectContaining({ goalId: 'g1', threshold: 50 }),
    ])
  })

  it('sends the completion alert at 100%', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 10 })

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'GOAL_REACHED',
        input: expect.objectContaining({
          threshold: 100,
          text: expect.objectContaining({
            title: 'Meta concluída! Você concluiu a meta semanal.',
          }),
        }),
      }),
    )
  })

  it('emits goal-reached once, keyed by goal and period, only at 100%', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 10 })

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(emitWorkflowTrigger).toHaveBeenCalledTimes(1)
    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'goal-reached',
      expect.objectContaining({
        workspaceId: 'ws1',
        refId: `g1:${WEEK.start.toISOString()}`,
        data: expect.objectContaining({ goalId: 'g1', target: 10 }),
      }),
    )
  })

  it('does not emit goal-reached below 100% or when the alert was claimed', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 8 })
    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    measured({ g1: 10 })
    repo.claimAlert.mockResolvedValue(ok(false))
    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(emitWorkflowTrigger).not.toHaveBeenCalled()
  })

  it('is idempotent: a threshold already claimed notifies nobody', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 8 })
    repo.claimAlert.mockResolvedValue(ok(false))

    const result = expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(result.alerts).toBe(0)
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('skips thresholds already sent in the period', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 8 })
    repo.listSentThresholds.mockResolvedValue(
      ok(new Map([[`g1:${WEEK.start.getTime()}`, new Set([50, 80])]])),
    )

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(repo.claimAlert).not.toHaveBeenCalled()
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('warns once when little time is left and the goal is under 50%', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 3 })

    expectOk(
      await CrmGoalEvaluationService.evaluateAlerts(
        new Date('2026-12-13T20:00:00Z'),
      ),
    )

    expect(repo.claimAlert).toHaveBeenCalledWith(
      expect.objectContaining({ goalId: 'g1', threshold: 0 }),
    )
    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'GOAL_AT_RISK',
        input: expect.objectContaining({
          threshold: 0,
          periodKey: String(WEEK.start.getTime()),
        }),
      }),
    )
  })

  it('does nothing when the workspace turned the notifications off', async () => {
    enableSettings({ goalNotificationsEnabled: false })
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))

    const result = expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(result.goals).toBe(0)
    expect(mocks.measureGoals).not.toHaveBeenCalled()
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('uses the thresholds configured by the manager', async () => {
    enableSettings({ goalAlertThresholds: [25] })
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 3 })

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          threshold: 25,
          text: expect.objectContaining({
            title: 'Você atingiu 25% da meta semanal!',
          }),
        }),
      }),
    )
  })

  it('copies managers when enabled, with the seller named in the title', async () => {
    enableSettings({ goalNotifyManagers: true })
    mocks.admins.mockResolvedValue(['admin1'])
    repo.listActiveForEvaluation.mockResolvedValue(ok([goal()]))
    measured({ g1: 8 })

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    const managerCall = mocks.notify.mock.calls
      .map(([call]) => call)
      .find((call) => call.input.recipientIds.includes('admin1'))
    expect(managerCall.input.text.title).toBe(
      'Ana: Você atingiu 80% da meta semanal!',
    )
  })

  it('notifies every member of a team goal, naming the team', async () => {
    repo.listActiveForEvaluation.mockResolvedValue(
      ok([
        goal({
          scope: 'TEAM',
          ownerUserId: null,
          owner: null,
          teamId: 't1',
          team: {
            id: 't1',
            name: 'Vendas',
            members: [{ userId: 'u1' }, { userId: 'u2' }],
          },
        }),
      ]),
    )
    measured({ g1: 5 })

    expectOk(await CrmGoalEvaluationService.evaluateAlerts(now))

    const recipients = mocks.notify.mock.calls.map(
      ([call]) => call.input.recipientIds,
    )
    expect(recipients).toEqual([['u1'], ['u2']])
    expect(mocks.notify.mock.calls[0][0].input.text.title).toBe(
      'A equipe Vendas atingiu 50% da meta semanal!',
    )
  })
})

describe('CrmGoalEvaluationService.closePeriods()', () => {
  it('snapshots every ended period without a result, with the pct', async () => {
    const now = new Date('2026-12-08T14:00:00Z')
    repo.listAllForClosing.mockResolvedValue(
      ok([
        goal({
          periodicity: 'DAILY',
          target: 4,
          createdAt: new Date('2026-12-06T15:00:00Z'),
        }),
      ]),
    )
    repo.latestResultStarts.mockResolvedValue(ok(new Map()))
    repo.createResults.mockResolvedValue(ok(2))
    mocks.measureGoals.mockImplementation(
      async (_db, subjects, _now, periodOf) =>
        new Map(
          subjects.map((subject: { id: string }) => [
            subject.id,
            { period: periodOf(subject), achieved: 3, byUser: new Map() },
          ]),
        ),
    )

    const result = expectOk(await CrmGoalEvaluationService.closePeriods(now))

    expect(result).toEqual({ goals: 1, closed: 2 })
    const rows = repo.createResults.mock.calls[0][0]
    expect(rows.map((row) => row.periodStart.toISOString())).toEqual([
      '2026-12-07T03:00:00.000Z',
      '2026-12-06T03:00:00.000Z',
    ])
    expect(rows[0]).toMatchObject({ target: 4, achieved: 3, pct: 75 })
  })

  it('does not re-close periods already snapshotted', async () => {
    const now = new Date('2026-12-08T14:00:00Z')
    repo.listAllForClosing.mockResolvedValue(
      ok([
        goal({
          periodicity: 'DAILY',
          createdAt: new Date('2026-12-06T15:00:00Z'),
        }),
      ]),
    )
    repo.latestResultStarts.mockResolvedValue(
      ok(new Map([['g1', new Date('2026-12-07T03:00:00Z')]])),
    )

    const result = expectOk(await CrmGoalEvaluationService.closePeriods(now))

    expect(result.closed).toBe(0)
    expect(repo.createResults).not.toHaveBeenCalled()
  })

  it('skips inactive goals', async () => {
    repo.listAllForClosing.mockResolvedValue(ok([goal({ active: false })]))
    const result = expectOk(await CrmGoalEvaluationService.closePeriods())
    expect(result).toEqual({ goals: 0, closed: 0 })
  })
})
