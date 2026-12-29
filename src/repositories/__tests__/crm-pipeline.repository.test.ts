import { describe, expect, it } from 'vitest'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import {
  CrmPipelineRepository,
  CrmPipelineStageRepository,
} from '../crm-pipeline.repository'

describe('CrmPipelineRepository', () => {
  describe('listByWorkspace()', () => {
    it('should exclude soft-deleted pipelines', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const active = await seedCrmPipeline(workspace.id, user.id)
      await seedCrmPipeline(workspace.id, user.id, { deletedAt: new Date() })

      const list = expectOk(
        await CrmPipelineRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((p) => p.id)).toEqual([active.id])
    })
  })

  describe('findById()', () => {
    it('should return RESOURCE_NOT_FOUND for another workspace', async () => {
      const [workspaceA, workspaceB, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const seeded = await seedCrmPipeline(workspaceA.id, user.id)

      expectErr(
        await CrmPipelineRepository.findById(seeded.id, workspaceB.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })
})

describe('CrmPipelineStageRepository', () => {
  describe('create() with closing stages', () => {
    it('should insert a new open stage before won and lost stages', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const open = await seedCrmPipelineStage(pipeline.id, {
        name: 'Aberta',
        position: 0,
      })
      const won = await seedCrmPipelineStage(pipeline.id, {
        name: 'Ganho',
        category: 'WON',
        position: 1,
      })
      const lost = await seedCrmPipelineStage(pipeline.id, {
        name: 'Perdido',
        category: 'LOST',
        position: 2,
      })

      const created = expectOk(
        await CrmPipelineStageRepository.create({
          pipelineId: pipeline.id,
          name: 'Nova',
        }),
      )

      expect(created.position).toBe(1)
      const list = expectOk(
        await CrmPipelineStageRepository.listByPipeline(pipeline.id),
      )
      expect(list.map((s) => s.id)).toEqual([
        open.id,
        created.id,
        won.id,
        lost.id,
      ])
      expect(list.map((s) => s.position)).toEqual([0, 1, 2, 3])
    })

    it('should append a new closing stage at the end', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      await seedCrmPipelineStage(pipeline.id, { category: 'WON', position: 0 })

      const created = expectOk(
        await CrmPipelineStageRepository.create({
          pipelineId: pipeline.id,
          name: 'Cancelado',
          category: 'LOST',
        }),
      )

      expect(created.position).toBe(1)
    })
  })

  describe('reorder()', () => {
    it('should update positions to match the given order', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const pipeline = await seedCrmPipeline(workspace.id, user.id)
      const a = await seedCrmPipelineStage(pipeline.id)
      const b = await seedCrmPipelineStage(pipeline.id)

      expectOk(
        await CrmPipelineStageRepository.reorder(pipeline.id, [b.id, a.id]),
      )

      const list = expectOk(
        await CrmPipelineStageRepository.listByPipeline(pipeline.id),
      )
      expect(list.map((s) => s.id)).toEqual([b.id, a.id])
    })
  })
})

describe('CrmPipelineRepository (edge cases)', () => {
  it('should find an existing pipeline and the default one', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedCrmPipeline(workspace.id, user.id)
    const def = await seedCrmPipeline(workspace.id, user.id, {
      isDefault: true,
    })
    await seedCrmPipeline(workspace.id, user.id, {
      isDefault: true,
      deletedAt: new Date(),
    })

    expect(
      expectOk(await CrmPipelineRepository.findById(def.id, workspace.id)).id,
    ).toBe(def.id)
    expect(
      expectOk(await CrmPipelineRepository.findDefault(workspace.id))?.id,
    ).toBe(def.id)
  })

  it('should update and soft delete a pipeline', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const pipeline = await seedCrmPipeline(workspace.id, user.id)

    const updated = expectOk(
      await CrmPipelineRepository.update(pipeline.id, {
        name: 'Renamed',
        isDefault: true,
        updatedById: user.id,
      }),
    )
    expect(updated).toMatchObject({ name: 'Renamed', isDefault: true })

    expectOk(await CrmPipelineRepository.softDelete(pipeline.id))
    expectErr(
      await CrmPipelineRepository.findById(pipeline.id, workspace.id),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('should not reorder pipelines of another workspace', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    const foreign = await seedCrmPipeline(other.id, user.id)

    expectErr(
      await CrmPipelineRepository.reorder(workspace.id, [foreign.id]),
      'DATABASE_ERROR',
    )
  })
})

describe('CrmPipelineStageRepository (edge cases)', () => {
  it('should find a stage only within its pipeline', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const pipeline = await seedCrmPipeline(workspace.id, user.id)
    const otherPipeline = await seedCrmPipeline(workspace.id, user.id)
    const stage = await seedCrmPipelineStage(pipeline.id)

    expect(
      expectOk(await CrmPipelineStageRepository.findById(stage.id, pipeline.id))
        .id,
    ).toBe(stage.id)
    expectErr(
      await CrmPipelineStageRepository.findById(stage.id, otherPipeline.id),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('should return CRM_PIPELINE_STAGE_IN_USE when opportunities reference the stage', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const pipeline = await seedCrmPipeline(workspace.id, user.id)
    const stage = await seedCrmPipelineStage(pipeline.id)
    await seedCrmOpportunity(workspace.id, user.id, pipeline.id, stage.id)

    expectErr(
      await CrmPipelineStageRepository.delete(stage.id),
      'CRM_PIPELINE_STAGE_IN_USE',
    )
  })
})
