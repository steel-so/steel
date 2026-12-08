import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-google-presence.repository')
vi.mock('@/src/repositories/integration-status.repository')
vi.mock('@/src/repositories/workspace.repository')
vi.mock('../authz', () => ({ assertMember: vi.fn() }))
vi.mock('../crm-google-sync.service', () => ({ syncReviews: vi.fn() }))
vi.mock('../sending-domain.service', () => ({
  SendingDomainService: { verify: vi.fn() },
}))
vi.mock('../whatsapp-connection.service', () => ({
  WhatsAppConnectionService: { refreshStatus: vi.fn() },
}))
vi.mock('../workspace-integration.service', () => ({
  WorkspaceIntegrationService: { test: vi.fn() },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/lib/integrations/status', () => ({
  recordIntegrationSync: vi.fn(),
}))
vi.mock('@/src/lib/integrations/registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/lib/integrations/registry')>()),
  deriveIntegrationView: vi.fn(),
}))

import { deriveIntegrationView } from '@/src/lib/integrations/registry'
import { recordIntegrationSync } from '@/src/lib/integrations/status'
import { CrmGoogleConnectionRepository } from '@/src/repositories/crm-google-presence.repository'
import { IntegrationStatusRepository as Repo } from '@/src/repositories/integration-status.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { assertMember } from '../authz'
import { syncReviews } from '../crm-google-sync.service'
import { IntegrationStatusService as Service } from '../integration-status.service'
import { SendingDomainService } from '../sending-domain.service'
import { WhatsAppConnectionService } from '../whatsapp-connection.service'
import { WorkspaceIntegrationService } from '../workspace-integration.service'

const derive = vi.mocked(deriveIntegrationView)

const snap = (over: Record<string, unknown> = {}) =>
  ({
    id: 'i1',
    workspaceId: 'w1',
    kind: 'WHATSAPP',
    provider: 'ZAPI',
    ownerId: 'owner',
    manageUrl: '/settings/whatsapp',
    ...over,
  }) as never

const found = (snapshot: unknown) => ok({ snapshot, state: null }) as never

const view = (over: Record<string, unknown> = {}) =>
  ({ reconnectStrategy: 'ZAPI_QR', canSync: true, ...over }) as never

