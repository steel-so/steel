import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCadenceRun } from '@/src/__tests__/factories/nov-cadence-followups.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import {
  createCadenceClickToken,
  createCadenceOpenToken,
} from '@/src/lib/crm-cadence/tracking'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-cadence.repository')
vi.mock('@/lib/axiom/logger')
vi.mock('@/src/lib/crm-lead-automation-link')

import { triggerLearnMoreClick } from '@/src/lib/crm-lead-automation-link'
import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import {
  CrmCadenceEnrollmentRepository,
  CrmCadenceRunRepository,
} from '@/src/repositories/crm-cadence.repository'
import {
  CADENCE_SCANNER_WINDOW_MS,
  CrmCadenceTrackingService,
} from '../crm-cadence-tracking.service'

const runs = vi.mocked(CrmCadenceRunRepository)
const enrollments = vi.mocked(CrmCadenceEnrollmentRepository)

const sentAt = new Date('2026-10-29T15:00:00Z')
const later = new Date(sentAt.getTime() + 60 * 60_000)
const URL = 'https://exemplo.com/proposta'

function tracked(
  overrides: { stopOnClick?: boolean; status?: string; createdAt?: Date } = {},
) {
  return {
    ...createFakeCrmCadenceRun({
      id: 'run1',
      enrollmentId: 'enr1',
      createdAt: overrides.createdAt ?? sentAt,
    }),
    cadence: { stopOnClick: overrides.stopOnClick ?? false },
    enrollment: {
      status: (overrides.status ?? 'ACTIVE') as 'ACTIVE',
      leadId: 'lead1',
    },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  runs.findForTracking.mockResolvedValue(ok(tracked()))
  runs.recordOpen.mockResolvedValue(ok(undefined))
  runs.recordClick.mockResolvedValue(ok(undefined))
  enrollments.finish.mockResolvedValue(ok(1))
})

describe('recordOpen()', () => {
  it('should count the open of a known run', async () => {
    const token = createCadenceOpenToken('run1')
    expect(
      expectOk(await CrmCadenceTrackingService.recordOpen(token, later)),
    ).toBe(true)
    expect(runs.recordOpen).toHaveBeenCalledWith('run1', later)
  })

  it('should ignore a bad token and an unknown run', async () => {
    expect(
      expectOk(await CrmCadenceTrackingService.recordOpen('bad.token', later)),
    ).toBe(false)
    expect(runs.findForTracking).not.toHaveBeenCalled()

    runs.findForTracking.mockResolvedValue(ok(null))
    expect(
      expectOk(
        await CrmCadenceTrackingService.recordOpen(
          createCadenceOpenToken('run1'),
          later,
        ),
      ),
    ).toBe(false)
    expect(runs.recordOpen).not.toHaveBeenCalled()
  })

  it('should propagate database errors', async () => {
    const token = createCadenceOpenToken('run1')
    runs.findForTracking.mockResolvedValue(err(databaseError()))
    expectErr(
      await CrmCadenceTrackingService.recordOpen(token, later),
      'DATABASE_ERROR',
    )
    runs.findForTracking.mockResolvedValue(ok(tracked()))
    runs.recordOpen.mockResolvedValue(err(databaseError()))
    expectErr(
      await CrmCadenceTrackingService.recordOpen(token, later),
      'DATABASE_ERROR',
    )
  })
})

