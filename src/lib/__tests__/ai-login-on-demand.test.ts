import type { PrismaClient } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { routeByScope } from '@/src/lib/ai/tenant-client'
import { runAsSystem, runReadOnly, runTenantWrite } from '@/src/lib/db-scope'

const named = (name: string) => ({ name }) as unknown as PrismaClient
const nameOf = (client: PrismaClient) =>
  (client as unknown as { name: string }).name
const scope = { workspaceId: 'ws1', userId: 'u1', label: 'tool' }

describe('routeByScope', () => {
  it('should ask for a login only inside a tool that uses it', async () => {
    const read = vi.fn(() => named('read'))
    const write = vi.fn(() => named('write'))
    const client = routeByScope(named('app'), { read, write })

    expect(nameOf(client)).toBe('app')
    expect(await runAsSystem(async () => nameOf(client))).toBe('app')
    expect(read).not.toHaveBeenCalled()

    expect(await runReadOnly(scope, async () => nameOf(client))).toBe('read')
    expect(write).not.toHaveBeenCalled()
    expect(await runTenantWrite(scope, async () => nameOf(client))).toBe(
      'write',
    )
  })

  it('should stay on the app where a login is missing', async () => {
    const client = routeByScope(named('app'), {})
    expect(await runReadOnly(scope, async () => nameOf(client))).toBe('app')
  })
})