describe('IntegrationStatusService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertMember).mockResolvedValue(
      ok({ isPrivileged: true }) as never,
    )
    vi.mocked(Repo.findOne).mockResolvedValue(found(snap()))
    vi.mocked(Repo.stateKey).mockImplementation((k, id) => `${k}:${id}`)
    derive.mockReturnValue(view())
    vi.mocked(WorkspaceRepository.findById).mockResolvedValue(
      ok({ slug: 'acme' }) as never,
    )
  })

  describe('list', () => {
    it('rejects non members', async () => {
      vi.mocked(assertMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.list('u', 'w'), 'FORBIDDEN')
    })

    it('propagates repository errors', async () => {
      vi.mocked(Repo.listByWorkspace).mockResolvedValue(err(databaseError('x')))
      expectErr(await Service.list('u', 'w'), 'DATABASE_ERROR')
    })

    it('derives a view per snapshot with its stored state', async () => {
      const state = { s: 1 }
      vi.mocked(Repo.listByWorkspace).mockResolvedValue(
        ok({
          snapshots: [snap(), snap({ id: 'i2' })],
          states: new Map([['WHATSAPP:i1', state]]),
        }) as never,
      )
      derive.mockReturnValue({ v: 1 } as never)
      const now = new Date()
      expect(expectOk(await Service.list('u', 'w', now))).toHaveLength(2)
      expect(derive).toHaveBeenNthCalledWith(1, expect.anything(), state, now)
      expect(derive).toHaveBeenNthCalledWith(2, expect.anything(), null, now)
    })

    it('defaults now to the current date', async () => {
      vi.mocked(Repo.listByWorkspace).mockResolvedValue(
        ok({ snapshots: [snap()], states: new Map() }) as never,
      )
      expectOk(await Service.list('u', 'w'))
      expect(derive.mock.calls[0][2]).toBeInstanceOf(Date)
    })
  })

  describe.each(['reconnect', 'sync'] as const)('%s guards', (method) => {
    const call = () => Service[method]('u', 'w', 'WHATSAPP', 'i1')

    it('rejects non members', async () => {
      vi.mocked(assertMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await call(), 'FORBIDDEN')
    })

    it('propagates a missing integration', async () => {
      vi.mocked(Repo.findOne).mockResolvedValue(err(databaseError('x')))
      expectErr(await call(), 'DATABASE_ERROR')
    })

    it('forbids members who neither own nor are privileged', async () => {
      vi.mocked(assertMember).mockResolvedValue(
        ok({ isPrivileged: false }) as never,
      )
      expectErr(await call(), 'FORBIDDEN')
    })

    it('lets the connecting user manage it', async () => {
      vi.mocked(assertMember).mockResolvedValue(
        ok({ isPrivileged: false }) as never,
      )
      vi.mocked(Repo.findOne).mockResolvedValue(found(snap({ ownerId: 'u' })))
      derive.mockReturnValue(
        view({ reconnectStrategy: 'NONE', canSync: false }),
      )
      const result = await call()
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.code).toBe('BAD_REQUEST')
    })
  })

  describe('reconnect', () => {
    const reconnect = (kind: 'WHATSAPP' | 'SOCIAL' = 'WHATSAPP') =>
      Service.reconnect('u', 'w', kind, 'i1')

    it('refuses integrations without reconnection', async () => {
      derive.mockReturnValue(view({ reconnectStrategy: 'NONE' }))
      expectErr(await reconnect(), 'BAD_REQUEST')
    })

    it.each([
      ['SOCIAL', 'INSTAGRAM', '/crm/social/'],
      ['GOOGLE_BUSINESS', 'GBP', '/crm/google/connect?returnTo=integrations'],
      ['WORKSPACE_INTEGRATION', 'SLACK', '/integrations/slack/connect'],
    ])('redirects %s to the OAuth start', async (kind, provider, fragment) => {
      derive.mockReturnValue(view({ reconnectStrategy: 'OAUTH_REDIRECT' }))
      vi.mocked(Repo.findOne).mockResolvedValue(found(snap({ kind, provider })))
      const out = expectOk(await reconnect())
      expect(out.ok).toBe(false)
      expect(out.redirectUrl).toContain('/api/workspaces/w1')
      expect(out.redirectUrl).toContain(fragment)
    })

    it.each([
      ['WORKSPACE_INTEGRATION', 'GITHUB'],
      ['WEBHOOK', 'X'],
    ])('refuses OAuth redirect for %s/%s', async (kind, provider) => {
      derive.mockReturnValue(view({ reconnectStrategy: 'OAUTH_REDIRECT' }))
      vi.mocked(Repo.findOne).mockResolvedValue(found(snap({ kind, provider })))
      expectErr(await reconnect(), 'BAD_REQUEST')
    })

    it('revalidates WhatsApp and reports success without redirect', async () => {
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        ok({ status: 'CONNECTED', statusError: null }) as never,
      )
      const out = expectOk(await reconnect())
      expect(out).toEqual({
        strategy: 'ZAPI_QR',
        ok: true,
        redirectUrl: null,
        message: 'Conexão verificada: o número está conectado.',
      })
      expect(recordIntegrationSync).toHaveBeenCalledWith('WHATSAPP', 'i1', {
        ok: true,
        error: null,
      })
    })

    it('asks for the QR code when the number is not paired', async () => {
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        ok({ status: 'DISCONNECTED', statusError: 'x' }) as never,
      )
      const out = expectOk(await reconnect())
      expect(out.ok).toBe(false)
      expect(out.redirectUrl).toBe('/acme/settings/whatsapp')
      expect(out.message).toContain('QR Code')
    })

    it('sends Meta refresh failures to the manage page and tolerates a missing workspace', async () => {
      derive.mockReturnValue(view({ reconnectStrategy: 'META_REFRESH' }))
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        ok({ status: 'DISCONNECTED', statusError: null }) as never,
      )
      vi.mocked(WorkspaceRepository.findById).mockResolvedValue(
        err(databaseError('x')),
      )
      const out = expectOk(await reconnect())
      expect(out.redirectUrl).toBe('//settings/whatsapp')
      expect(out.message).toContain('Meta')
    })

    it('keeps the provider message for other strategies', async () => {
      derive.mockReturnValue(view({ reconnectStrategy: 'REVALIDATE' }))
      vi.mocked(Repo.findOne).mockResolvedValue(
        found(snap({ kind: 'WORKSPACE_INTEGRATION', provider: 'GITHUB' })),
      )
      vi.mocked(WorkspaceIntegrationService.test).mockResolvedValue(
        ok({ ok: false, message: 'token inválido' }) as never,
      )
      const out = expectOk(await reconnect())
      expect(out).toMatchObject({
        ok: false,
        redirectUrl: null,
        message: 'token inválido',
      })
    })

    it('propagates a revalidation error', async () => {
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        err(databaseError('down')),
      )
      expectErr(await reconnect(), 'DATABASE_ERROR')
      expect(recordIntegrationSync).toHaveBeenCalledWith('WHATSAPP', 'i1', {
        ok: false,
        error: 'down',
      })
    })
  })

  describe('sync', () => {
    const sync = (kind: 'WHATSAPP' | 'GOOGLE_BUSINESS' = 'WHATSAPP') =>
      Service.sync('u', 'w', kind, 'i1')

    it('refuses integrations without manual sync', async () => {
      derive.mockReturnValue(view({ canSync: false }))
      expectErr(await sync(), 'BAD_REQUEST')
    })

    it('reports WhatsApp as not connected with the stored error', async () => {
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        ok({ status: 'DISCONNECTED', statusError: 'sem sinal' }) as never,
      )
      expect(expectOk(await sync())).toEqual({
        ok: false,
        message: 'sem sinal',
      })
    })

    it('falls back to a default not-connected message', async () => {
      vi.mocked(WhatsAppConnectionService.refreshStatus).mockResolvedValue(
        ok({ status: 'DISCONNECTED', statusError: null }) as never,
      )
      expect(expectOk(await sync()).message).toBe(
        'O número não está conectado.',
      )
    })

    it('tests workspace integrations', async () => {
      vi.mocked(Repo.findOne).mockResolvedValue(
        found(snap({ kind: 'WORKSPACE_INTEGRATION', provider: 'GITHUB' })),
      )
      vi.mocked(WorkspaceIntegrationService.test).mockResolvedValueOnce(
        ok({ ok: true, message: 'ok' }) as never,
      )
      expect(expectOk(await sync())).toEqual({ ok: true, message: 'ok' })
      expect(recordIntegrationSync).toHaveBeenCalledWith(
        'WORKSPACE_INTEGRATION',
        'i1',
        { ok: true, error: null },
      )
      vi.mocked(WorkspaceIntegrationService.test).mockResolvedValueOnce(
        ok({ ok: false, message: 'falhou' }) as never,
      )
      await sync()
      expect(recordIntegrationSync).toHaveBeenLastCalledWith(
        'WORKSPACE_INTEGRATION',
        'i1',
        { ok: false, error: 'falhou' },
      )
      vi.mocked(WorkspaceIntegrationService.test).mockResolvedValueOnce(
        err(databaseError('x')),
      )
      expectErr(await sync(), 'DATABASE_ERROR')
    })

    it('verifies sending domains', async () => {
      vi.mocked(Repo.findOne).mockResolvedValue(
        found(snap({ kind: 'SENDING_DOMAIN' })),
      )
      vi.mocked(SendingDomainService.verify).mockResolvedValueOnce(
        ok({ status: 'VERIFIED' }) as never,
      )
      expect(expectOk(await sync()).message).toBe('Domínio verificado.')
      vi.mocked(SendingDomainService.verify).mockResolvedValueOnce(
        ok({ status: 'PENDING' }) as never,
      )
      expect(expectOk(await sync())).toMatchObject({ ok: false })
      expect(recordIntegrationSync).toHaveBeenLastCalledWith(
        'SENDING_DOMAIN',
        'i1',
        { ok: false, error: 'O DNS ainda não está correto.' },
      )
      vi.mocked(SendingDomainService.verify).mockResolvedValueOnce(
        err(databaseError('dns')),
      )
      expectErr(await sync(), 'DATABASE_ERROR')
    })

    it('refuses kinds with no revalidation', async () => {
      vi.mocked(Repo.findOne).mockResolvedValue(
        found(snap({ kind: 'WEBHOOK' })),
      )
      expectErr(await sync(), 'BAD_REQUEST')
    })

    describe('google business', () => {
      const connection = { id: 'gc' } as never

      beforeEach(() => {
        vi.mocked(Repo.findOne).mockResolvedValue(
          found(snap({ kind: 'GOOGLE_BUSINESS' })),
        )
        vi.mocked(
          CrmGoogleConnectionRepository.findByWorkspace,
        ).mockResolvedValue(ok(connection))
      })

      it('propagates a connection lookup error', async () => {
        vi.mocked(
          CrmGoogleConnectionRepository.findByWorkspace,
        ).mockResolvedValue(err(databaseError('x')))
        expectErr(await sync('GOOGLE_BUSINESS'), 'DATABASE_ERROR')
      })

      it('refuses when there is no connection', async () => {
        vi.mocked(
          CrmGoogleConnectionRepository.findByWorkspace,
        ).mockResolvedValue(ok(null))
        expectErr(await sync('GOOGLE_BUSINESS'), 'BAD_REQUEST')
      })

      it('syncs reviews', async () => {
        vi.mocked(syncReviews).mockResolvedValue(ok({ synced: 4 }) as never)
        expect(expectOk(await sync('GOOGLE_BUSINESS'))).toEqual({
          ok: true,
          message: '4 avaliações sincronizadas.',
        })
        expect(recordIntegrationSync).toHaveBeenCalledWith(
          'GOOGLE_BUSINESS',
          'i1',
          { ok: true, error: null },
        )
      })

      it('records and returns a sync failure', async () => {
        vi.mocked(syncReviews).mockResolvedValue(err(databaseError('quota')))
        expectErr(await sync('GOOGLE_BUSINESS'), 'DATABASE_ERROR')
        expect(recordIntegrationSync).toHaveBeenCalledWith(
          'GOOGLE_BUSINESS',
          'i1',
          { ok: false, error: 'quota' },
        )
      })

      it('turns a thrown error into a failed outcome', async () => {
        vi.mocked(syncReviews).mockRejectedValueOnce(new Error('rede'))
        expect(expectOk(await sync('GOOGLE_BUSINESS'))).toEqual({
          ok: false,
          message: 'rede',
        })
        vi.mocked(syncReviews).mockRejectedValueOnce('str')
        expect(expectOk(await sync('GOOGLE_BUSINESS')).message).toBe(
          'Falha ao falar com o provedor.',
        )
      })
    })
  })
})
