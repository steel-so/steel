import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../crm-notification.service', () => ({
  CrmNotificationService: { notify: vi.fn() },
}))

import { CrmNotificationService } from '../crm-notification.service'
import {
  formatBrl,
  notifiedCount,
  notifyCrmCommercialInterest,
  notifyCrmContractExpiringKind,
  notifyCrmGoalAtRisk,
  notifyCrmGoalProgress,
  notifyCrmGoalReached,
  notifyCrmLeadQualified,
  notifyCrmLeadReplied,
  notifyCrmOpportunityCreated,
  notifyCrmProposalPending,
  notifyCrmStageAutoChanged,
} from '../crm-notification-helpers'

const notify = vi.mocked(CrmNotificationService.notify)

beforeEach(() => {
  vi.clearAllMocks()
  notify.mockResolvedValue({
    delivered: 2,
    deferred: 1,
    digested: 1,
    deduped: 5,
    skipped: 3,
  })
})

describe('notifiedCount', () => {
  it('should count what was created, not what was deduped or skipped', () => {
    expect(
      notifiedCount({
        delivered: 2,
        deferred: 1,
        digested: 1,
        deduped: 5,
        skipped: 3,
      }),
    ).toBe(4)
  })
})

describe('formatBrl', () => {
  it('should format reais in pt-BR and tolerate a missing amount', () => {
    expect(formatBrl(1200)?.replace(/\s/g, ' ')).toBe('R$ 1.200,00')
    expect(formatBrl(null)).toBeNull()
    expect(formatBrl(undefined)).toBeNull()
  })
})

describe('kind helpers', () => {
  it.each([
    [
      'LEAD_QUALIFIED',
      () =>
        notifyCrmLeadQualified({
          workspaceId: 'ws1',
          leadId: 'l1',
          leadName: 'Acme',
          ownerId: 'u1',
        }),
    ],
    [
      'OPPORTUNITY_CREATED',
      () =>
        notifyCrmOpportunityCreated({
          workspaceId: 'ws1',
          opportunityId: 'o1',
          name: 'Plano',
          ownerId: 'u1',
        }),
    ],
    [
      'COMMERCIAL_INTEREST_AI',
      () =>
        notifyCrmCommercialInterest({
          workspaceId: 'ws1',
          leadId: 'l1',
          leadName: 'Acme',
          ownerId: 'u1',
          snippet: 'quero comprar',
          messageId: 'm1',
        }),
    ],
    [
      'STAGE_AUTO_CHANGED',
      () =>
        notifyCrmStageAutoChanged({
          workspaceId: 'ws1',
          leadId: 'l1',
          leadName: 'Acme',
          ownerId: 'u1',
          fromStageLabel: 'Recebido',
          toStageLabel: 'Em contato',
          historyId: 'h1',
        }),
    ],
    [
      'LEAD_REPLIED',
      () =>
        notifyCrmLeadReplied({
          workspaceId: 'ws1',
          leadId: 'l1',
          leadName: 'Acme',
          ownerId: 'u1',
          channel: 'EMAIL',
          messageId: 'm1',
        }),
    ],
    [
      'PROPOSAL_PENDING',
      () =>
        notifyCrmProposalPending({
          workspaceId: 'ws1',
          documentId: 'd1',
          title: 'Proposta',
          ownerId: 'u1',
          reason: 'AWAITING_APPROVAL',
          approverId: 'u2',
        }),
    ],
    [
      'GOAL_REACHED',
      () =>
        notifyCrmGoalReached({
          workspaceId: 'ws1',
          goalId: 'g1',
          name: 'Meta',
          recipientIds: ['u1'],
        }),
    ],
    [
      'GOAL_PROGRESS',
      () =>
        notifyCrmGoalProgress({
          workspaceId: 'ws1',
          goalId: 'g1',
          name: 'Meta',
          periodKey: '1',
          threshold: 80,
          recipientIds: ['u1'],
        }),
    ],
    [
      'GOAL_AT_RISK',
      () =>
        notifyCrmGoalAtRisk({
          workspaceId: 'ws1',
          goalId: 'g1',
          name: 'Meta',
          periodKey: '1',
          recipientIds: ['u1'],
        }),
    ],
    [
      'CONTRACT_EXPIRING',
      () =>
        notifyCrmContractExpiringKind({
          workspaceId: 'ws1',
          contractId: 'c1',
          contractName: 'Plano',
          customerName: 'Acme',
          ownerId: 'u1',
          body: 'Faltam 30 dias.',
          termEnd: new Date('2027-02-01T00:00:00Z'),
          window: '30',
        }),
    ],
  ])(
    '%s should call the service with its kind and return the count',
    async (kind, call) => {
      await expect(call()).resolves.toBe(4)
      expect(notify.mock.calls[0][0]).toBe(kind)
      expect(notify.mock.calls[0][1]).toMatchObject({ workspaceId: 'ws1' })
    },
  )
})
