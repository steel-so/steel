import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { CrmStickyNoteRepository } from '../crm-sticky-note.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmStickyNoteRepository', () => {
  it('should list, find, update and delete scoped to the workspace', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    const note = expectOk(
      await CrmStickyNoteRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
      }),
    )
    expectOk(
      await CrmStickyNoteRepository.create({
        workspaceId: other.id,
        createdById: user.id,
      }),
    )

    const list = expectOk(
      await CrmStickyNoteRepository.listByWorkspace(workspace.id),
    )
    expect(list.map((n) => n.id)).toEqual([note.id])

    expect(
      expectOk(await CrmStickyNoteRepository.findById(note.id, workspace.id))
        .id,
    ).toBe(note.id)
    expectErr(
      await CrmStickyNoteRepository.findById(note.id, other.id),
      'RESOURCE_NOT_FOUND',
    )

    const updated = expectOk(
      await CrmStickyNoteRepository.update(note.id, { color: 'RED' }),
    )
    expect(updated.color).toBe('RED')

    expectOk(await CrmStickyNoteRepository.delete(note.id))
    expect(
      expectOk(await CrmStickyNoteRepository.listByWorkspace(workspace.id)),
    ).toHaveLength(0)
  })
})
