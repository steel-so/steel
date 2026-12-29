import type { PrismaClient } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { restoreWorkspaceSnapshot } from '@/src/lib/queue/workspace-snapshot'

/** A fake transaction that discards every write when the callback throws. */
function fakeClient(requires: Record<string, string> = {}) {
  let committed: string[] = ['old data']
  const delegateNames = ['crmPipeline', 'crmStage']

  const client = {
    $transaction: vi.fn(async (run: (tx: unknown) => Promise<void>) => {
      const written = [...committed]
      const delegate = (name: string) => ({
        createMany: async () => {
          const parent = requires[name]
          if (parent && !written.includes(parent)) {
            throw new Error(`foreign key: ${parent}`)
          }
          written.push(name)
        },
      })
      await run({
        ...Object.fromEntries(delegateNames.map((n) => [n, delegate(n)])),
        crmOpportunity: { deleteMany: async () => undefined },
        workspace: {
          deleteMany: async () => {
            written.length = 0
          },
          create: async ({ data }: { data: { status: string } }) => {
            written.push(`workspace:${data.status}`)
          },
        },
        $executeRawUnsafe: async () => 0,
      })
      committed = written
    }),
  }
  return {
    client: client as unknown as PrismaClient,
    transaction: client.$transaction,
    committed: () => committed,
  }
}

const snapshot = (status = 'ACTIVE') => ({
  workspaceId: 'ws1',
  data: {
    workspace: { id: 'ws1', status },
    crmStage: [{ id: 's1' }],
    crmPipeline: [{ id: 'p1' }],
  },
})

describe('restoreWorkspaceSnapshot()', () => {
  it('replaces the current rows, inserting parents before children', async () => {
    const db = fakeClient({ crmStage: 'crmPipeline' })

    const result = await restoreWorkspaceSnapshot(db.client, snapshot())

    expect(result).toEqual({ tables: 2, rows: 2 })
    expect(db.committed()).toEqual([
      'workspace:ACTIVE',
      'crmPipeline',
      'crmStage',
    ])
  })

  it('changes nothing when a table cannot be restored', async () => {
    const db = fakeClient({ crmStage: 'missing parent' })

    await expect(
      restoreWorkspaceSnapshot(db.client, snapshot()),
    ).rejects.toThrow('crmStage')
    expect(db.committed()).toEqual(['old data'])
  })

  it('refuses a snapshot without the workspace row before purging', async () => {
    const db = fakeClient()

    await expect(
      restoreWorkspaceSnapshot(db.client, {
        workspaceId: 'ws1',
        data: { workspace: null },
      }),
    ).rejects.toThrow('sem o registro do workspace')
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it.each([
    ['DELETING', 'ACTIVE'],
    ['SUSPENDED', 'SUSPENDED'],
  ])('restores a %s workspace as %s', async (from, to) => {
    const db = fakeClient()

    await restoreWorkspaceSnapshot(db.client, snapshot(from))

    expect(db.committed()[0]).toBe(`workspace:${to}`)
  })
})
