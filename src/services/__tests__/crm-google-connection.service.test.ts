import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-google-presence.repository')
vi.mock('@/src/repositories/workspace.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-google-sync.service', () => ({ syncReviews: vi.fn() }))
vi.mock('../crm-google-token', () => ({ googleAccessFor: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/google-business/client', () => ({
  listAccounts: vi.fn(),
  listLocations: vi.fn(),
}))
vi.mock('@/src/lib/google-business/oauth', () => ({
  buildGoogleBusinessAuthorizeUrl: vi.fn(
    (state: string) => `https://g/auth?s=${state}`,
  ),
  exchangeGoogleBusinessCode: vi.fn(),
  fetchGoogleEmail: vi.fn(),
  hasBusinessScope: vi.fn(),
  isGoogleBusinessConfigured: vi.fn(),
  revokeGoogleToken: vi.fn(),
}))
vi.mock('@/src/lib/google-business/profile', () => ({
  formatAddress: vi.fn(() => 'Rua A'),
}))
vi.mock('@/src/lib/google-business/state', () => ({
  createGoogleBusinessState: vi.fn(() => 'STATE'),
  verifyGoogleBusinessState: vi.fn(),
}))
vi.mock('@/src/lib/social/crypto', () => ({
  decryptToken: vi.fn((v: string) => `dec:${v}`),
  encryptToken: vi.fn((v: string) => `enc:${v}`),
}))
vi.mock('@/src/mappers/crm-google-presence.mapper', () => ({
  toCrmGoogleConnectionDTO: vi.fn((conn: unknown, configured: boolean) => ({
    conn,
    configured,
  })),
}))

import { listAccounts, listLocations } from '@/src/lib/google-business/client'
import {
  exchangeGoogleBusinessCode,
  fetchGoogleEmail,
  hasBusinessScope,
  isGoogleBusinessConfigured,
  revokeGoogleToken,
} from '@/src/lib/google-business/oauth'
import { verifyGoogleBusinessState } from '@/src/lib/google-business/state'
import { CrmGoogleConnectionRepository as Repo } from '@/src/repositories/crm-google-presence.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { assertModuleMember } from '../authz'
import { CrmGoogleConnectionService as Service } from '../crm-google-connection.service'
import { syncReviews } from '../crm-google-sync.service'
import { googleAccessFor } from '../crm-google-token'

const dbErr = () => err(databaseError('x'))
const connection = { id: 'gc1', refreshToken: 'rt', accessToken: 'at' } as never

