import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { AiDigestSettingRepository } from '../ai-digest-setting.repository'

describe('AiDigestSettingRepository', () => {
  it('upserts the channels per user and workspace', async () => {
    const [workspace, user, other] = await Promise.all([
      seedWorkspace(),
      seedUser(),
      seedUser(),
    ])
    expect(
      expectOk(await AiDigestSettingRepository.find(workspace.id, user.id)),
    ).toBeNull()

    const created = expectOk(
      await AiDigestSettingRepository.upsert(workspace.id, user.id, {
        email: false,
      }),
    )
    expect(created).toMatchObject({
      inApp: true,
      email: false,
      lastSentOn: null,
    })

    const updated = expectOk(
      await AiDigestSettingRepository.upsert(workspace.id, user.id, {
        inApp: false,
      }),
    )
    expect(updated).toMatchObject({
      id: created.id,
      inApp: false,
      email: false,
    })

    await AiDigestSettingRepository.upsert(workspace.id, other.id, {
      inApp: true,
    })
    const rows = expectOk(
      await AiDigestSettingRepository.listByWorkspace(workspace.id),
    )
    expect(rows.map((row) => row.userId).sort()).toEqual(
      [user.id, other.id].sort(),
    )
    expect(
      expectOk(await AiDigestSettingRepository.find(workspace.id, user.id))?.id,
    ).toBe(created.id)
  })

  it('marks the local day sent, creating the row when missing', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const first = expectOk(
      await AiDigestSettingRepository.markSent(
        workspace.id,
        user.id,
        '2026-10-18',
      ),
    )
    expect(first).toMatchObject({
      inApp: true,
      email: true,
      lastSentOn: '2026-10-18',
    })
    const second = expectOk(
      await AiDigestSettingRepository.markSent(
        workspace.id,
        user.id,
        '2026-10-19',
      ),
    )
    expect(second).toMatchObject({ id: first.id, lastSentOn: '2026-10-19' })
  })
})
