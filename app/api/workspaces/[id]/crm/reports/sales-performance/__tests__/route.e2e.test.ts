import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  patchJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

const d = (iso: string) => new Date(iso)
const PERIOD = 'from=2026-11-01&to=2026-11-30'

const reportUrl = (workspaceId: string, query = PERIOD) =>
  `/api/workspaces/${workspaceId}/crm/reports/sales-performance?${query}`

type Row = Record<string, unknown>
const kpis = (body: {
  data: { kpis: { key: string; value: number | null }[] }
}) => Object.fromEntries(body.data.kpis.map((kpi) => [kpi.key, kpi.value]))
const rowOf = (rows: Row[], userId: string) =>
  rows.find((row) => row.userId === userId)

/**
 * November: Ana captures and wins L1 (R$ 1.200 monthly), keeps L2 in
 * proposal; Bia loses L3 and wins a loose R$ 800 deal; L4 is a hot,
 * untouched lead of Bia's.
 */
async function seed() {
  const { user: owner, workspace } = await authenticatedOwner()
  const ana = await addMember(workspace.id, 'MEMBER')
  const bia = await addMember(workspace.id, 'MEMBER')
  const workspaceId = workspace.id
  const common = { workspaceId, createdById: owner.id }

  const lead = (data: Parameters<typeof prisma.crmLead.create>[0]['data']) =>
    prisma.crmLead.create({ data })

  const l1 = await lead({
    ...common,
    name: 'L1',
    ownerId: ana.id,
    source: 'Indicação',
    state: 'SP',
    stage: 'WON',
    closeResult: 'WON',
    closedAt: d('2026-11-12T10:00:00Z'),
    closedAmount: 1200,
    billingType: 'MONTHLY',
    createdAt: d('2026-11-02T10:00:00Z'),
  })
  const l2 = await lead({
    ...common,
    name: 'L2',
    ownerId: ana.id,
    source: 'WhatsApp',
    stage: 'PROPOSAL_SENT',
    createdAt: d('2026-11-03T10:00:00Z'),
  })
  const l3 = await lead({
    ...common,
    name: 'L3',
    ownerId: bia.id,
    source: 'Indicação',
    stage: 'LOST',
    closeResult: 'LOST',
    closedAt: d('2026-11-06T10:00:00Z'),
    createdAt: d('2026-11-04T10:00:00Z'),
  })
  const l4 = await lead({
    ...common,
    name: 'L4',
    ownerId: bia.id,
    source: 'WhatsApp',
    temperature: 'HOT',
    stage: 'RECEIVED',
    createdAt: d('2026-11-05T10:00:00Z'),
  })

  const attempt = (
    leadId: string,
    userId: string,
    occurredAt: string,
    channel: 'WHATSAPP' | 'PHONE',
  ) =>
    prisma.crmLeadContactAttempt.create({
      data: {
        leadId,
        workspaceId,
        contactedWith: 'Contato',
        channel,
        outcome: 'REACHED',
        occurredAt: d(occurredAt),
        createdById: userId,
      },
    })
  await attempt(l1.id, ana.id, '2026-11-02T11:00:00Z', 'WHATSAPP')
  await attempt(l1.id, ana.id, '2026-11-03T11:00:00Z', 'WHATSAPP')
  await attempt(l2.id, ana.id, '2026-11-03T13:00:00Z', 'PHONE')
  await attempt(l3.id, bia.id, '2026-11-04T10:30:00Z', 'PHONE')

  await prisma.crmLeadMeeting.create({
    data: {
      leadId: l1.id,
      workspaceId,
      scheduledAt: d('2026-11-05T10:00:00Z'),
      format: 'ONLINE',
      interestDetails: 'Plano',
      identifiedNeed: 'Conectividade',
      createdById: ana.id,
    },
  })

  await prisma.crmProposal.create({
    data: {
      name: 'Proposta L2',
      leadId: l2.id,
      responsibleId: ana.id,
      sentAt: d('2026-11-05T10:00:00Z'),
      shareToken: createId(),
      ...common,
    },
  })

  const pipeline = await seedCrmPipeline(workspaceId, owner.id)
  const won = await seedCrmPipelineStage(pipeline.id, {
    name: 'Ganho',
    category: 'WON',
  })
  const deal = await seedCrmOpportunity(
    workspaceId,
    owner.id,
    pipeline.id,
    won.id,
    {
      name: 'Negócio avulso',
      amount: 800 as never,
    },
  )
  await prisma.crmOpportunity.update({
    where: { id: deal.id },
    data: { ownerId: bia.id, wonAt: d('2026-11-20T10:00:00Z') },
  })

  await prisma.crmLeadStageEvent.create({
    data: {
      leadId: l2.id,
      workspaceId,
      fromStage: 'RECEIVED',
      toStage: 'PROPOSAL_SENT',
      mode: 'MANUAL',
      source: 'manual',
      createdAt: d('2026-11-05T10:00:00Z'),
    },
  })

  return { owner, ana, bia, workspaceId, leads: { l1, l2, l3, l4 } }
}

