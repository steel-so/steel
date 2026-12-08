import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-google-presence.repository')
vi.mock('@/src/lib/google-business/oauth', () => ({
  hasBusinessScope: vi.fn(),
  refreshGoogleBusinessToken: vi.fn(),
}))
vi.mock('@/src/lib/social/crypto', () => ({
  decryptToken: vi.fn((value: string) => `dec:${value}`),
  encryptToken: vi.fn((value: string) => `enc:${value}`),
  isTokenCryptoConfigured: vi.fn(),
}))

import {
  hasBusinessScope,
  refreshGoogleBusinessToken,
} from '@/src/lib/google-business/oauth'
import { decryptToken, isTokenCryptoConfigured } from '@/src/lib/social/crypto'
import { CrmGoogleConnectionRepository as Repo } from '@/src/repositories/crm-google-presence.repository'
import {
  freshAccessToken,
  googleAccessFor,
  googleLocationAccessFor,
} from '../crm-google-token'

const NOW = new Date('2026-06-01T12:00:00Z')
const conn = (over: Record<string, unknown> = {}) =>
  ({
    id: 'gc1',
    status: 'CONNECTED',
    scope: 'business',
    accessToken: 'a',
    refreshToken: 'r',
    tokenExpiresAt: new Date('2026-06-02T12:00:00Z'),
    accountName: 'accounts/1',
    locationName: 'locations/2',
    ...over,
  }) as never

