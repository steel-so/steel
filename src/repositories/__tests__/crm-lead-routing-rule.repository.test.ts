import { describe, expect, it } from 'vitest'
import { seedCrmLeadRoutingRule } from '@/src/__tests__/factories/crm-lead.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { CrmLeadRoutingRuleRepository } from '../crm-lead-routing-rule.repository'

describe('CrmLeadRoutingRuleRepository', () => {
  describe('listByWorkspace()', () => {
    it('should list every rule of the workspace ordered by position', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const second = await seedCrmLeadRoutingRule(workspace.id, user.id, {
        position: 1,
        active: false,
      })
      const first = await seedCrmLeadRoutingRule(workspace.id, user.id, {
        position: 0,
      })
      await seedCrmLeadRoutingRule(other.id, user.id)

      const list = expectOk(
        await CrmLeadRoutingRuleRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((r) => r.id)).toEqual([first.id, second.id])
    })
  })

  describe('listActiveByWorkspace()', () => {
    it('should exclude inactive rules', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const active = await seedCrmLeadRoutingRule(workspace.id, user.id, {
        active: true,
      })
      await seedCrmLeadRoutingRule(workspace.id, user.id, { active: false })

      const list = expectOk(
        await CrmLeadRoutingRuleRepository.listActiveByWorkspace(workspace.id),
      )
      expect(list.map((r) => r.id)).toEqual([active.id])
    })
  })

  describe('findById()', () => {
    it('should return NOT_FOUND for a rule of another workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const rule = await seedCrmLeadRoutingRule(other.id, user.id)

      expectErr(
        await CrmLeadRoutingRuleRepository.findById(rule.id, workspace.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })
})
