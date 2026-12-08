import { describe, expect, it } from 'vitest'
import {
  toCrmGoogleConnectionDTO,
  toGoogleReviewDTO,
} from '../crm-google-presence.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

const connection = (over: Record<string, unknown> = {}) =>
  ({
    status: 'CONNECTED',
    googleEmail: 'a@b.c',
    accountName: 'accounts/1',
    locationName: 'locations/2',
    locationTitle: 'Loja',
    placeId: 'pl',
    mapsUri: 'maps',
    newReviewUri: 'rev',
    replyTone: 'FRIENDLY',
    averageRating: 4.5,
    totalReviewCount: 10,
    lastReviewsSyncAt: date,
    lastMetricsSyncAt: date,
    lastSyncError: null,
    ...over,
  }) as never

describe('toCrmGoogleConnectionDTO', () => {
  it('returns the disconnected shape without a connection', () => {
    expect(toCrmGoogleConnectionDTO(null, true)).toEqual({
      configured: true,
      connected: false,
      status: null,
      googleEmail: null,
      location: null,
      replyTone: null,
      averageRating: null,
      totalReviewCount: null,
      lastReviewsSyncAt: null,
      lastMetricsSyncAt: null,
      lastSyncError: null,
    })
  })

  it('maps a connected connection with its location', () => {
    const dto = toCrmGoogleConnectionDTO(connection(), true)
    expect(dto.connected).toBe(true)
    expect(dto.location).toEqual({
      accountName: 'accounts/1',
      locationName: 'locations/2',
      title: 'Loja',
      placeId: 'pl',
      mapsUri: 'maps',
      newReviewUri: 'rev',
    })
    expect(dto.lastReviewsSyncAt).toBe(iso)
  })

  it('uses a default title, null location and null sync dates', () => {
    const withDefault = toCrmGoogleConnectionDTO(
      connection({ locationTitle: null }),
      false,
    )
    expect(withDefault.location?.title).toBe('Local do Google')
    expect(withDefault.configured).toBe(false)

    const dto = toCrmGoogleConnectionDTO(
      connection({
        status: 'ERROR',
        locationName: null,
        lastReviewsSyncAt: null,
        lastMetricsSyncAt: null,
        lastSyncError: 'boom',
      }),
      true,
    )
    expect(dto.connected).toBe(false)
    expect(dto.location).toBeNull()
    expect(dto.lastReviewsSyncAt).toBeNull()
    expect(dto.lastMetricsSyncAt).toBeNull()
    expect(dto.lastSyncError).toBe('boom')
  })

  it('has no location without an account name', () => {
    expect(
      toCrmGoogleConnectionDTO(connection({ accountName: null }), true)
        .location,
    ).toBeNull()
  })
})

describe('toGoogleReviewDTO', () => {
  const review = (over: Record<string, unknown> = {}) =>
    ({
      googleReviewId: 'g1',
      reviewerName: 'Ana',
      reviewerPhotoUrl: null,
      starRating: 5,
      comment: 'otimo',
      reviewedAt: date,
      replyComment: null,
      replyUpdatedAt: null,
      ...over,
    }) as never

  it('has no reply when none was posted', () => {
    const dto = toGoogleReviewDTO(review())
    expect(dto.id).toBe('g1')
    expect(dto.reply).toBeNull()
    expect(dto.reviewedAt).toBe(iso)
  })

  it('maps the reply with and without update date', () => {
    expect(
      toGoogleReviewDTO(
        review({ replyComment: 'obrigado', replyUpdatedAt: date }),
      ).reply,
    ).toEqual({ comment: 'obrigado', updatedAt: iso })
    expect(
      toGoogleReviewDTO(review({ replyComment: 'obrigado' })).reply,
    ).toEqual({ comment: 'obrigado', updatedAt: null })
  })
})
