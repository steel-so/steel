import { describe, expect, it, vi } from 'vitest'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmPersonRepository } from '../crm-person.repository'

describe('CrmPersonRepository', () => {
  describe('findById()', () => {
    it('should return RESOURCE_NOT_FOUND for a soft-deleted person', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const seeded = await seedCrmPerson(workspace.id, user.id, {
        deletedAt: new Date(),
      })

      const result = await CrmPersonRepository.findById(seeded.id, workspace.id)
      expectErr(result, 'RESOURCE_NOT_FOUND')
    })
  })

  describe('findFirstByContacts()', () => {
    it('should return the oldest person sharing an e-mail (case-insensitive)', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const oldest = await seedCrmPerson(workspace.id, user.id, {
        emails: ['JANE@acme.com'],
      })
      await seedCrmPerson(workspace.id, user.id, { emails: ['jane@acme.com'] })

      const found = expectOk(
        await CrmPersonRepository.findFirstByContacts(workspace.id, {
          emails: ['jane@acme.com'],
          phones: [],
        }),
      )
      expect(found?.id).toBe(oldest.id)
    })

    it('should match by phone digits', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const seeded = await seedCrmPerson(workspace.id, user.id, {
        phones: ['+55 81 99999-0000'],
      })

      const found = expectOk(
        await CrmPersonRepository.findFirstByContacts(workspace.id, {
          emails: [],
          phones: ['5581999990000'],
        }),
      )
      expect(found?.id).toBe(seeded.id)
    })

    it('should ignore deleted people and other workspaces', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const emails = ['jane@acme.com']
      await seedCrmPerson(workspace.id, user.id, {
        emails,
        deletedAt: new Date(),
      })
      await seedCrmPerson(other.id, user.id, { emails })

      const found = expectOk(
        await CrmPersonRepository.findFirstByContacts(workspace.id, {
          emails,
          phones: [],
        }),
      )
      expect(found).toBeNull()
    })
  })

  describe('listByWorkspace()', () => {
    it('should filter by companyId when provided', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const company = await seedCrmCompany(workspace.id, user.id)
      const linked = await seedCrmPerson(workspace.id, user.id, {
        companyId: company.id,
      })
      await seedCrmPerson(workspace.id, user.id)

      const result = await CrmPersonRepository.listByWorkspace(workspace.id, {
        companyId: company.id,
      })

      const list = expectOk(result)
      expect(list.map((p) => p.id)).toEqual([linked.id])
    })
  })

  describe('update()', () => {
    it('should update contact fields and unlink the company', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const company = await seedCrmCompany(workspace.id, user.id)
      const seeded = await seedCrmPerson(workspace.id, user.id, {
        companyId: company.id,
      })

      const person = expectOk(
        await CrmPersonRepository.update(seeded.id, {
          name: 'Renomeada',
          emails: ['nova@example.com'],
          jobTitle: null,
          companyId: null,
          updatedById: user.id,
        }),
      )
      expect(person.name).toBe('Renomeada')
      expect(person.emails).toEqual(['nova@example.com'])
      expect(person.companyId).toBeNull()
    })
  })

  describe('edge cases and database failures', () => {
    it('should short-circuit findFirstByContacts when no contact is given', async () => {
      const spy = vi.spyOn(prisma, '$queryRaw')
      expect(
        expectOk(
          await CrmPersonRepository.findFirstByContacts('w', {
            emails: [],
            phones: [],
          }),
        ),
      ).toBeNull()
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })

    it('should not reorder people of another workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const foreign = await seedCrmPerson(other.id, user.id)

      expectErr(
        await CrmPersonRepository.reorder(workspace.id, [foreign.id]),
        'DATABASE_ERROR',
      )
    })
  })
})

describe('CrmPersonRepository positions', () => {
  it('should assign the next position within the workspace', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedCrmPerson(workspace.id, user.id)

    const result = await CrmPersonRepository.create({
      workspaceId: workspace.id,
      createdById: user.id,
      name: 'Second',
    })

    const person = expectOk(result)
    expect(person.position).toBe(1)
  })
})
