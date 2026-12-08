import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  findMigrationPrefixViolations,
  formatMigrationPrefixViolations,
} from '../src/lib/migration-prefixes'

/**
 * Fails when a migration folder reuses the timestamp prefix of another one,
 * except for the twelve legacy repeats already applied everywhere (see
 * `LEGACY_DUPLICATE_PREFIXES` and docs/architecture/migracoes.md).
 *
 *   pnpm migrations:check
 *
 * Run in CI by the "Lint & Type Check" job. Never rename an old folder to
 * silence it: that breaks `_prisma_migrations`. Give the new one a fresh
 * timestamp instead.
 */
const migrationsDir = join(__dirname, '..', 'prisma', 'migrations')

const folders = readdirSync(migrationsDir).filter((entry) =>
  statSync(join(migrationsDir, entry)).isDirectory(),
)
const violations = findMigrationPrefixViolations(folders)

if (violations.length > 0) {
  console.error(
    `Duplicated migration timestamp prefix:\n${formatMigrationPrefixViolations(violations)}\n\nGive the new migration a unique timestamp (pnpm prisma migrate dev --name <slug>).`,
  )
  process.exit(1)
}
console.log(`Migration prefixes OK (${folders.length} folders).`)
