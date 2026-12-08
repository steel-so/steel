import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

/**
 * Ajustes > Integrações, unified status: the list (`?view=status`) shows every
 * connection with a derived status and last sync, members read it, and
 * reconnect/sync are limited to OWNER/ADMIN or whoever connected it. No
 * external provider is called: only the OAuth start URL is asserted.
 */

const list = (ws: string) => `/api/workspaces/${ws}/integrations?view=status`
const action = (
  ws: string,
  kind: string,
  id: string,
  name: 'reconnect' | 'sync',
) => `/api/workspaces/${ws}/integrations/${kind}/${id}/${name}`

const LAST_SYNC = new Date('2026-12-10T13:30:00.000Z')

async function seedSocial(
  workspaceId: string,
  createdById: string,
  status: 'CONNECTED' | 'EXPIRED' | 'REVOKED' = 'EXPIRED',
) {
  return prisma.crmSocialConnection.create({
    data: {
      workspaceId,
      createdById,
      platform: 'INSTAGRAM',
      externalAccountId: `ig-${createId()}`,
      accountName: '@steel',
      status,
    },
  })
}

async function seedWhatsApp(workspaceId: string, createdById: string) {
  return prisma.whatsAppConnection.create({
    data: {
      workspaceId,
      createdById,
      provider: 'ZAPI',
      label: 'Comercial',
      phoneNumber: `55819${Math.floor(10000000 + Math.random() * 89999999)}`,
      status: 'DISCONNECTED',
      statusError: 'O celular não está pareado.',
    },
  })
}

describe('GET /workspaces/{id}/integrations?view=status', () => {
  it('lists the seeded integrations with status, reason and last sync', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id)
    const whatsapp = await seedWhatsApp(workspace.id, user.id)
    await prisma.integrationSyncState.create({
      data: {
        kind: 'SOCIAL',
        targetId: social.id,
        lastSyncAt: LAST_SYNC,
        lastAttemptAt: LAST_SYNC,
      },
    })

    const res = await getJson(list(workspace.id), user.cookie)
    expect(res.status).toBe(200)
    const body = await res.json()
    const rows = body.data as Array<Record<string, unknown>>

    const igRow = rows.find((r) => r.id === social.id)
    expect(igRow).toMatchObject({
      kind: 'SOCIAL',
      status: 'ERROR',
      statusLabel: 'Erro',
      reconnectStrategy: 'OAUTH_REDIRECT',
      canReconnect: true,
      lastSyncAt: LAST_SYNC.toISOString(),
      alert: 'ERROR',
    })
    expect(igRow?.reason).toContain('expirou')

    const zapRow = rows.find((r) => r.id === whatsapp.id)
    expect(zapRow).toMatchObject({
      kind: 'WHATSAPP',
      status: 'DISCONNECTED',
      reconnectStrategy: 'ZAPI_QR',
      reason: 'O celular não está pareado.',
      lastSyncAt: null,
    })
  })

  it('shows a token that is about to expire as attention', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id, 'CONNECTED')
    await prisma.crmSocialConnection.update({
      where: { id: social.id },
      data: { tokenExpiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) },
    })

    const rows = (await (await getJson(list(workspace.id), user.cookie)).json())
      .data as Array<Record<string, unknown>>
    expect(rows.find((r) => r.id === social.id)).toMatchObject({
      status: 'ATTENTION',
      alert: 'TOKEN_EXPIRING',
    })
  })

  it('lets members read, refuses strangers and anonymous callers', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedSocial(workspace.id, user.id)
    const member = await addMember(workspace.id, 'MEMBER')
    const asMember = await getJson(list(workspace.id), member.cookie)
    expect(asMember.status).toBe(200)
    expect((await asMember.json()).data).toHaveLength(1)

    const stranger = await createAuthenticatedUser()
    expect((await getJson(list(workspace.id), stranger.cookie)).status).toBe(
      403,
    )
    expect((await getJson(list(workspace.id))).status).toBe(401)
  })

  it('does not leak tokens', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id)
    await prisma.crmSocialConnection.update({
      where: { id: social.id },
      data: { accessToken: 'enc:segredo-de-acesso', refreshToken: 'enc:r' },
    })
    const raw = await (await getJson(list(workspace.id), user.cookie)).text()
    expect(raw).not.toContain('segredo-de-acesso')
  })
})

