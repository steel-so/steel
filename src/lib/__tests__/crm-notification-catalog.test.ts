import { describe, expect, it } from 'vitest'
import {
  CRM_NOTIFICATION_CATALOG,
  CRM_NOTIFICATION_KIND_IDS,
  catalogKindOfNotificationKind,
  crmNotificationDefinitions,
  crmNotificationInboxKinds,
  isCrmNotificationKindId,
  pluralize,
  snippetOf,
} from '../crm-notification-catalog'
import { notificationKindInfo } from '../notification-kind'

describe('pluralize', () => {
  it('should use the singular for one and the plural otherwise', () => {
    expect(pluralize(1, 'dia', 'dias')).toBe('1 dia')
    expect(pluralize(0, 'dia', 'dias')).toBe('0 dias')
    expect(pluralize(3, 'dia', 'dias')).toBe('3 dias')
  })
})

describe('snippetOf', () => {
  it('should flatten whitespace and truncate with an ellipsis', () => {
    expect(snippetOf('  oi\n\n  tudo   bem ')).toBe('oi tudo bem')
    const long = snippetOf('a'.repeat(300), 20)
    expect(long).toHaveLength(20)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('catalog shape', () => {
  it('should register every id with a matching definition', () => {
    for (const id of CRM_NOTIFICATION_KIND_IDS) {
      const def = CRM_NOTIFICATION_CATALOG[id]
      expect(def.id).toBe(id)
      expect(def.label.length).toBeGreaterThan(3)
      expect(def.description.length).toBeGreaterThan(3)
      expect(def.defaultRecipients.length).toBeGreaterThan(0)
      expect(def.defaultChannels.inApp).toBe(true)
    }
    expect(crmNotificationDefinitions()).toHaveLength(
      CRM_NOTIFICATION_KIND_IDS.length,
    )
  })

  it('should map every kind to a label in the inbox kind table', () => {
    for (const def of crmNotificationDefinitions()) {
      const info = notificationKindInfo(def.notificationKind)
      expect(info.module).toBe('CRM')
      // A fallback label looks like "Crm lead qualified".
      expect(info.label).not.toMatch(/^Crm /)
    }
  })

  it('should recognize catalog ids and map notification kinds back', () => {
    expect(isCrmNotificationKindId('SALE_WON')).toBe(true)
    expect(isCrmNotificationKindId('CRM_SALE_WON')).toBe(false)
    expect(catalogKindOfNotificationKind('CRM_SALE_WON')).toBe('SALE_WON')
    expect(catalogKindOfNotificationKind('CRM_TASK_DUE')).toBe(
      'FOLLOWUP_OVERDUE',
    )
    expect(catalogKindOfNotificationKind('SD_TICKET_CREATED')).toBeNull()
    expect(crmNotificationInboxKinds()).toContain('CRM_LEAD_ASSIGNED')
  })
})

describe('templates', () => {
  it('should word a routed lead assignment', () => {
    const copy = CRM_NOTIFICATION_CATALOG.LEAD_ASSIGNED.template({
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      routed: true,
    })
    expect(copy.title).toBe('Lead atribuído a você: Acme')
    expect(copy.body).toContain('regras de roteamento')
    expect(copy.path).toBe('/crm/leads?record=l1')
  })

  it('should include the score of a qualified lead only when known', () => {
    const base = { leadId: 'l1', leadName: 'Acme', ownerId: 'u1' }
    const withScore = CRM_NOTIFICATION_CATALOG.LEAD_QUALIFIED.template({
      ...base,
      score: 82,
    })
    expect(withScore.body).toContain('pontuação 82')
    const without = CRM_NOTIFICATION_CATALOG.LEAD_QUALIFIED.template(base)
    expect(without.body).not.toContain('pontuação')
  })

  it('should show the amount of a new opportunity when present', () => {
    const def = CRM_NOTIFICATION_CATALOG.OPPORTUNITY_CREATED
    const base = { opportunityId: 'o1', name: 'Plano Fibra', ownerId: 'u1' }
    expect(
      def.template({ ...base, amountLabel: 'R$ 1.200,00' }).body,
    ).toContain('R$ 1.200,00')
    expect(def.template(base).path).toBe('/crm/opportunities?record=o1')
  })

  it('should quote the message snippet of the AI commercial interest', () => {
    const copy = CRM_NOTIFICATION_CATALOG.COMMERCIAL_INTEREST_AI.template({
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      snippet: 'quero   fechar\n o plano ainda hoje',
      channel: 'WHATSAPP',
      messageId: 'm1',
    })
    expect(copy.title).toBe('Interesse comercial: Acme')
    expect(copy.body).toContain('no WhatsApp')
    expect(copy.body).toContain('“quero fechar o plano ainda hoje”')
  })

  it('should warn about a lost lead asking again without quoting the message', () => {
    const def = CRM_NOTIFICATION_CATALOG.COMMERCIAL_INTEREST_AI
    const payload = {
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      snippet: 'quanto custa o plano secreto?',
      messageId: 'm1',
      lostLeadDay: '2026-12-15',
    }
    const copy = def.template(payload)
    expect(copy.title).toBe('Lead perdido voltou a pedir preço/demo: Acme')
    expect(copy.body).not.toContain('secreto')
    expect(copy.path).toBe('/crm/leads?record=l1')
    expect(def.entityId(payload)).toBe('lost:l1:2026-12-15')
    expect(def.entityId({ ...payload, messageId: 'm2' })).toBe(
      'lost:l1:2026-12-15',
    )
    expect(def.entityId({ ...payload, lostLeadDay: undefined })).toBe('m1')
  })

  it('should carry the revert deep link of an automatic stage change', () => {
    const copy = CRM_NOTIFICATION_CATALOG.STAGE_AUTO_CHANGED.template({
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      fromStageLabel: 'Recebido',
      toStageLabel: 'Em contato',
      reason: 'respondeu o e-mail',
      historyId: 'h9',
    })
    expect(copy.body).toBe(
      'De Recebido para Em contato (respondeu o e-mail). Se não faz sentido, use Reverter.',
    )
    expect(copy.path).toBe('/crm/leads?record=l1&revert=h9')
  })

  it('should name the channel of a lead reply', () => {
    const def = CRM_NOTIFICATION_CATALOG.LEAD_REPLIED
    const base = {
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      messageId: 'm1',
    }
    expect(
      def.template({ ...base, channel: 'EMAIL', snippet: 'Pode ligar?' }).body,
    ).toBe('Resposta por e-mail: “Pode ligar?”')
    expect(def.template({ ...base, channel: 'WHATSAPP' }).body).toBe(
      'O lead respondeu por WhatsApp.',
    )
  })

  it('should pluralize the days of a pending proposal', () => {
    const def = CRM_NOTIFICATION_CATALOG.PROPOSAL_PENDING
    const base = {
      documentId: 'd1',
      title: 'Proposta Acme',
      ownerId: 'u1',
      reason: 'NO_ANSWER' as const,
    }
    expect(def.template({ ...base, days: 1 }).body).toContain('há 1 dia.')
    expect(def.template({ ...base, days: 5 }).body).toContain('há 5 dias.')
    expect(def.template({ ...base, reason: 'AWAITING_APPROVAL' }).body).toBe(
      'Esta proposta está aguardando aprovação.',
    )
    expect(def.template(base).path).toBe('/crm/documents/d1')
  })

  it('should word an overdue follow-up', () => {
    const copy = CRM_NOTIFICATION_CATALOG.FOLLOWUP_OVERDUE.template({
      taskId: 't1',
      title: 'Ligar para o Acme',
      assigneeId: 'u1',
      dueDate: new Date('2026-12-01T12:00:00Z'),
    })
    expect(copy.title).toBe('Tarefa atrasada: Ligar para o Acme')
    expect(copy.path).toBe('/crm/tasks?record=t1')
  })

  it('should celebrate a won sale with or without the amount', () => {
    const def = CRM_NOTIFICATION_CATALOG.SALE_WON
    const base = { leadId: 'l1', name: 'Acme', ownerId: 'u1' }
    expect(
      def.template({ ...base, amountLabel: 'R$ 5.000,00' }).body,
    ).toContain('R$ 5.000,00')
    expect(def.template(base).title).toBe('Venda realizada: Acme')
  })

  it('should word goal deadlines with plural, today and progress', () => {
    const def = CRM_NOTIFICATION_CATALOG.GOAL_DEADLINE_NEAR
    const base = { goalId: 'g1', name: 'Meta de dezembro' }
    expect(def.template({ ...base, daysLeft: 1 }).body).toBe(
      'Falta 1 dia para a meta encerrar.',
    )
    expect(
      def.template({ ...base, daysLeft: 3, progressPercent: 71.6 }).body,
    ).toBe('Faltam 3 dias para a meta encerrar, com 72% atingido.')
    expect(def.template({ ...base, daysLeft: 0 }).body).toBe(
      'A meta encerra hoje.',
    )
  })

  it('should congratulate a reached goal', () => {
    const copy = CRM_NOTIFICATION_CATALOG.GOAL_REACHED.template({
      goalId: 'g1',
      name: 'Meta de dezembro',
    })
    expect(copy.title).toBe('Meta atingida: Meta de dezembro')
  })

  it('should keep the producer text of a goal notice', () => {
    const text = {
      title: 'Você atingiu 80% da meta semanal!',
      body: 'Faltam 2 propostas e 1 reunião para concluir',
    }
    const copy = CRM_NOTIFICATION_CATALOG.GOAL_PROGRESS.template({
      goalId: 'g1',
      name: 'Meta',
      periodKey: '1',
      threshold: 80,
      text,
    })
    expect(copy).toMatchObject({ ...text, path: '/crm/goals?record=g1' })
    expect(
      CRM_NOTIFICATION_CATALOG.GOAL_AT_RISK.template({
        goalId: 'g1',
        name: 'Meta',
        periodKey: '1',
        text,
      }).title,
    ).toBe(text.title)
  })

  it('should word the renewal notice and default its screen', () => {
    const copy = CRM_NOTIFICATION_CATALOG.CONTRACT_EXPIRING.template({
      contractId: 'c1',
      contractName: 'Plano Anual',
      customerName: 'Acme',
      ownerId: 'u1',
      body: 'Faltam 30 dias para o vencimento.',
      termEnd: new Date('2027-02-01T12:00:00Z'),
      window: '30',
    })
    expect(copy).toEqual({
      title: 'Renovação: Plano Anual · Acme',
      body: 'Faltam 30 dias para o vencimento.',
      path: '/crm/customers/renewals',
    })
  })
})

describe('entity and dedupe discriminators', () => {
  it('should dedupe goal notices by goal, period and threshold', () => {
    const base = { goalId: 'g1', name: 'x', periodKey: '100' }
    const progress = CRM_NOTIFICATION_CATALOG.GOAL_PROGRESS
    expect(progress.entityId({ ...base, threshold: 50 })).toBe('g1')
    expect(progress.dedupeSuffix?.({ ...base, threshold: 50 })).toBe('100:50')
    expect(progress.dedupeSuffix?.({ ...base, threshold: 80 })).not.toBe(
      progress.dedupeSuffix?.({ ...base, threshold: 50 }),
    )
    expect(
      progress.dedupeSuffix?.({ ...base, periodKey: '200', threshold: 50 }),
    ).not.toBe(progress.dedupeSuffix?.({ ...base, threshold: 50 }))
    expect(CRM_NOTIFICATION_CATALOG.GOAL_AT_RISK.dedupeSuffix?.(base)).toBe(
      '100',
    )
  })

  it('should dedupe a renewal notice by contract, term end and window', () => {
    const def = CRM_NOTIFICATION_CATALOG.CONTRACT_EXPIRING
    const base = {
      contractId: 'c1',
      contractName: 'x',
      customerName: 'y',
      ownerId: 'u1',
      body: '',
      termEnd: new Date('2027-02-01T12:00:00Z'),
      window: '30',
    }
    expect(def.entityId(base)).toBe('c1')
    expect(def.dedupeSuffix?.(base)).toBe('2027-02-01:30')
    expect(def.dedupeSuffix?.({ ...base, window: '7' })).not.toBe(
      def.dedupeSuffix?.(base),
    )
    expect(
      def.dedupeSuffix?.({
        ...base,
        termEnd: new Date('2028-02-01T12:00:00Z'),
      }),
    ).not.toBe(def.dedupeSuffix?.(base))
  })

  it('should dedupe a rescheduled follow-up by its due date', () => {
    const def = CRM_NOTIFICATION_CATALOG.FOLLOWUP_OVERDUE
    const task = { taskId: 't1', title: 'x', assigneeId: 'u1' }
    const a = def.dedupeSuffix?.({ ...task, dueDate: new Date('2026-12-01') })
    const b = def.dedupeSuffix?.({ ...task, dueDate: new Date('2026-12-02') })
    expect(a).not.toBe(b)
  })

  it('should count one commercial-interest notice per message', () => {
    const def = CRM_NOTIFICATION_CATALOG.COMMERCIAL_INTEREST_AI
    expect(
      def.entityId({
        leadId: 'l1',
        leadName: 'x',
        ownerId: 'u1',
        snippet: 's',
        messageId: 'm7',
      }),
    ).toBe('m7')
  })
})
