import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { prisma } from '@/src/lib/prisma'

async function seedFailedCampaign() {
  const { user, workspace } = await authenticatedOwner()
  const base = `/api/workspaces/${workspace.id}/crm/campaigns`
  const created = await postJson(base, { name: 'Erros' }, user.cookie)
  const { id } = (await created.json()).data as { id: string }
  await prisma.crmCampaign.update({
    where: { id },
    data: { whatsappEnabled: true, status: 'DRAFT' },
  })
  const row = (name: string, waId: string, error: string) => ({
    campaignId: id,
    workspaceId: workspace.id,
    name,
    waId,
    whatsappStatus: 'FAILED' as const,
    whatsappError: error,
    whatsappSentAt: new Date(),
  })
  await prisma.crmCampaignRecipient.createMany({
    data: [
      row('Ana', '5511900000001', '131049: not delivered'),
      row('Bia', '5511900000002', '131026: undeliverable'),
    ],
  })
  return { user, workspace, id, base }
}

describe('/api/workspaces/[id]/crm/campaigns/[campaignId]/whatsapp-errors', () => {
  it('should summarize the failures by Meta error code', async () => {
    const { user, id, base } = await seedFailedCampaign()
    const res = await getJson(`${base}/${id}/whatsapp-errors`, user.cookie)
    expect(res.status).toBe(200)
    const data = (await res.json()).data
    expect(data.failedCount).toBe(2)
    expect(data.byCode.map((c: { code: string }) => c.code).sort()).toEqual([
      '131026',
      '131049',
    ])
  })

  it('should filter the contacts by error code', async () => {
    const { user, id, base } = await seedFailedCampaign()
    const res = await getJson(
      `${base}/${id}/recipients?errorCode=131049`,
      user.cookie,
    )
    const data = (await res.json()).data
    expect(data.total).toBe(1)
    expect(data.items[0].name).toBe('Ana')
  })

  it('should export a CSV with the phone, only to a workspace member', async () => {
    const { user, workspace, id, base } = await seedFailedCampaign()
    const res = await getJson(
      `${base}/${id}/whatsapp-errors/export`,
      user.cookie,
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/csv')
    expect(await res.text()).toContain('5511900000001')

    const stranger = await createAuthenticatedUser()
    expect(
      (
        await getJson(
          `/api/workspaces/${workspace.id}/crm/campaigns/${id}/whatsapp-errors/export`,
          stranger.cookie,
        )
      ).status,
    ).toBe(403)
  })

  it('should not reach a campaign through another workspace', async () => {
    const { id } = await seedFailedCampaign()
    const other = await authenticatedOwner()
    const base = `/api/workspaces/${other.workspace.id}/crm/campaigns/${id}`
    expect(
      (await getJson(`${base}/whatsapp-errors`, other.user.cookie)).status,
    ).toBe(404)
    expect(
      (await getJson(`${base}/whatsapp-errors/export`, other.user.cookie))
        .status,
    ).toBe(404)
    expect(
      (await postJson(`${base}/resend`, {}, other.user.cookie)).status,
    ).toBe(404)
  })
})

describe('/api/workspaces/[id]/crm/campaigns/[campaignId]/resend', () => {
  it('should require a login, an editor role and a valid body', async () => {
    const { user, workspace, id, base } = await seedFailedCampaign()
    const url = `${base}/${id}/resend`
    expect((await postJson(url, {})).status).toBe(401)

    const viewer = await addMember(workspace.id, 'VIEWER')
    expect((await postJson(url, {}, viewer.cookie)).status).toBe(403)

    expect(
      (await postJson(url, { errorCode: 'abc' }, user.cookie)).status,
    ).toBe(422)
    expect(
      (await postJson(url, { recipientIds: [] }, user.cookie)).status,
    ).toBe(422)
  })

  it('should not resend while the campaign is still a draft', async () => {
    const { user, id, base } = await seedFailedCampaign()
    const res = await postJson(`${base}/${id}/resend`, {}, user.cookie)
    expect(res.status).toBe(409)
    const pending = await prisma.crmCampaignRecipient.count({
      where: { campaignId: id, whatsappStatus: 'PENDING' },
    })
    expect(pending).toBe(0)
  })

  it('should requeue the failed rows of a paused campaign and count the attempt', async () => {
    const { user, id, base } = await seedFailedCampaign()
    await prisma.crmCampaign.update({
      where: { id },
      data: { status: 'PAUSED' },
    })
    const res = await postJson(
      `${base}/${id}/resend`,
      { errorCode: '131049' },
      user.cookie,
    )
    expect(res.status).toBe(200)
    expect((await res.json()).data.requeued).toBe(1)
    const rows = await prisma.crmCampaignRecipient.findMany({
      where: { campaignId: id },
      orderBy: { name: 'asc' },
    })
    expect(rows[0]).toMatchObject({
      whatsappStatus: 'PENDING',
      whatsappError: null,
      whatsappResendCount: 1,
    })
    expect(rows[1]).toMatchObject({
      whatsappStatus: 'FAILED',
      whatsappResendCount: 0,
    })
  })
})
