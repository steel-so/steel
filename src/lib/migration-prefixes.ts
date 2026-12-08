/**
 * Guard for the Prisma migration folders: two folders sharing the same
 * 14-digit timestamp prefix apply in alphabetical order of the whole name, so
 * an order that nobody chose. Twelve prefixes already repeat in history and
 * were applied that way on homologação and production; renaming them would
 * break `_prisma_migrations`. Any other repeat is a mistake.
 *
 * Pure (no I/O) so the CI script and the unit test read the same rule.
 */

/**
 * The legacy repeats, with how many folders each prefix has today. A new
 * folder on one of these prefixes raises the count and fails the check.
 */
export const LEGACY_DUPLICATE_PREFIXES: Readonly<Record<string, number>> = {
  '20261015113509': 2,
  '20261021120000': 2,
  '20261029154114': 2,
  '20261030120000': 3,
  '20261030140740': 2,
  '20261031020000': 2,
  '20261031140000': 4,
  '20261031190000': 3,
  '20261111150000': 2,
  '20261113120000': 3,
  '20261113150000': 2,
  '20261119150000': 5,
}

const FOLDER = /^(\d{14})_[a-z0-9_]+$/i

export function migrationPrefix(folder: string): string | null {
  return FOLDER.exec(folder)?.[1] ?? null
}

export interface MigrationPrefixViolation {
  prefix: string
  folders: string[]
  reason: string
}

export function findMigrationPrefixViolations(
  folders: readonly string[],
  allowed: Readonly<Record<string, number>> = LEGACY_DUPLICATE_PREFIXES,
): MigrationPrefixViolation[] {
  const byPrefix = new Map<string, string[]>()
  for (const folder of folders) {
    const prefix = migrationPrefix(folder)
    if (!prefix) continue
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), folder])
  }

  const violations: MigrationPrefixViolation[] = []
  for (const [prefix, group] of byPrefix) {
    if (group.length < 2) continue
    const limit = allowed[prefix]
    if (limit === undefined) {
      violations.push({
        prefix,
        folders: group.sort(),
        reason: 'the prefix is already used by another migration',
      })
    } else if (group.length > limit) {
      violations.push({
        prefix,
        folders: group.sort(),
        reason: `a legacy prefix allows ${limit} folders, found ${group.length}`,
      })
    }
  }
  return violations.sort((a, b) => a.prefix.localeCompare(b.prefix))
}

export function formatMigrationPrefixViolations(
  violations: readonly MigrationPrefixViolation[],
): string {
  return violations
    .map(
      (item) =>
        `${item.prefix}: ${item.reason}\n${item.folders.map((folder) => `  - ${folder}`).join('\n')}`,
    )
    .join('\n')
}
