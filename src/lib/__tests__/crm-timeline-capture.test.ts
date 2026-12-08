import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { runWithRequestContext } from '@/src/lib/analytics/request-context'
import {
  buildCaptureHooks,
  CAPTURE_MODELS,
} from '@/src/lib/crm-timeline/capture'
import { runWithTimelineContext } from '@/src/lib/crm-timeline/context'

type Row = Record<string, unknown>

const UPDATED_AT = new Date('2026-12-08T15:00:00.000Z')

function leadRow(over: Row = {}): Row {
  const row: Row = { id: 'l1', workspaceId: 'w1', updatedAt: UPDATED_AT }
  for (const field of CAPTURE_MODELS.crmLead.fields) row[field] = null
  return { ...row, name: 'Jane', emails: ['jane@acme.com'], ...over }
}

function oppRow(over: Row = {}): Row {
  const row: Row = { id: 'o1', workspaceId: 'w1', updatedAt: UPDATED_AT }
  for (const field of CAPTURE_MODELS.crmOpportunity.fields) row[field] = null
  return { ...row, name: 'Deal', companyId: 'c1', stageId: 's1', ...over }
}

function makeClient() {
  const created: Row[] = []
  const createMany = vi.fn(
    async ({ data }: { data: Row[]; skipDuplicates?: boolean }) => {
      created.push(...data)
    },
  )
  const client = {
    crmTimelineEvent: { createMany },
    crmLead: { findUnique: vi.fn(), findMany: vi.fn(async () => []) },
    crmPerson: { findUnique: vi.fn(), findMany: vi.fn(async () => []) },
    crmOpportunity: { findUnique: vi.fn(), findMany: vi.fn(async () => []) },
    user: { findMany: vi.fn(async () => []) },
    crmPipelineStage: { findMany: vi.fn(async () => []) },
    crmPipeline: { findMany: vi.fn(async () => []) },
    crmCompany: { findMany: vi.fn(async () => []) },
    crmMailingList: {
      findUnique: vi.fn(async () => ({
        id: 'list1',
        workspaceId: 'w1',
        name: 'Clientes',
      })),
    },
    crmMailingListMember: {
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    crmCalendarEvent: { findUnique: vi.fn(), findMany: vi.fn(async () => []) },
  }
  return { client, created, createMany }
}

const asUser = <T>(fn: () => Promise<T>) =>
  runWithRequestContext({ userId: 'u1' }, () =>
    runWithTimelineContext(
      { origin: 'USER', source: 'ui', requestId: 'req-1' },
      fn,
    ),
  )

describe('capture extension — field changes', () => {
  let ctx: ReturnType<typeof makeClient>
  beforeEach(() => {
    ctx = makeClient()
  })

  it('records before/after with the actor taken from the request context', async () => {
    const before = leadRow({ jobTitle: 'Gerente' })
    const after = leadRow({ jobTitle: 'Diretor' })
    ctx.client.crmLead.findUnique.mockResolvedValue(before)
    const hooks = buildCaptureHooks(ctx.client as never)

    const result = await asUser(() =>
      hooks.crmLead.update({
        args: { where: { id: 'l1' }, data: { jobTitle: 'Diretor' } },
        query: vi.fn(async () => after),
      }),
    )

    expect(result).toBe(after)
    expect(ctx.createMany).toHaveBeenCalledTimes(1)
    expect(ctx.createMany.mock.calls[0][0].skipDuplicates).toBe(true)
    expect(ctx.created).toHaveLength(1)
    expect(ctx.created[0]).toMatchObject({
      workspaceId: 'w1',
      entityType: 'LEAD',
      entityId: 'l1',
      category: 'PROFILE_CHANGE',
      action: 'field.updated',
      actorId: 'u1',
      origin: 'USER',
      source: 'ui',
      requestId: 'req-1',
      before: { jobTitle: 'Gerente' },
      after: { jobTitle: 'Diretor' },
      summary: 'Cargo: Gerente → Diretor',
    })
  })

  it('does nothing when no tracked value changed', async () => {
    const row = leadRow({ jobTitle: 'Gerente' })
    ctx.client.crmLead.findUnique.mockResolvedValue(row)
    const hooks = buildCaptureHooks(ctx.client as never)

    await asUser(() =>
      hooks.crmLead.update({
        args: { where: { id: 'l1' }, data: { jobTitle: 'Gerente' } },
        query: vi.fn(async () => row),
      }),
    )
    expect(ctx.createMany).not.toHaveBeenCalled()
  })

  it('passes through writes that touch no tracked field without reading', async () => {
    const hooks = buildCaptureHooks(ctx.client as never)
    const query = vi.fn(async () => leadRow())
    await hooks.crmLead.update({
      args: { where: { id: 'l1' }, data: { position: 3 } },
      query,
    })
    expect(query).toHaveBeenCalledTimes(1)
    expect(ctx.client.crmLead.findUnique).not.toHaveBeenCalled()
    expect(ctx.createMany).not.toHaveBeenCalled()
  })

  it('splits a stage move and a cadastral edit into their categories', async () => {
    ctx.client.crmLead.findUnique.mockResolvedValue(
      leadRow({ stage: 'RECEIVED', city: 'Recife' }),
    )
    const hooks = buildCaptureHooks(ctx.client as never)
    await asUser(() =>
      hooks.crmLead.update({
        args: {
          where: { id: 'l1' },
          data: { stage: 'IN_CONTACT', city: 'Rio' },
        },
        query: vi.fn(async () => leadRow({ stage: 'IN_CONTACT', city: 'Rio' })),
      }),
    )
    expect(ctx.created.map((e) => e.category).sort()).toEqual([
      'COMMERCIAL_MOVE',
      'PROFILE_CHANGE',
    ])
  })

  it('writes owner names instead of ids', async () => {
    ctx.client.user.findMany.mockResolvedValue([
      { id: 'u1', name: 'Maria' },
      { id: 'u2', name: 'João' },
    ] as never)
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ ownerId: 'u1' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    await asUser(() =>
      hooks.crmLead.update({
        args: { where: { id: 'l1' }, data: { ownerId: 'u2' } },
        query: vi.fn(async () => leadRow({ ownerId: 'u2' })),
      }),
    )
    expect(ctx.created[0]).toMatchObject({
      category: 'COMMERCIAL_MOVE',
      before: { ownerId: 'Maria' },
      after: { ownerId: 'João' },
    })
  })

  it('moves a deal to a won stage as SALE_WON_LOST, also on the company timeline', async () => {
    ctx.client.crmPipelineStage.findMany.mockResolvedValue([
      { id: 's1', name: 'Proposta', category: 'OPEN' },
      { id: 's2', name: 'Ganho', category: 'WON' },
    ] as never)
    ctx.client.crmOpportunity.findUnique.mockResolvedValue(oppRow())
    const hooks = buildCaptureHooks(ctx.client as never)
    await asUser(() =>
      hooks.crmOpportunity.update({
        args: { where: { id: 'o1' }, data: { stageId: 's2' } },
        query: vi.fn(async () => oppRow({ stageId: 's2' })),
      }),
    )
    expect(ctx.created).toHaveLength(2)
    const own = ctx.created.find((e) => e.entityType === 'OPPORTUNITY')
    const company = ctx.created.find((e) => e.entityType === 'COMPANY')
    expect(own).toMatchObject({
      category: 'SALE_WON_LOST',
      before: { stageId: 'Proposta' },
      after: { stageId: 'Ganho' },
    })
    expect(company).toMatchObject({
      entityId: 'c1',
      category: 'SALE_WON_LOST',
      relatedEntities: [{ type: 'OPPORTUNITY', id: 'o1' }],
    })
  })

  it('is idempotent: the same change yields the same reference', async () => {
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ city: 'A' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    const run = () =>
      asUser(() =>
        hooks.crmLead.update({
          args: { where: { id: 'l1' }, data: { city: 'B' } },
          query: vi.fn(async () => leadRow({ city: 'B' })),
        }),
      )
    await run()
    await run()
    expect(ctx.created).toHaveLength(2)
    expect(ctx.created[0].refType).toBe('FIELD_CHANGE')
    expect(ctx.created[0].refId).toBe(ctx.created[1].refId)
  })

  it('never fails the write when the timeline cannot be stored', async () => {
    ctx.createMany.mockRejectedValueOnce(new Error('db down'))
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ city: 'A' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    const after = leadRow({ city: 'B' })
    await expect(
      asUser(() =>
        hooks.crmLead.update({
          args: { where: { id: 'l1' }, data: { city: 'B' } },
          query: vi.fn(async () => after),
        }),
      ),
    ).resolves.toBe(after)
  })

  it('attributes worker writes to the automation and reversals to AUTOMATION_REVERTED', async () => {
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ city: 'A' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    await runWithTimelineContext(
      {
        origin: 'AUTOMATION',
        actorLabel: 'Automação crm-cadences',
        source: 'worker:crm-cadences',
      },
      () =>
        hooks.crmLead.update({
          args: { where: { id: 'l1' }, data: { city: 'B' } },
          query: vi.fn(async () => leadRow({ city: 'B' })),
        }),
    )
    expect(ctx.created[0]).toMatchObject({
      actorId: null,
      actorLabel: 'Automação crm-cadences',
      origin: 'AUTOMATION',
    })

    ctx.created.length = 0
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ city: 'B' }))
    await runWithTimelineContext(
      {
        origin: 'AUTOMATION',
        actorLabel: 'Automação X',
        reverts: { refType: 'FIELD_CHANGE', refId: 'orig' },
      },
      () =>
        hooks.crmLead.update({
          args: { where: { id: 'l1' }, data: { city: 'A' } },
          query: vi.fn(async () => leadRow({ city: 'A' })),
        }),
    )
    expect(ctx.created[0]).toMatchObject({
      category: 'AUTOMATION_REVERTED',
      action: 'field.reverted',
    })
    expect((ctx.created[0].after as Row).revertedEvent).toBe(
      'FIELD_CHANGE:orig',
    )
  })

  it('keeps a trace of hard deletes', async () => {
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ name: 'Jane' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    await asUser(() =>
      hooks.crmLead.delete({
        args: { where: { id: 'l1' } },
        query: vi.fn(async () => ({})),
      }),
    )
    expect(ctx.created[0]).toMatchObject({
      action: 'record.deleted',
      entityId: 'l1',
      after: undefined,
    })
  })

  it('records the reason sent with the request', async () => {
    ctx.client.crmLead.findUnique.mockResolvedValue(leadRow({ city: 'A' }))
    const hooks = buildCaptureHooks(ctx.client as never)
    await runWithTimelineContext(
      { origin: 'USER', reason: 'cliente mudou' },
      () =>
        hooks.crmLead.update({
          args: { where: { id: 'l1' }, data: { city: 'B' } },
          query: vi.fn(async () => leadRow({ city: 'B' })),
        }),
    )
    expect(String(ctx.created[0].summary)).toContain('motivo: cliente mudou')
  })
})

