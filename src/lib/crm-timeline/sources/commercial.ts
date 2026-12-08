import type { TimelineCategory, TimelineEntry, TimelineScope } from '../types'
import {
  entry,
  hasAny,
  inWindow,
  type TimelineDb,
  type TimelineSource,
  windowFilter,
} from './shared'

const INTEREST_LABELS: Record<string, string> = {
  VERY_LOW: 'muito baixo',
  LOW: 'baixo',
  MEDIUM: 'médio',
  HIGH: 'alto',
  VERY_HIGH: 'muito alto',
}

/** `OR` over the scope's links of a table with lead/company/opportunity/person FKs. */
function linkFilter(
  scope: TimelineScope,
  keys: {
    lead?: string
    company?: string
    opportunity?: string
    person?: string
  },
) {
  const or: Record<string, unknown>[] = []
  if (keys.lead && hasAny(scope.leadIds))
    or.push({ [keys.lead]: { in: scope.leadIds } })
  if (keys.company && hasAny(scope.companyIds))
    or.push({ [keys.company]: { in: scope.companyIds } })
  if (keys.opportunity && hasAny(scope.opportunityIds))
    or.push({ [keys.opportunity]: { in: scope.opportunityIds } })
  if (keys.person && hasAny(scope.personIds))
    or.push({ [keys.person]: { in: scope.personIds } })
  return or as never[]
}

