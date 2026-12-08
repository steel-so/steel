import type { TimelineEntry } from '../types'
import {
  entry,
  hasAny,
  type TimelineSource,
  uniq,
  windowFilter,
} from './shared'

const EMAIL_OPT_OUT_SOURCE: Record<string, string> = {
  LINK: 'link de descadastro do e-mail',
  ONE_CLICK: 'descadastro em um clique',
  PREFERENCES: 'central de preferências',
  DISQUALIFIED: 'removido e desqualificado',
}

const WHATSAPP_OPT_OUT_SOURCE: Record<string, string> = {
  KEYWORD: 'palavra-chave (SAIR/PARAR)',
  ADMIN: 'registrado por um administrador',
  AI: 'pedido tratado pela IA',
}

/** COMMS_BLOCK_OPTOUT: e-mail opt-out ledger (LGPD). */
export const emailOptOutSource: TimelineSource = {
  id: 'email-opt-out',
  entities: ['LEAD', 'PERSON'],
  categories: ['COMMS_BLOCK_OPTOUT'],
  async fetch(db, scope, q) {
    const or: Record<string, unknown>[] = []
    if (hasAny(scope.personIds)) or.push({ personId: { in: scope.personIds } })
    if (hasAny(scope.emails)) or.push({ email: { in: scope.emails } })
    if (or.length === 0) return []
    const rows = await db.crmEmailOptOut.findMany({
      where: {
        workspaceId: scope.workspaceId,
        OR: or as never[],
        createdAt: windowFilter(q),
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.map((r) =>
      entry('email-opt-out', r.id, {
        category: 'COMMS_BLOCK_OPTOUT',
        action: 'email.opted_out',
        summary: `Descadastro de e-mail (${EMAIL_OPT_OUT_SOURCE[r.source] ?? r.source})`,
        occurredAt: r.createdAt,
        origin: r.source === 'DISQUALIFIED' ? 'USER' : 'WEBHOOK',
        actorLabel: r.source === 'DISQUALIFIED' ? null : 'Titular',
        source: `email-opt-out:${r.source.toLowerCase()}`,
        after: { email: r.email, source: r.source },
        link: r.campaignId ? { type: 'CAMPAIGN', id: r.campaignId } : null,
        dedupeKey: `EMAIL_OPT_OUT:${r.id}`,
      }),
    )
  },
}

/** COMMS_BLOCK_OPTOUT: WhatsApp broadcast opt-out and contact blocks. */
export const whatsappBlockSource: TimelineSource = {
  id: 'whatsapp-block',
  entities: ['LEAD', 'PERSON'],
  categories: ['COMMS_BLOCK_OPTOUT'],
  async fetch(db, scope, q) {
    const contact: Record<string, unknown>[] = []
    if (hasAny(scope.personIds))
      contact.push({ crmPersonId: { in: scope.personIds } })
    if (hasAny(scope.waIds)) contact.push({ waId: { in: scope.waIds } })
    if (contact.length === 0) return []
    const [optedOut, blocks] = await Promise.all([
      db.whatsAppContact.findMany({
        where: {
          workspaceId: scope.workspaceId,
          OR: contact as never[],
          broadcastOptedOutAt: windowFilter(q),
        },
        select: {
          id: true,
          broadcastOptedOutAt: true,
          broadcastOptOutSource: true,
        },
        take: q.limit,
      }),
      db.whatsAppContactBlock.findMany({
        where: {
          workspaceId: scope.workspaceId,
          blockedAt: windowFilter(q),
          OR: [
            { contact: { OR: contact as never[] } },
            ...(hasAny(scope.waIds) ? [{ waId: { in: scope.waIds } }] : []),
          ],
        },
        orderBy: { blockedAt: 'desc' },
        take: q.limit,
      }),
    ])
    const out: TimelineEntry[] = []
    for (const c of optedOut) {
      if (!c.broadcastOptedOutAt) continue
      const via = c.broadcastOptOutSource
      out.push(
        entry('whatsapp-block', `optout:${c.id}`, {
          category: 'COMMS_BLOCK_OPTOUT',
          action: 'whatsapp.opted_out',
          summary: `Descadastro de transmissões no WhatsApp${via ? ` (${WHATSAPP_OPT_OUT_SOURCE[via] ?? via})` : ''}`,
          occurredAt: c.broadcastOptedOutAt,
          origin: via === 'KEYWORD' ? 'WEBHOOK' : via === 'AI' ? 'AI' : 'USER',
          actorLabel:
            via === 'KEYWORD' ? 'Titular' : via === 'AI' ? 'IA' : null,
          source: 'whatsapp',
          after: { source: via },
        }),
      )
    }
    for (const b of blocks) {
      out.push(
        entry('whatsapp-block', `block:${b.id}`, {
          category: 'COMMS_BLOCK_OPTOUT',
          action: 'whatsapp.blocked',
          summary: 'Contato bloqueado no WhatsApp',
          occurredAt: b.blockedAt,
          actorId: b.blockedById,
          origin: b.origin === 'PROVIDER' ? 'IMPORT' : 'USER',
          actorLabel:
            b.origin === 'PROVIDER' ? 'Sincronização do provedor' : null,
          source: `whatsapp:${b.connectionId}`,
          snippet: b.reason,
          after: { reason: b.reason, origin: b.origin },
          dedupeKey: `WHATSAPP_BLOCK:${b.id}`,
        }),
      )
    }
    return out
  },
}

/** AUTOMATION_REVERTED: merges of duplicates that were undone. */
export const mergeUndoSource: TimelineSource = {
  id: 'merge-undo',
  entities: ['PERSON', 'COMPANY', 'CUSTOMER'],
  categories: ['AUTOMATION_REVERTED'],
  async fetch(db, scope, q) {
    const ids = uniq([...scope.personIds, ...scope.companyIds])
    if (ids.length === 0) return []
    const rows = await db.crmMergeLog.findMany({
      where: {
        workspaceId: scope.workspaceId,
        undoneAt: windowFilter(q) ?? { not: null },
        OR: [{ survivorId: { in: ids } }, { mergedId: { in: ids } }],
      },
      orderBy: { undoneAt: 'desc' },
      take: q.limit,
    })
    return rows.flatMap((m) =>
      m.undoneAt
        ? [
            entry('merge-undo', m.id, {
              category: 'AUTOMATION_REVERTED' as const,
              action: 'merge.undone',
              summary: 'Mesclagem de duplicados desfeita',
              occurredAt: m.undoneAt,
              actorId: m.undoneById,
              origin: 'USER',
              source: 'duplicates',
              before: { survivorId: m.survivorId, mergedId: m.mergedId },
              after: { restored: true },
              snippet: `Desfaz a mesclagem feita em ${m.createdAt.toISOString()}`,
              dedupeKey: `MERGE_UNDONE:${m.id}`,
            }),
          ]
        : [],
    )
  },
}