describe('capture extension — lists', () => {
  it('records the inclusion and the removal on the person and on the lead with that e-mail', async () => {
    const { client, created } = makeClient()
    client.crmLead.findMany.mockResolvedValue([{ id: 'l9' }] as never)
    const hooks = buildCaptureHooks(client as never)
    const member = {
      id: 'm1',
      mailingListId: 'list1',
      personId: 'p1',
      email: 'a@x.com',
    }

    await asUser(() =>
      hooks.crmMailingListMember.create({
        args: { data: {} },
        query: vi.fn(async () => member),
      }),
    )
    expect(created.map((e) => [e.entityType, e.entityId, e.action])).toEqual([
      ['PERSON', 'p1', 'list.added'],
      ['LEAD', 'l9', 'list.added'],
    ])
    expect(created[0]).toMatchObject({
      category: 'LIST_MEMBERSHIP',
      refType: 'LIST_ADDED',
      refId: 'm1',
      actorId: 'u1',
      after: { list: 'Clientes' },
    })

    created.length = 0
    client.crmMailingListMember.findUnique.mockResolvedValue(member as never)
    await asUser(() =>
      hooks.crmMailingListMember.delete({
        args: { where: { id: 'm1' } },
        query: vi.fn(async () => member),
      }),
    )
    expect(created[0]).toMatchObject({
      entityType: 'PERSON',
      action: 'list.removed',
      refType: 'LIST_REMOVED',
      before: { list: 'Clientes' },
      after: undefined,
    })
  })

  it('records every member of a bulk removal', async () => {
    const { client, created } = makeClient()
    client.crmMailingListMember.findMany.mockResolvedValue([
      { id: 'm1', mailingListId: 'list1', personId: 'p1', email: null },
      { id: 'm2', mailingListId: 'list1', personId: 'p2', email: null },
    ] as never)
    const hooks = buildCaptureHooks(client as never)
    await asUser(() =>
      hooks.crmMailingListMember.deleteMany({
        args: { where: { mailingListId: 'list1' } },
        query: vi.fn(async () => ({ count: 2 })),
      }),
    )
    expect(created.map((e) => e.entityId)).toEqual(['p1', 'p2'])
  })
})

