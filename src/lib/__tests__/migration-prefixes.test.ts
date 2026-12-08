import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  findMigrationPrefixViolations,
  formatMigrationPrefixViolations,
  LEGACY_DUPLICATE_PREFIXES,
  migrationPrefix,
} from '../migration-prefixes'

describe('migrationPrefix', () => {
  it('should read the 14-digit timestamp', () => {
    expect(migrationPrefix('20261226100000_crm_reports_core')).toBe(
      '20261226100000',
    )
  })

  it('should ignore what is not a migration folder', () => {
    expect(migrationPrefix('migration_lock.toml')).toBeNull()
    expect(migrationPrefix('20260218173213')).toBeNull()
  })
})

describe('findMigrationPrefixViolations', () => {
  it('should accept unique prefixes', () => {
    expect(
      findMigrationPrefixViolations(['20261201100000_a', '20261202100000_b']),
    ).toEqual([])
  })

  it('should reject a new folder that reuses a prefix', () => {
    const violations = findMigrationPrefixViolations([
      '20261201100000_a',
      '20261201100000_b',
    ])
    expect(violations).toEqual([
      {
        prefix: '20261201100000',
        folders: ['20261201100000_a', '20261201100000_b'],
        reason: 'the prefix is already used by another migration',
      },
    ])
  })

  it('should allow a legacy prefix up to its current size', () => {
    expect(
      findMigrationPrefixViolations([
        '20261015113509_campaign_update_site_destinations',
        '20261015113509_site_blog_collections',
      ]),
    ).toEqual([])
  })

  it('should reject one more folder on a legacy prefix', () => {
    const violations = findMigrationPrefixViolations([
      '20261015113509_campaign_update_site_destinations',
      '20261015113509_site_blog_collections',
      '20261015113509_something_new',
    ])
    expect(violations).toHaveLength(1)
    expect(violations[0].reason).toContain('allows 2 folders, found 3')
  })

  it('should print every offending folder', () => {
    const text = formatMigrationPrefixViolations(
      findMigrationPrefixViolations(['20261201100000_a', '20261201100000_b']),
    )
    expect(text).toContain('20261201100000')
    expect(text).toContain('  - 20261201100000_b')
  })
})

describe('the real prisma/migrations folder', () => {
  const dir = join(process.cwd(), 'prisma', 'migrations')
  const folders = readdirSync(dir).filter((entry) =>
    statSync(join(dir, entry)).isDirectory(),
  )

  it('should hold no duplicated prefix beyond the legacy allowlist', () => {
    expect(findMigrationPrefixViolations(folders)).toEqual([])
  })

  it('should keep the allowlist at exactly the twelve legacy prefixes', () => {
    expect(Object.keys(LEGACY_DUPLICATE_PREFIXES)).toHaveLength(12)
    const counts = new Map<string, number>()
    for (const folder of folders) {
      const prefix = migrationPrefix(folder)
      if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1)
    }
    const repeated = Array.from(counts)
      .filter(([, count]) => count > 1)
      .sort(([a], [b]) => a.localeCompare(b))
    expect(Object.fromEntries(repeated)).toEqual(LEGACY_DUPLICATE_PREFIXES)
  })
})
