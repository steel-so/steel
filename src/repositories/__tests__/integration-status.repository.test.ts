import { describe, expect, it, vi } from 'vitest'
import { seedCrmCompetitor } from '@/src/__tests__/factories/crm-competitor.factory'
import { seedCrmEmailAccount } from '@/src/__tests__/factories/crm-email-sync.factory'
import { seedCrmIntegrationKey } from '@/src/__tests__/factories/crm-integration-key.factory'
import { seedCrmSocialConnection } from '@/src/__tests__/factories/crm-social.factory'
import { seedSendingDomain } from '@/src/__tests__/factories/newsletter-nl-domains.factory'
import { seedWorkspaceIntegration } from '@/src/__tests__/factories/sd-integration.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWebhookEndpoint } from '@/src/__tests__/factories/webhook.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import type { IntegrationKind } from '@/src/lib/integrations/registry'
import { prisma } from '@/src/lib/prisma'
import { IntegrationStatusRepository } from '../integration-status.repository'

let counter = 0

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

async function snapshotsOf(workspaceId: string, kind: IntegrationKind) {
  const { snapshots } = expectOk(
    await IntegrationStatusRepository.listByWorkspace(workspaceId),
  )
  return snapshots.filter((s) => s.kind === kind)
}

async function seedWhatsApp(
  workspaceId: string,
  createdById: string,
  data: Partial<{
    module: 'COMMUNICATION' | 'SERVICE_DESK'
    status: 'CONNECTED' | 'ERROR'
    statusError: string
  }> = {},
) {
  counter += 1
  return prisma.whatsAppConnection.create({
    data: {
      workspaceId,
      provider: 'ZAPI',
      label: 'Suporte',
      phoneNumber: `55119999${String(counter).padStart(5, '0')}`,
      zapiInstanceId: `integration-status-instance-${counter}`,
      encryptedZapiToken: 'enc:token',
      createdById,
      ...data,
    },
  })
}

