import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-workflow.repository')
vi.mock('@/src/repositories/crm-workflow-trigger.repository')
vi.mock('@/src/services/crm-workflow-runner')
vi.mock('../crm-workflow-system-trigger.service', async (importActual) => ({
  ...(await importActual<
    typeof import('../crm-workflow-system-trigger.service')
  >()),
  startSystemTriggerRun: vi.fn(async () => true),
}))

import { CrmWorkflowRepository } from '@/src/repositories/crm-workflow.repository'
import { CrmWorkflowTriggerRepository } from '@/src/repositories/crm-workflow-trigger.repository'
import { dbError } from '@/src/repositories/db-error'
import { startSystemTriggerRun } from '../crm-workflow-system-trigger.service'
import {
  CrmWorkflowTriggerScanService,
  contractDaysLeft,
  DELIVERY_RETENTION_MS,
  NO_RESPONSE_OVERLAP_MS,
  noResponseWindow,
} from '../crm-workflow-trigger-scan.service'

const workflows = vi.mocked(CrmWorkflowRepository)
const repo = vi.mocked(CrmWorkflowTriggerRepository)
const start = vi.mocked(startSystemTriggerRun)

const NOW = new Date('2026-12-10T12:00:00.000Z')
const HOUR = 3_600_000

function workflowWith(
  id: string,
  data: Record<string, unknown>,
  activeSince = new Date('2026-12-01T00:00:00.000Z'),
) {
  return {
    id,
    workspaceId: 'ws1',
    createdById: 'owner1',
    updatedAt: activeSince,
    activeVersion: {
      id: `v-${id}`,
      updatedAt: activeSince,
      definition: {
        trigger: { id: 'trigger', position: { x: 0, y: 0 }, data },
        nodes: [],
        edges: [],
      },
    },
  } as never
}

const whatsapp = (id: string, sentAt: Date) => ({
  id,
  workspaceId: 'ws1',
  conversationId: `c-${id}`,
  sentAt,
  waId: '5511999990000',
  personId: 'p1',
})

beforeEach(() => {
  start.mockResolvedValue(true)
  repo.listUnansweredWhatsApp.mockResolvedValue(ok([]))
  repo.listUnansweredEmail.mockResolvedValue(ok([]))
  repo.listClaimed.mockResolvedValue(ok(new Set()))
  repo.listExpiringContracts.mockResolvedValue(ok([]))
})

describe('noResponseWindow()', () => {
  it('looks at messages sent at least the wait ago, back to the overlap', () => {
    const window = noResponseWindow(NOW, 24 * HOUR, new Date('2026-01-01'))
    expect(window.sentBefore.toISOString()).toBe('2026-12-09T12:00:00.000Z')
    expect(window.sentAfter.getTime()).toBe(
      window.sentBefore.getTime() - NO_RESPONSE_OVERLAP_MS,
    )
  })

  it('never reaches before the workflow went live', () => {
    const activeSince = new Date('2026-12-09T08:00:00.000Z')
    const window = noResponseWindow(NOW, 24 * HOUR, activeSince)
    expect(window.sentAfter).toEqual(activeSince)
  })
})

describe('contractDaysLeft()', () => {
  it('rounds up the days and never goes below zero', () => {
    expect(contractDaysLeft(NOW, new Date('2026-12-20T11:00:00.000Z'))).toBe(10)
    expect(contractDaysLeft(NOW, new Date('2026-12-10T13:00:00.000Z'))).toBe(1)
    expect(contractDaysLeft(NOW, new Date('2026-12-01T00:00:00.000Z'))).toBe(0)
  })
})

