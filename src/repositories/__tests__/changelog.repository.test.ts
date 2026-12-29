import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { ChangelogRepository } from '../changelog.repository'

async function seedChangelog(subject = 'Novidades') {
  const user = await seedUser()
  const changelog = expectOk(
    await ChangelogRepository.create(
      { subject, createdById: user.id },
      [
        { title: 'Primeiro', body: 'a' },
        { title: 'Segundo', body: 'b', imageUrl: 'https://x.test/i.png' },
      ],
      [{ email: 'a@example.com', userId: user.id }, { email: 'b@example.com' }],
    ),
  )
  return { user, changelog }
}

describe('ChangelogRepository', () => {
  describe('create()', () => {
    it('should persist items in order with positions and pending recipients', async () => {
      const { changelog } = await seedChangelog()

      expect(changelog.status).toBe('DRAFT')
      expect(changelog.items.map((i) => [i.title, i.position])).toEqual([
        ['Primeiro', 0],
        ['Segundo', 1],
      ])
      expect(changelog.recipients).toHaveLength(2)
      expect(changelog.recipients.every((r) => r.status === 'PENDING')).toBe(
        true,
      )
    })
  })

  describe('recipients', () => {
    it('should update the recipient status and count only pending ones', async () => {
      const { changelog } = await seedChangelog()
      const [first] = changelog.recipients
      const sentAt = new Date()

      expectOk(
        await ChangelogRepository.updateRecipientStatus(first.id, {
          status: 'SENT',
          sentAt,
        }),
      )

      const stored = await prisma.changelogRecipient.findUniqueOrThrow({
        where: { id: first.id },
      })
      expect(stored.status).toBe('SENT')
      expect(stored.sentAt?.getTime()).toBe(sentAt.getTime())
      expect(
        expectOk(
          await ChangelogRepository.countPendingRecipients(changelog.id),
        ),
      ).toBe(1)
    })
  })
})
