import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  CrmGoogleConnectionRepository as Connections,
  CrmGoogleMetricRepository as Metrics,
  CrmGoogleReviewRepository as Reviews,
} from '../crm-google-presence.repository'

async function seedConnection(
  overrides?: Partial<Parameters<typeof Connections.upsertOAuth>[0]>,
) {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const connection = expectOk(
    await Connections.upsertOAuth({
      workspaceId: workspace.id,
      connectedById: user.id,
      googleEmail: 'owner@example.com',
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      tokenExpiresAt: new Date('2030-01-01T00:00:00.000Z'),
      scope: 'business',
      ...overrides,
    }),
  )
  return { workspace, user, connection }
}

const selection = {
  accountName: 'accounts/1',
  locationName: 'locations/1',
  locationTitle: 'Loja',
  placeId: 'place-1',
  mapsUri: null,
  newReviewUri: null,
}

function reviewInput(id: string, overrides?: Record<string, unknown>) {
  return {
    googleReviewId: id,
    reviewerName: 'Cliente',
    reviewerPhotoUrl: null,
    starRating: 5,
    comment: 'Muito bom',
    reviewedAt: new Date('2026-05-01T00:00:00.000Z'),
    googleUpdatedAt: new Date('2026-05-01T00:00:00.000Z'),
    replyComment: null,
    replyUpdatedAt: null,
    ...overrides,
  }
}

describe('CrmGoogleConnectionRepository', () => {
  it('should find a connection by workspace or return null', async () => {
    const { workspace, connection } = await seedConnection()
    expect(expectOk(await Connections.findByWorkspace(workspace.id))?.id).toBe(
      connection.id,
    )
    const other = await seedWorkspace()
    expect(expectOk(await Connections.findByWorkspace(other.id))).toBeNull()
  })

  it('should keep the refresh token on reconnect unless Google sends a new one', async () => {
    const { workspace, user, connection } = await seedConnection()
    const kept = expectOk(
      await Connections.upsertOAuth({
        workspaceId: workspace.id,
        connectedById: user.id,
        googleEmail: null,
        accessToken: 'access-2',
        refreshToken: null,
        tokenExpiresAt: null,
        scope: null,
      }),
    )
    expect(kept.id).toBe(connection.id)
    expect(kept.accessToken).toBe('access-2')
    expect(kept.refreshToken).toBe('refresh-1')

    const replaced = expectOk(
      await Connections.upsertOAuth({
        workspaceId: workspace.id,
        connectedById: user.id,
        googleEmail: null,
        accessToken: 'access-3',
        refreshToken: 'refresh-3',
        tokenExpiresAt: null,
        scope: null,
      }),
    )
    expect(replaced.refreshToken).toBe('refresh-3')
  })

  it('should list only connected connections with a location, oldest sync first', async () => {
    const a = await seedConnection()
    const b = await seedConnection()
    const c = await seedConnection()
    await seedConnection()
    expectOk(await Connections.setLocation(a.connection.id, selection))
    expectOk(await Connections.setLocation(b.connection.id, selection))
    expectOk(await Connections.setLocation(c.connection.id, selection))
    expectOk(await Connections.setStatus(c.connection.id, 'EXPIRED'))
    expectOk(
      await Connections.recordSync(a.connection.id, {
        lastReviewsSyncAt: new Date('2026-06-01T00:00:00.000Z'),
        lastSyncError: null,
      }),
    )

    const list = expectOk(await Connections.listSyncable())
    expect(list.map((x) => x.id)).toEqual([b.connection.id, a.connection.id])
  })

  it('should update tokens, optionally keeping refresh token and scope', async () => {
    const { connection } = await seedConnection()
    const kept = expectOk(
      await Connections.updateTokens(connection.id, {
        accessToken: 'new',
        tokenExpiresAt: null,
        scope: null,
      }),
    )
    expect(kept).toMatchObject({
      accessToken: 'new',
      refreshToken: 'refresh-1',
      scope: 'business',
    })
    const replaced = expectOk(
      await Connections.updateTokens(connection.id, {
        accessToken: 'newer',
        refreshToken: 'refresh-2',
        tokenExpiresAt: null,
        scope: 'other',
      }),
    )
    expect(replaced).toMatchObject({
      refreshToken: 'refresh-2',
      scope: 'other',
    })
    expect(
      (
        await Connections.updateTokens('missing', {
          accessToken: 'x',
          tokenExpiresAt: null,
          scope: null,
        })
      ).ok,
    ).toBe(false)
  })

  it('should set status, reply tone and record syncs', async () => {
    const { connection } = await seedConnection()
    expectOk(await Connections.setStatus(connection.id, 'EXPIRED'))
    expect(
      (
        await prisma.crmGoogleBusinessConnection.findUniqueOrThrow({
          where: { id: connection.id },
        })
      ).status,
    ).toBe('EXPIRED')

    expect(
      expectOk(await Connections.updateReplyTone(connection.id, 'amigável'))
        .replyTone,
    ).toBe('amigável')
    expect(
      expectOk(await Connections.updateReplyTone(connection.id, '')).replyTone,
    ).toBeNull()

    expectOk(
      await Connections.recordSync(connection.id, {
        averageRating: 4.5,
        totalReviewCount: 10,
        lastSyncError: 'boom',
      }),
    )
    const row = await prisma.crmGoogleBusinessConnection.findUniqueOrThrow({
      where: { id: connection.id },
    })
    expect(row.lastSyncError).toBe('boom')
    expect(row.totalReviewCount).toBe(10)

    expect((await Connections.setStatus('missing', 'EXPIRED')).ok).toBe(false)
    expect((await Connections.updateReplyTone('missing', 'x')).ok).toBe(false)
    expect(
      (await Connections.recordSync('missing', { lastSyncError: null })).ok,
    ).toBe(false)
  })

  it('should drop the cache only when the location changes', async () => {
    const { workspace, connection } = await seedConnection()
    expectOk(await Connections.setLocation(connection.id, selection))
    expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1'),
      ]),
    )
    expectOk(
      await Metrics.upsertMany(connection.id, [
        {
          date: '2026-05-01',
          impressionsMapsDesktop: 1,
          impressionsMapsMobile: 1,
          impressionsSearchDesktop: 1,
          impressionsSearchMobile: 1,
          callClicks: 1,
          directionRequests: 1,
          websiteClicks: 1,
        },
      ]),
    )
    expectOk(
      await Connections.recordSync(connection.id, {
        averageRating: 4,
        totalReviewCount: 1,
        lastSyncError: null,
      }),
    )

    const same = expectOk(
      await Connections.setLocation(connection.id, {
        ...selection,
        locationTitle: 'Loja renomeada',
      }),
    )
    expect(same.averageRating).toBe(4)
    expect(await prisma.crmGoogleReview.count()).toBe(1)
    expect(await prisma.crmGoogleBusinessDailyMetric.count()).toBe(1)

    const changed = expectOk(
      await Connections.setLocation(connection.id, {
        ...selection,
        locationName: 'locations/2',
      }),
    )
    expect(changed.averageRating).toBeNull()
    expect(changed.totalReviewCount).toBeNull()
    expect(await prisma.crmGoogleReview.count()).toBe(0)
    expect(await prisma.crmGoogleBusinessDailyMetric.count()).toBe(0)

    expect((await Connections.setLocation('missing', selection)).ok).toBe(false)
  })

  it('should remove the connection of a workspace', async () => {
    const { workspace } = await seedConnection()
    expectOk(await Connections.removeByWorkspace(workspace.id))
    expect(expectOk(await Connections.findByWorkspace(workspace.id))).toBeNull()
  })
})

