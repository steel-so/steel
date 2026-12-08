import type { CrmMailingList, CrmMailingListMember } from '@prisma/client'
import { crmMailingListMemberConflict, notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export const CrmMailingListRepository = {
  async listByWorkspace(
    workspaceId: string,
  ): Promise<Result<(CrmMailingList & { _count: { members: number } })[]>> {
    try {
      const lists = await prisma.crmMailingList.findMany({
        where: { workspaceId, deletedAt: null },
        include: { _count: { select: { members: true } } },
        orderBy: { createdAt: 'desc' },
      })
      return ok(lists)
    } catch (error) {
      return err(dbError('Failed to list CRM mailing lists', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmMailingList>> {
    try {
      const list = await prisma.crmMailingList.findFirst({
        where: { id, workspaceId, deletedAt: null },
      })
      if (!list) return err(notFound('CrmMailingList'))
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to find CRM mailing list by id', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    name: string
    description?: string
  }): Promise<Result<CrmMailingList>> {
    try {
      const list = await prisma.crmMailingList.create({ data })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to create CRM mailing list', error))
    }
  },

  async update(
    id: string,
    data: { name?: string; description?: string },
  ): Promise<Result<CrmMailingList>> {
    try {
      const list = await prisma.crmMailingList.update({ where: { id }, data })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to update CRM mailing list', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmMailingList.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM mailing list', error))
    }
  },
}

export const CrmMailingListMemberRepository = {
  async listByList(
    mailingListId: string,
  ): Promise<Result<CrmMailingListMember[]>> {
    try {
      const members = await prisma.crmMailingListMember.findMany({
        where: { mailingListId },
        orderBy: { createdAt: 'desc' },
      })
      return ok(members)
    } catch (error) {
      return err(dbError('Failed to list CRM mailing list members', error))
    }
  },

  async findById(
    id: string,
    mailingListId: string,
  ): Promise<Result<CrmMailingListMember>> {
    try {
      const member = await prisma.crmMailingListMember.findFirst({
        where: { id, mailingListId },
      })
      if (!member) return err(notFound('Membro da lista'))
      return ok(member)
    } catch (error) {
      return err(dbError('Failed to find CRM mailing list member', error))
    }
  },

  /**
   * Campaign counters per lower-cased address (and person) for the whole
   * list of members: two grouped reads, never one per member.
   * `sent` = sent rows; `read` = opened (multichannel campaigns only; the
   * legacy e-mail campaigns have no open tracking).
   */
  async campaignStats(
    workspaceId: string,
    members: Array<{ email: string | null; personId: string | null }>,
  ): Promise<
    Result<{
      byEmail: Map<string, { sent: number; read: number }>
      byPerson: Map<string, { sent: number; read: number }>
    }>
  > {
    const byEmail = new Map<string, { sent: number; read: number }>()
    const byPerson = new Map<string, { sent: number; read: number }>()
    if (members.length === 0) return ok({ byEmail, byPerson })

    const emails = [
      ...new Set(
        members.flatMap((m) =>
          m.email ? [m.email, m.email.trim().toLowerCase()] : [],
        ),
      ),
    ]
    const personIds = [
      ...new Set(members.flatMap((m) => (m.personId ? [m.personId] : []))),
    ]
    const or = [
      { email: { in: emails } },
      ...(personIds.length > 0 ? [{ personId: { in: personIds } }] : []),
    ]

    try {
      const [multi, legacy] = await Promise.all([
        prisma.crmCampaignRecipient.findMany({
          where: { workspaceId, emailSentAt: { not: null }, OR: or },
          select: {
            campaignId: true,
            email: true,
            personId: true,
            emailOpenedAt: true,
          },
        }),
        prisma.crmEmailCampaignRecipient.findMany({
          where: { status: 'SENT', campaign: { workspaceId }, OR: or },
          select: { campaignId: true, email: true, personId: true },
        }),
      ])

      const bump = (
        map: Map<string, { sent: number; read: number }>,
        key: string,
        read: boolean,
      ) => {
        const entry = map.get(key) ?? { sent: 0, read: 0 }
        entry.sent += 1
        if (read) entry.read += 1
        map.set(key, entry)
      }

      for (const row of [
        ...multi.map((r) => ({ ...r, read: r.emailOpenedAt !== null })),
        ...legacy.map((r) => ({ ...r, read: false })),
      ]) {
        if (row.email) bump(byEmail, row.email.trim().toLowerCase(), row.read)
        if (row.personId) bump(byPerson, row.personId, row.read)
      }
      return ok({ byEmail, byPerson })
    } catch (error) {
      return err(dbError('Failed to load mailing list campaign stats', error))
    }
  },

  /** CRM people and still-open leads in a workspace that own an address. */
  async findContactsByEmail(
    workspaceId: string,
    email: string | null,
    personId: string | null,
  ): Promise<Result<{ personIds: string[]; leadIds: string[] }>> {
    const variants = email
      ? [...new Set([email, email.trim().toLowerCase()])]
      : []
    try {
      const [people, leads] = await Promise.all([
        prisma.crmPerson.findMany({
          where: {
            workspaceId,
            deletedAt: null,
            OR: [
              ...(variants.length > 0
                ? [{ emails: { hasSome: variants } }]
                : []),
              ...(personId ? [{ id: personId }] : []),
            ],
          },
          select: { id: true },
        }),
        prisma.crmLead.findMany({
          where: {
            workspaceId,
            deletedAt: null,
            stage: { notIn: ['WON', 'LOST'] },
            OR: [
              ...(variants.length > 0
                ? [{ emails: { hasSome: variants } }]
                : []),
              ...(personId ? [{ convertedPersonId: personId }] : []),
            ],
          },
          select: { id: true },
        }),
      ])
      return ok({
        personIds: people.map((p) => p.id),
        leadIds: leads.map((l) => l.id),
      })
    } catch (error) {
      return err(dbError('Failed to find CRM contacts by e-mail', error))
    }
  },

  async add(data: {
    mailingListId: string
    email?: string
    phone?: string
    name?: string
    personId?: string
  }): Promise<Result<CrmMailingListMember>> {
    try {
      const member = await prisma.crmMailingListMember.create({ data })
      return ok(member)
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2002') {
        return err(crmMailingListMemberConflict())
      }
      return err(dbError('Failed to add CRM mailing list member', error))
    }
  },

  /** Bulk add (imports): existing addresses are skipped, not an error. */
  async addMany(
    mailingListId: string,
    members: Array<{ email?: string; phone?: string; name?: string }>,
  ): Promise<Result<number>> {
    if (members.length === 0) return ok(0)
    try {
      const result = await prisma.crmMailingListMember.createMany({
        data: members.map((m) => ({ mailingListId, ...m })),
        skipDuplicates: true,
      })
      return ok(result.count)
    } catch (error) {
      return err(dbError('Failed to add CRM mailing list members', error))
    }
  },

  async remove(id: string): Promise<Result<void>> {
    try {
      await prisma.crmMailingListMember.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to remove CRM mailing list member', error))
    }
  },
}
