import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-notification-event.repository')
vi.mock('@/src/repositories/crm-notification-limits.repository')
vi.mock('@/src/repositories/crm-notification-preference.repository')
vi.mock('@/src/repositories/notification-recipient.repository')
vi.mock('@/src/lib/mail/crm/send-crm-notification', () => ({
  sendCrmNotificationEmail: vi.fn(),
}))
vi.mock('../notification.service', () => ({
  NotificationService: { notifyUsers: vi.fn() },
}))
vi.mock('../notification-emitter', () => ({ workspaceAdminIds: vi.fn() }))

import { sendCrmNotificationEmail } from '@/src/lib/mail/crm/send-crm-notification'
import { CrmNotificationEventRepository } from '@/src/repositories/crm-notification-event.repository'
import { CrmNotificationLimitsRepository } from '@/src/repositories/crm-notification-limits.repository'
import { CrmNotificationPreferenceRepository } from '@/src/repositories/crm-notification-preference.repository'
import { NotificationRecipientRepository } from '@/src/repositories/notification-recipient.repository'
import { CrmNotificationService } from '../crm-notification.service'
import { NotificationService } from '../notification.service'
import { workspaceAdminIds } from '../notification-emitter'

const events = vi.mocked(CrmNotificationEventRepository)
const limitsRepo = vi.mocked(CrmNotificationLimitsRepository)
const prefs = vi.mocked(CrmNotificationPreferenceRepository)
const recipients = vi.mocked(NotificationRecipientRepository)
const notifyUsers = vi.mocked(NotificationService.notifyUsers)
const adminIds = vi.mocked(workspaceAdminIds)
const sendEmail = vi.mocked(sendCrmNotificationEmail)

// 2026-12-08 15:00 in Sao Paulo (UTC-3): outside any quiet hours below.
const NOON = new Date('2026-12-08T18:00:00.000Z')
// 2026-12-08 23:30 in Sao Paulo.
const NIGHT = new Date('2026-12-09T02:30:00.000Z')

function limitsRow(
  overrides: Partial<{
    crmNotificationsEnabled: boolean
    disabledNotificationKinds: string[]
    mandatoryNotificationKinds: string[]
    crmNotificationDailyCapPerUser: number
    crmNotificationQuietStart: string | null
    crmNotificationQuietEnd: string | null
    notifyManagersOnStageAuto: boolean
  }> = {},
) {
  return {
    crmNotificationsEnabled: true,
    disabledNotificationKinds: [],
    mandatoryNotificationKinds: [],
    crmNotificationDailyCapPerUser: 50,
    crmNotificationQuietStart: null,
    crmNotificationQuietEnd: null,
    notifyManagersOnStageAuto: false,
    proposalPendingDays: 3,
    updatedAt: new Date(),
    ...overrides,
  }
}

function prefRow(
  userId: string,
  values: { inApp: boolean; email: boolean | null },
) {
  return {
    id: `p-${userId}`,
    userId,
    workspaceId: 'ws1',
    kind: 'x',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...values,
  }
}

const leadPayload = {
  workspaceId: 'ws1',
  leadId: 'lead1',
  leadName: 'Acme',
  ownerId: 'u1',
}

beforeEach(() => {
  vi.clearAllMocks()
  limitsRepo.find.mockResolvedValue(ok(null))
  adminIds.mockResolvedValue(['m1', 'm2'])
  recipients.resolve.mockImplementation(async (_ws, ids) =>
    ok({ slug: 'acme', memberIds: ids }),
  )
  prefs.listByKind.mockResolvedValue(ok([]))
  events.countDeliveredSince.mockResolvedValue(ok(0))
  events.countDigestedSince.mockResolvedValue(ok(1))
  events.createIfAbsent.mockResolvedValue(ok(true))
  events.listContacts.mockResolvedValue(
    ok([{ id: 'u1', name: 'Ana', email: 'ana@acme.com' }]),
  )
  events.findWorkspaceLabel.mockResolvedValue(
    ok({ name: 'Acme', slug: 'acme' }),
  )
  events.refreshDigest.mockResolvedValue(ok(1))
  notifyUsers.mockResolvedValue(ok(1))
  sendEmail.mockResolvedValue({ id: 'e1' } as never)
})

