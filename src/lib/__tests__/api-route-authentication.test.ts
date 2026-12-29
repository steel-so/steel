import { readdirSync } from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Every handler of the protected API trees is imported and called with no
// session and no bearer token: it must answer 401 before touching anything
// else. A new route is picked up automatically, so it cannot ship without
// authentication.

// The real wrapper loads `@axiomhq/nextjs`, which only works inside a Next
// server.
vi.mock('@/lib/axiom/server', async () => ({
  logger: (await import('@/lib/axiom/logger')).logger,
  withAxiom: (handler: unknown) => handler,
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))

import { unauthorized } from '@/src/errors'
import { getAuthSession } from '@/src/lib/auth-session'
import { err } from '@/src/lib/result'

const PROTECTED_TREES = ['workspaces', 'admin', 'users', 'v1']
/** Where a CLI gets its token: anonymous by design. */
const ANONYMOUS_PREFIX = path.join('v1', 'auth', path.sep)
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

const apiRoot = path.resolve(__dirname, '../../../app/api')

const routeFiles = PROTECTED_TREES.flatMap((tree) =>
  readdirSync(path.join(apiRoot, tree), { recursive: true, encoding: 'utf8' })
    .filter((file) => path.basename(file) === 'route.ts')
    .map((file) => path.join(tree, file))
    .filter((file) => !file.startsWith(ANONYMOUS_PREFIX)),
).sort()

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>

beforeEach(() => {
  vi.mocked(getAuthSession).mockResolvedValue(
    err(unauthorized('Não autenticado')),
  )
})

describe('API routes without credentials', { timeout: 60_000 }, () => {
  it('finds the route files of every protected tree', () => {
    for (const tree of PROTECTED_TREES) {
      expect(routeFiles.some((file) => file.startsWith(tree))).toBe(true)
    }
  })

  it.each(routeFiles)('%s answers 401 on every method', async (file) => {
    const route: Partial<Record<(typeof METHODS)[number], Handler>> =
      await import(/* @vite-ignore */ path.join(apiRoot, file))
    const methods = METHODS.filter((method) => route[method])
    expect(methods).not.toHaveLength(0)

    for (const method of methods) {
      const request = new NextRequest(`http://localhost/api/${file}`, {
        method,
      })
      const response = await route[method]?.(request, {
        params: Promise.resolve({ id: 'ws-1' }),
      })
      expect(`${method} ${response?.status}`).toBe(`${method} 401`)
    }
  })
})
