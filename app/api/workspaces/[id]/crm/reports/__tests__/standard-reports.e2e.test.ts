import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  deleteJson,
  getJson,
  postJson,
  putJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { prisma } from '@/src/lib/prisma'

async function seedCampaign(
  workspaceId: string,
  userId: string,
  name: string,
  investment: number,
  recipients: number,
) {
  const campaign = await prisma.crmCampaign.create({
    data: {
      workspaceId,
      createdById: userId,
      name,
      slug: name.toLowerCase().replace(/\s+/g, '-'),
      status: 'COMPLETED',
      startAt: new Date(),
      launchedAt: new Date(),
      investmentAmount: investment,
    },
  })
  const sentAt = new Date()
  for (let i = 0; i < recipients; i++) {
    await prisma.crmCampaignRecipient.create({
      data: {
        campaignId: campaign.id,
        workspaceId,
        name: `Contato ${name} ${i}`,
        email: `c${i}.${campaign.slug}@example.com`,
        emailStatus: 'SENT',
        emailSentAt: sentAt,
      },
    })
  }
  return campaign
}

const reports = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/reports`

describe('CRM reports hub — provisioning', () => {
  it('should list the default entries, provisioning them on first access', async () => {
    const { user, workspace } = await authenticatedOwner()
    const res = await getJson(`${reports(workspace.id)}/catalog`, user.cookie)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.map((e: { name: string }) => e.name)).toEqual([
      'Campanhas',
      'Desempenho comercial',
    ])
    expect(body.data.every((e: { isSystem: boolean }) => e.isSystem)).toBe(true)

    const again = await (
      await getJson(`${reports(workspace.id)}/catalog`, user.cookie)
    ).json()
    expect(again.data).toHaveLength(2)
    expect(
      await prisma.crmReportEntry.count({
        where: { workspaceId: workspace.id },
      }),
    ).toBe(2)
  })

  it('should duplicate a default entry, delete the copy and protect the default', async () => {
    const { user, workspace } = await authenticatedOwner()
    const list = (
      await (
        await getJson(`${reports(workspace.id)}/catalog`, user.cookie)
      ).json()
    ).data
    const campaigns = list.find(
      (e: { reportKey: string }) => e.reportKey === 'campaigns',
    )

    const protectedRes = await deleteJson(
      `${reports(workspace.id)}/catalog/${campaigns.id}`,
      user.cookie,
    )
    expect(protectedRes.status).toBe(409)

    const copy = await postJson(
      `${reports(workspace.id)}/catalog/${campaigns.id}/duplicate`,
      {},
      user.cookie,
    )
    expect(copy.status).toBe(201)
    const copyBody = (await copy.json()).data
    expect(copyBody.isSystem).toBe(false)
    expect(copyBody.name).toBe('Campanhas (cópia)')

    const removed = await deleteJson(
      `${reports(workspace.id)}/catalog/${copyBody.id}`,
      user.cookie,
    )
    expect(removed.status).toBe(200)
  })
})

describe('CRM reports hub — access', () => {
  it('should return 401 via middleware when unauthenticated', async () => {
    const res = await fetch(`${BASE_URL}${reports('x')}/campaigns`, {
      headers: defaultHeaders,
    })
    expect(res.status).toBe(401)
  })

  it('should return 403 for a non-member on every endpoint', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()
    const base = reports(workspace.id)
    for (const path of [
      '/catalog',
      '/filter-options',
      '/campaigns',
      '/campaigns?format=csv',
      '/campaigns/view',
    ]) {
      expect((await getJson(`${base}${path}`, stranger.cookie)).status).toBe(
        403,
      )
    }
  })

  it('should let a viewer read the report but not delete entries', async () => {
    const { user, workspace } = await authenticatedOwner()
    const list = (
      await (
        await getJson(`${reports(workspace.id)}/catalog`, user.cookie)
      ).json()
    ).data
    const viewer = await addMember(workspace.id, 'VIEWER')
    expect(
      (await getJson(`${reports(workspace.id)}/campaigns`, viewer.cookie))
        .status,
    ).toBe(200)
    expect(
      (
        await deleteJson(
          `${reports(workspace.id)}/catalog/${list[0].id}`,
          viewer.cookie,
        )
      ).status,
    ).toBe(403)
  })
})

describe('CRM reports hub — campaigns report', () => {
  it('should compute the per-campaign numbers and the total', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedCampaign(workspace.id, user.id, 'Black Friday', 100, 3)
    await seedCampaign(workspace.id, user.id, 'Natal', 50, 1)

    const res = await getJson(
      `${reports(workspace.id)}/campaigns?period=30d`,
      user.cookie,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.id).toBe('campaigns')
    const byName = Object.fromEntries(
      data.rows.map((r: { name: string }) => [r.name, r]),
    )
    expect(byName['Black Friday'].recipients).toBe(3)
    expect(byName['Black Friday'].sent).toBe(3)
    expect(byName['Black Friday'].investment).toBe(100)
    expect(byName.Natal.recipients).toBe(1)
    const total = data.rows.find((r: { isTotal?: boolean }) => r.isTotal)
    expect(total.recipients).toBe(4)
    expect(total.investment).toBe(150)
  })

  it('should narrow the result with filters', async () => {
    const { user, workspace } = await authenticatedOwner()
    const a = await seedCampaign(workspace.id, user.id, 'Alfa', 10, 2)
    await seedCampaign(workspace.id, user.id, 'Beta', 20, 5)

    const only = await (
      await getJson(
        `${reports(workspace.id)}/campaigns?campaignIds=${a.id}`,
        user.cookie,
      )
    ).json()
    const names = only.data.rows
      .filter((r: { isTotal?: boolean }) => !r.isTotal)
      .map((r: { name: string }) => r.name)
    expect(names).toEqual(['Alfa'])

    const past = await (
      await getJson(
        `${reports(workspace.id)}/campaigns?from=2020-01-01&to=2020-01-31`,
        user.cookie,
      )
    ).json()
    expect(past.data.rows).toEqual([])

    const bad = await getJson(
      `${reports(workspace.id)}/campaigns?period=forever`,
      user.cookie,
    )
    expect(bad.status).toBe(400)
  })

  it('should export csv, xlsx and pdf with the right content types', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedCampaign(workspace.id, user.id, 'Exportada', 10, 2)
    const base = `${reports(workspace.id)}/campaigns`

    const csv = await getJson(`${base}?format=csv`, user.cookie)
    expect(csv.status).toBe(200)
    expect(csv.headers.get('content-type')).toContain('text/csv')
    expect(csv.headers.get('content-disposition')).toContain('attachment')
    expect(await csv.text()).toContain('Exportada')

    const xlsx = await getJson(`${base}?format=xlsx`, user.cookie)
    expect(xlsx.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    const xlsxBytes = Buffer.from(await xlsx.arrayBuffer())
    expect(xlsxBytes.length).toBeGreaterThan(200)
    expect(xlsxBytes.subarray(0, 2).toString()).toBe('PK')

    const pdf = await getJson(`${base}?format=pdf`, user.cookie)
    expect(pdf.headers.get('content-type')).toContain('application/pdf')
    const pdfBytes = Buffer.from(await pdf.arrayBuffer())
    expect(pdfBytes.subarray(0, 4).toString()).toBe('%PDF')

    const invalid = await getJson(`${base}?format=docx`, user.cookie)
    expect(invalid.status).toBe(400)
  })

  it('should keep a per-user saved view', async () => {
    const { user, workspace } = await authenticatedOwner()
    const url = `${reports(workspace.id)}/campaigns/view`

    expect((await (await getJson(url, user.cookie)).json()).data).toBeNull()

    const saved = await putJson(
      url,
      { filters: { period: '7d', channels: 'EMAIL' } },
      user.cookie,
    )
    expect(saved.status).toBe(200)
    const view = (await (await getJson(url, user.cookie)).json()).data
    expect(view.filters).toEqual({ period: '7d', channels: 'EMAIL' })

    const invalid = await putJson(
      url,
      { filters: { channels: 'SMS' } },
      user.cookie,
    )
    expect(invalid.status).toBe(400)

    expect((await deleteJson(url, user.cookie)).status).toBe(200)
    expect((await (await getJson(url, user.cookie)).json()).data).toBeNull()
  })

  it('should offer the filter options of the workspace', async () => {
    const { user, workspace } = await authenticatedOwner()
    await seedCampaign(workspace.id, user.id, 'Opção', 0, 0)
    const { data } = await (
      await getJson(`${reports(workspace.id)}/filter-options`, user.cookie)
    ).json()
    expect(data.campaigns.map((c: { name: string }) => c.name)).toContain(
      'Opção',
    )
    expect(data.users.map((u: { id: string }) => u.id)).toContain(user.id)
    expect(data.origins.length).toBe(13)
  })
})
