import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'

const base = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/communication-blocks`

const emailBlock = (value: string) => ({
  kind: 'EMAIL',
  value,
  channelScope: 'ALL',
  reason: 'LEGAL_REQUEST',
})

describe('/api/workspaces/[id]/crm/communication-blocks', () => {
  it('should add, list, reject a duplicate and unblock keeping history', async () => {
    const { user, workspace } = await authenticatedOwner()

    const created = await postJson(
      base(workspace.id),
      emailBlock('Fulano@Empresa.com'),
      user.cookie,
    )
    expect(created.status).toBe(201)
    const block = (await created.json()).data
    expect(block.value).toBe('fulano@empresa.com')

    const duplicate = await postJson(
      base(workspace.id),
      emailBlock('fulano@empresa.com'),
      user.cookie,
    )
    expect(duplicate.status).toBe(409)

    const listed = await getJson(base(workspace.id), user.cookie)
    expect(listed.status).toBe(200)
    expect((await listed.json()).data.total).toBe(1)

    const unblocked = await postJson(
      `${base(workspace.id)}/${block.id}/unblock`,
      { reason: 'Cliente pediu para voltar' },
      user.cookie,
    )
    expect(unblocked.status).toBe(200)

    const active = await getJson(base(workspace.id), user.cookie)
    expect((await active.json()).data.total).toBe(0)

    const withHistory = await getJson(
      `${base(workspace.id)}?includeRemoved=true`,
      user.cookie,
    )
    expect((await withHistory.json()).data.total).toBe(1)

    const again = await postJson(
      base(workspace.id),
      emailBlock('fulano@empresa.com'),
      user.cookie,
    )
    expect(again.status).toBe(201)
  })

  it('should preview and import a CSV, skipping repeated rows', async () => {
    const { user, workspace } = await authenticatedOwner()
    const csv =
      'valor,motivo\na@x.com,COMPLAINT\nA@X.com,COMPLAINT\nruim\nb@x.com,MANUAL'

    const preview = await postJson(
      `${base(workspace.id)}/import`,
      { csv, dryRun: true },
      user.cookie,
    )
    expect(preview.status).toBe(200)
    const previewBody = (await preview.json()).data
    expect(previewBody.valid).toBe(2)
    expect(previewBody.invalid).toBe(1)
    expect(previewBody.duplicatesInFile).toBe(1)

    const listedBefore = await getJson(base(workspace.id), user.cookie)
    expect((await listedBefore.json()).data.total).toBe(0)

    const imported = await postJson(
      `${base(workspace.id)}/import`,
      { csv, dryRun: false },
      user.cookie,
    )
    expect(imported.status).toBe(200)
    expect((await imported.json()).data.created).toBe(2)

    const listed = await getJson(base(workspace.id), user.cookie)
    expect((await listed.json()).data.total).toBe(2)
  })

  it('should export the active blocks as CSV', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(base(workspace.id), emailBlock('x@y.com'), user.cookie)
    const exported = await getJson(`${base(workspace.id)}/export`, user.cookie)
    expect(exported.status).toBe(200)
    expect(exported.headers.get('content-type')).toContain('text/csv')
    expect(await exported.text()).toContain('x@y.com')
  })

  it('should let a member read but not write', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await postJson(
      base(workspace.id),
      emailBlock('x@y.com'),
      user.cookie,
    )
    const block = (await created.json()).data
    const member = await addMember(workspace.id, 'MEMBER')

    const read = await getJson(base(workspace.id), member.cookie)
    expect(read.status).toBe(200)

    const write = await postJson(
      base(workspace.id),
      emailBlock('other@y.com'),
      member.cookie,
    )
    expect(write.status).toBe(403)

    const unblock = await postJson(
      `${base(workspace.id)}/${block.id}/unblock`,
      { reason: 'Tentativa' },
      member.cookie,
    )
    expect(unblock.status).toBe(403)

    const imported = await postJson(
      `${base(workspace.id)}/import`,
      { csv: 'a@b.com', dryRun: false },
      member.cookie,
    )
    expect(imported.status).toBe(403)
  })

  it('should reject an invalid value and anonymous access', async () => {
    const { user, workspace } = await authenticatedOwner()
    const invalid = await postJson(
      base(workspace.id),
      emailBlock('sem-arroba'),
      user.cookie,
    )
    expect(invalid.status).toBeGreaterThanOrEqual(400)
    expect(invalid.status).toBeLessThan(500)

    const anonymous = await getJson(base(workspace.id))
    expect(anonymous.status).toBe(401)
  })
})
