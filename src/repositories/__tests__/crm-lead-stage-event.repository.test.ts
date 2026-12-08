import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmLeadStageEventRepository } from '../crm-lead-stage-event.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

async function seedLeadWithEvent(
  data?: Partial<{
    mode: 'AUTOMATIC' | 'MANUAL'
    event: string
    refId: string
  }>,
) {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const lead = await seedCrmLead(workspace.id, user.id, { stage: 'QUALIFIED' })
  const event = await prisma.crmLeadStageEvent.create({
    data: {
      leadId: lead.id,
      workspaceId: workspace.id,
      fromStage: 'RECEIVED',
      toStage: 'QUALIFIED',
      mode: data?.mode ?? 'MANUAL',
      source: 'manual',
      event: data?.event,
      refId: data?.refId,
    },
  })
  return { workspace, user, lead, event }
}

describe('CrmLeadStageEventRepository', () => {
  it('should list by lead and find by id with or without the lead filter', async () => {
    const { workspace, lead, event } = await seedLeadWithEvent()

    expect(
      expectOk(
        await CrmLeadStageEventRepository.listByLead(lead.id, workspace.id),
      ).map((e) => e.id),
    ).toEqual([event.id])
    expect(
      expectOk(
        await CrmLeadStageEventRepository.findById(event.id, workspace.id),
      ).id,
    ).toBe(event.id)
    expect(
      expectOk(
        await CrmLeadStageEventRepository.findById(
          event.id,
          workspace.id,
          lead.id,
        ),
      ).id,
    ).toBe(event.id)
    expectErr(
      await CrmLeadStageEventRepository.findById(
        event.id,
        workspace.id,
        'other-lead',
      ),
      'CRM_LEAD_STAGE_EVENT_NOT_FOUND',
    )
  })

  it('should find automatic events by key and count them since a date', async () => {
    const { lead, event } = await seedLeadWithEvent({
      mode: 'AUTOMATIC',
      event: 'FORM',
      refId: 'ref-1',
    })

    expect(
      expectOk(
        await CrmLeadStageEventRepository.findAutomaticByKey(
          lead.id,
          'FORM',
          'ref-1',
        ),
      )?.id,
    ).toBe(event.id)
    expect(
      expectOk(
        await CrmLeadStageEventRepository.findAutomaticByKey(
          lead.id,
          'FORM',
          null,
        ),
      ),
    ).toBeNull()
    expect(
      expectOk(
        await CrmLeadStageEventRepository.countAutomaticSince(
          lead.id,
          new Date(Date.now() - 60_000),
        ),
      ),
    ).toBe(1)
    expect(
      expectOk(
        await CrmLeadStageEventRepository.countAutomaticSince(
          lead.id,
          new Date(Date.now() + 60_000),
        ),
      ),
    ).toBe(0)
  })

  it('should revert an event, archive the opportunity and person, and refuse a second revert', async () => {
    const { workspace, user, lead, event } = await seedLeadWithEvent()
    const pipeline = await seedCrmPipeline(workspace.id, user.id)
    const stage = await seedCrmPipelineStage(pipeline.id)
    const opportunity = await seedCrmOpportunity(
      workspace.id,
      user.id,
      pipeline.id,
      stage.id,
    )
    const person = await seedCrmPerson(workspace.id, user.id)
    const input = {
      leadId: lead.id,
      workspaceId: workspace.id,
      revertedById: user.id,
      restore: { stage: 'RECEIVED' as const },
      deleteOpportunityId: opportunity.id,
      archivePersonId: person.id,
      undo: { fromStage: 'QUALIFIED' as const, toStage: 'RECEIVED' as const },
    }

    const reverted = expectOk(
      await CrmLeadStageEventRepository.revert(event.id, input),
    )

    expect(reverted.revertedAt).not.toBeNull()
    expect(reverted.revertedById).toBe(user.id)
    const [leadAfter, oppAfter, personAfter, events] = await Promise.all([
      prisma.crmLead.findUniqueOrThrow({ where: { id: lead.id } }),
      prisma.crmOpportunity.findUniqueOrThrow({
        where: { id: opportunity.id },
      }),
      prisma.crmPerson.findUniqueOrThrow({ where: { id: person.id } }),
      prisma.crmLeadStageEvent.findMany({ where: { leadId: lead.id } }),
    ])
    expect(leadAfter.stage).toBe('RECEIVED')
    expect(oppAfter.deletedAt).not.toBeNull()
    expect(personAfter.deletedAt).not.toBeNull()
    expect(
      events.some((e) => e.source === 'revert' && e.refId === event.id),
    ).toBe(true)

    expectErr(
      await CrmLeadStageEventRepository.revert(event.id, input),
      'CRM_LEAD_STAGE_EVENT_NOT_FOUND',
    )
  })

  it('should revert without opportunity or person to archive', async () => {
    const { workspace, user, lead, event } = await seedLeadWithEvent()

    expectOk(
      await CrmLeadStageEventRepository.revert(event.id, {
        leadId: lead.id,
        workspaceId: workspace.id,
        revertedById: user.id,
        restore: { stage: 'RECEIVED' },
        undo: { fromStage: 'QUALIFIED', toStage: 'RECEIVED' },
      }),
    )
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmLeadStageEvent, 'findMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmLeadStageEvent, 'findFirst').mockRejectedValue(boom)
    vi.spyOn(prisma.crmLeadStageEvent, 'count').mockRejectedValueOnce(boom)
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(boom)

    expectErr(
      await CrmLeadStageEventRepository.listByLead('l', 'w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmLeadStageEventRepository.findById('i', 'w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmLeadStageEventRepository.findAutomaticByKey('l', 'e', null),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmLeadStageEventRepository.countAutomaticSince('l', new Date()),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmLeadStageEventRepository.revert('i', {
        leadId: 'l',
        workspaceId: 'w',
        revertedById: 'u',
        restore: {},
        undo: { fromStage: 'RECEIVED', toStage: 'QUALIFIED' },
      }),
      'DATABASE_ERROR',
    )
  })
})
