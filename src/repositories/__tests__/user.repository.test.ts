import { describe, expect, it } from 'vitest'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { UserRepository } from '@/src/repositories/user.repository'

describe('UserRepository', () => {
  describe('findByIdWithMemberships()', () => {
    it('should return memberships ordered by createdAt asc with workspace', async () => {
      const user = await seedUser()
      const wsA = await seedWorkspace({ name: 'WS A' })
      const wsB = await seedWorkspace({ name: 'WS B' })

      // Insert the newer membership first to prove ordering is by createdAt,
      // not by insertion order.
      await prisma.membership.create({
        data: {
          userId: user.id,
          workspaceId: wsB.id,
          role: 'MEMBER',
          createdAt: new Date('2025-02-01T00:00:00.000Z'),
        },
      })
      await prisma.membership.create({
        data: {
          userId: user.id,
          workspaceId: wsA.id,
          role: 'OWNER',
          createdAt: new Date('2025-01-01T00:00:00.000Z'),
        },
      })

      const result = await UserRepository.findByIdWithMemberships(user.id)

      const found = expectOk(result)
      expect(found.id).toBe(user.id)
      expect(found.memberships).toHaveLength(2)
      expect(found.memberships[0]?.workspaceId).toBe(wsA.id)
      expect(found.memberships[0]?.workspace.name).toBe('WS A')
      expect(found.memberships[1]?.workspaceId).toBe(wsB.id)
    })
  })

  describe('create()', () => {
    it('should return CONFLICT on duplicate email', async () => {
      await seedUser({ email: 'dup@example.com' })

      const result = await UserRepository.create({
        name: 'Duplicate',
        email: 'dup@example.com',
        username: 'duplicate-user',
      })

      expectErr(result, 'CONFLICT')
    })
  })

  describe('update()', () => {
    it('should return CONFLICT when the username is already taken', async () => {
      const taken = await seedUser()
      const seeded = await seedUser()

      const result = await UserRepository.update(seeded.id, {
        username: taken.username,
      })

      expectErr(result, 'CONFLICT')
    })
  })

  describe('deleteHard()', () => {
    it('should remove the user and cascade short-links', async () => {
      const seeded = await seedUser()
      await prisma.shortLink.create({
        data: { title: 't', url: 'https://x.test', userId: seeded.id },
      })

      const result = await UserRepository.deleteHard(seeded.id)

      expectOk(result)
      expect(
        await prisma.user.findUnique({ where: { id: seeded.id } }),
      ).toBeNull()
      expect(
        await prisma.shortLink.count({ where: { userId: seeded.id } }),
      ).toBe(0)
    })
  })

  describe('countBlockingSoleOwnerWorkspaces()', () => {
    it('returns 0 when user is sole OWNER but has no other members', async () => {
      const user = await seedUser()
      const ws = await seedWorkspace()
      await seedMembership({
        userId: user.id,
        workspaceId: ws.id,
        role: 'OWNER',
      })

      const result = await UserRepository.countBlockingSoleOwnerWorkspaces(
        user.id,
      )

      expect(expectOk(result)).toBe(0)
    })

    it('returns 0 when another OWNER exists in the same workspace', async () => {
      const user = await seedUser()
      const other = await seedUser()
      const ws = await seedWorkspace()
      await seedMembership({
        userId: user.id,
        workspaceId: ws.id,
        role: 'OWNER',
      })
      await seedMembership({
        userId: other.id,
        workspaceId: ws.id,
        role: 'OWNER',
      })

      const result = await UserRepository.countBlockingSoleOwnerWorkspaces(
        user.id,
      )

      expect(expectOk(result)).toBe(0)
    })

    it('returns count when user is sole OWNER and other non-OWNER members exist', async () => {
      const user = await seedUser()
      const member = await seedUser()
      const ws = await seedWorkspace()
      await seedMembership({
        userId: user.id,
        workspaceId: ws.id,
        role: 'OWNER',
      })
      await seedMembership({
        userId: member.id,
        workspaceId: ws.id,
        role: 'MEMBER',
      })

      const result = await UserRepository.countBlockingSoleOwnerWorkspaces(
        user.id,
      )

      expect(expectOk(result)).toBe(1)
    })

    it('ignores workspaces where user is not OWNER', async () => {
      const user = await seedUser()
      const owner = await seedUser()
      const ws = await seedWorkspace()
      await seedMembership({
        userId: owner.id,
        workspaceId: ws.id,
        role: 'OWNER',
      })
      await seedMembership({
        userId: user.id,
        workspaceId: ws.id,
        role: 'MEMBER',
      })

      const result = await UserRepository.countBlockingSoleOwnerWorkspaces(
        user.id,
      )

      expect(expectOk(result)).toBe(0)
    })
  })

  describe('search()', () => {
    it('should match name or e-mail case-insensitively, ordered by name and limited', async () => {
      await seedUser({ name: 'Bruna Lima', email: 'bruna@example.com' })
      await seedUser({ name: 'Ana Souza', email: 'ana@example.com' })
      await seedUser({ name: 'Carlos', email: 'LIMA.carlos@example.com' })
      await seedUser({ name: 'Outro', email: 'outro@example.com' })

      const found = expectOk(await UserRepository.search('lima'))
      expect(found.map((u) => u.name)).toEqual(['Bruna Lima', 'Carlos'])

      const limited = expectOk(await UserRepository.search('example.com', 2))
      expect(limited.map((u) => u.name)).toEqual(['Ana Souza', 'Bruna Lima'])
    })
  })

  describe('deleteAllSessions()', () => {
    it('should delete only the user sessions', async () => {
      const [user, other] = await Promise.all([
        seedUser({ email: 'sess-a@example.com' }),
        seedUser({ email: 'sess-b@example.com' }),
      ])
      const expiresAt = new Date(Date.now() + 60_000)
      await prisma.session.createMany({
        data: [
          { id: 's1', token: 't1', userId: user.id, expiresAt },
          { id: 's2', token: 't2', userId: user.id, expiresAt },
          { id: 's3', token: 't3', userId: other.id, expiresAt },
        ],
      })

      expectOk(await UserRepository.deleteAllSessions(user.id))

      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0)
      expect(await prisma.session.count({ where: { userId: other.id } })).toBe(
        1,
      )
    })
  })

  describe('hasCredentialAccount()', () => {
    it('should be true only for a credential account with a password', async () => {
      const [withPassword, oauthOnly] = await Promise.all([
        seedUser({ email: 'cred@example.com' }),
        seedUser({ email: 'oauth@example.com' }),
      ])
      await prisma.account.createMany({
        data: [
          {
            id: 'acc-1',
            accountId: withPassword.id,
            providerId: 'credential',
            userId: withPassword.id,
            password: 'hash',
          },
          {
            id: 'acc-2',
            accountId: 'gh-1',
            providerId: 'github',
            userId: oauthOnly.id,
          },
        ],
      })

      expect(
        expectOk(await UserRepository.hasCredentialAccount(withPassword.id)),
      ).toBe(true)
      expect(
        expectOk(await UserRepository.hasCredentialAccount(oauthOnly.id)),
      ).toBe(false)
    })
  })

  describe('acceptConsents()', () => {
    it('should stamp the user and record TERMS and PRIVACY events', async () => {
      const user = await seedUser()
      const at = new Date('2026-09-01T12:00:00Z')

      expectOk(
        await UserRepository.acceptConsents(user.id, {
          termsVersion: 't-1',
          privacyVersion: 'p-1',
          ipAddress: '1.2.3.4',
          userAgent: 'vitest',
          at,
        }),
      )

      const stored = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      })
      expect(stored.acceptedTermsAt?.toISOString()).toBe(at.toISOString())
      expect(stored.acceptedPrivacyAt?.toISOString()).toBe(at.toISOString())
      const events = await prisma.consentEvent.findMany({
        where: { userId: user.id },
      })
      expect(events.map((e) => [e.document, e.version]).sort()).toEqual([
        ['PRIVACY', 'p-1'],
        ['TERMS', 't-1'],
      ])
    })

    it('should return DATABASE_ERROR and write nothing for an unknown user', async () => {
      expectErr(
        await UserRepository.acceptConsents('missing', {
          termsVersion: 't',
          privacyVersion: 'p',
          ipAddress: null,
          userAgent: null,
          at: new Date(),
        }),
        'DATABASE_ERROR',
      )
      expect(
        await prisma.consentEvent.count({ where: { userId: 'missing' } }),
      ).toBe(0)
    })
  })
})
