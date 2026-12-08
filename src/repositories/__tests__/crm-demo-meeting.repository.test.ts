import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { seedWorkspaceModuleAccess } from '@/src/__tests__/factories/workspace-module-access.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmDemoMeetingRepository } from '../crm-demo-meeting.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

async function seedContext() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const pipeline = await seedCrmPipeline(workspace.id, user.id)
  const stage = await seedCrmPipelineStage(pipeline.id)
  const opportunity = await seedCrmOpportunity(
    workspace.id,
    user.id,
    pipeline.id,
    stage.id,
  )
  return { workspace, user, opportunity }
}

function demoInput(
  context: Awaited<ReturnType<typeof seedContext>>,
  startsAt: Date,
  extra?: { leadId?: string },
) {
  return {
    workspaceId: context.workspace.id,
    createdById: context.user.id,
    ownerId: context.user.id,
    title: 'Demo',
    startsAt,
    endsAt: new Date(startsAt.getTime() + 45 * 60_000),
    attendees: [],
    format: 'ONLINE' as const,
    opportunityId: context.opportunity.id,
    ...extra,
  }
}

describe('CrmDemoMeetingRepository', () => {
  it('should create, find and list demos with filters', async () => {
    const context = await seedContext()
    const lead = await seedCrmLead(context.workspace.id, context.user.id)
    const first = expectOk(
      await CrmDemoMeetingRepository.create(
        demoInput(context, new Date('2026-12-20T14:00:00Z')),
      ),
    )
    const second = expectOk(
      await CrmDemoMeetingRepository.create(
        demoInput(context, new Date('2026-12-21T14:00:00Z'), {
          leadId: lead.id,
        }),
      ),
    )
    expectOk(
      await CrmDemoMeetingRepository.update(second.id, { status: 'CANCELED' }),
    )

    expect(
      expectOk(
        await CrmDemoMeetingRepository.findById(first.id, context.workspace.id),
      ).id,
    ).toBe(first.id)
    expectErr(
      await CrmDemoMeetingRepository.findById(first.id, 'other'),
      'RESOURCE_NOT_FOUND',
    )

    const all = expectOk(
      await CrmDemoMeetingRepository.list(context.workspace.id),
    )
    expect(all.map((e) => e.id)).toEqual([first.id, second.id])
    expect(
      expectOk(
        await CrmDemoMeetingRepository.list(context.workspace.id, {
          leadId: lead.id,
        }),
      ).map((e) => e.id),
    ).toEqual([second.id])
    expect(
      expectOk(
        await CrmDemoMeetingRepository.list(context.workspace.id, {
          status: 'SCHEDULED',
          opportunityId: context.opportunity.id,
        }),
      ).map((e) => e.id),
    ).toEqual([first.id])
  })

  it('should move and remove the funnel lead meeting', async () => {
    const context = await seedContext()
    const lead = await seedCrmLead(context.workspace.id, context.user.id)
    const meeting = await prisma.crmLeadMeeting.create({
      data: {
        leadId: lead.id,
        workspaceId: context.workspace.id,
        scheduledAt: new Date('2026-12-20T14:00:00Z'),
        format: 'ONLINE',
        interestDetails: 'x',
        identifiedNeed: 'y',
        createdById: context.user.id,
      },
    })
    const moved = new Date('2026-12-22T14:00:00Z')

    expectOk(await CrmDemoMeetingRepository.moveLeadMeeting(meeting.id, moved))
    expect(
      (
        await prisma.crmLeadMeeting.findUniqueOrThrow({
          where: { id: meeting.id },
        })
      ).scheduledAt,
    ).toEqual(moved)

    expectOk(await CrmDemoMeetingRepository.removeLeadMeeting(meeting.id))
    expect(
      await prisma.crmLeadMeeting.findUnique({ where: { id: meeting.id } }),
    ).toBeNull()
  })

  it('should list only scheduled demos in the window of CRM enabled active workspaces', async () => {
    const context = await seedContext()
    const disabled = await seedContext()
    await seedWorkspaceModuleAccess(context.workspace.id, context.user.id)
    const inside = expectOk(
      await CrmDemoMeetingRepository.create(
        demoInput(context, new Date('2026-12-20T14:00:00Z')),
      ),
    )
    expectOk(
      await CrmDemoMeetingRepository.create(
        demoInput(context, new Date('2026-12-30T14:00:00Z')),
      ),
    )
    expectOk(
      await CrmDemoMeetingRepository.create(
        demoInput(disabled, new Date('2026-12-20T14:00:00Z')),
      ),
    )

    const due = expectOk(
      await CrmDemoMeetingRepository.listDueForReminder(
        new Date('2026-12-20T00:00:00Z'),
        new Date('2026-12-21T00:00:00Z'),
        10,
      ),
    )

    expect(due.map((e) => e.id)).toEqual([inside.id])
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmCalendarEvent, 'findMany').mockRejectedValue(boom)
    vi.spyOn(prisma.crmCalendarEvent, 'findFirst').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmCalendarEvent, 'create').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmCalendarEvent, 'update').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmLeadMeeting, 'updateMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmLeadMeeting, 'deleteMany').mockRejectedValueOnce(boom)
    const context = {
      workspace: { id: 'w' },
      user: { id: 'u' },
      opportunity: { id: 'o' },
    } as Awaited<ReturnType<typeof seedContext>>

    expectErr(await CrmDemoMeetingRepository.list('w'), 'DATABASE_ERROR')
    expectErr(
      await CrmDemoMeetingRepository.findById('i', 'w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmDemoMeetingRepository.create(demoInput(context, new Date())),
      'DATABASE_ERROR',
    )
    expectErr(await CrmDemoMeetingRepository.update('i', {}), 'DATABASE_ERROR')
    expectErr(
      await CrmDemoMeetingRepository.moveLeadMeeting('i', new Date()),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmDemoMeetingRepository.removeLeadMeeting('i'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmDemoMeetingRepository.listDueForReminder(
        new Date(),
        new Date(),
        1,
      ),
      'DATABASE_ERROR',
    )
  })
})