describe('CrmGoogleReviewRepository', () => {
  it('should upsert reviews, returning only the new ones', async () => {
    const { workspace, connection } = await seedConnection()
    expect(
      expectOk(await Reviews.upsertMany(connection.id, workspace.id, [])),
    ).toEqual([])

    const first = expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1'),
        reviewInput('r2'),
      ]),
    )
    expect(first.map((r) => r.googleReviewId)).toEqual(['r1', 'r2'])

    const second = expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1'),
        reviewInput('r2', { starRating: 1 }),
        reviewInput('r3', {
          replyComment: 'Obrigado',
          replyUpdatedAt: new Date('2026-05-02T00:00:00.000Z'),
        }),
      ]),
    )
    expect(second.map((r) => r.googleReviewId)).toEqual(['r3'])
    const r2 = expectOk(await Reviews.findByGoogleId(connection.id, 'r2'))
    expect(r2.starRating).toBe(1)
  })

  it('should refresh a review whose reply or update date changed', async () => {
    const { workspace, connection } = await seedConnection()
    expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1'),
      ]),
    )
    expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1', {
          comment: 'Editado',
          replyComment: 'Valeu',
          replyUpdatedAt: new Date('2026-05-03T00:00:00.000Z'),
          googleUpdatedAt: new Date('2026-05-03T00:00:00.000Z'),
        }),
      ]),
    )
    const row = expectOk(await Reviews.findByGoogleId(connection.id, 'r1'))
    expect(row.comment).toBe('Editado')
    expect(row.replyComment).toBe('Valeu')
  })

  it('should return not found for an unknown google review id', async () => {
    const { connection } = await seedConnection()
    expectErr(
      await Reviews.findByGoogleId(connection.id, 'nope'),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('should list with filters and pagination', async () => {
    const { workspace, connection } = await seedConnection()
    expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1', {
          starRating: 5,
          comment: 'Ótimo atendimento',
          reviewedAt: new Date('2026-05-03T00:00:00.000Z'),
        }),
        reviewInput('r2', {
          starRating: 2,
          reviewerName: 'Joana',
          comment: null,
          replyComment: 'Sentimos muito',
          replyUpdatedAt: new Date('2026-05-04T00:00:00.000Z'),
          reviewedAt: new Date('2026-05-02T00:00:00.000Z'),
        }),
        reviewInput('r3', {
          starRating: 5,
          reviewedAt: new Date('2026-05-01T00:00:00.000Z'),
        }),
      ]),
    )
    const ids = async (
      filters: Parameters<typeof Reviews.list>[1],
      page = 1,
      pageSize = 10,
    ) => expectOk(await Reviews.list(connection.id, filters, page, pageSize))

    const all = await ids({})
    expect(all.total).toBe(3)
    expect(all.items.map((r) => r.googleReviewId)).toEqual(['r1', 'r2', 'r3'])
    expect(
      (await ids({ rating: 2 })).items.map((r) => r.googleReviewId),
    ).toEqual(['r2'])
    expect(
      (await ids({ replied: 'yes' })).items.map((r) => r.googleReviewId),
    ).toEqual(['r2'])
    expect((await ids({ replied: 'no' })).total).toBe(2)
    expect((await ids({ q: 'ATENDIMENTO' })).total).toBe(1)
    expect((await ids({ q: 'joana' })).total).toBe(1)
    const page2 = await ids({}, 2, 2)
    expect(page2.items.map((r) => r.googleReviewId)).toEqual(['r3'])
    expect(page2.total).toBe(3)
  })

  it('should summarize, set replies, alert and prune', async () => {
    const { workspace, connection } = await seedConnection()
    const created = expectOk(
      await Reviews.upsertMany(connection.id, workspace.id, [
        reviewInput('r1'),
        reviewInput('r2'),
      ]),
    )
    const summary = expectOk(await Reviews.listForSummary(connection.id))
    expect(summary).toHaveLength(2)
    expect(Object.keys(summary[0] ?? {}).sort()).toEqual([
      'replyComment',
      'reviewedAt',
      'starRating',
    ])

    const at = new Date('2026-06-01T00:00:00.000Z')
    const withReply = expectOk(
      await Reviews.setReply(created[0]?.id ?? '', {
        comment: 'Oi',
        updatedAt: at,
      }),
    )
    expect(withReply).toMatchObject({ replyComment: 'Oi', replyUpdatedAt: at })
    const cleared = expectOk(await Reviews.setReply(created[0]?.id ?? '', null))
    expect(cleared).toMatchObject({ replyComment: null, replyUpdatedAt: null })
    expect((await Reviews.setReply('missing', null)).ok).toBe(false)

    expectOk(await Reviews.markAlerted([]))
    expectOk(await Reviews.markAlerted([created[0]?.id ?? '']))
    const alerted = await prisma.crmGoogleReview.findMany({
      where: { alertedAt: { not: null } },
    })
    expect(alerted.map((r) => r.id)).toEqual([created[0]?.id])

    expectOk(await Reviews.deleteMissing(connection.id, ['r2']))
    expect(
      (await prisma.crmGoogleReview.findMany()).map((r) => r.googleReviewId),
    ).toEqual(['r2'])
  })
})

describe('CrmGoogleMetricRepository', () => {
  const metric = (date: string, callClicks: number) => ({
    date,
    impressionsMapsDesktop: 0,
    impressionsMapsMobile: 0,
    impressionsSearchDesktop: 0,
    impressionsSearchMobile: 0,
    callClicks,
    directionRequests: 0,
    websiteClicks: 0,
  })

  it('should upsert daily metrics and list them since a date', async () => {
    const { connection } = await seedConnection()
    expectOk(await Metrics.upsertMany(connection.id, []))
    expectOk(
      await Metrics.upsertMany(connection.id, [
        metric('2026-05-01', 1),
        metric('2026-05-02', 2),
      ]),
    )
    expectOk(await Metrics.upsertMany(connection.id, [metric('2026-05-02', 9)]))

    const rows = expectOk(
      await Metrics.listSince(
        connection.id,
        new Date('2026-05-02T00:00:00.000Z'),
      ),
    )
    expect(rows.map((r) => r.callClicks)).toEqual([9])
    expect(
      expectOk(
        await Metrics.listSince(
          connection.id,
          new Date('2026-01-01T00:00:00.000Z'),
        ),
      ),
    ).toHaveLength(2)
  })
})
