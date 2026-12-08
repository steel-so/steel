import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  createAuthenticatedUser,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'

const dayKey = (offsetDays: number) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(Date.now() + offsetDays * 86_400_000))

async function createLead(workspaceId: string, cookie: string, email: string) {
  const created = await (
    await postJson(
      `/api/workspaces/${workspaceId}/crm/leads`,
      { name: 'Drill Lead', emails: [email], source: 'Google Ads' },
      cookie,
    )
  ).json()
  return created.data.id as string
}

async function seed() {
  const { user, workspace } = await authenticatedOwner()
  const base = `/api/workspaces/${workspace.id}/crm/leads`
  const mine = await createLead(workspace.id, user.cookie, 'mine@acme.com')
  const other = await createLead(workspace.id, user.cookie, 'other@acme.com')
  await patchJson(`${base}/${mine}`, { ownerId: user.id }, user.cookie)
  await patchJson(
    `${base}/${other}/stage`,
    { stage: 'IN_SERVICE' },
    user.cookie,
  )
  return { user, base, mine, other }
}

const idsOf = async (res: Response) =>
  ((await res.json()).data as { id: string }[]).map((lead) => lead.id)

describe('GET /api/workspaces/[id]/crm/leads drill-down filters', () => {
  it('should filter by stage', async () => {
    const { user, base, other } = await seed()
    expect(
      await idsOf(await getJson(`${base}?stage=IN_SERVICE`, user.cookie)),
    ).toEqual([other])
  })

  it('should filter by owner', async () => {
    const { user, base, mine } = await seed()
    expect(
      await idsOf(await getJson(`${base}?ownerId=${user.id}`, user.cookie)),
    ).toEqual([mine])
  })

  it('should keep leads created inside the window and drop the ones outside', async () => {
    const { user, base, mine, other } = await seed()
    const inside = await idsOf(
      await getJson(
        `${base}?from=${dayKey(-1)}&to=${dayKey(1)}`,
        user.cookie,
      ),
    )
    expect([...inside].sort()).toEqual([mine, other].sort())

    const outside = await idsOf(
      await getJson(
        `${base}?from=${dayKey(-30)}&to=${dayKey(-10)}`,
        user.cookie,
      ),
    )
    expect(outside).toEqual([])
  })

  it('should combine every filter', async () => {
    const { user, base, other } = await seed()
    expect(
      await idsOf(
        await getJson(
          `${base}?stage=IN_SERVICE&from=${dayKey(0)}&to=${dayKey(0)}`,
          user.cookie,
        ),
      ),
    ).toEqual([other])
  })

  it('should answer 422 for an invalid stage, date or window', async () => {
    const { user, base } = await seed()
    for (const query of [
      'stage=NOPE',
      'from=2026-02-30',
      'to=ontem',
      'from=2026-12-31&to=2026-12-01',
    ]) {
      expect((await getJson(`${base}?${query}`, user.cookie)).status).toBe(422)
    }
  })

  it('should answer 422 for an owner outside the workspace', async () => {
    const { user, base } = await seed()
    const stranger = await createAuthenticatedUser()
    const res = await getJson(`${base}?ownerId=${stranger.id}`, user.cookie)
    expect(res.status).toBe(422)
  })
})