describe('CrmNotificationService.notify: delivery', () => {
  it('should write the in-app notice with the catalog copy and deep link', async () => {
    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result).toEqual({
      delivered: 1,
      deferred: 0,
      digested: 0,
      deduped: 0,
      skipped: 0,
    })
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        userIds: ['u1'],
        kind: 'CRM_LEAD_ASSIGNED',
        title: 'Lead atribuído a você: Acme',
        href: '/acme/crm/leads?record=lead1',
        dedupeKey: expect.stringMatching(/^crm:LEAD_ASSIGNED:lead1:/),
      }),
    )
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('should record the event in the dedupe ledger as DELIVERED', async () => {
    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: NOON,
    })

    expect(events.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        userId: 'u1',
        kind: 'LEAD_ASSIGNED',
        entityId: 'lead1',
        status: 'DELIVERED',
        deliveredAt: NOON,
        deliverAt: null,
      }),
    )
  })

  it('should also e-mail kinds whose default channels include e-mail', async () => {
    await CrmNotificationService.notify(
      'SALE_WON',
      { workspaceId: 'ws1', leadId: 'lead1', name: 'Acme', ownerId: 'u1' },
      { now: NOON },
    )

    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@acme.com',
        username: 'Ana',
        workspaceName: 'Acme',
        title: 'Venda realizada: Acme',
      }),
    )
  })

  it('should never throw: a failing dependency becomes a skipped result', async () => {
    recipients.resolve.mockRejectedValue(new Error('db down'))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
    )

    expect(result.skipped).toBe(1)
    expect(result.delivered).toBe(0)
  })

  it('should keep going when the e-mail provider fails', async () => {
    adminIds.mockResolvedValue([])
    sendEmail.mockRejectedValue(new Error('resend down'))

    const result = await CrmNotificationService.notify(
      'SALE_WON',
      { workspaceId: 'ws1', leadId: 'lead1', name: 'Acme', ownerId: 'u1' },
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
    expect(notifyUsers).toHaveBeenCalled()
  })
})

describe('CrmNotificationService.notify: recipients', () => {
  it('should send LEAD_QUALIFIED to the owner and the managers', async () => {
    const result = await CrmNotificationService.notify(
      'LEAD_QUALIFIED',
      { ...leadPayload },
      { now: NOON },
    )

    expect(recipients.resolve).toHaveBeenCalledWith('ws1', ['u1', 'm1', 'm2'])
    expect(result.delivered).toBe(3)
  })

  it('should not look up the managers for an owner-only kind', async () => {
    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: NOON,
    })

    expect(adminIds).not.toHaveBeenCalled()
  })

  it('should add the managers to STAGE_AUTO_CHANGED only when opted in', async () => {
    const payload = {
      workspaceId: 'ws1',
      leadId: 'lead1',
      leadName: 'Acme',
      ownerId: 'u1',
      fromStageLabel: 'Recebido',
      toStageLabel: 'Em contato',
      historyId: 'h1',
    }

    await CrmNotificationService.notify('STAGE_AUTO_CHANGED', payload, {
      now: NOON,
    })
    expect(recipients.resolve).toHaveBeenLastCalledWith('ws1', ['u1'])

    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ notifyManagersOnStageAuto: true })),
    )
    await CrmNotificationService.notify(
      'STAGE_AUTO_CHANGED',
      { ...payload, historyId: 'h2' },
      { now: NOON },
    )
    expect(recipients.resolve).toHaveBeenLastCalledWith('ws1', [
      'u1',
      'm1',
      'm2',
    ])
  })

  it('should skip the actor and recipients who left the workspace', async () => {
    recipients.resolve.mockResolvedValue(
      ok({ slug: 'acme', memberIds: ['m1'] }),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_QUALIFIED',
      { ...leadPayload, actorId: 'u1' },
      { now: NOON },
    )

    expect(recipients.resolve).toHaveBeenCalledWith('ws1', ['m1', 'm2'])
    expect(result.delivered).toBe(1)
  })

  it('should do nothing when nobody is left to notify', async () => {
    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      { ...leadPayload, ownerId: null },
      { now: NOON },
    )

    expect(result.delivered).toBe(0)
    expect(recipients.resolve).not.toHaveBeenCalled()
  })

  it('should route the follow-up reminder to the assignee', async () => {
    await CrmNotificationService.notify(
      'FOLLOWUP_OVERDUE',
      {
        workspaceId: 'ws1',
        taskId: 't1',
        title: 'Ligar',
        assigneeId: 'u9',
        dueDate: new Date('2026-12-08T12:00:00Z'),
      },
      { now: NOON },
    )

    expect(recipients.resolve).toHaveBeenCalledWith('ws1', ['u9'])
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'CRM_TASK_DUE' }),
    )
  })
})