describe('GET /api/workspaces/[id]/crm/reports/sales-performance', () => {
  it('should compute the times, funnel, revenue and tables for a manager', async () => {
    const { owner, ana, bia, workspaceId } = await seed()

    const res = await getJson(reportUrl(workspaceId), owner.cookie)
    expect(res.status).toBe(200)
    const body = await res.json()
    const values = kpis(body)

    expect(body.data).toMatchObject({
      id: 'sales-performance',
      scope: { isManager: true, seesEveryone: true, seesTeams: true },
      truncated: [],
    })
    expect(values).toMatchObject({
      leadsCaptured: 4,
      captureToFirstContact: 5400,
      captureToFirstContactMedian: 3600,
      captureToProposal: 172800,
      captureToClose: 518400,
      salesCycle: 864000,
      salesCount: 2,
      totalRevenue: 2000,
      averageTicket: 1000,
      newMrr: 1200,
      mrr: 0,
      arr: 0,
    })
    expect(values.userFirstResponse).toBeNull()
    expect(values.goalAttainment).toBeNull()
    expect(values.conversionRate).toBe(0.25)

    const individual: Row[] = body.data.tables.individual.rows
    expect(rowOf(individual, ana.id)).toMatchObject({
      rank: 1,
      leadsWorked: 2,
      contacts: 3,
      meetings: 1,
      proposals: 1,
      sales: 1,
      revenue: 1200,
      ticket: 1200,
    })
    expect(rowOf(individual, bia.id)).toMatchObject({
      rank: 2,
      leadsWorked: 1,
      contacts: 1,
      sales: 1,
      revenue: 800,
    })
    expect(rowOf(individual, owner.id)).toMatchObject({
      rank: 3,
      sales: 0,
      ticket: null,
    })
    expect(body.data.rows).toEqual(individual)

    const funnel: Row[] = body.data.tables.funnel.rows
    expect(funnel).toHaveLength(10)
    expect(funnel[0]).toMatchObject({ stage: 'RECEIVED', reached: 4 })
    expect(funnel.find((row) => row.stage === 'PROPOSAL_SENT')).toMatchObject({
      reached: 2,
    })
    expect(funnel.find((row) => row.stage === 'WON')).toMatchObject({
      reached: 1,
    })
    expect(funnel.find((row) => row.stage === 'LOST')).toMatchObject({
      reached: 1,
    })

    const revenue = body.data.series.find(
      (s: { key: string }) => s.key === 'revenueTrend',
    )
    expect(revenue.points).toEqual([{ label: '11/2026', value: 2000 }])
    expect(body.data.kpis.every((kpi: { hint?: string }) => kpi.hint)).toBe(
      true,
    )
  })

  it('should narrow every number with the lead filters', async () => {
    const { owner, ana, bia, workspaceId } = await seed()
    const run = async (query: string) => {
      const res = await getJson(
        reportUrl(workspaceId, `${PERIOD}&${query}`),
        owner.cookie,
      )
      expect(res.status).toBe(200)
      return res.json()
    }

    const byOrigin = await run('origins=Indica%C3%A7%C3%A3o')
    expect(kpis(byOrigin)).toMatchObject({
      leadsCaptured: 2,
      salesCount: 1,
      totalRevenue: 1200,
    })
    expect(rowOf(byOrigin.data.rows, ana.id)).toMatchObject({
      contacts: 2,
      revenue: 1200,
    })
    expect(rowOf(byOrigin.data.rows, bia.id)).toMatchObject({
      contacts: 1,
      revenue: 0,
    })

    const hot = await run('temperatures=HOT')
    expect(kpis(hot)).toMatchObject({
      leadsCaptured: 1,
      salesCount: 0,
      totalRevenue: 0,
    })

    const stage = await run('stages=PROPOSAL_SENT')
    expect(kpis(stage)).toMatchObject({
      leadsCaptured: 1,
      captureToProposal: 172800,
    })

    const state = await run('states=SP')
    expect(kpis(state)).toMatchObject({ leadsCaptured: 1, totalRevenue: 1200 })

    const whatsapp = await run('channels=WHATSAPP')
    expect(kpis(whatsapp)).toMatchObject({ captureToFirstContact: 3600 })
    expect(rowOf(whatsapp.data.rows, ana.id)).toMatchObject({ contacts: 2 })
    expect(rowOf(whatsapp.data.rows, bia.id)).toMatchObject({ contacts: 0 })
  })

  it('should narrow by the period', async () => {
    const { owner, workspaceId } = await seed()

    const res = await getJson(
      reportUrl(workspaceId, 'from=2026-11-10&to=2026-11-30'),
      owner.cookie,
    )
    const values = kpis(await res.json())

    expect(values.leadsCaptured).toBe(0)
    expect(values.conversionRate).toBeNull()
    expect(values.captureToFirstContact).toBeNull()
    expect(values).toMatchObject({ salesCount: 2, totalRevenue: 2000 })
  })

  it('should narrow by seller and by team', async () => {
    const { owner, ana, bia, workspaceId } = await seed()
    await prisma.whatsAppTeam.create({
      data: {
        workspaceId,
        name: 'Time A',
        members: { create: [{ userId: ana.id }] },
      },
    })
    const team = await prisma.whatsAppTeam.findFirstOrThrow({
      where: { workspaceId },
    })

    const bySeller = await (
      await getJson(
        reportUrl(workspaceId, `${PERIOD}&userIds=${bia.id}`),
        owner.cookie,
      )
    ).json()
    expect(bySeller.data.rows.map((row: Row) => row.userId)).toEqual([bia.id])
    expect(kpis(bySeller)).toMatchObject({
      leadsCaptured: 2,
      totalRevenue: 800,
    })

    const byTeam = await (
      await getJson(
        reportUrl(workspaceId, `${PERIOD}&teamIds=${team.id}`),
        owner.cookie,
      )
    ).json()
    expect(byTeam.data.rows.map((row: Row) => row.userId)).toEqual([ana.id])
    expect(byTeam.data.tables.team.rows).toEqual([
      expect.objectContaining({
        teamId: team.id,
        name: 'Time A',
        sales: 1,
        revenue: 1200,
      }),
    ])
  })

  it('should add the recurring revenue of the active contracts to the MRR and ARR', async () => {
    const { owner, workspaceId } = await seed()
    const company = await prisma.crmCompany.create({
      data: { workspaceId, name: 'Cliente SA', createdById: owner.id },
    })
    const customer = await prisma.crmCustomer.create({
      data: { workspaceId, companyId: company.id },
    })
    const contract = (
      billingType: 'MONTHLY' | 'YEARLY',
      value: number,
      status: 'ACTIVE' | 'CANCELED',
    ) =>
      prisma.crmCustomerContract.create({
        data: {
          workspaceId,
          customerId: customer.id,
          name: `${billingType} ${status}`,
          value,
          billingType,
          status,
          startDate: d('2026-01-01T00:00:00Z'),
        },
      })
    await contract('MONTHLY', 300, 'ACTIVE')
    await contract('YEARLY', 2400, 'ACTIVE')
    await contract('MONTHLY', 999, 'CANCELED')

    const values = kpis(
      await (await getJson(reportUrl(workspaceId), owner.cookie)).json(),
    )

    expect(values.mrr).toBe(500)
    expect(values.arr).toBe(6000)
  })

  it('should measure the goal attainment of the people in view (the goal counts opportunities won)', async () => {
    const { owner, ana, workspaceId } = await seed()
    await prisma.crmGoal.create({
      data: {
        workspaceId,
        metric: 'SALES_VALUE',
        scope: 'USER',
        ownerUserId: ana.id,
        periodicity: 'MONTHLY',
        target: 2400,
        customStartsAt: d('2026-11-01T03:00:00Z'),
        customEndsAt: d('2026-12-01T03:00:00Z'),
        createdById: owner.id,
      },
    })
    const pipeline = await seedCrmPipeline(workspaceId, owner.id)
    const won = await seedCrmPipelineStage(pipeline.id, {
      name: 'Ganho',
      category: 'WON',
    })
    const deal = await seedCrmOpportunity(
      workspaceId,
      owner.id,
      pipeline.id,
      won.id,
      {
        amount: 1200 as never,
      },
    )
    await prisma.crmOpportunity.update({
      where: { id: deal.id },
      data: { ownerId: ana.id, wonAt: d('2026-11-15T10:00:00Z') },
    })

    const body = await (
      await getJson(reportUrl(workspaceId), owner.cookie)
    ).json()

    expect(rowOf(body.data.rows, ana.id)).toMatchObject({
      revenue: 2400,
      goalAttainment: 0.5,
    })
    expect(rowOf(body.data.rows, owner.id)).toMatchObject({
      goalAttainment: null,
    })
    expect(kpis(body).goalAttainment).toBe(0.5)
  })

  it('should show a member only their own row and numbers by default', async () => {
    const { ana, bia, workspaceId } = await seed()

    const res = await getJson(reportUrl(workspaceId), ana.cookie)
    expect(res.status).toBe(200)
    const body = await res.json()

    expect(body.data.scope).toEqual({
      isManager: false,
      seesEveryone: false,
      seesTeams: false,
    })
    expect(body.data.rows.map((row: Row) => row.userId)).toEqual([ana.id])
    expect(body.data.tables.team.rows).toEqual([])
    expect(kpis(body)).toMatchObject({
      leadsCaptured: 2,
      salesCount: 1,
      totalRevenue: 1200,
    })

    const other = await (
      await getJson(
        reportUrl(workspaceId, `${PERIOD}&userIds=${bia.id}`),
        ana.cookie,
      )
    ).json()
    expect(other.data.rows).toEqual([])
    expect(kpis(other).totalRevenue).toBe(0)
  })

  it('should show everyone to a member once a manager enables it', async () => {
    const { owner, ana, bia, workspaceId } = await seed()

    const enabled = await patchJson(
      `/api/workspaces/${workspaceId}/crm/settings`,
      { reportsMemberVisibility: 'ALL' },
      owner.cookie,
    )
    expect(enabled.status).toBe(200)

    const body = await (
      await getJson(reportUrl(workspaceId), ana.cookie)
    ).json()

    expect(body.data.scope).toMatchObject({
      isManager: false,
      seesEveryone: true,
      seesTeams: true,
    })
    expect(body.data.rows.map((row: Row) => row.userId).sort()).toEqual(
      [owner.id, ana.id, bia.id].sort(),
    )
    expect(kpis(body)).toMatchObject({ leadsCaptured: 4, totalRevenue: 2000 })
  })

  it('should reject a bad period or filter with 422', async () => {
    const { owner, workspaceId } = await seed()

    for (const query of [
      'from=2026-11-30&to=2026-11-01',
      'from=ontem',
      `${PERIOD}&channels=SMS`,
      'from=2020-01-01&to=2026-11-30',
    ]) {
      const res = await getJson(reportUrl(workspaceId, query), owner.cookie)
      expect(res.status, query).toBe(422)
    }
  })

  it('should refuse someone outside the workspace and an anonymous caller', async () => {
    const { workspaceId } = await seed()
    const stranger = await createAuthenticatedUser()

    expect(
      (await getJson(reportUrl(workspaceId), stranger.cookie)).status,
    ).toBe(403)
    expect((await getJson(reportUrl(workspaceId))).status).toBe(401)
  })
})