describe('crm-google-token', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    vi.mocked(isTokenCryptoConfigured).mockReturnValue(true)
    vi.mocked(hasBusinessScope).mockReturnValue(true)
  })
  afterEach(() => vi.useRealTimers())

  describe('freshAccessToken', () => {
    it('fails when token crypto is not configured', async () => {
      vi.mocked(isTokenCryptoConfigured).mockReturnValue(false)
      expectErr(
        await freshAccessToken(conn()),
        'CRM_SOCIAL_CONNECTION_NOT_FOUND',
      )
    })

    it('fails for a connection that is not CONNECTED', async () => {
      expectErr(
        await freshAccessToken(conn({ status: 'EXPIRED' })),
        'CRM_SOCIAL_TOKEN_EXPIRED',
      )
    })

    it('fails without the business scope', async () => {
      vi.mocked(hasBusinessScope).mockReturnValue(false)
      expectErr(await freshAccessToken(conn()), 'CRM_SOCIAL_SCOPE_MISSING')
    })

    it('decrypts the current token when it is not near expiry', async () => {
      const value = expectOk(await freshAccessToken(conn()))
      expect(value.accessToken).toBe('dec:a')
    })

    it('uses the current token when there is no expiry date', async () => {
      const value = expectOk(
        await freshAccessToken(conn({ tokenExpiresAt: null })),
      )
      expect(value.accessToken).toBe('dec:a')
    })

    it('marks the connection expired when the current token cannot be decrypted', async () => {
      vi.mocked(decryptToken).mockImplementationOnce(() => {
        throw new Error('bad')
      })
      expectErr(await freshAccessToken(conn()), 'CRM_SOCIAL_TOKEN_EXPIRED')
      expect(Repo.setStatus).toHaveBeenCalledWith('gc1', 'EXPIRED')
    })

    const nearExpiry = new Date('2026-06-01T12:03:00Z')

    it('expires a near-expiry connection without a refresh token', async () => {
      expectErr(
        await freshAccessToken(
          conn({ tokenExpiresAt: nearExpiry, refreshToken: null }),
        ),
        'CRM_SOCIAL_TOKEN_EXPIRED',
      )
      expect(Repo.setStatus).toHaveBeenCalledWith('gc1', 'EXPIRED')
    })

    it('expires the connection when the refresh token cannot be decrypted', async () => {
      vi.mocked(decryptToken).mockImplementationOnce(() => {
        throw new Error('bad')
      })
      expectErr(
        await freshAccessToken(conn({ tokenExpiresAt: nearExpiry })),
        'CRM_SOCIAL_TOKEN_EXPIRED',
      )
      expect(Repo.setStatus).toHaveBeenCalledWith('gc1', 'EXPIRED')
    })

    it('expires the connection when Google refuses the refresh', async () => {
      vi.mocked(refreshGoogleBusinessToken).mockResolvedValue(
        err(databaseError('invalid_grant')) as never,
      )
      expectErr(
        await freshAccessToken(conn({ tokenExpiresAt: nearExpiry })),
        'CRM_SOCIAL_TOKEN_EXPIRED',
      )
      expect(Repo.setStatus).toHaveBeenCalledWith('gc1', 'EXPIRED')
    })

    it('stores the renewed tokens', async () => {
      const expiresAt = new Date('2026-06-01T13:00:00Z')
      vi.mocked(refreshGoogleBusinessToken).mockResolvedValue(
        ok({
          accessToken: 'new',
          refreshToken: 'newr',
          expiresAt,
          scope: 'business',
        }) as never,
      )
      const updated = conn({ id: 'updated' })
      vi.mocked(Repo.updateTokens).mockResolvedValue(ok(updated))
      const value = expectOk(
        await freshAccessToken(conn({ tokenExpiresAt: nearExpiry })),
      )
      expect(value).toEqual({ accessToken: 'new', connection: updated })
      expect(decryptToken).toHaveBeenCalledWith('r')
      expect(Repo.updateTokens).toHaveBeenCalledWith('gc1', {
        accessToken: 'enc:new',
        refreshToken: 'enc:newr',
        tokenExpiresAt: expiresAt,
        scope: 'business',
      })
    })

    it('keeps the stored refresh token when Google sends none', async () => {
      vi.mocked(refreshGoogleBusinessToken).mockResolvedValue(
        ok({
          accessToken: 'new',
          refreshToken: undefined,
          expiresAt: NOW,
          scope: 's',
        }) as never,
      )
      vi.mocked(Repo.updateTokens).mockResolvedValue(ok(conn()))
      await freshAccessToken(conn({ tokenExpiresAt: nearExpiry }))
      expect(Repo.updateTokens).toHaveBeenCalledWith(
        'gc1',
        expect.objectContaining({ refreshToken: undefined }),
      )
    })

    it('propagates a token update failure', async () => {
      vi.mocked(refreshGoogleBusinessToken).mockResolvedValue(
        ok({ accessToken: 'n', expiresAt: NOW, scope: 's' }) as never,
      )
      vi.mocked(Repo.updateTokens).mockResolvedValue(err(databaseError('x')))
      expectErr(
        await freshAccessToken(conn({ tokenExpiresAt: nearExpiry })),
        'DATABASE_ERROR',
      )
    })
  })

  describe('googleAccessFor', () => {
    it('propagates lookup errors and a missing connection', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(
        err(databaseError('x')),
      )
      expectErr(await googleAccessFor('w'), 'DATABASE_ERROR')
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(ok(null))
      expectErr(await googleAccessFor('w'), 'CRM_SOCIAL_CONNECTION_NOT_FOUND')
    })

    it('returns a fresh token for the stored connection', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(conn()))
      expect(expectOk(await googleAccessFor('w')).accessToken).toBe('dec:a')
    })
  })

  describe('googleLocationAccessFor', () => {
    it('propagates access errors', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(null))
      expectErr(
        await googleLocationAccessFor('w'),
        'CRM_SOCIAL_CONNECTION_NOT_FOUND',
      )
    })

    it('requires a chosen location', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(
        ok(conn({ locationName: null })),
      )
      expectErr(
        await googleLocationAccessFor('w'),
        'CRM_GOOGLE_LOCATION_NOT_SELECTED',
      )
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(
        ok(conn({ accountName: null })),
      )
      expectErr(
        await googleLocationAccessFor('w'),
        'CRM_GOOGLE_LOCATION_NOT_SELECTED',
      )
    })

    it('adds the full location name', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(conn()))
      expect(expectOk(await googleLocationAccessFor('w'))).toMatchObject({
        accountName: 'accounts/1',
        locationName: 'locations/2',
        fullLocationName: 'accounts/1/locations/2',
      })
    })
  })
})