describe('POST /workspaces/{id}/integrations/{kind}/{id}/reconnect', () => {
  it('answers an OAuth redirect URL that returns to the integrations page', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id)

    const res = await postJson(
      action(workspace.id, 'social', social.id, 'reconnect'),
      {},
      user.cookie,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.strategy).toBe('OAUTH_REDIRECT')
    expect(data.redirectUrl).toBe(
      `/api/workspaces/${workspace.id}/crm/social/instagram/connect?returnTo=integrations`,
    )
  })

  it('lets an ADMIN and the user who connected it reconnect, not another member', async () => {
    const { user, workspace } = await authenticatedOwner()
    const admin = await addMember(workspace.id, 'ADMIN')
    const creator = await addMember(workspace.id, 'MEMBER')
    const other = await addMember(workspace.id, 'MEMBER')
    const social = await seedSocial(workspace.id, creator.id)
    const url = action(workspace.id, 'social', social.id, 'reconnect')

    expect((await postJson(url, {}, user.cookie)).status).toBe(200)
    expect((await postJson(url, {}, admin.cookie)).status).toBe(200)
    expect((await postJson(url, {}, creator.cookie)).status).toBe(200)
    expect((await postJson(url, {}, other.cookie)).status).toBe(403)
  })

  it('refuses a stranger, no session, unknown kind and unknown id', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id)
    const url = action(workspace.id, 'social', social.id, 'reconnect')

    const stranger = await createAuthenticatedUser()
    expect((await postJson(url, {}, stranger.cookie)).status).toBe(403)
    expect((await postJson(url, {})).status).toBe(401)
    expect(
      (
        await postJson(
          action(workspace.id, 'nope', social.id, 'reconnect'),
          {},
          user.cookie,
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await postJson(
          action(workspace.id, 'social', 'missing', 'reconnect'),
          {},
          user.cookie,
        )
      ).status,
    ).toBe(404)
  })

  it('does not reach into another workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    const other = await authenticatedOwner()
    const foreign = await seedSocial(other.workspace.id, other.user.id)
    const res = await postJson(
      action(workspace.id, 'social', foreign.id, 'reconnect'),
      {},
      user.cookie,
    )
    expect(res.status).toBe(404)
  })

  it('refuses integrations without a reconnect flow', async () => {
    const { user, workspace } = await authenticatedOwner()
    const key = await prisma.crmIntegrationApiKey.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'ERP',
        keyHash: `hash-${createId()}`,
        prefix: 'stl_abc',
      },
    })
    const res = await postJson(
      action(workspace.id, 'integration-key', key.id, 'reconnect'),
      {},
      user.cookie,
    )
    expect(res.status).toBe(400)
  })
})

describe('POST /workspaces/{id}/integrations/{kind}/{id}/sync', () => {
  it('refuses a connection that has no manual sync', async () => {
    const { user, workspace } = await authenticatedOwner()
    const social = await seedSocial(workspace.id, user.id)
    const res = await postJson(
      action(workspace.id, 'social', social.id, 'sync'),
      {},
      user.cookie,
    )
    expect(res.status).toBe(400)
  })

  it('applies the same permission rule as reconnect', async () => {
    const { user, workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')
    const social = await seedSocial(workspace.id, user.id)
    const url = action(workspace.id, 'social', social.id, 'sync')
    expect((await postJson(url, {}, member.cookie)).status).toBe(403)
    expect((await postJson(url, {})).status).toBe(401)
  })
})