describe('capture extension — opt-outs, blocks and meetings', () => {
  it('records a removed e-mail opt-out, a canceled meeting and an unblock', async () => {
    const { client, created } = makeClient()
    const extra = client as unknown as Record<string, unknown>
    extra.crmEmailOptOut = {
      findUnique: vi.fn(async () => ({
        id: 'o1',
        workspaceId: 'w1',
        personId: 'p1',
        email: null,
        source: 'LINK',
      })),
      findMany: vi.fn(),
    }
    client.crmCalendarEvent.findUnique.mockResolvedValue({
      id: 'e1',
      workspaceId: 'w1',
      personId: 'p1',
      opportunityId: 'op1',
      title: 'Demo',
      startsAt: new Date('2026-12-10T13:00:00Z'),
    } as never)
    extra.whatsAppContactBlock = {
      findUnique: vi.fn(async () => ({
        id: 'b1',
        workspaceId: 'w1',
        contactId: 'wc1',
        reason: 'spam',
      })),
      findMany: vi.fn(),
    }
    extra.whatsAppContact = {
      findUnique: vi.fn(async () => ({ id: 'wc1', crmPersonId: 'p1' })),
    }
    const hooks = buildCaptureHooks(client as never)
    const noop = {
      args: { where: { id: 'x' } },
      query: vi.fn(async () => ({})),
    }

    await asUser(() => hooks.crmEmailOptOut.delete(noop))
    await asUser(() => hooks.crmCalendarEvent.delete(noop))
    await asUser(() => hooks.whatsAppContactBlock.delete(noop))

    expect(created.map((e) => [e.entityType, e.category, e.action])).toEqual([
      ['PERSON', 'COMMS_BLOCK_OPTOUT', 'email.opt_out_removed'],
      ['PERSON', 'CANCELLATION', 'meeting.canceled'],
      ['OPPORTUNITY', 'CANCELLATION', 'meeting.canceled'],
      ['PERSON', 'COMMS_BLOCK_OPTOUT', 'whatsapp.unblocked'],
    ])
  })

  it('records when a contact opts back in to WhatsApp broadcasts', async () => {
    const { client, created } = makeClient()
    const optedOutAt = new Date('2026-12-01T10:00:00Z')
    ;(client as unknown as Record<string, unknown>).whatsAppContact = {
      findUnique: vi.fn(async () => ({
        id: 'wc1',
        workspaceId: 'w1',
        crmPersonId: 'p1',
        broadcastOptedOutAt: optedOutAt,
      })),
    }
    const hooks = buildCaptureHooks(client as never)
    await asUser(() =>
      hooks.whatsAppContact.update({
        args: { where: { id: 'wc1' }, data: { broadcastOptedOutAt: null } },
        query: vi.fn(async () => ({
          id: 'wc1',
          workspaceId: 'w1',
          crmPersonId: 'p1',
          broadcastOptedOutAt: null,
        })),
      }),
    )
    expect(created[0]).toMatchObject({
      entityType: 'PERSON',
      action: 'whatsapp.opt_in_restored',
      category: 'COMMS_BLOCK_OPTOUT',
    })
  })
})
