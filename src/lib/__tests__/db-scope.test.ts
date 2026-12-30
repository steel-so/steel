import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/logger', () => ({ logger: { error: vi.fn() } }))

import {
  guardOperation,
  isReadOnlyScope,
  isReadOperation,
  ReadOnlyScopeError,
  runAsSystem,
  runReadOnly,
} from '../db-scope'

const SCOPE = { workspaceId: 'ws', userId: 'u', label: 't' }
const query = vi.fn(async () => 'done')
const run = async (operation: string, args: unknown = {}) =>
  guardOperation({ model: 'CrmLead', operation, args, query })

beforeEach(() => {
  query.mockClear()
})

describe('read-only database scope', () => {
  it.each([
    'create',
    'createMany',
    'update',
    'updateMany',
    'updateManyAndReturn',
    'upsert',
    'delete',
    'deleteMany',
    'anOperationPrismaMayAddLater',
  ])('should refuse %s inside a read tool only', async (operation) => {
    await expect(runReadOnly(SCOPE, () => run(operation))).rejects.toThrow(
      ReadOnlyScopeError,
    )
    expect(query).not.toHaveBeenCalled()
    await expect(run(operation)).resolves.toBe('done')
  })

  it('should let reads and the bookkeeping of Steel through', async () => {
    await runReadOnly(SCOPE, async () => {
      expect(isReadOnlyScope()).toBe(true)
      await run('findMany')
      await runAsSystem(() => run('create'))
      await expect(run('create')).rejects.toThrow(ReadOnlyScopeError)
    })
    expect(query).toHaveBeenCalledTimes(2)
    expect(isReadOnlyScope()).toBe(false)
  })

  it('should keep the scope of a lazy query started inside it', async () => {
    const lazy = {
      // biome-ignore lint/suspicious/noThenProperty: mimics a Prisma promise
      then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        run('create').then(resolve, reject),
    } as unknown as Promise<unknown>
    await expect(runReadOnly(SCOPE, () => lazy)).rejects.toThrow(
      ReadOnlyScopeError,
    )
    await runReadOnly(SCOPE, () => runAsSystem(() => lazy))
  })

  it.each([
    [
      '$queryRaw',
      { strings: ['SELECT updated_at FROM t WHERE id = ', ''] },
      true,
    ],
    ['$queryRaw', { strings: ['UPDATE t SET a = ', ' RETURNING *'] }, false],
    ['$queryRawUnsafe', ['WITH x AS (DELETE FROM t) SELECT 1'], false],
    ['$queryRaw', { strings: ['SELECT * FROM t FOR UPDATE'] }, false],
    ['$executeRaw', { strings: ["SELECT set_config('a', ", ', true)'] }, true],
    ['$executeRaw', { strings: ['INSERT INTO t VALUES (1)'] }, false],
  ])('should classify raw SQL: %s %j', (operation, args, read) => {
    expect(isReadOperation(operation, args)).toBe(read)
  })
})
