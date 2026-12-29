import { describe, expect, it } from 'vitest'
import { seedSubscription } from '@/src/__tests__/factories/subscription.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'

describe('WorkspaceRepository', () => {
  describe('listAllWithCounts()', () => {
    it('should list workspaces with their member count', async () => {
      const ws = await seedWorkspace({ name: 'Counted' })
      const owner = await seedUser({ email: 'counted-owner@example.com' })
      const member = await seedUser({ email: 'counted-member@example.com' })
      await prisma.membership.createMany({
        data: [
          { userId: owner.id, workspaceId: ws.id, role: 'OWNER' },
          { userId: member.id, workspaceId: ws.id, role: 'MEMBER' },
        ],
      })

      const result = await WorkspaceRepository.listAllWithCounts()

      const list = expectOk(result)
      const found = list.find((w) => w.id === ws.id)
      expect(found?.memberCount).toBe(2)
    })
  })

  describe('create()', () => {
    it('should persist workspace with default plan FREE', async () => {
      const result = await WorkspaceRepository.create({
        name: 'New WS',
        slug: 'new-ws',
      })

      const ws = expectOk(result)
      expect(ws.name).toBe('New WS')
      expect(ws.slug).toBe('new-ws')
      expect(ws.activePlan).toBe('FREE')
    })

    it('should return CONFLICT when slug is already taken', async () => {
      await seedWorkspace({ slug: 'dup-slug' })

      const result = await WorkspaceRepository.create({
        name: 'Other',
        slug: 'dup-slug',
      })

      const error = expectErr(result, 'CONFLICT')
      expect(error.message).toContain('Slug')
    })
  })

  describe('createWithOwner()', () => {
    it('should create workspace and OWNER membership atomically', async () => {
      const owner = await seedUser({ email: 'owner@example.com' })

      const result = await WorkspaceRepository.createWithOwner(
        { name: 'Acme', slug: 'acme-with-owner' },
        owner.id,
      )

      const ws = expectOk(result)
      expect(ws.slug).toBe('acme-with-owner')

      const membership = await prisma.membership.findUnique({
        where: { userId_workspaceId: { userId: owner.id, workspaceId: ws.id } },
      })
      expect(membership).not.toBeNull()
      expect(membership?.role).toBe('OWNER')
    })

    it('should rollback workspace when membership cannot be created', async () => {
      const result = await WorkspaceRepository.createWithOwner(
        { name: 'Orphan', slug: 'orphan-ws' },
        'nonexistent-user-id',
      )

      expectErr(result, 'DATABASE_ERROR')

      const ws = await prisma.workspace.findUnique({
        where: { slug: 'orphan-ws' },
      })
      expect(ws).toBeNull()
    })

    it('should clear the owner onboarding step (has membership => onboarding done', async () => {
      const owner = await seedUser({
        email: `owner-${Date.now()}@example.com`,
      })
      await prisma.user.update({
        where: { id: owner.id },
        data: { onboardingStep: 'WORKSPACE' },
      })

      expectOk(
        await WorkspaceRepository.createWithOwner(
          { name: 'Acme', slug: `acme-${Date.now()}` },
          owner.id,
        ),
      )

      const after = await prisma.user.findUniqueOrThrow({
        where: { id: owner.id },
      })
      expect(after.onboardingStep).toBeNull()
    })

    it('should return CONFLICT when slug is taken', async () => {
      const owner = await seedUser({ email: 'conf@example.com' })
      await seedWorkspace({ slug: 'conflict-slug' })

      const result = await WorkspaceRepository.createWithOwner(
        { name: 'X', slug: 'conflict-slug' },
        owner.id,
      )

      expectErr(result, 'CONFLICT')
    })
  })

  describe('update()', () => {
    it('should return CONFLICT when updating to a taken slug', async () => {
      await seedWorkspace({ slug: 'taken' })
      const target = await seedWorkspace({ slug: 'movable' })

      const result = await WorkspaceRepository.update(target.id, {
        slug: 'taken',
      })

      expectErr(result, 'CONFLICT')
    })
  })

  describe('revertExpiredTrials()', () => {
    it('reverts expired trials, sparing future trials and paid workspaces', async () => {
      const past = new Date(Date.now() - 1000)
      const future = new Date(Date.now() + 86_400_000)

      const expired = await seedWorkspace({
        slug: 'exp-t',
        activePlan: 'BUSINESS',
        trialEndsAt: past,
      })
      const active = await seedWorkspace({
        slug: 'act-t',
        activePlan: 'BUSINESS',
        trialEndsAt: future,
      })
      const paid = await seedWorkspace({
        slug: 'paid-t',
        activePlan: 'BUSINESS',
        trialEndsAt: past,
      })

      await seedSubscription({
        workspaceId: paid.id,
        billId: 'bill_paid_t',
        status: 'PAID',
      })

      expect(
        expectOk(await WorkspaceRepository.revertExpiredTrials()),
      ).toHaveLength(1)

      const [e, a, p] = await Promise.all([
        prisma.workspace.findUnique({ where: { id: expired.id } }),
        prisma.workspace.findUnique({ where: { id: active.id } }),
        prisma.workspace.findUnique({ where: { id: paid.id } }),
      ])
      expect(e?.activePlan).toBe('FREE')
      expect(a?.activePlan).toBe('BUSINESS')
      expect(p?.activePlan).toBe('BUSINESS')
    })

    it('is idempotent - a reverted workspace is not counted again', async () => {
      await seedWorkspace({
        slug: 'exp-t',
        activePlan: 'BUSINESS',
        trialEndsAt: new Date(Date.now() - 1000),
      })
      await WorkspaceRepository.revertExpiredTrials()
      expect(
        expectOk(await WorkspaceRepository.revertExpiredTrials()),
      ).toHaveLength(0)
    })
  })
})
