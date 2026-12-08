import type {
  CrmLeadStage,
  CrmMailingList,
  CrmMailingListMember,
  CrmMailingListMemberStatus,
  CrmMailingListTemperature,
  Prisma,
} from '@prisma/client'
import { crmMailingListMemberConflict, notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export const CrmMailingListRepository = {
  async listByWorkspace(
    workspaceId: string,
    options: {
      archived?: 'exclude' | 'only' | 'include'
      minRating?: number
    } = {},
  ): Promise<Result<(CrmMailingList & { _count: { members: number } })[]>> {
    const { archived = 'exclude', minRating } = options
    try {
      const lists = await prisma.crmMailingList.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          ...(archived === 'exclude' && { archivedAt: null }),
          ...(archived === 'only' && { archivedAt: { not: null } }),
          ...(minRating !== undefined && { rating: { gte: minRating } }),
        },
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
    rating?: number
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
    data: {
      name?: string
      description?: string
      rating?: number | null
      archivedAt?: Date | null
    },
  ): Promise<Result<CrmMailingList>> {
    try {
      const list = await prisma.crmMailingList.update({ where: { id }, data })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to update CRM mailing list', error))
    }
  },

  /** Copies the list (and, optionally, its members) in one transaction. */
  async duplicate(
    source: CrmMailingList,
    data: { name: string; createdById: string; includeMembers: boolean },
  ): Promise<Result<CrmMailingList & { _count: { members: number } }>> {
    try {
      const copy = await prisma.$transaction(async (tx) => {
        const created = await tx.crmMailingList.create({
          data: {
            workspaceId: source.workspaceId,
            createdById: data.createdById,
            name: data.name,
            description: source.description,
            rating: source.rating,
          },
        })
        if (data.includeMembers) {
          const members = await tx.crmMailingListMember.findMany({
            where: { mailingListId: source.id },
          })
          await tx.crmMailingListMember.createMany({
            data: members.map(({ id: _id, mailingListId: _list, ...rest }) => ({
              ...rest,
              mailingListId: created.id,
            })),
          })
        }
        return tx.crmMailingList.findUniqueOrThrow({
          where: { id: created.id },
          include: { _count: { select: { members: true } } },
        })
      })
      return ok(copy)
    } catch (error) {
      return err(dbError('Failed to duplicate CRM mailing list', error))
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

export type MailingListMemberFilter = {
  status?: CrmMailingListMemberStatus
  company?: string
  location?: string
  origin?: string
  temperature?: CrmMailingListTemperature
  leadStage?: CrmLeadStage
  q?: string
}

export type MailingListMemberAttributes = {
  name?: string | null
  company?: string | null
  city?: string | null
  state?: string | null
  origin?: string | null
  temperature?: CrmMailingListTemperature | null
  leadStage?: CrmLeadStage | null
}

export type LeadSnapshot = {
  leadId: string
  name: string
  email: string | null
  phone: string | null
  company: string | null
  city: string | null
  state: string | null
  origin: string | null
  temperature: CrmMailingListTemperature | null
  leadStage: CrmLeadStage
}

const contains = (value: string) => ({
  contains: value,
  mode: 'insensitive' as const,
})

export function buildMemberWhere(
  mailingListId: string,
  filter: MailingListMemberFilter = {},
): Prisma.CrmMailingListMemberWhereInput {
  const and: Prisma.CrmMailingListMemberWhereInput[] = []
  if (filter.company) and.push({ company: contains(filter.company) })
  if (filter.origin) and.push({ origin: contains(filter.origin) })
  if (filter.location) {
    const [city, state] = filter.location.split(' - ').map((p) => p.trim())
    and.push(
      state
        ? { city: contains(city), state: contains(state) }
        : {
            OR: [{ city: contains(city) }, { state: contains(city) }],
          },
    )
  }
  if (filter.q) {
    and.push({
      OR: [
        { name: contains(filter.q) },
        { email: contains(filter.q) },
        { phone: contains(filter.q) },
        { company: contains(filter.q) },
      ],
    })
  }
  return {
    mailingListId,
    ...(filter.status && { status: filter.status }),
    ...(filter.temperature && { temperature: filter.temperature }),
    ...(filter.leadStage && { leadStage: filter.leadStage }),
    ...(and.length > 0 && { AND: and }),
  }
}

const TEMPERATURE_BY_INTEREST: Record<string, CrmMailingListTemperature> = {
  VERY_LOW: 'COLD',
  LOW: 'COLD',
  MEDIUM: 'WARM',
  HIGH: 'HOT',
  VERY_HIGH: 'HOT',
}

export const CrmMailingListMemberRepository = {
  async listByList(
    mailingListId: string,
    filter: MailingListMemberFilter = {},
  ): Promise<Result<CrmMailingListMember[]>> {
    try {
      const members = await prisma.crmMailingListMember.findMany({
        where: buildMemberWhere(mailingListId, filter),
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

  /** Lead attributes used to segment a member, one read for all ids. */
  async findLeadSnapshots(
    workspaceId: string,
    leadIds: string[],
  ): Promise<Result<LeadSnapshot[]>> {
    if (leadIds.length === 0) return ok([])
    try {
      const leads = await prisma.crmLead.findMany({
        where: { id: { in: leadIds }, workspaceId, deletedAt: null },
        select: {
          id: true,
          name: true,
          emails: true,
          phones: true,
          company: true,
          city: true,
          state: true,
          source: true,
          stage: true,
          proposalPresentations: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { interestLevel: true },
          },
        },
      })
      return ok(
        leads.map((lead) => ({
          leadId: lead.id,
          name: lead.name,
          email: lead.emails[0] ?? null,
          phone: lead.phones[0] ?? null,
          company: lead.company,
          city: lead.city,
          state: lead.state,
          origin: lead.source,
          temperature: lead.proposalPresentations[0]
            ? (TEMPERATURE_BY_INTEREST[
                lead.proposalPresentations[0].interestLevel
              ] ?? null)
            : null,
          leadStage: lead.stage,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to load lead snapshots', error))
    }
  },

  async update(
    id: string,
    data: MailingListMemberAttributes & {
      status?: CrmMailingListMemberStatus
    },
  ): Promise<Result<CrmMailingListMember>> {
    try {
      const member = await prisma.crmMailingListMember.update({
        where: { id },
        data,
      })
      return ok(member)
    } catch (error) {
      return err(dbError('Failed to update CRM mailing list member', error))
    }
  },

  /** Distinct segmentation values of a list, to fill the filter menus. */
  async facets(mailingListId: string): Promise<
    Result<{
      companies: string[]
      locations: string[]
      origins: string[]
      counts: Record<CrmMailingListMemberStatus, number>
    }>
  > {
    try {
      const rows = await prisma.crmMailingListMember.findMany({
        where: { mailingListId },
        select: {
          company: true,
          city: true,
          state: true,
          origin: true,
          status: true,
        },
      })
      const distinct = (values: Array<string | null>) =>
        [...new Set(values.filter((v): v is string => !!v))].sort((a, b) =>
          a.localeCompare(b, 'pt-BR'),
        )
      return ok({
        companies: distinct(rows.map((r) => r.company)),
        locations: distinct(
          rows.map((r) =>
            r.city && r.state ? `${r.city} - ${r.state}` : (r.city ?? r.state),
          ),
        ),
        origins: distinct(rows.map((r) => r.origin)),
        counts: {
          ACTIVE: rows.filter((r) => r.status === 'ACTIVE').length,
          INACTIVE: rows.filter((r) => r.status === 'INACTIVE').length,
          BLOCKED: rows.filter((r) => r.status === 'BLOCKED').length,
        },
      })
    } catch (error) {
      return err(dbError('Failed to load mailing list facets', error))
    }
  },

  async add(
    data: {
      mailingListId: string
      email?: string
      phone?: string
      name?: string
      personId?: string
      leadId?: string
      status?: CrmMailingListMemberStatus
    } & MailingListMemberAttributes,
  ): Promise<Result<CrmMailingListMember>> {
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
    members: Array<
      {
        email?: string
        phone?: string
        leadId?: string
        status?: CrmMailingListMemberStatus
      } & MailingListMemberAttributes
    >,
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