describe('CrmGoogleConnectionService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(isGoogleBusinessConfigured).mockReturnValue(true)
  })

  describe.each([
    ['get', () => Service.get('u', 'w')],
    ['beginConnect', () => Service.beginConnect('u', 'w')],
    ['listLocations', () => Service.listLocations('u', 'w')],
    [
      'selectLocation',
      () =>
        Service.selectLocation('u', 'w', {
          accountName: 'a',
          locationName: 'l',
        } as never),
    ],
    [
      'updateSettings',
      () => Service.updateSettings('u', 'w', { replyTone: 'X' } as never),
    ],
    ['disconnect', () => Service.disconnect('u', 'w')],
  ])('%s', (_name, call) => {
    it('requires CRM social access', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await call(), 'FORBIDDEN')
    })
  })

  describe('get', () => {
    it('maps the stored connection with the configured flag', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(connection))
      expect(expectOk(await Service.get('u', 'w'))).toEqual({
        conn: connection,
        configured: true,
      })
    })

    it('propagates repository errors', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(dbErr())
      expectErr(await Service.get('u', 'w'), 'DATABASE_ERROR')
    })
  })

  describe('beginConnect', () => {
    it('fails when Google is not configured', async () => {
      vi.mocked(isGoogleBusinessConfigured).mockReturnValue(false)
      expectErr(
        await Service.beginConnect('u', 'w'),
        'CRM_SOCIAL_NOT_CONFIGURED',
      )
    })

    it('propagates a missing workspace', async () => {
      vi.mocked(WorkspaceRepository.findById).mockResolvedValue(dbErr())
      expectErr(await Service.beginConnect('u', 'w'), 'DATABASE_ERROR')
    })

    it('returns the authorization url', async () => {
      vi.mocked(WorkspaceRepository.findById).mockResolvedValue(
        ok({ slug: 'acme' }) as never,
      )
      expect(expectOk(await Service.beginConnect('u', 'w'))).toEqual({
        authorizeUrl: 'https://g/auth?s=STATE',
      })
    })
  })

  describe('completeConnect', () => {
    const tokens = {
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: new Date(),
      scope: 'business',
    }

    beforeEach(() => {
      vi.mocked(verifyGoogleBusinessState).mockReturnValue(
        ok({ workspaceId: 'w', slug: 'acme', userId: 'u' }) as never,
      )
      vi.mocked(exchangeGoogleBusinessCode).mockResolvedValue(
        ok(tokens) as never,
      )
      vi.mocked(hasBusinessScope).mockReturnValue(true)
      vi.mocked(fetchGoogleEmail).mockResolvedValue('a@b.c' as never)
      vi.mocked(Repo.upsertOAuth).mockResolvedValue(ok({ id: 'gc1' }) as never)
    })

    it('rejects an invalid state', async () => {
      vi.mocked(verifyGoogleBusinessState).mockReturnValue(
        err(forbidden('x')) as never,
      )
      expectErr(
        await Service.completeConnect('u', 's', 'c'),
        'CRM_SOCIAL_STATE_INVALID',
      )
    })

    it('rejects a state started by another user', async () => {
      expectErr(await Service.completeConnect('other', 's', 'c'), 'FORBIDDEN')
    })

    it('requires access and configuration', async () => {
      vi.mocked(assertModuleMember).mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.completeConnect('u', 's', 'c'), 'FORBIDDEN')
      vi.mocked(isGoogleBusinessConfigured).mockReturnValue(false)
      expectErr(
        await Service.completeConnect('u', 's', 'c'),
        'CRM_SOCIAL_NOT_CONFIGURED',
      )
    })

    it('propagates code exchange errors and a missing scope', async () => {
      vi.mocked(exchangeGoogleBusinessCode).mockResolvedValueOnce(
        dbErr() as never,
      )
      expectErr(await Service.completeConnect('u', 's', 'c'), 'DATABASE_ERROR')
      vi.mocked(hasBusinessScope).mockReturnValue(false)
      expectErr(
        await Service.completeConnect('u', 's', 'c'),
        'CRM_SOCIAL_SCOPE_MISSING',
      )
    })

    it('stores encrypted tokens and returns the workspace slug', async () => {
      expect(expectOk(await Service.completeConnect('u', 's', 'c'))).toEqual({
        workspaceSlug: 'acme',
      })
      expect(Repo.upsertOAuth).toHaveBeenCalledWith({
        workspaceId: 'w',
        connectedById: 'u',
        googleEmail: 'a@b.c',
        accessToken: 'enc:a',
        refreshToken: 'enc:r',
        tokenExpiresAt: tokens.expiresAt,
        scope: 'business',
      })
    })

    it('stores a null refresh token when Google sends none', async () => {
      vi.mocked(exchangeGoogleBusinessCode).mockResolvedValue(
        ok({ ...tokens, refreshToken: undefined }) as never,
      )
      await Service.completeConnect('u', 's', 'c')
      expect(Repo.upsertOAuth).toHaveBeenCalledWith(
        expect.objectContaining({ refreshToken: null }),
      )
    })

    it('propagates a storage failure', async () => {
      vi.mocked(Repo.upsertOAuth).mockResolvedValue(dbErr())
      expectErr(await Service.completeConnect('u', 's', 'c'), 'DATABASE_ERROR')
    })
  })

  describe('listLocations', () => {
    beforeEach(() => {
      vi.mocked(googleAccessFor).mockResolvedValue(
        ok({ accessToken: 'tok' }) as never,
      )
    })

    it('propagates access and account errors', async () => {
      vi.mocked(googleAccessFor).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.listLocations('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(listAccounts).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.listLocations('u', 'w'), 'DATABASE_ERROR')
    })

    it('flattens the locations of every account', async () => {
      vi.mocked(listAccounts).mockResolvedValue(
        ok([
          { name: 'accounts/1', accountName: 'Conta 1' },
          { name: 'accounts/2' },
          { accountName: 'sem nome' },
        ]) as never,
      )
      vi.mocked(listLocations)
        .mockResolvedValueOnce(
          ok([
            {
              name: 'locations/1',
              title: 'Loja',
              metadata: { placeId: 'pl' },
              storefrontAddress: {},
            },
            { title: 'sem name' },
          ]) as never,
        )
        .mockResolvedValueOnce(ok([{ name: 'locations/2' }]) as never)
      expect(expectOk(await Service.listLocations('u', 'w'))).toEqual([
        {
          accountName: 'accounts/1',
          accountLabel: 'Conta 1',
          locationName: 'locations/1',
          title: 'Loja',
          address: 'Rua A',
          placeId: 'pl',
        },
        {
          accountName: 'accounts/2',
          accountLabel: 'accounts/2',
          locationName: 'locations/2',
          title: 'Local sem nome',
          address: 'Rua A',
          placeId: null,
        },
      ])
    })

    it('surfaces the last error when every account failed', async () => {
      vi.mocked(listAccounts).mockResolvedValue(
        ok([{ name: 'accounts/1' }]) as never,
      )
      vi.mocked(listLocations).mockResolvedValue(dbErr() as never)
      expectErr(await Service.listLocations('u', 'w'), 'DATABASE_ERROR')
    })

    it('returns an empty list when there are no accounts', async () => {
      vi.mocked(listAccounts).mockResolvedValue(ok([]) as never)
      expect(expectOk(await Service.listLocations('u', 'w'))).toEqual([])
    })
  })

  describe('selectLocation', () => {
    const dto = {
      accountName: 'accounts/1',
      locationName: 'locations/1',
    } as never

    beforeEach(() => {
      vi.mocked(googleAccessFor).mockResolvedValue(
        ok({ accessToken: 'tok', connection }) as never,
      )
      vi.mocked(listLocations).mockResolvedValue(
        ok([
          {
            name: 'locations/1',
            title: 'Loja',
            metadata: { placeId: 'p', mapsUri: 'm', newReviewUri: 'n' },
          },
        ]) as never,
      )
      vi.mocked(Repo.setLocation).mockResolvedValue(ok({ id: 'gc1' }) as never)
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(connection))
    })

    it('propagates access and listing errors', async () => {
      vi.mocked(googleAccessFor).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.selectLocation('u', 'w', dto), 'DATABASE_ERROR')
      vi.mocked(listLocations).mockResolvedValueOnce(dbErr() as never)
      expectErr(await Service.selectLocation('u', 'w', dto), 'DATABASE_ERROR')
    })

    it('rejects a location outside the account', async () => {
      vi.mocked(listLocations).mockResolvedValue(
        ok([{ name: 'other' }]) as never,
      )
      expectErr(
        await Service.selectLocation('u', 'w', dto),
        'CRM_GOOGLE_API_FAILED',
      )
    })

    it('stores the location, primes the cache and returns the refreshed state', async () => {
      expect(expectOk(await Service.selectLocation('u', 'w', dto))).toEqual({
        conn: connection,
        configured: true,
      })
      expect(Repo.setLocation).toHaveBeenCalledWith('gc1', {
        accountName: 'accounts/1',
        locationName: 'locations/1',
        locationTitle: 'Loja',
        placeId: 'p',
        mapsUri: 'm',
        newReviewUri: 'n',
      })
      expect(syncReviews).toHaveBeenCalledWith({ id: 'gc1' }, { maxPages: 2 })
    })

    it('uses defaults when the location has no title or metadata', async () => {
      vi.mocked(listLocations).mockResolvedValue(
        ok([{ name: 'locations/1' }]) as never,
      )
      await Service.selectLocation('u', 'w', dto)
      expect(Repo.setLocation).toHaveBeenCalledWith(
        'gc1',
        expect.objectContaining({
          locationTitle: 'Local do Google',
          placeId: null,
          mapsUri: null,
          newReviewUri: null,
        }),
      )
    })

    it('propagates setLocation and reload errors', async () => {
      vi.mocked(Repo.setLocation).mockResolvedValueOnce(dbErr())
      expectErr(await Service.selectLocation('u', 'w', dto), 'DATABASE_ERROR')
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(dbErr())
      expectErr(await Service.selectLocation('u', 'w', dto), 'DATABASE_ERROR')
    })
  })

  describe('updateSettings', () => {
    const dto = { replyTone: 'FRIENDLY' } as never

    it('requires an existing connection', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(dbErr())
      expectErr(await Service.updateSettings('u', 'w', dto), 'DATABASE_ERROR')
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(ok(null))
      expectErr(
        await Service.updateSettings('u', 'w', dto),
        'CRM_SOCIAL_OAUTH_FAILED',
      )
    })

    it('updates the reply tone', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(connection))
      vi.mocked(Repo.updateReplyTone).mockResolvedValueOnce(dbErr())
      expectErr(await Service.updateSettings('u', 'w', dto), 'DATABASE_ERROR')
      vi.mocked(Repo.updateReplyTone).mockResolvedValueOnce(
        ok({ id: 'gc1' }) as never,
      )
      expect(expectOk(await Service.updateSettings('u', 'w', dto))).toEqual({
        conn: { id: 'gc1' },
        configured: true,
      })
      expect(Repo.updateReplyTone).toHaveBeenLastCalledWith('gc1', 'FRIENDLY')
    })
  })

  describe('disconnect', () => {
    it('propagates lookup errors and is a no-op without a connection', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(dbErr())
      expectErr(await Service.disconnect('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(Repo.findByWorkspace).mockResolvedValueOnce(ok(null))
      expectOk(await Service.disconnect('u', 'w'))
      expect(Repo.removeByWorkspace).not.toHaveBeenCalled()
    })

    it('propagates removal errors', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(connection))
      vi.mocked(Repo.removeByWorkspace).mockResolvedValue(dbErr())
      expectErr(await Service.disconnect('u', 'w'), 'DATABASE_ERROR')
      expect(revokeGoogleToken).not.toHaveBeenCalled()
    })

    it('removes the connection and revokes the refresh token', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(ok(connection))
      vi.mocked(Repo.removeByWorkspace).mockResolvedValue(
        ok(undefined) as never,
      )
      expectOk(await Service.disconnect('u', 'w'))
      expect(revokeGoogleToken).toHaveBeenCalledWith('dec:rt')
    })

    it('revokes the access token when there is no refresh token and survives revoke failures', async () => {
      vi.mocked(Repo.findByWorkspace).mockResolvedValue(
        ok({ id: 'gc1', refreshToken: null, accessToken: 'at' }) as never,
      )
      vi.mocked(Repo.removeByWorkspace).mockResolvedValue(
        ok(undefined) as never,
      )
      vi.mocked(revokeGoogleToken).mockRejectedValueOnce(new Error('x'))
      expectOk(await Service.disconnect('u', 'w'))
      expect(revokeGoogleToken).toHaveBeenCalledWith('dec:at')
    })
  })
})
