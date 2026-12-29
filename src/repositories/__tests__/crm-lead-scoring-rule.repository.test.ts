import { describe, expect, it } from 'vitest'
import { seedCrmLeadScoringRule } from '@/src/__tests__/factories/crm-lead.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { CrmLeadScoringRuleRepository } from '../crm-lead-scoring-rule.repository'

describe('CrmLeadScoringRuleRepository', () => {
  describe('listByWorkspace()', () => {
    it('should list every rule of the workspace ordered by position', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      const second = await seedCrmLeadScoringRule(workspace.id, {
        position: 1,
        active: false,
      })
      const first = await seedCrmLeadScoringRule(workspace.id, { position: 0 })
      await seedCrmLeadScoringRule(other.id)

      const list = expectOk(
        await CrmLeadScoringRuleRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((r) => r.id)).toEqual([first.id, second.id])
    })
  })

  describe('listActiveByWorkspace()', () => {
    it('should exclude inactive rules', async () => {
      const workspace = await seedWorkspace()
      const active = await seedCrmLeadScoringRule(workspace.id, {
        active: true,
      })
      await seedCrmLeadScoringRule(workspace.id, { active: false })

      const list = expectOk(
        await CrmLeadScoringRuleRepository.listActiveByWorkspace(workspace.id),
      )
      expect(list.map((r) => r.id)).toEqual([active.id])
    })
  })

  describe('findById()', () => {
    it('should return NOT_FOUND for a rule of another workspace', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      const rule = await seedCrmLeadScoringRule(other.id)

      expectErr(
        await CrmLeadScoringRuleRepository.findById(rule.id, workspace.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })
})