describe('resolveClick()', () => {
  const token = () => createCadenceClickToken('run1', URL)

  it('should record the click and send the visitor on', async () => {
    expect(
      expectOk(
        await CrmCadenceTrackingService.resolveClick(token(), URL, later),
      ),
    ).toBe(URL)
    expect(runs.recordClick).toHaveBeenCalledWith('run1', later)
    expect(enrollments.finish).not.toHaveBeenCalled()
  })

  it('should refuse a destination the token does not cover', async () => {
    expectErr(
      await CrmCadenceTrackingService.resolveClick(
        token(),
        'https://evil.com',
        later,
      ),
      'CRM_CAMPAIGN_LINK_INVALID',
    )
    expectErr(
      await CrmCadenceTrackingService.resolveClick(
        'x.y',
        'javascript:1',
        later,
      ),
      'CRM_CAMPAIGN_LINK_INVALID',
    )
    expect(runs.recordClick).not.toHaveBeenCalled()
  })

  it('should stop the enrollment on click when the cadence asks for it', async () => {
    runs.findForTracking.mockResolvedValue(ok(tracked({ stopOnClick: true })))
    await CrmCadenceTrackingService.resolveClick(token(), URL, later)
    expect(enrollments.finish).toHaveBeenCalledWith(
      ['enr1'],
      'STOPPED',
      'CLICKED',
      null,
      later,
    )
  })

  it('should also stop a paused enrollment but not a finished one', async () => {
    runs.findForTracking.mockResolvedValue(
      ok(tracked({ stopOnClick: true, status: 'PAUSED' })),
    )
    await CrmCadenceTrackingService.resolveClick(token(), URL, later)
    expect(enrollments.finish).toHaveBeenCalledTimes(1)

    runs.findForTracking.mockResolvedValue(
      ok(tracked({ stopOnClick: true, status: 'REPLIED' })),
    )
    await CrmCadenceTrackingService.resolveClick(token(), URL, later)
    expect(enrollments.finish).toHaveBeenCalledTimes(1)
  })

  it('should count but not act on clicks that look like a security scanner', async () => {
    runs.findForTracking.mockResolvedValue(ok(tracked({ stopOnClick: true })))
    const soon = new Date(sentAt.getTime() + CADENCE_SCANNER_WINDOW_MS - 1)
    await CrmCadenceTrackingService.resolveClick(token(), URL, soon)
    expect(runs.recordClick).toHaveBeenCalled()
    expect(enrollments.finish).not.toHaveBeenCalled()
  })

  it('should keep redirecting when tracking itself fails', async () => {
    runs.findForTracking.mockResolvedValue(err(databaseError()))
    expect(
      expectOk(
        await CrmCadenceTrackingService.resolveClick(token(), URL, later),
      ),
    ).toBe(URL)

    runs.findForTracking.mockResolvedValue(ok(null))
    expect(
      expectOk(
        await CrmCadenceTrackingService.resolveClick(token(), URL, later),
      ),
    ).toBe(URL)

    runs.findForTracking.mockResolvedValue(ok(tracked({ stopOnClick: true })))
    runs.recordClick.mockResolvedValue(err(databaseError()))
    enrollments.finish.mockResolvedValue(err(databaseError()))
    expect(
      expectOk(
        await CrmCadenceTrackingService.resolveClick(token(), URL, later),
      ),
    ).toBe(URL)
  })
})

describe('resolveClick() lead automation', () => {
  const token = () => createCadenceClickToken('run1', URL)

  it('should fire a learn-more click for the enrolled lead', async () => {
    await CrmCadenceTrackingService.resolveClick(token(), URL, later)
    expect(triggerLearnMoreClick).toHaveBeenCalledWith({
      workspaceId: expect.any(String),
      source: 'cadence_click',
      refId: 'run1',
      leadId: 'lead1',
    })
  })

  it('should ignore a scanner click right after the send', async () => {
    await CrmCadenceTrackingService.resolveClick(
      token(),
      URL,
      new Date(sentAt.getTime() + CADENCE_SCANNER_WINDOW_MS - 1),
    )
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })

  it('should not fire for an unknown run, a bad link or the open pixel', async () => {
    runs.findForTracking.mockResolvedValue(ok(null))
    await CrmCadenceTrackingService.resolveClick(token(), URL, later)
    await CrmCadenceTrackingService.resolveClick('x.y', 'javascript:1', later)
    await CrmCadenceTrackingService.recordOpen(
      createCadenceOpenToken('run1'),
      later,
    )
    expect(triggerLearnMoreClick).not.toHaveBeenCalled()
  })
})

describe('workflow automation triggers', () => {
  it('emits email-opened for an open, keyed by the run', async () => {
    await CrmCadenceTrackingService.recordOpen(
      createCadenceOpenToken('run1'),
      later,
    )

    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'email-opened',
      expect.objectContaining({
        refId: 'cadence:run1:opened',
        leadId: 'lead1',
        channel: 'EMAIL',
        source: 'cadence',
        occurredAt: later,
      }),
    )
  })

  it('emits link-clicked for a real click with the URL', async () => {
    await CrmCadenceTrackingService.resolveClick(
      createCadenceClickToken('run1', URL),
      URL,
      later,
    )

    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'link-clicked',
      expect.objectContaining({
        leadId: 'lead1',
        source: 'cadence',
        data: expect.objectContaining({ url: URL }),
      }),
    )
  })

  it('does not emit a click that comes right after the send (security scanner)', async () => {
    await CrmCadenceTrackingService.resolveClick(
      createCadenceClickToken('run1', URL),
      URL,
      new Date(sentAt.getTime() + CADENCE_SCANNER_WINDOW_MS - 1),
    )

    expect(emitWorkflowTrigger).not.toHaveBeenCalled()
  })

  it('does not emit an open the repository could not record', async () => {
    runs.recordOpen.mockResolvedValue(err(databaseError('x')))
    await CrmCadenceTrackingService.recordOpen(
      createCadenceOpenToken('run1'),
      later,
    )
    expect(emitWorkflowTrigger).not.toHaveBeenCalled()
  })
})
