import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET as downloadBackup } from '@/app/api/admin/backups/[id]/download/route'
import { POST as createLink } from '@/app/api/admin/backups/[id]/download-link/route'
import { POST as restoreBackup } from '@/app/api/admin/backups/[id]/restore/route'
import {
  GET as listBackups,
  POST as triggerBackup,
} from '@/app/api/admin/backups/route'
import { createFakeUser } from '@/src/__tests__/factories/user.factory'
import { unauthorized } from '@/src/errors'
import { getAuthSession } from '@/src/lib/auth-session'
import {
  enqueueAdminOperation,
  triggerFullBackup,
} from '@/src/lib/queue/database-backup'
import { err, ok } from '@/src/lib/result'
import { getObjectStream } from '@/src/lib/storage/s3'
import { BackupRepository } from '@/src/repositories/backup.repository'
import { UserRepository } from '@/src/repositories/user.repository'

/** Real routes and service: who may reach the database backups. */

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (handler: unknown) => handler,
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/lib/rate-limit', () => ({
  apiLimiter: {},
  consume: vi.fn(async () => ({ ok: true })),
}))
vi.mock('@/src/lib/consent', () => ({
  requireConsent: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/lib/storage/s3', () => ({ getObjectStream: vi.fn() }))
vi.mock('@/src/lib/storage/offsite-backup', () => ({
  getOffsiteConfig: vi.fn(() => null),
}))
vi.mock('@/src/lib/queue/database-backup', () => ({
  enqueueAdminOperation: vi.fn(),
  triggerFullBackup: vi.fn(),
  triggerWorkspaceBackup: vi.fn(),
}))
vi.mock('@/src/repositories/user.repository')
vi.mock('@/src/repositories/backup.repository')
vi.mock('@/src/repositories/workspace.repository')
vi.mock('@/src/repositories/admin-operation.repository')

const url = 'http://localhost/api/admin/backups'
const byId = { params: Promise.resolve({ id: 'bk-1' }) }

const post = (path: string, body: unknown) =>
  new NextRequest(`${url}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })

const endpoints = [
  ['list', () => listBackups(new NextRequest(url), undefined)],
  ['trigger', () => triggerBackup(post('', { scope: 'FULL' }), undefined)],
  ['download link', () => createLink(post('/bk-1/download-link', {}), byId)],
  [
    'download',
    () =>
      downloadBackup(
        new NextRequest(
          `${url}/bk-1/download?exp=9999999999&sig=${'a'.repeat(64)}`,
        ),
        byId,
      ),
  ],
  [
    'restore',
    () =>
      restoreBackup(
        post('/bk-1/restore', {
          confirmSlug: 'acme',
          reason: 'customer asked',
        }),
        byId,
      ),
  ],
] as const

function signedInAs(user: ReturnType<typeof createFakeUser>) {
  vi.mocked(getAuthSession).mockResolvedValue(
    ok({ user }) as unknown as Awaited<ReturnType<typeof getAuthSession>>,
  )
  vi.mocked(UserRepository.findById).mockResolvedValue(ok(user))
}

function expectNothingTouched() {
  expect(BackupRepository.list).not.toHaveBeenCalled()
  expect(BackupRepository.findById).not.toHaveBeenCalled()
  expect(triggerFullBackup).not.toHaveBeenCalled()
  expect(enqueueAdminOperation).not.toHaveBeenCalled()
  expect(getObjectStream).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('/api/admin/backups authorization', () => {
  it.each(endpoints)('%s answers 401 without a session', async (_n, call) => {
    vi.mocked(getAuthSession).mockResolvedValue(err(unauthorized()))

    const response = await call()

    expect(response.status).toBe(401)
    expectNothingTouched()
  })

  describe.each([
    [
      'a regular user',
      { isPlatformAdmin: false, email: 'ana@stratustelecom.com.br' },
    ],
    [
      'a flagged user outside the company domain',
      { isPlatformAdmin: true, email: 'ana@example.com' },
    ],
  ])('%s', (_label, overrides) => {
    it.each(endpoints)('gets 403 on %s', async (_n, call) => {
      signedInAs(createFakeUser(overrides))

      const response = await call()

      expect(response.status).toBe(403)
      expectNothingTouched()
    })
  })
})