describe('CrmNotificationService.notify: dedupe', () => {
  it('should not deliver again when the ledger already has the key', async () => {
    events.createIfAbsent.mockResolvedValue(ok(false))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.deduped).toBe(1)
    expect(result.delivered).toBe(0)
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('should use the same window key inside a window and another outside', async () => {
    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: NOON,
    })
    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: new Date(NOON.getTime() + 60 * 1000),
    })
    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: new Date(NOON.getTime() + 60 * 60 * 1000),
    })

    const keys = events.createIfAbsent.mock.calls.map(
      ([input]) => input.windowKey,
    )
    expect(keys[0]).toBe(keys[1])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('should key a kind that is notified once per entity as "once"', async () => {
    await CrmNotificationService.notify(
      'OPPORTUNITY_CREATED',
      {
        workspaceId: 'ws1',
        opportunityId: 'o1',
        name: 'Plano',
        ownerId: 'u1',
      },
      { now: NOON },
    )

    expect(events.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 'o1', windowKey: 'once' }),
    )
  })
})

describe('CrmNotificationService.notify: preferences', () => {
  it('should skip a user who muted the kind in-app and has e-mail off', async () => {
    prefs.listByKind.mockResolvedValue(
      ok([prefRow('u1', { inApp: false, email: false })]),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.skipped).toBe(1)
    expect(notifyUsers).not.toHaveBeenCalled()
    expect(events.createIfAbsent).not.toHaveBeenCalled()
  })

  it('should send only the e-mail when the user muted in-app but kept e-mail', async () => {
    prefs.listByKind.mockResolvedValue(
      ok([prefRow('u1', { inApp: false, email: true })]),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
    expect(notifyUsers).not.toHaveBeenCalled()
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it('should respect the e-mail opt-out of a kind that e-mails by default', async () => {
    adminIds.mockResolvedValue([])
    prefs.listByKind.mockResolvedValue(
      ok([prefRow('u1', { inApp: true, email: false })]),
    )

    await CrmNotificationService.notify(
      'SALE_WON',
      { workspaceId: 'ws1', leadId: 'lead1', name: 'Acme', ownerId: 'u1' },
      { now: NOON },
    )

    expect(notifyUsers).toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('should ignore the mute of a mandatory kind', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ mandatoryNotificationKinds: ['LEAD_ASSIGNED'] })),
    )
    prefs.listByKind.mockResolvedValue(
      ok([prefRow('u1', { inApp: false, email: false })]),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
    expect(notifyUsers).toHaveBeenCalled()
  })

  it('should fall back to the defaults when the preferences lookup fails', async () => {
    prefs.listByKind.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
  })
})

describe('CrmNotificationService.notify: manager limits', () => {
  it('should skip everything when the manager switched the CRM notices off', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationsEnabled: false })),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.skipped).toBe(1)
    expect(recipients.resolve).not.toHaveBeenCalled()
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('should skip a kind the manager disabled and keep the others', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ disabledNotificationKinds: ['LEAD_ASSIGNED'] })),
    )

    const disabled = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )
    const other = await CrmNotificationService.notify(
      'OPPORTUNITY_CREATED',
      {
        workspaceId: 'ws1',
        opportunityId: 'o1',
        name: 'Plano',
        ownerId: 'u1',
      },
      { now: NOON },
    )

    expect(disabled.skipped).toBe(1)
    expect(other.delivered).toBe(1)
  })

  it('should fail open when the limits lookup fails', async () => {
    limitsRepo.find.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
  })
})

describe('CrmNotificationService.notify: quiet hours', () => {
  const quiet = limitsRow({
    crmNotificationQuietStart: '22:00',
    crmNotificationQuietEnd: '07:00',
  })

  it('should hold a regular notice until the quiet hours end', async () => {
    limitsRepo.find.mockResolvedValue(ok(quiet))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NIGHT },
    )

    expect(result.deferred).toBe(1)
    expect(result.delivered).toBe(0)
    expect(notifyUsers).not.toHaveBeenCalled()
    expect(events.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'DEFERRED',
        deliverAt: new Date('2026-12-09T10:00:00.000Z'),
        deliveredAt: null,
      }),
    )
  })

  it('should deliver an urgent kind during the quiet hours', async () => {
    limitsRepo.find.mockResolvedValue(ok(quiet))

    const result = await CrmNotificationService.notify(
      'LEAD_REPLIED',
      {
        workspaceId: 'ws1',
        leadId: 'lead1',
        leadName: 'Acme',
        ownerId: 'u1',
        channel: 'WHATSAPP',
        messageId: 'm1',
        snippet: 'Quero fechar',
      },
      { now: NIGHT },
    )

    expect(result.delivered).toBe(1)
    expect(notifyUsers).toHaveBeenCalled()
  })

  it('should deliver a regular notice outside the quiet hours', async () => {
    limitsRepo.find.mockResolvedValue(ok(quiet))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
  })
})

