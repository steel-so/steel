import { createHash } from 'node:crypto'
import type { Job } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Real encryption: what the backup job stores is what the restore reads. */

const OLD_SECRET = '1:old-secret-old-secret-old-secret-0001'
const NEW_SECRET = '2:new-secret-new-secret-new-secret-0002'
const DUMP = Buffer.from('PGDMP customer-cpf-123.456.789-00')

const mocks = vi.hoisted(() => ({
  secrets: { value: '' },
  backup: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
  putObject: vi.fn(),
  getObject: vi.fn(),
  getOffsiteConfig: vi.fn(),
  getOffsiteObject: vi.fn(),
}))

vi.mock('@/lib/env/server', () => ({
  DATABASE_URL: 'postgresql://db/steel',
  get CONNECTION_SECRETS() {
    return mocks.secrets.value
  },
}))
vi.mock('node:child_process', () => ({
  execFile: (
    _cmd: string,
    _args: string[],
    done: (error: Error | null, result: unknown) => void,
  ) => done(null, { stdout: '', stderr: '' }),
}))
vi.mock('node:fs/promises', () => ({
  mkdtemp: vi.fn(async () => '/tmp/steel-backup-x'),
  readFile: vi.fn(async () => DUMP),
  rm: vi.fn(async () => undefined),
}))
vi.mock('@/src/lib/prisma', () => ({ prisma: { backup: mocks.backup } }))
vi.mock('@/src/lib/storage/s3', () => ({
  ensureBucket: vi.fn(),
  putObject: mocks.putObject,
  getObject: mocks.getObject,
  deleteObject: vi.fn(),
}))
vi.mock('@/src/lib/storage/offsite-backup', () => ({
  getOffsiteConfig: mocks.getOffsiteConfig,
  getOffsiteObject: mocks.getOffsiteObject,
  sha256: (data: Buffer | string) =>
    createHash('sha256').update(data).digest('hex'),
  uploadAndVerifyOffsite: vi.fn(),
  pruneOffsiteObjects: vi.fn(),
}))
vi.mock('@/src/lib/queue/queues', () => ({
  getDatabaseBackupQueue: () => ({ add: vi.fn() }),
}))
vi.mock('@/src/lib/queue/workspace-snapshot', () => ({
  gatherWorkspaceData: vi.fn(),
}))
vi.mock('@/src/lib/queue/workspace-file-archive', () => ({
  archiveWorkspaceFiles: vi.fn(),
  deleteWorkspaceFileArchive: vi.fn(),
}))
vi.mock('@/src/lib/queue/processors/admin-operations', () => ({
  runWorkspaceDeletion: vi.fn(),
  runWorkspaceRestore: vi.fn(),
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

const sha = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex')

/** Fresh module graph, so a changed CONNECTION_SECRETS is parsed again. */
async function load(secrets: string) {
  mocks.secrets.value = secrets
  vi.resetModules()
  const [processor, restore, jobs] = await Promise.all([
    import('@/src/lib/queue/processors/database-backup'),
    import('@/src/lib/queue/database-restore'),
    import('@/src/lib/queue/jobs'),
  ])
  return { ...processor, ...restore, ...jobs }
}

/** Runs the FULL backup job and returns the stored object and its DB row. */
async function takeFullBackup(secrets = OLD_SECRET) {
  const { processDatabaseBackup, DatabaseBackupJob } = await load(secrets)
  await processDatabaseBackup({
    id: 'job-1',
    name: DatabaseBackupJob.RunFullBackup,
    data: {},
  } as unknown as Job)
  const stored = mocks.putObject.mock.calls.at(-1)?.[0].body as string
  const data = mocks.backup.update.mock.calls.at(-1)?.[0].data
  const row = {
    id: 'bk-1',
    scope: 'FULL',
    workspaceId: null,
    filesKey: null,
    status: 'COMPLETED',
    storageKey: data.storageKey as string,
    checksum: data.checksum as string,
  }
  mocks.backup.findUnique.mockResolvedValue(row)
  mocks.getObject.mockResolvedValue(Buffer.from(stored))
  return { stored, row }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.backup.create.mockResolvedValue({ id: 'bk-1' })
  mocks.backup.update.mockResolvedValue({})
  mocks.getOffsiteConfig.mockReturnValue(null)
})

describe('full backup → restore', () => {
  it('stores the dump encrypted and restores the exact bytes', async () => {
    const { stored } = await takeFullBackup()

    expect(stored).not.toContain('customer-cpf')
    expect(stored).not.toContain(DUMP.toString('base64'))
    const { fetchAndDecryptBackup } = await load(OLD_SECRET)
    const restored = await fetchAndDecryptBackup('bk-1')
    expect(restored.buffer.equals(DUMP)).toBe(true)
    expect(restored.backup.scope).toBe('FULL')
  })

  it('still restores an old backup after the secret is rotated', async () => {
    await takeFullBackup(OLD_SECRET)

    const { fetchAndDecryptBackup } = await load(`${NEW_SECRET},${OLD_SECRET}`)
    const restored = await fetchAndDecryptBackup('bk-1')
    expect(restored.buffer.equals(DUMP)).toBe(true)
  })

  it('cannot be read without the secret that encrypted it', async () => {
    await takeFullBackup(OLD_SECRET)

    const { fetchAndDecryptBackup } = await load(NEW_SECRET)
    await expect(fetchAndDecryptBackup('bk-1')).rejects.toThrow()
  })

  it('rejects a tampered stored object', async () => {
    const { stored } = await takeFullBackup()
    const tampered = stored.slice(0, -1) + (stored.endsWith('0') ? '1' : '0')
    mocks.getObject.mockResolvedValue(Buffer.from(tampered))

    const { fetchAndDecryptBackup } = await load(OLD_SECRET)
    await expect(fetchAndDecryptBackup('bk-1')).rejects.toThrow()
  })

  it('rejects content that does not match the recorded checksum', async () => {
    const { row } = await takeFullBackup()
    mocks.backup.findUnique.mockResolvedValue({ ...row, checksum: sha('x') })

    const { fetchAndDecryptBackup } = await load(OLD_SECRET)
    await expect(fetchAndDecryptBackup('bk-1')).rejects.toThrow(
      'Checksum não bate',
    )
  })

  it.each([
    ['unknown', null],
    ['unfinished', { status: 'RUNNING', storageKey: 'k' }],
    ['without a stored object', { status: 'COMPLETED', storageKey: null }],
  ])('refuses an %s backup without reading storage', async (_label, row) => {
    mocks.backup.findUnique.mockResolvedValue(row)

    const { fetchAndDecryptBackup } = await load(OLD_SECRET)
    await expect(fetchAndDecryptBackup('bk-1')).rejects.toThrow()
    expect(mocks.getObject).not.toHaveBeenCalled()
  })
})

describe('restore from the off-site copy', () => {
  async function offsiteCopy() {
    const { stored } = await takeFullBackup()
    mocks.backup.findUnique.mockClear()
    mocks.getOffsiteConfig.mockReturnValue({ bucket: 'offsite' })
    return {
      body: Buffer.from(stored),
      encryptedChecksum: sha(stored),
      plainChecksum: sha(DUMP),
    }
  }

  it('recovers the dump without the backups table', async () => {
    mocks.getOffsiteObject.mockResolvedValue(await offsiteCopy())

    const { fetchAndDecryptOffsiteBackup } = await load(OLD_SECRET)
    const restored = await fetchAndDecryptOffsiteBackup('bk-1')

    expect(restored.buffer.equals(DUMP)).toBe(true)
    expect(restored.key).toBe('full/bk-1.dump.enc')
    expect(mocks.backup.findUnique).not.toHaveBeenCalled()
  })

  it.each([
    ['encryptedChecksum', 'corrompida'],
    ['plainChecksum', 'Checksum não bate'],
  ])('rejects a copy whose %s does not match', async (field, message) => {
    mocks.getOffsiteObject.mockResolvedValue({
      ...(await offsiteCopy()),
      [field]: sha('other'),
    })

    const { fetchAndDecryptOffsiteBackup } = await load(OLD_SECRET)
    await expect(fetchAndDecryptOffsiteBackup('bk-1')).rejects.toThrow(message)
  })

  it('fails clearly when off-site storage is not configured', async () => {
    const { fetchAndDecryptOffsiteBackup } = await load(OLD_SECRET)

    await expect(fetchAndDecryptOffsiteBackup('bk-1')).rejects.toThrow(
      'não configurada',
    )
  })
})
