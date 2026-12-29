import { AsyncLocalStorage } from 'node:async_hooks'
import { Prisma } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'

/**
 * What the code running now may do in the database (ADR 0097). An AI read
 * tool runs `read`: the Prisma client refuses its writes, whatever service it
 * goes through. No scope means the application as usual.
 */
interface ReadScope {
  workspaceId: string
  userId: string
  /** The tool, for the log. */
  label: string
}
type DbScope = ({ mode: 'read' } & ReadScope) | { mode: 'system' }

const storage = new AsyncLocalStorage<DbScope>()

export function runReadOnly<T>(scope: ReadScope, fn: () => Promise<T>) {
  // Awaited inside: a Prisma promise only starts when someone awaits it.
  return storage.run({ mode: 'read', ...scope }, async () => await fn())
}

/**
 * Bookkeeping of Steel itself that a read triggers (access log, AI cost, a
 * renewed token). Never for something the user or the model asked for.
 */
export function runAsSystem<T>(fn: () => Promise<T>) {
  return storage.run({ mode: 'system' }, async () => await fn())
}

export function isReadOnlyScope(): boolean {
  return storage.getStore()?.mode === 'read'
}

export function readScopeTenant(): ReadScope | null {
  const scope = storage.getStore()
  return scope?.mode === 'read' ? scope : null
}

const READ_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
])
const RAW_READS = new Set(['$queryRaw', '$queryRawUnsafe'])
const RAW_WRITES = new Set(['$executeRaw', '$executeRawUnsafe'])
const WRITE_SQL =
  /\b(insert\s+into|update\s+\S+\s+(as\s+\w+\s+)?set|delete\s+from|merge\s+into|truncate|alter|create|drop|grant|for\s+(no\s+key\s+)?update)\b/i
const LOCAL_SETTING_SQL = /^\s*select\s+set_config\s*\(/i

function sqlText(args: unknown): string {
  if (Array.isArray(args)) return sqlText(args[0])
  if (typeof args === 'string') return args
  const sql = args as { sql?: string; strings?: readonly string[] } | null
  return sql?.sql ?? sql?.strings?.join('?') ?? ''
}

export function isReadOperation(operation: string, args: unknown): boolean {
  if (READ_OPERATIONS.has(operation)) return true
  if (RAW_READS.has(operation)) return !WRITE_SQL.test(sqlText(args))
  if (RAW_WRITES.has(operation)) return LOCAL_SETTING_SQL.test(sqlText(args))
  return false
}

export class ReadOnlyScopeError extends Error {
  constructor(label: string, target: string) {
    super(`${label} is read-only and tried to run ${target}`)
    this.name = 'ReadOnlyScopeError'
  }
}

interface OperationHook {
  model?: string
  operation: string
  args: unknown
  query: (args: unknown) => Promise<unknown>
}

export function guardOperation({
  model,
  operation,
  args,
  query,
}: OperationHook): Promise<unknown> {
  const scope = storage.getStore()
  if (scope?.mode !== 'read' || isReadOperation(operation, args)) {
    return query(args)
  }
  const target = model ? `${model}.${operation}` : operation
  logger.error('db_scope.write_refused', {
    component: 'DbScope',
    label: scope.label,
    target,
  })
  throw new ReadOnlyScopeError(scope.label, target)
}

export const readOnlyGuard = Prisma.defineExtension({
  name: 'read-only-scope',
  query: { $allOperations: guardOperation as never },
})