/** Opportunity row: creation, deal won. */
export const opportunitySource: TimelineSource = {
  id: 'opportunity',
  entities: ['OPPORTUNITY', 'COMPANY', 'CUSTOMER'],
  categories: ['COMMERCIAL_MOVE', 'SALE_WON_LOST'],
  async fetch(db, scope, q) {
    const or = linkFilter(scope, { opportunity: 'id', company: 'companyId' })
    if (or.length === 0) return []
    const rows = await db.crmOpportunity.findMany({
      where: { workspaceId: scope.workspaceId, OR: or },
      select: {
        id: true,
        name: true,
        amount: true,
        createdAt: true,
        createdById: true,
        wonAt: true,
        ownerId: true,
        source: true,
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    const out: TimelineEntry[] = []
    for (const opp of rows) {
      if (inWindow(opp.createdAt, q)) {
        out.push(
          entry('opportunity', `created:${opp.id}`, {
            category: 'COMMERCIAL_MOVE',
            action: 'opportunity.created',
            summary: `Oportunidade "${opp.name}" criada`,
            occurredAt: opp.createdAt,
            actorId: opp.createdById,
            origin: 'USER',
            source: opp.source,
            after: {
              amount: opp.amount?.toString() ?? null,
              ownerId: opp.ownerId,
            },
            link: { type: 'OPPORTUNITY', id: opp.id, label: opp.name },
          }),
        )
      }
      if (opp.wonAt && inWindow(opp.wonAt, q)) {
        out.push(
          entry('opportunity', `won:${opp.id}:${opp.wonAt.getTime()}`, {
            category: 'SALE_WON_LOST',
            action: 'opportunity.won',
            summary: `Venda realizada: "${opp.name}"`,
            occurredAt: opp.wonAt,
            actorId: opp.ownerId,
            origin: 'USER',
            source: 'opportunity',
            after: { amount: opp.amount?.toString() ?? null },
            link: { type: 'OPPORTUNITY', id: opp.id, label: opp.name },
          }),
        )
      }
    }
    return out
  },
}

/** PROPOSAL_NEGOTIATION / CANCELLATION from legacy proposals. */
export const proposalSource: TimelineSource = {
  id: 'proposal',
  entities: ['LEAD', 'PERSON', 'COMPANY', 'OPPORTUNITY', 'CUSTOMER'],
  categories: ['PROPOSAL_NEGOTIATION', 'CANCELLATION'],
  async fetch(db, scope, q) {
    const or = linkFilter(scope, {
      lead: 'leadId',
      company: 'companyId',
      opportunity: 'opportunityId',
      person: 'contactId',
    })
    if (or.length === 0) return []
    const rows = await db.crmProposal.findMany({
      where: {
        workspaceId: scope.workspaceId,
        deletedAt: null,
        OR: or,
      },
      include: {
        signatures: { select: { id: true, signerName: true, signedAt: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: q.limit,
    })
    const out: TimelineEntry[] = []
    for (const p of rows) {
      const link = { type: 'DOCUMENT' as const, id: p.id, label: p.name }
      const add = (
        key: string,
        category: TimelineCategory,
        action: string,
        summary: string,
        at: Date | null | undefined,
        actorId: string | null,
        extra: { after?: Record<string, string | null> } = {},
      ) => {
        if (!inWindow(at, q)) return
        out.push(
          entry('proposal', `${p.id}:${key}`, {
            category,
            action,
            summary,
            occurredAt: at,
            actorId,
            origin: actorId ? 'USER' : 'SYSTEM',
            source: 'proposal',
            link,
            ...extra,
          }),
        )
      }
      add(
        'created',
        'PROPOSAL_NEGOTIATION',
        'proposal.created',
        `Proposta "${p.name}" criada`,
        p.createdAt,
        p.createdById,
      )
      add(
        'sent',
        'PROPOSAL_NEGOTIATION',
        'proposal.sent',
        `Proposta "${p.name}" enviada`,
        p.sentAt,
        p.responsibleId,
      )
      add(
        'accepted',
        'PROPOSAL_NEGOTIATION',
        'proposal.accepted',
        `Proposta "${p.name}" aceita${p.acceptedByName ? ` por ${p.acceptedByName}` : ''}`,
        p.acceptedAt,
        null,
      )
      add(
        'expired',
        'CANCELLATION',
        'proposal.expired',
        `Proposta "${p.name}" expirou`,
        p.expiredAt,
        null,
      )
      for (const s of p.signatures) {
        add(
          `signed:${s.id}`,
          'PROPOSAL_NEGOTIATION',
          'proposal.signed',
          `Proposta "${p.name}" assinada por ${s.signerName}`,
          s.signedAt,
          null,
        )
      }
      if (p.status === 'REJECTED') {
        add(
          'rejected',
          'PROPOSAL_NEGOTIATION',
          'proposal.rejected',
          `Proposta "${p.name}" recusada`,
          p.updatedAt,
          null,
        )
      }
    }
    return out
  },
}

const DOCUMENT_EVENT_CATEGORY: Record<
  string,
  { category: TimelineCategory; label: string }
> = {
  CREATED: { category: 'PROPOSAL_NEGOTIATION', label: 'criado' },
  SENT: { category: 'PROPOSAL_NEGOTIATION', label: 'enviado' },
  OPENED: { category: 'CONTENT_ACCESSED', label: 'aberto pelo destinatário' },
  FORWARDED: { category: 'PROPOSAL_NEGOTIATION', label: 'encaminhado' },
  LINK_CLICKED: { category: 'CLICK_REPLY', label: 'link clicado' },
  VIDEO_PLAYED: { category: 'CONTENT_ACCESSED', label: 'vídeo reproduzido' },
  ATTACHMENT_DOWNLOADED: {
    category: 'CONTENT_ACCESSED',
    label: 'anexo baixado',
  },
  PDF_DOWNLOADED: { category: 'CONTENT_ACCESSED', label: 'PDF baixado' },
  FIELDS_SUBMITTED: {
    category: 'PROPOSAL_NEGOTIATION',
    label: 'campos preenchidos',
  },
  ACCEPTED: { category: 'PROPOSAL_NEGOTIATION', label: 'aceito' },
  DECLINED: { category: 'PROPOSAL_NEGOTIATION', label: 'recusado' },
  PAYMENT_STARTED: {
    category: 'PROPOSAL_NEGOTIATION',
    label: 'pagamento iniciado',
  },
  PAID: { category: 'PROPOSAL_NEGOTIATION', label: 'pago' },
  EXPIRED: { category: 'CANCELLATION', label: 'expirado' },
  REOPENED: { category: 'PROPOSAL_NEGOTIATION', label: 'reaberto' },
}

/** Steel Canvas documents (proposals, contracts): lifecycle and views. */
export const documentEventSource: TimelineSource = {
  id: 'document-event',
  entities: ['LEAD', 'PERSON', 'COMPANY', 'OPPORTUNITY', 'CUSTOMER'],
  categories: [
    'PROPOSAL_NEGOTIATION',
    'CONTENT_ACCESSED',
    'CLICK_REPLY',
    'CANCELLATION',
  ],
  async fetch(db, scope, q) {
    const or = linkFilter(scope, {
      lead: 'leadId',
      company: 'companyId',
      opportunity: 'opportunityId',
      person: 'personId',
    })
    if (or.length === 0) return []
    const rows = await db.documentEvent.findMany({
      where: {
        workspaceId: scope.workspaceId,
        createdAt: windowFilter(q),
        document: { deletedAt: null, OR: or },
      },
      include: { document: { select: { id: true, title: true, kind: true } } },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.flatMap((ev) => {
      const meta = DOCUMENT_EVENT_CATEGORY[ev.type]
      if (!meta) return []
      const byUser = Boolean(ev.actorId)
      return [
        entry('document-event', ev.id, {
          category: meta.category,
          action: `document.${ev.type.toLowerCase()}`,
          summary: `Documento "${ev.document.title}" ${meta.label}`,
          occurredAt: ev.createdAt,
          actorId: ev.actorId,
          origin: byUser ? 'USER' : 'WEBHOOK',
          actorLabel: byUser ? null : 'Destinatário',
          source: `document:${ev.document.kind}`,
          link: {
            type: 'DOCUMENT',
            id: ev.document.id,
            label: ev.document.title,
          },
        }),
      ]
    })
  },
}

/** CONTENT_ACCESSED: views of a legacy proposal page. */
export const proposalViewSource: TimelineSource = {
  id: 'proposal-view',
  entities: ['LEAD', 'PERSON', 'COMPANY', 'OPPORTUNITY', 'CUSTOMER'],
  categories: ['CONTENT_ACCESSED'],
  async fetch(db, scope, q) {
    const or = linkFilter(scope, {
      lead: 'leadId',
      company: 'companyId',
      opportunity: 'opportunityId',
      person: 'contactId',
    })
    if (or.length === 0) return []
    const rows = await db.crmProposalView.findMany({
      where: {
        createdAt: windowFilter(q),
        proposal: { workspaceId: scope.workspaceId, deletedAt: null, OR: or },
      },
      include: { proposal: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.map((v) =>
      entry('proposal-view', v.id, {
        category: 'CONTENT_ACCESSED',
        action: 'proposal.viewed',
        summary: `Visualizou a proposta "${v.proposal.name}"`,
        occurredAt: v.createdAt,
        origin: 'WEBHOOK',
        actorLabel: 'Destinatário',
        source: 'proposal-page',
        after: {
          durationSeconds: Math.round(v.durationMs / 1000),
          scrolledPct: v.scrolledPct,
          reachedEnd: v.reachedEnd,
        },
        link: { type: 'DOCUMENT', id: v.proposal.id, label: v.proposal.name },
      }),
    )
  },
}

/** PROPOSAL_NEGOTIATION: proposals presented to the lead (interest level). */
export const proposalPresentationSource: TimelineSource = {
  id: 'proposal-presentation',
  entities: ['LEAD'],
  categories: ['PROPOSAL_NEGOTIATION'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const rows = await db.crmLeadProposalPresentation.findMany({
      where: { leadId: { in: scope.leadIds }, presentedAt: windowFilter(q) },
      orderBy: { presentedAt: 'desc' },
      take: q.limit,
    })
    return rows.map((p) =>
      entry('proposal-presentation', p.id, {
        category: 'PROPOSAL_NEGOTIATION',
        action: 'proposal.presented',
        summary: `Proposta apresentada (interesse ${INTEREST_LABELS[p.interestLevel] ?? p.interestLevel})`,
        occurredAt: p.presentedAt,
        actorId: p.createdById,
        origin: 'USER',
        source: p.format.toLowerCase(),
        after: { amount: p.amount.toString(), interestLevel: p.interestLevel },
      }),
    )
  },
}

/** CANCELLATION: contracts of the company that were canceled. */
export const contractSource: TimelineSource = {
  id: 'contract',
  entities: ['COMPANY', 'CUSTOMER'],
  categories: ['CANCELLATION'],
  async fetch(db: TimelineDb, scope, q) {
    if (!hasAny(scope.companyIds)) return []
    const rows = await db.crmContract.findMany({
      where: {
        workspaceId: scope.workspaceId,
        companyId: { in: scope.companyIds },
        status: 'CANCELED',
        updatedAt: windowFilter(q),
      },
      orderBy: { updatedAt: 'desc' },
      take: q.limit,
    })
    return rows.map((c) =>
      entry('contract', c.id, {
        category: 'CANCELLATION',
        action: 'contract.canceled',
        summary: `Contrato "${c.name}" cancelado`,
        occurredAt: c.updatedAt,
        actorId: c.ownerId,
        origin: 'USER',
        source: 'contract',
        after: { status: c.status },
      }),
    )
  },
}