describe('scanNoResponse()', () => {
  it('queries the window of each no-response workflow and starts one run per message', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([
        workflowWith('w1', {
          type: 'no-response',
          waitAmount: 2,
          waitUnit: 'hours',
          channel: 'WHATSAPP',
        }),
        workflowWith('ignored', { type: 'message-read' }),
      ]),
    )
    repo.listUnansweredWhatsApp.mockResolvedValue(
      ok([
        whatsapp('m1', new Date('2026-12-10T09:00:00.000Z')),
        whatsapp('m2', new Date('2026-12-10T09:30:00.000Z')),
      ]),
    )

    const result = await CrmWorkflowTriggerScanService.scanNoResponse(NOW)

    expect(result).toEqual(ok({ workflows: 1, candidates: 2, started: 2 }))
    const window = repo.listUnansweredWhatsApp.mock.calls[0]?.[0]
    expect(window?.workspaceId).toBe('ws1')
    expect(window?.sentBefore.toISOString()).toBe('2026-12-10T10:00:00.000Z')
    expect(repo.listUnansweredEmail).not.toHaveBeenCalled()
    expect(start).toHaveBeenCalledTimes(2)
    expect(start.mock.calls[0]?.[0].payload).toMatchObject({
      event: 'no-response',
      channel: 'WHATSAPP',
      source: 'chat',
      refId: 'WHATSAPP:m1',
      entityId: 'm1',
      occurredAt: '2026-12-10T11:00:00.000Z',
      data: { messageId: 'm1', waitedMinutes: 120 },
    })
  })

  it('reads both channels when the workflow does not pick one', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'no-response' })]),
    )
    repo.listUnansweredEmail.mockResolvedValue(
      ok([
        {
          id: 'e1',
          workspaceId: 'ws1',
          personId: 'p9',
          sentAt: new Date('2026-12-08T00:00:00.000Z'),
          subject: 'Proposta',
        },
      ]),
    )

    await CrmWorkflowTriggerScanService.scanNoResponse(NOW)

    expect(repo.listUnansweredWhatsApp).toHaveBeenCalled()
    expect(repo.listUnansweredEmail).toHaveBeenCalled()
    expect(start.mock.calls[0]?.[0].payload).toMatchObject({
      channel: 'EMAIL',
      source: 'email-log',
      refId: 'EMAIL:e1',
      personId: null,
      data: { subject: 'Proposta' },
    })
  })

  it('is idempotent per message: the ones already claimed are not started again', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'no-response', channel: 'WHATSAPP' })]),
    )
    repo.listUnansweredWhatsApp.mockResolvedValue(
      ok([
        whatsapp('m1', new Date('2026-12-09T01:00:00.000Z')),
        whatsapp('m2', new Date('2026-12-09T02:00:00.000Z')),
      ]),
    )
    repo.listClaimed.mockResolvedValue(ok(new Set(['no-response:WHATSAPP:m1'])))

    const result = await CrmWorkflowTriggerScanService.scanNoResponse(NOW)

    expect(result).toEqual(ok({ workflows: 1, candidates: 2, started: 1 }))
    expect(start).toHaveBeenCalledTimes(1)
    expect(start.mock.calls[0]?.[0].payload.refId).toBe('WHATSAPP:m2')
  })

  it('does not count a run the claim refused', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'no-response', channel: 'WHATSAPP' })]),
    )
    repo.listUnansweredWhatsApp.mockResolvedValue(
      ok([whatsapp('m1', new Date('2026-12-09T01:00:00.000Z'))]),
    )
    start.mockResolvedValue(false)

    const result = await CrmWorkflowTriggerScanService.scanNoResponse(NOW)

    expect(result).toEqual(ok({ workflows: 1, candidates: 1, started: 0 }))
  })

  it('keeps scanning the other workflows when one fails', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([
        workflowWith('bad', { type: 'no-response', channel: 'WHATSAPP' }),
        workflowWith('good', { type: 'no-response', channel: 'WHATSAPP' }),
      ]),
    )
    repo.listUnansweredWhatsApp
      .mockRejectedValueOnce(new Error('db'))
      .mockResolvedValueOnce(
        ok([whatsapp('m1', new Date('2026-12-09T01:00:00.000Z'))]),
      )

    const result = await CrmWorkflowTriggerScanService.scanNoResponse(NOW)

    expect(result).toEqual(ok({ workflows: 2, candidates: 1, started: 1 }))
  })

  it('propagates a failure to list the workflows', async () => {
    workflows.findAllActive.mockResolvedValue(err(dbError('x', new Error('y'))))
    expect((await CrmWorkflowTriggerScanService.scanNoResponse(NOW)).ok).toBe(
      false,
    )
  })
})

describe('scanContractExpiry()', () => {
  const contract = (id: string, endDate: string) => ({
    id,
    workspaceId: 'ws1',
    customerId: 'cust1',
    name: 'Plano Pro',
    endDate: new Date(endDate),
    autoRenew: false,
    value: 1200,
    personId: 'p1',
    companyId: 'co1',
    sourceLeadId: 'lead1',
  })

  it('asks for the contracts ending within daysBefore days', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'contract-expiring', daysBefore: 15 })]),
    )

    await CrmWorkflowTriggerScanService.scanContractExpiry(NOW)

    expect(repo.listExpiringContracts).toHaveBeenCalledWith(
      'ws1',
      NOW,
      new Date('2026-12-25T12:00:00.000Z'),
      expect.any(Number),
    )
  })

  it('starts the workflow per contract and end date with the contract data', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'contract-expiring', daysBefore: 30 })]),
    )
    repo.listExpiringContracts.mockResolvedValue(
      ok([contract('k1', '2026-12-20T00:00:00.000Z')]),
    )

    const result = await CrmWorkflowTriggerScanService.scanContractExpiry(NOW)

    expect(result).toEqual(ok({ workflows: 1, candidates: 1, started: 1 }))
    expect(start.mock.calls[0]?.[0].payload).toMatchObject({
      event: 'contract-expiring',
      entityType: 'contract',
      entityId: 'k1',
      refId: 'k1:2026-12-20',
      data: {
        contractName: 'Plano Pro',
        customerId: 'cust1',
        daysLeft: 10,
        autoRenew: false,
      },
    })
  })

  it('uses a new key once the contract is renewed with another end date', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'contract-expiring', daysBefore: 30 })]),
    )
    repo.listExpiringContracts.mockResolvedValue(
      ok([
        contract('k1', '2026-12-20T00:00:00.000Z'),
        contract('k1', '2027-12-20T00:00:00.000Z'),
      ]),
    )

    await CrmWorkflowTriggerScanService.scanContractExpiry(NOW)

    const refs = start.mock.calls.map(([call]) => call.payload.refId)
    expect(refs).toEqual(['k1:2026-12-20', 'k1:2027-12-20'])
  })

  it('ignores workflows with other triggers', async () => {
    workflows.findAllActive.mockResolvedValue(
      ok([workflowWith('w1', { type: 'no-response' })]),
    )
    const result = await CrmWorkflowTriggerScanService.scanContractExpiry(NOW)
    expect(result).toEqual(ok({ workflows: 0, candidates: 0, started: 0 }))
    expect(repo.listExpiringContracts).not.toHaveBeenCalled()
  })
})

describe('pruneDeliveries()', () => {
  it('drops the claims older than the retention', async () => {
    repo.pruneDeliveries.mockResolvedValue(ok(3))
    const result = await CrmWorkflowTriggerScanService.pruneDeliveries(NOW)
    expect(result).toEqual(ok(3))
    expect(repo.pruneDeliveries).toHaveBeenCalledWith(
      new Date(NOW.getTime() - DELIVERY_RETENTION_MS),
    )
  })
})
