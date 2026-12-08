import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmStickyNoteRepository } from '../crm-sticky-note.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmStickyNoteRepository', () => {
  it('should create with the default content and color', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])

    const note = expectOk(
      await CrmStickyNoteRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
      }),
    )

    expect(note.color).toBe('YELLOW')
    expect(note.content).toEqual({ type: 'doc', content: [] })
  })

  it('should create with the given content and color', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const content = { type: 'doc', content: [{ type: 'paragraph' }] }

    const note = expectOk(
      await CrmStickyNoteRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
        content,
        color: 'BLUE',
      }),
    )

    expect(note.color).toBe('BLUE')
    expect(note.content).toEqual(content)
  })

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

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmStickyNote, 'findMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmStickyNote, 'findFirst').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmStickyNote, 'create').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmStickyNote, 'update').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmStickyNote, 'delete').mockRejectedValueOnce(boom)

    expectErr(
      await CrmStickyNoteRepository.listByWorkspace('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmStickyNoteRepository.findById('i', 'w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmStickyNoteRepository.create({
        workspaceId: 'w',
        createdById: 'u',
      }),
      'DATABASE_ERROR',
    )
    expectErr(await CrmStickyNoteRepository.update('i', {}), 'DATABASE_ERROR')
    expectErr(await CrmStickyNoteRepository.delete('i'), 'DATABASE_ERROR')
  })
})
