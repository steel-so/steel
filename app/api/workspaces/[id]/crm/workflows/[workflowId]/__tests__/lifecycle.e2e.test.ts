import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'

const definition = (points = 10) => ({
  trigger: {
    id: 'trigger',
    position: { x: 0, y: 0 },
    data: { type: 'launch-manually', inputs: [] },
  },
  nodes: [
    {
      id: 'n1',
      position: { x: 200, y: 0 },
      data: { type: 'change-score', mode: 'add', points },
    },
  ],
  edges: [{ id: 'e1', source: 'trigger', target: 'n1' }],
})

async function setup() {
  const { user, workspace } = await authenticatedOwner()
  const base = `/api/workspaces/${workspace.id}/crm/workflows`
  const created = (
    await (await postJson(base, { name: 'Pontuar' }, user.cookie)).json()
  ).data
  await patchJson(
    `${base}/${created.id}/draft`,
    { definition: definition() },
    user.cookie,
  )
  return { user, base, id: created.id as string }
}

describe('workflow lifecycle routes', () => {
  it('should activate, snapshot a version, pause, resume and cancel', async () => {
    const { user, base, id } = await setup()

    const activated = await postJson(
      `${base}/${id}/activate`,
      { changeNote: 'Primeira versão' },
      user.cookie,
    )
    expect(activated.status).toBe(200)

    const versions = await (
      await getJson(`${base}/${id}/versions`, user.cookie)
    ).json()
    expect(versions.data).toHaveLength(2)
    expect(
      versions.data.find((v: { status: string }) => v.status === 'DRAFT'),
    ).toMatchObject({ version: 2 })
    expect(
      versions.data.find((v: { status: string }) => v.status === 'ACTIVE'),
    ).toMatchObject({
      version: 1,
      changeNote: 'Primeira versão',
    })

    const paused = await (
      await postJson(`${base}/${id}/pause`, { inFlight: 'KEEP' }, user.cookie)
    ).json()
    expect(paused.data.status).toBe('PAUSED')

    const resumed = await (
      await postJson(`${base}/${id}/resume`, {}, user.cookie)
    ).json()
    expect(resumed.data.status).toBe('ACTIVE')

    const canceled = await (
      await postJson(`${base}/${id}/cancel`, {}, user.cookie)
    ).json()
    expect(canceled.data.status).toBe('CANCELED')

    const again = await postJson(`${base}/${id}/resume`, {}, user.cookie)
    expect(again.status).toBeGreaterThanOrEqual(400)
  })

  it('should duplicate as an inactive copy', async () => {
    const { user, base, id } = await setup()
    const copy = await (
      await postJson(`${base}/${id}/duplicate`, {}, user.cookie)
    ).json()
    expect(copy.data.name).toBe('Pontuar (cópia)')
    expect(copy.data.status).not.toBe('ACTIVE')
  })

  it('should diff and restore versions', async () => {
    const { user, base, id } = await setup()
    await postJson(`${base}/${id}/activate`, {}, user.cookie)
    await patchJson(
      `${base}/${id}/draft`,
      { definition: definition(50) },
      user.cookie,
    )
    await postJson(`${base}/${id}/activate`, {}, user.cookie)

    const list = (
      await (await getJson(`${base}/${id}/versions`, user.cookie)).json()
    ).data as { id: string; version: number }[]
    expect(list).toHaveLength(3)
    const v1 = list.find((v) => v.version === 1)
    const v2 = list.find((v) => v.version === 2)

    const diff = await (
      await getJson(
        `${base}/${id}/versions/diff?from=${v1?.id}&to=${v2?.id}`,
        user.cookie,
      )
    ).json()
    expect(diff.data.nodesChanged).toHaveLength(1)

    const restored = await postJson(
      `${base}/${id}/versions/${v1?.id}/restore`,
      {},
      user.cookie,
    )
    expect(restored.status).toBe(200)
  })

  it('should list runs with a status filter', async () => {
    const { user, base, id } = await setup()
    const runs = await getJson(`${base}/${id}/runs?status=FAILED`, user.cookie)
    expect(runs.status).toBe(200)
    expect((await runs.json()).data).toEqual([])
  })

  it('should return 401 without a session', async () => {
    const { base, id } = await setup()
    const res = await postJson(`${base}/${id}/pause`, {}, 'bad=cookie')
    expect(res.status).toBe(401)
  })
})
