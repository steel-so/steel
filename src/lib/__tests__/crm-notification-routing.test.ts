import { describe, expect, it } from 'vitest'
import { CRM_NOTIFICATION_CATALOG } from '../crm-notification-catalog'
import {
  collectRecipientIds,
  DEFAULT_CRM_NOTIFICATION_LIMITS,
  effectiveRecipientRules,
  needsManagers,
  resolveChannels,
  resolveCrmNotificationLimits,
} from '../crm-notification-routing'

describe('collectRecipientIds', () => {
  it('should send to the owner only for the owner rule', () => {
    expect(collectRecipientIds(['OWNER'], { ownerId: 'u1' }, ['m1'])).toEqual([
      'u1',
    ])
  })

  it('should add the managers and drop duplicates', () => {
    expect(
      collectRecipientIds(['OWNER', 'MANAGERS'], { ownerId: 'u1' }, [
        'm1',
        'u1',
        'm2',
      ]),
    ).toEqual(['u1', 'm1', 'm2'])
  })

  it('should never notify the actor about their own action', () => {
    expect(
      collectRecipientIds(
        ['OWNER', 'MANAGERS'],
        { ownerId: 'u1', actorId: 'u1' },
        ['m1'],
      ),
    ).toEqual(['m1'])
  })

  it('should skip a missing owner without failing', () => {
    expect(collectRecipientIds(['OWNER'], { ownerId: null }, [])).toEqual([])
    expect(collectRecipientIds(['OWNER'], {}, [])).toEqual([])
  })

  it('should read the assignee, the approver and the explicit list', () => {
    expect(collectRecipientIds(['ASSIGNEE'], { assigneeId: 'a1' }, [])).toEqual(
      ['a1'],
    )
    expect(
      collectRecipientIds(
        CRM_NOTIFICATION_CATALOG.PROPOSAL_PENDING.defaultRecipients,
        { ownerId: 'u1', approverId: 'ap1' },
        [],
      ),
    ).toEqual(['u1', 'ap1'])
    expect(
      collectRecipientIds(
        CRM_NOTIFICATION_CATALOG.GOAL_REACHED.defaultRecipients,
        { ownerId: 'u1', recipientIds: ['u2', 'u3'] },
        [],
      ),
    ).toEqual(['u1', 'u2', 'u3'])
  })

  it('should follow the catalog rule of each kind', () => {
    expect(CRM_NOTIFICATION_CATALOG.LEAD_QUALIFIED.defaultRecipients).toEqual([
      'OWNER',
      'MANAGERS',
    ])
    expect(CRM_NOTIFICATION_CATALOG.SALE_WON.defaultRecipients).toEqual([
      'OWNER',
      'MANAGERS',
    ])
    expect(CRM_NOTIFICATION_CATALOG.LEAD_ASSIGNED.defaultRecipients).toEqual([
      'OWNER',
    ])
    expect(CRM_NOTIFICATION_CATALOG.FOLLOWUP_OVERDUE.defaultRecipients).toEqual(
      ['ASSIGNEE'],
    )
  })
})

describe('effectiveRecipientRules', () => {
  const rules = CRM_NOTIFICATION_CATALOG.STAGE_AUTO_CHANGED.defaultRecipients

  it('should keep the owner only by default', () => {
    const effective = effectiveRecipientRules(
      'STAGE_AUTO_CHANGED',
      rules,
      DEFAULT_CRM_NOTIFICATION_LIMITS,
    )
    expect(effective).toEqual(['OWNER'])
    expect(needsManagers(effective)).toBe(false)
  })

  it('should add the managers when the workspace opted in', () => {
    const effective = effectiveRecipientRules('STAGE_AUTO_CHANGED', rules, {
      ...DEFAULT_CRM_NOTIFICATION_LIMITS,
      notifyManagersOnStageAuto: true,
    })
    expect(effective).toEqual(['OWNER', 'MANAGERS'])
    expect(needsManagers(effective)).toBe(true)
  })

  it('should not touch other kinds', () => {
    expect(
      effectiveRecipientRules(
        'LEAD_ASSIGNED',
        CRM_NOTIFICATION_CATALOG.LEAD_ASSIGNED.defaultRecipients,
        { ...DEFAULT_CRM_NOTIFICATION_LIMITS, notifyManagersOnStageAuto: true },
      ),
    ).toEqual(['OWNER'])
  })
})

describe('resolveChannels', () => {
  const def = CRM_NOTIFICATION_CATALOG.SALE_WON

  it('should use the catalog defaults without a saved choice', () => {
    expect(resolveChannels(def, null, false)).toEqual({
      inApp: true,
      email: true,
    })
    expect(
      resolveChannels(CRM_NOTIFICATION_CATALOG.LEAD_ASSIGNED, undefined, false),
    ).toEqual({ inApp: true, email: false })
  })

  it('should honor the saved choice', () => {
    expect(resolveChannels(def, { inApp: false, email: false }, false)).toEqual(
      { inApp: false, email: false },
    )
    expect(resolveChannels(def, { inApp: true, email: null }, false)).toEqual({
      inApp: true,
      email: true,
    })
  })

  it('should not let a mandatory kind be muted in-app', () => {
    expect(resolveChannels(def, { inApp: false, email: false }, true)).toEqual({
      inApp: true,
      email: false,
    })
  })
})

describe('resolveCrmNotificationLimits', () => {
  it('should fall back to the defaults without a row', () => {
    expect(resolveCrmNotificationLimits(null)).toEqual(
      DEFAULT_CRM_NOTIFICATION_LIMITS,
    )
    expect(DEFAULT_CRM_NOTIFICATION_LIMITS.dailyCap).toBe(50)
    expect(DEFAULT_CRM_NOTIFICATION_LIMITS.enabled).toBe(true)
  })

  it('should map the row and drop kinds that left the catalog', () => {
    const limits = resolveCrmNotificationLimits({
      crmNotificationsEnabled: false,
      disabledNotificationKinds: ['LEAD_REPLIED', 'OLD_KIND'],
      mandatoryNotificationKinds: ['SALE_WON'],
      crmNotificationDailyCapPerUser: 10,
      crmNotificationQuietStart: '22:00',
      crmNotificationQuietEnd: '07:00',
      notifyManagersOnStageAuto: true,
      proposalPendingDays: 5,
    })
    expect(limits).toEqual({
      enabled: false,
      disabledKinds: ['LEAD_REPLIED'],
      mandatoryKinds: ['SALE_WON'],
      dailyCap: 10,
      quietStart: '22:00',
      quietEnd: '07:00',
      notifyManagersOnStageAuto: true,
      proposalPendingDays: 5,
    })
  })
})