describe('CrmNotificationService.notify: daily cap and digest', () => {
  it('should group the notices over the cap into one digest', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationDailyCapPerUser: 2 })),
    )
    events.countDeliveredSince.mockResolvedValue(ok(2))
    events.countDigestedSince.mockResolvedValue(ok(1))
    notifyUsers.mockResolvedValue(ok(1))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.digested).toBe(1)
    expect(result.delivered).toBe(0)
    expect(events.createIfAbsent).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DIGESTED', deliveredAt: null }),
    )
    expect(notifyUsers).toHaveBeenCalledTimes(1)
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'CRM_NOTIFICATION_DIGEST',
        title: '1 aviso do CRM agrupado hoje',
        href: '/acme/inbox',
        dedupeKey: 'crm-digest:2026-12-08',
      }),
    )
    expect(events.refreshDigest).not.toHaveBeenCalled()
  })

  it('should refresh the existing digest with the running count', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationDailyCapPerUser: 1 })),
    )
    events.countDeliveredSince.mockResolvedValue(ok(1))
    events.countDigestedSince.mockResolvedValue(ok(4))
    notifyUsers.mockResolvedValue(ok(0))

    await CrmNotificationService.notify('LEAD_ASSIGNED', leadPayload, {
      now: NOON,
    })

    expect(events.refreshDigest).toHaveBeenCalledWith(
      expect.objectContaining({
        dedupeKey: 'crm-digest:2026-12-08',
        title: '4 avisos do CRM agrupados hoje',
      }),
    )
  })

  it('should not digest a duplicate', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationDailyCapPerUser: 1 })),
    )
    events.countDeliveredSince.mockResolvedValue(ok(5))
    events.createIfAbsent.mockResolvedValue(ok(false))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.deduped).toBe(1)
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('should deliver while the user is under the cap', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationDailyCapPerUser: 3 })),
    )
    events.countDeliveredSince.mockResolvedValue(ok(2))

    const result = await CrmNotificationService.notify(
      'LEAD_ASSIGNED',
      leadPayload,
      { now: NOON },
    )

    expect(result.delivered).toBe(1)
  })
})

describe('CrmNotificationService.releaseDeferred', () => {
  const due = {
    id: 'ev1',
    workspaceId: 'ws1',
    userId: 'u1',
    kind: 'LEAD_ASSIGNED',
    entityId: 'lead1',
    windowKey: 'k',
    status: 'DEFERRED' as const,
    inApp: true,
    email: false,
    title: 'Lead atribuído a você: Acme',
    body: 'corpo',
    href: '/acme/crm/leads?record=lead1',
    deliverAt: new Date('2026-12-09T10:00:00Z'),
    deliveredAt: null,
    createdAt: new Date('2026-12-09T02:30:00Z'),
  }
  const morning = new Date('2026-12-09T10:05:00Z')

  beforeEach(() => {
    events.listDue.mockResolvedValue(ok([due]))
    events.claimDeferred.mockResolvedValue(ok(true))
  })

  it('should claim and deliver the notices whose quiet hours are over', async () => {
    const result = await CrmNotificationService.releaseDeferred(morning)

    expect(result).toEqual({ released: 1, digested: 0 })
    expect(events.claimDeferred).toHaveBeenCalledWith(
      'ev1',
      'DELIVERED',
      morning,
    )
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ['u1'],
        kind: 'CRM_LEAD_ASSIGNED',
        title: due.title,
        href: due.href,
      }),
    )
  })

  it('should not deliver a row another worker already took', async () => {
    events.claimDeferred.mockResolvedValue(ok(false))

    const result = await CrmNotificationService.releaseDeferred(morning)

    expect(result.released).toBe(0)
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('should digest a held notice when the user is already over the cap', async () => {
    limitsRepo.find.mockResolvedValue(
      ok(limitsRow({ crmNotificationDailyCapPerUser: 1 })),
    )
    events.countDeliveredSince.mockResolvedValue(ok(1))

    const result = await CrmNotificationService.releaseDeferred(morning)

    expect(result).toEqual({ released: 0, digested: 1 })
    expect(events.claimDeferred).toHaveBeenCalledWith(
      'ev1',
      'DIGESTED',
      morning,
    )
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'CRM_NOTIFICATION_DIGEST' }),
    )
  })

  it('should drop a notice of someone who left the workspace', async () => {
    recipients.resolve.mockResolvedValue(ok(null))

    const result = await CrmNotificationService.releaseDeferred(morning)

    expect(result).toEqual({ released: 0, digested: 0 })
    expect(notifyUsers).not.toHaveBeenCalled()
  })

  it('should never throw when the queue cannot be read', async () => {
    events.listDue.mockResolvedValue(
      err({ code: 'DATABASE_ERROR' as const, message: 'down' }),
    )

    await expect(
      CrmNotificationService.releaseDeferred(morning),
    ).resolves.toEqual({ released: 0, digested: 0 })
  })
})
