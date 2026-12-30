import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** `pnpm restore:full` and `pnpm restore:workspace`, run as the operator does. */

const mocks = vi.hoisted(() => ({
  execFile: vi.fn(),
  disconnect: vi.fn(),
  fetchLocal: vi.fn(),
  fetchOffsite: vi.fn(),
  restoreSnapshot: vi.fn(),
  restoreFiles: vi.fn(),
  readManifest: vi.fn(),
}))

vi.mock('node:child_process', () => ({ execFile: mocks.execFile }))
vi.mock('node:fs/promises', () => ({
  mkdtemp: vi.fn(async () => '/tmp/steel-restore-x'),
  writeFile: vi.fn(async () => undefined),
  rm: vi.fn(async () => undefined),
}))
vi.mock('@/lib/env/server', () => ({
  DATABASE_URL: 'postgresql://steel:s3cret@db/steel',
}))
vi.mock('@/src/lib/ai/database-access', () => ({
  ensureAiDatabaseRoles: vi.fn(),
  restoreAiDatabaseGrants: vi.fn(),
}))
vi.mock('@/src/lib/prisma', () => ({
  prisma: { $disconnect: mocks.disconnect },
}))
vi.mock('@/src/lib/queue/database-restore', () => ({
  fetchAndDecryptBackup: mocks.fetchLocal,
  fetchAndDecryptOffsiteBackup: mocks.fetchOffsite,
}))
vi.mock('@/src/lib/queue/workspace-snapshot', () => ({
  restoreWorkspaceSnapshot: mocks.restoreSnapshot,
}))
vi.mock('@/src/lib/queue/workspace-file-archive', () => ({
  readWorkspaceFilesManifest: mocks.readManifest,
  restoreWorkspaceFiles: mocks.restoreFiles,
}))
vi.mock('@/src/lib/storage/offsite-backup', () => ({
  getOffsiteConfig: vi.fn(() => null),
  listOffsiteObjects: vi.fn(),
}))

type Done = (error: Error | null, result?: unknown) => void

const originalArgv = process.argv
let output: string[]

async function run(script: 'full' | 'workspace', args: string[]) {
  process.argv = ['node', script, ...args]
  vi.resetModules()
  if (script === 'full') await import('@/scripts/restore-full-backup')
  else await import('@/scripts/restore-workspace-backup')
  await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalled())
}

const pgRestoreRuns = () =>
  mocks.execFile.mock.calls
    .map((call) => call[1] as string[])
    .filter((args) => !args.includes('--version'))

beforeEach(() => {
  vi.clearAllMocks()
  output = []
  for (const method of ['log', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((message: string) => {
      output.push(message)
    })
  }
  mocks.execFile.mockImplementation(
    (_cmd: string, _args: string[], done: Done) => done(null, {}),
  )
  mocks.fetchLocal.mockResolvedValue({
    buffer: Buffer.from('PGDMP'),
    backup: { scope: 'FULL', filesKey: null },
  })
})

afterEach(() => {
  process.argv = originalArgv
  process.exitCode = 0
  vi.restoreAllMocks()
})

describe('restore:full', () => {
  it('restores into the --target database, not the live one', async () => {
    await run('full', ['bk-1', '--target=postgresql://scratch/db'])

    expect(pgRestoreRuns()).toHaveLength(1)
    expect(pgRestoreRuns()[0]).toEqual(
      expect.arrayContaining(['--clean', '-d', 'postgresql://scratch/db']),
    )
    expect(pgRestoreRuns()[0].join(' ')).not.toContain('@db/steel')
  })

  it('reads the off-site copy with --offsite, never the local one', async () => {
    mocks.fetchOffsite.mockResolvedValue({
      buffer: Buffer.from('PGDMP'),
      key: 'full/bk-1.dump.enc',
    })

    await run('full', ['bk-1', '--offsite'])

    expect(mocks.fetchOffsite).toHaveBeenCalledWith('bk-1')
    expect(mocks.fetchLocal).not.toHaveBeenCalled()
    expect(pgRestoreRuns()).toHaveLength(1)
  })

  it('refuses a workspace backup without running pg_restore', async () => {
    mocks.fetchLocal.mockResolvedValue({
      buffer: Buffer.from('{}'),
      backup: { scope: 'WORKSPACE' },
    })

    await run('full', ['bk-1'])

    expect(pgRestoreRuns()).toHaveLength(0)
    expect(process.exitCode).toBe(1)
  })

  it('does nothing without a backup id', async () => {
    await run('full', [])

    expect(mocks.fetchLocal).not.toHaveBeenCalled()
    expect(pgRestoreRuns()).toHaveLength(0)
    expect(process.exitCode).toBe(1)
  })

  it('hides the database password when pg_restore fails', async () => {
    mocks.execFile.mockImplementation(
      (_cmd: string, args: string[], done: Done) =>
        args.includes('--version')
          ? done(null, {})
          : done(new Error(`Command failed: pg_restore ${args.join(' ')}`)),
    )

    await run('full', ['bk-1'])

    expect(output.join('\n')).toContain('steel:****@db')
    expect(output.join('\n')).not.toContain('s3cret')
    expect(process.exitCode).toBe(1)
  })
})

describe('restore:workspace', () => {
  const snapshot = { workspaceId: 'ws1', data: { workspace: { id: 'ws1' } } }

  beforeEach(() => {
    mocks.fetchLocal.mockResolvedValue({
      buffer: Buffer.from(JSON.stringify(snapshot)),
      backup: { scope: 'WORKSPACE', filesKey: 'manifest' },
    })
    mocks.readManifest.mockResolvedValue({ files: [], missingLegacyKeys: 0 })
    mocks.restoreSnapshot.mockResolvedValue({ tables: 1, rows: 1 })
    mocks.restoreFiles.mockResolvedValue({
      planned: 0,
      restored: 0,
      bytes: 0,
      byBucket: {},
    })
  })

  it('writes nothing on --dry-run', async () => {
    await run('workspace', ['bk-1', '--dry-run'])

    expect(mocks.restoreSnapshot).not.toHaveBeenCalled()
    expect(mocks.restoreFiles.mock.calls).toEqual([
      [{ manifest: expect.anything(), dryRun: true }],
    ])
  })

  it('leaves the database alone with --files-only', async () => {
    await run('workspace', ['bk-1', '--files-only'])

    expect(mocks.restoreSnapshot).not.toHaveBeenCalled()
    expect(mocks.restoreFiles).toHaveBeenCalledTimes(1)
  })

  it('refuses a FULL backup', async () => {
    mocks.fetchLocal.mockResolvedValue({
      buffer: Buffer.from('PGDMP'),
      backup: { scope: 'FULL' },
    })

    await run('workspace', ['bk-1'])

    expect(mocks.restoreSnapshot).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })
})