describe('IntegrationStatusRepository', () => {
  describe('stateKey()', () => {
    it('should join kind and target id', () => {
      expect(IntegrationStatusRepository.stateKey('SOCIAL', 'abc')).toBe(
        'SOCIAL:abc',
      )
    })
  })

  describe('listByWorkspace()', () => {
    it('should return empty snapshots and states for a workspace without integrations', async () => {
      const workspace = await seedWorkspace()

      const result = expectOk(
        await IntegrationStatusRepository.listByWorkspace(workspace.id),
      )

      expect(result.snapshots).toEqual([])
      expect(result.states.size).toBe(0)
    })

    it('should map a social connection', async () => {
      const { workspace, user } = await seedBase()
      const social = await seedCrmSocialConnection(workspace.id, user.id)
      await prisma.crmSocialConnection.update({
        where: { id: social.id },
        data: { refreshToken: 'enc:refresh', accountName: 'Minha conta' },
      })

      const [snap] = await snapshotsOf(workspace.id, 'SOCIAL')

      expect(snap).toMatchObject({
        id: social.id,
        provider: 'INSTAGRAM',
        name: 'Minha conta',
        rawStatus: 'CONNECTED',
        canRefreshToken: true,
        ownerId: user.id,
        manageUrl: '/settings/social',
      })
    })

    it('should name a social connection by its external id and flag a missing refresh token', async () => {
      const { workspace, user } = await seedBase()
      await seedCrmSocialConnection(workspace.id, user.id, {
        externalAccountId: 'ext-9',
      })

      const [snap] = await snapshotsOf(workspace.id, 'SOCIAL')

      expect(snap.name).toBe('ext-9')
      expect(snap.canRefreshToken).toBe(false)
    })

    it('should map a Google Business connection using the latest sync date', async () => {
      const { workspace, user } = await seedBase()
      const older = new Date('2026-10-01T10:00:00.000Z')
      const newer = new Date('2026-10-05T10:00:00.000Z')
      const row = await prisma.crmGoogleBusinessConnection.create({
        data: {
          workspaceId: workspace.id,
          accessToken: 'enc:access',
          refreshToken: 'enc:refresh',
          locationTitle: 'Loja Centro',
          lastReviewsSyncAt: older,
          lastMetricsSyncAt: newer,
          lastSyncError: 'boom',
          connectedById: user.id,
        },
      })

      const [snap] = await snapshotsOf(workspace.id, 'GOOGLE_BUSINESS')

      expect(snap).toMatchObject({
        id: row.id,
        name: 'Loja Centro',
        nativeLastSyncAt: newer,
        nativeLastError: 'boom',
        canRefreshToken: true,
        ownerId: user.id,
      })
    })

    it('should fall back to the Google email, then to a default name, with no sync date', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      await prisma.crmGoogleBusinessConnection.create({
        data: {
          workspaceId: workspace.id,
          accessToken: 'enc:access',
          googleEmail: 'owner@example.com',
          connectedById: user.id,
        },
      })
      await prisma.crmGoogleBusinessConnection.create({
        data: {
          workspaceId: other.id,
          accessToken: 'enc:access',
          connectedById: user.id,
        },
      })

      const [withEmail] = await snapshotsOf(workspace.id, 'GOOGLE_BUSINESS')
      const [bare] = await snapshotsOf(other.id, 'GOOGLE_BUSINESS')

      expect(withEmail.name).toBe('owner@example.com')
      expect(withEmail.nativeLastSyncAt).toBeNull()
      expect(withEmail.canRefreshToken).toBe(false)
      expect(bare.name).toBe('Perfil da Empresa')
    })

    it('should map WhatsApp connections and point Service Desk lines to their own settings', async () => {
      const { workspace, user } = await seedBase()
      const comm = await seedWhatsApp(workspace.id, user.id, {
        status: 'ERROR',
        statusError: 'sem sinal',
      })
      const sd = await seedWhatsApp(workspace.id, user.id, {
        module: 'SERVICE_DESK',
      })

      const snaps = await snapshotsOf(workspace.id, 'WHATSAPP')

      const commSnap = snaps.find((s) => s.id === comm.id)
      const sdSnap = snaps.find((s) => s.id === sd.id)
      expect(commSnap).toMatchObject({
        provider: 'ZAPI',
        name: `Suporte (${comm.phoneNumber})`,
        rawStatus: 'ERROR',
        statusError: 'sem sinal',
        manageUrl: '/settings/whatsapp',
      })
      expect(sdSnap?.manageUrl).toBe('/servicedesk/settings?tab=whatsapp')
    })

    it('should map workspace integrations, exposing the last sync only while ACTIVE', async () => {
      const { workspace, user } = await seedBase()
      const checked = new Date('2026-10-02T10:00:00.000Z')
      const event = new Date('2026-10-04T10:00:00.000Z')
      const active = await seedWorkspaceIntegration(workspace.id, user.id, {
        externalName: 'Stratus',
      })
      await prisma.workspaceIntegration.update({
        where: { id: active.id },
        data: { lastCheckedAt: checked, lastEventAt: event },
      })
      const noDates = await seedWorkspaceIntegration(workspace.id, user.id, {
        externalName: null,
        externalId: 'T-raw',
      })
      const errored = await seedWorkspaceIntegration(workspace.id, user.id)
      await prisma.workspaceIntegration.update({
        where: { id: errored.id },
        data: {
          status: 'ERROR',
          statusError: 'token inválido',
          lastCheckedAt: checked,
        },
      })
      const deleted = await seedWorkspaceIntegration(workspace.id, user.id)
      await prisma.workspaceIntegration.update({
        where: { id: deleted.id },
        data: { deletedAt: new Date() },
      })

      const snaps = await snapshotsOf(workspace.id, 'WORKSPACE_INTEGRATION')

      expect(snaps).toHaveLength(3)
      const activeSnap = snaps.find((s) => s.id === active.id)
      expect(activeSnap).toMatchObject({
        provider: 'SLACK',
        name: 'Stratus',
        nativeLastSyncAt: event,
        nativeLastAttemptAt: checked,
        manageUrl: '/settings/integrations',
      })
      expect(snaps.find((s) => s.id === noDates.id)).toMatchObject({
        name: 'T-raw',
        nativeLastSyncAt: null,
      })
      expect(snaps.find((s) => s.id === errored.id)).toMatchObject({
        rawStatus: 'ERROR',
        statusError: 'token inválido',
        nativeLastSyncAt: null,
        nativeLastAttemptAt: checked,
      })
    })

    it('should map sending domains', async () => {
      const { workspace, user } = await seedBase()
      const verifiedAt = new Date('2026-10-03T10:00:00.000Z')
      const domain = await seedSendingDomain({
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'news.acme.com.br',
        status: 'VERIFIED',
        verifiedAt,
      })

      const [snap] = await snapshotsOf(workspace.id, 'SENDING_DOMAIN')

      expect(snap).toMatchObject({
        id: domain.id,
        provider: 'RESEND',
        name: 'news.acme.com.br',
        rawStatus: 'VERIFIED',
        nativeLastSyncAt: verifiedAt,
        manageUrl: '/settings/email-domains',
      })
    })

    it('should derive the webhook status from active, disabled and failing flags', async () => {
      const { workspace, user } = await seedBase()
      const healthy = await seedWebhookEndpoint({
        workspaceId: workspace.id,
        createdById: user.id,
        url: 'https://a.example.com/hook',
      })
      const failing = await seedWebhookEndpoint({
        workspaceId: workspace.id,
        createdById: user.id,
        url: 'https://b.example.com/hook',
        failingSince: new Date(),
      })
      const inactive = await seedWebhookEndpoint({
        workspaceId: workspace.id,
        createdById: user.id,
        url: 'https://c.example.com/hook',
        active: false,
      })
      const disabled = await seedWebhookEndpoint({
        workspaceId: workspace.id,
        createdById: user.id,
        url: 'https://d.example.com/hook',
      })
      await prisma.webhookEndpoint.update({
        where: { id: disabled.id },
        data: { disabledAt: new Date(), disabledReason: 'muitas falhas' },
      })
      await seedWebhookEndpoint({
        workspaceId: workspace.id,
        createdById: user.id,
        url: 'https://e.example.com/hook',
        deletedAt: new Date(),
      })

      const snaps = await snapshotsOf(workspace.id, 'WEBHOOK')

      expect(snaps).toHaveLength(4)
      const byId = (id: string) => snaps.find((s) => s.id === id)
      expect(byId(healthy.id)).toMatchObject({
        rawStatus: 'ACTIVE',
        statusError: null,
        name: 'https://a.example.com/hook',
      })
      expect(byId(failing.id)?.rawStatus).toBe('FAILING')
      expect(byId(failing.id)?.statusError).toContain('falhando')
      expect(byId(inactive.id)?.rawStatus).toBe('DISABLED')
      expect(byId(disabled.id)).toMatchObject({
        rawStatus: 'DISABLED',
        statusError: 'muitas falhas',
      })
    })

    it('should mark revoked integration keys', async () => {
      const { workspace, user } = await seedBase()
      const live = await seedCrmIntegrationKey(workspace.id, user.id, {
        name: 'Zapier',
      })
      const revoked = await seedCrmIntegrationKey(workspace.id, user.id, {
        name: 'Antiga',
        revokedAt: new Date(),
      })

      const snaps = await snapshotsOf(workspace.id, 'INTEGRATION_KEY')

      expect(snaps.find((s) => s.id === live.id)).toMatchObject({
        rawStatus: 'ACTIVE',
        name: 'Zapier (crm_live_ab12…)',
        provider: 'API_KEY',
      })
      expect(snaps.find((s) => s.id === revoked.id)?.rawStatus).toBe('REVOKED')
    })

    it('should map email accounts owned by their user', async () => {
      const { workspace, user } = await seedBase()
      const syncedAt = new Date('2026-10-06T10:00:00.000Z')
      const account = await seedCrmEmailAccount(workspace.id, user.id)
      await prisma.crmEmailAccount.update({
        where: { id: account.id },
        data: { lastSyncedAt: syncedAt },
      })

      const [snap] = await snapshotsOf(workspace.id, 'EMAIL_ACCOUNT')

      expect(snap).toMatchObject({
        id: account.id,
        provider: 'GMAIL',
        name: 'jane@acme.com',
        rawStatus: 'ACTIVE',
        nativeLastSyncAt: syncedAt,
        ownerId: user.id,
      })
    })

    it('should list only synced competitors, naming them by display name or handle', async () => {
      const { workspace, user } = await seedBase()
      const named = await seedCrmCompetitor(workspace.id, user.id, {
        handle: '@nomeado',
        displayName: 'Concorrente SA',
        syncStatus: 'SYNCED',
      })
      const bare = await seedCrmCompetitor(workspace.id, user.id, {
        handle: '@sem-nome',
        syncStatus: 'SYNC_FAILED',
      })
      await seedCrmCompetitor(workspace.id, user.id, {
        handle: '@manual',
        syncStatus: 'MANUAL',
      })
      await seedCrmCompetitor(workspace.id, user.id, {
        handle: '@apagado',
        syncStatus: 'SYNCED',
        deletedAt: new Date(),
      })

      const snaps = await snapshotsOf(workspace.id, 'COMPETITOR')

      expect(snaps).toHaveLength(2)
      expect(snaps.find((s) => s.id === named.id)?.name).toBe('Concorrente SA')
      expect(snaps.find((s) => s.id === bare.id)).toMatchObject({
        name: '@sem-nome',
        rawStatus: 'SYNC_FAILED',
      })
    })

    it('should not leak integrations of other workspaces', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      await seedCrmSocialConnection(other.id, user.id)

      expect(await snapshotsOf(workspace.id, 'SOCIAL')).toEqual([])
    })

    it('should attach the sync state of each snapshot', async () => {
      const { workspace, user } = await seedBase()
      const social = await seedCrmSocialConnection(workspace.id, user.id)
      await IntegrationStatusRepository.markAlerted(
        'SOCIAL',
        social.id,
        'ERROR',
        new Date(),
      )

      const { states } = expectOk(
        await IntegrationStatusRepository.listByWorkspace(workspace.id),
      )

      const state = states.get(
        IntegrationStatusRepository.stateKey('SOCIAL', social.id),
      )
      expect(state?.alertedStatus).toBe('ERROR')
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.crmSocialConnection, 'findMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await IntegrationStatusRepository.listByWorkspace('w'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('findOne()', () => {
    it('should return the snapshot with a null state when none was recorded', async () => {
      const { workspace, user } = await seedBase()
      const key = await seedCrmIntegrationKey(workspace.id, user.id)

      const result = expectOk(
        await IntegrationStatusRepository.findOne(
          workspace.id,
          'INTEGRATION_KEY',
          key.id,
        ),
      )

      expect(result.snapshot.id).toBe(key.id)
      expect(result.state).toBeNull()
    })

    it('should return the recorded state', async () => {
      const { workspace, user } = await seedBase()
      const key = await seedCrmIntegrationKey(workspace.id, user.id)
      await IntegrationStatusRepository.markAlerted(
        'INTEGRATION_KEY',
        key.id,
        'ERROR',
        new Date(),
      )

      const result = expectOk(
        await IntegrationStatusRepository.findOne(
          workspace.id,
          'INTEGRATION_KEY',
          key.id,
        ),
      )

      expect(result.state?.alertedStatus).toBe('ERROR')
    })

    it('should return RESOURCE_NOT_FOUND for an unknown id, another kind or another workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const key = await seedCrmIntegrationKey(workspace.id, user.id)

      expectErr(
        await IntegrationStatusRepository.findOne(
          workspace.id,
          'INTEGRATION_KEY',
          'nope',
        ),
        'RESOURCE_NOT_FOUND',
      )
      expectErr(
        await IntegrationStatusRepository.findOne(
          workspace.id,
          'WEBHOOK',
          key.id,
        ),
        'RESOURCE_NOT_FOUND',
      )
      expectErr(
        await IntegrationStatusRepository.findOne(
          other.id,
          'INTEGRATION_KEY',
          key.id,
        ),
        'RESOURCE_NOT_FOUND',
      )
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.crmIntegrationApiKey, 'findMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await IntegrationStatusRepository.findOne('w', 'INTEGRATION_KEY', 'i'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('workspaceIdsWithIntegrations()', () => {
    it('should return an empty list when nothing is connected', async () => {
      expect(
        expectOk(
          await IntegrationStatusRepository.workspaceIdsWithIntegrations(),
        ),
      ).toEqual([])
    })

    it('should return each workspace once across providers', async () => {
      const { workspace, user } = await seedBase()
      const second = await seedWorkspace()
      const third = await seedWorkspace()
      const fourth = await seedWorkspace()
      const ignored = await seedWorkspace()
      await seedCrmSocialConnection(workspace.id, user.id)
      await seedCrmSocialConnection(workspace.id, user.id, {
        externalAccountId: 'acc-2',
      })
      await seedWhatsApp(workspace.id, user.id)
      await seedWhatsApp(second.id, user.id)
      await prisma.crmGoogleBusinessConnection.create({
        data: {
          workspaceId: third.id,
          accessToken: 'enc:access',
          connectedById: user.id,
        },
      })
      await seedSendingDomain({ workspaceId: fourth.id, createdById: user.id })
      const deleted = await seedWorkspaceIntegration(ignored.id, user.id)
      await prisma.workspaceIntegration.update({
        where: { id: deleted.id },
        data: { deletedAt: new Date() },
      })
      await seedWorkspaceIntegration(second.id, user.id)

      const ids = expectOk(
        await IntegrationStatusRepository.workspaceIdsWithIntegrations(),
      )

      expect([...ids].sort()).toEqual(
        [workspace.id, second.id, third.id, fourth.id].sort(),
      )
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppConnection, 'findMany').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await IntegrationStatusRepository.workspaceIdsWithIntegrations(),
        'DATABASE_ERROR',
      )
    })
  })

  describe('markAlerted()', () => {
    it('should create the state with the alert time', async () => {
      const now = new Date('2026-10-09T12:00:00.000Z')

      expectOk(
        await IntegrationStatusRepository.markAlerted(
          'SOCIAL',
          't1',
          'ERROR',
          now,
        ),
      )

      const row = await prisma.integrationSyncState.findUniqueOrThrow({
        where: { kind_targetId: { kind: 'SOCIAL', targetId: 't1' } },
      })
      expect(row.alertedStatus).toBe('ERROR')
      expect(row.alertedAt).toEqual(now)
    })

    it('should update the existing state and clear the alert with null', async () => {
      const now = new Date('2026-10-09T12:00:00.000Z')
      await IntegrationStatusRepository.markAlerted(
        'SOCIAL',
        't1',
        'ERROR',
        now,
      )

      expectOk(
        await IntegrationStatusRepository.markAlerted(
          'SOCIAL',
          't1',
          null,
          now,
        ),
      )

      const rows = await prisma.integrationSyncState.findMany({
        where: { kind: 'SOCIAL', targetId: 't1' },
      })
      expect(rows).toHaveLength(1)
      expect(rows[0].alertedStatus).toBeNull()
      expect(rows[0].alertedAt).toBeNull()
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.integrationSyncState, 'upsert').mockRejectedValueOnce(
        new Error('db down'),
      )

      expectErr(
        await IntegrationStatusRepository.markAlerted(
          'SOCIAL',
          't',
          'ERROR',
          new Date(),
        ),
        'DATABASE_ERROR',
      )
    })
  })
})
