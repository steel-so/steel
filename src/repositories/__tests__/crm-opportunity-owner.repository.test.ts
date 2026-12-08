import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmOpportunityOwnerRepository } from '../crm-opportunity-owner.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmOpportunityOwnerRepository', () => {
  describe('findAccountOwners()', () => {
    it('should return nulls when no refs are given', async () => {
      const workspace = await seedWorkspace()

      expect(
        expectOk(
          await CrmOpportunityOwnerRepository.findAccountOwners(
            workspace.id,
            {},
          ),
        ),
      ).toEqual({
        companyAccountOwnerId: null,
        contactCompanyAccountOwnerId: null,
      })
    })

    it('should resolve the company and the contact company owners', async () => {
      const [workspace, user, owner] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedUser(),
      ])
      const company = await seedCrmCompany(workspace.id, user.id, {
        accountOwnerId: owner.id,
      })
      const contactCompany = await seedCrmCompany(workspace.id, user.id, {
        accountOwnerId: user.id,
      })
      const person = await seedCrmPerson(workspace.id, user.id, {
        companyId: contactCompany.id,
      })

      expect(
        expectOk(
          await CrmOpportunityOwnerRepository.findAccountOwners(workspace.id, {
            companyId: company.id,
            pointOfContactId: person.id,
          }),
        ),
      ).toEqual({
        companyAccountOwnerId: owner.id,
        contactCompanyAccountOwnerId: user.id,
      })
    })

    it('should return null owners for a contact without company or unknown ids', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const person = await seedCrmPerson(workspace.id, user.id)

      expect(
        expectOk(
          await CrmOpportunityOwnerRepository.findAccountOwners(workspace.id, {
            companyId: 'missing',
            pointOfContactId: person.id,
          }),
        ),
      ).toEqual({
        companyAccountOwnerId: null,
        contactCompanyAccountOwnerId: null,
      })
    })

    it('should return DATABASE_ERROR when the query throws', async () => {
      vi.spyOn(prisma.crmCompany, 'findFirst').mockRejectedValueOnce(
        new Error('boom'),
      )
      expectErr(
        await CrmOpportunityOwnerRepository.findAccountOwners('w', {
          companyId: 'c',
        }),
        'DATABASE_ERROR',
      )
    })
  })

  describe('findProductOwners()', () => {
    it('should map live products to their owner', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const owned = await seedCrmProduct(workspace.id, user.id, {
        ownerId: user.id,
      })
      const unowned = await seedCrmProduct(workspace.id, user.id)
      const deleted = await seedCrmProduct(workspace.id, user.id, {
        deletedAt: new Date(),
      })

      const map = expectOk(
        await CrmOpportunityOwnerRepository.findProductOwners(workspace.id, [
          owned.id,
          unowned.id,
          deleted.id,
        ]),
      )

      expect(map.get(owned.id)).toBe(user.id)
      expect(map.get(unowned.id)).toBeNull()
      expect(map.has(deleted.id)).toBe(false)
    })

    it('should return DATABASE_ERROR when the query throws', async () => {
      vi.spyOn(prisma.crmProduct, 'findMany').mockRejectedValueOnce(
        new Error('boom'),
      )
      expectErr(
        await CrmOpportunityOwnerRepository.findProductOwners('w', ['p']),
        'DATABASE_ERROR',
      )
    })
  })

  describe('filterActiveMembers()', () => {
    it('should keep members that are not leaving the platform, in input order', async () => {
      const [workspace, a, b, leaving, outsider] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedUser(),
        seedUser(),
        seedUser(),
      ])
      for (const user of [a, b, leaving]) {
        await seedMembership({ userId: user.id, workspaceId: workspace.id })
      }
      await prisma.user.update({
        where: { id: leaving.id },
        data: { deletionScheduledAt: new Date() },
      })

      expect(
        expectOk(
          await CrmOpportunityOwnerRepository.filterActiveMembers(
            workspace.id,
            [b.id, leaving.id, outsider.id, a.id],
          ),
        ),
      ).toEqual([b.id, a.id])
    })

    it('should return DATABASE_ERROR when the query throws', async () => {
      vi.spyOn(prisma.membership, 'findMany').mockRejectedValueOnce(
        new Error('boom'),
      )
      expectErr(
        await CrmOpportunityOwnerRepository.filterActiveMembers('w', ['u']),
        'DATABASE_ERROR',
      )
    })
  })

  describe('pickNext()', () => {
    it('should return null without eligible users', async () => {
      expect(
        expectOk(await CrmOpportunityOwnerRepository.pickNext('w', 's', [])),
      ).toBeNull()
    })

    it('should rotate through the eligible users', async () => {
      const [workspace, a, b] = await Promise.all([
        seedWorkspace(),
        seedUser(),
        seedUser(),
      ])
      const eligible = [a.id, b.id]

      const picks: (string | null)[] = []
      for (let i = 0; i < 3; i++) {
        picks.push(
          expectOk(
            await CrmOpportunityOwnerRepository.pickNext(
              workspace.id,
              'OPPORTUNITY',
              eligible,
            ),
          ),
        )
      }

      expect(new Set(picks.slice(0, 2))).toEqual(new Set(eligible))
      expect(picks[2]).toBe(picks[0])
    })

    it('should return DATABASE_ERROR when the transaction throws', async () => {
      vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('boom'))
      expectErr(
        await CrmOpportunityOwnerRepository.pickNext('w', 's', ['u']),
        'DATABASE_ERROR',
      )
    })
  })
})
