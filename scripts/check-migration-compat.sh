#!/usr/bin/env bash
# Fails when a new migration would break the previous version of the app, which
# keeps serving during the deploy and comes back on a rollback (expand/contract,
# see the ADR at the top of .github/workflows/cd.yml).
#
#   scripts/check-migration-compat.sh <base-sha>
#
# A contract step, shipped after no running version needs the old shape, says so
# in the migration itself: `-- contract-phase: <reason>`.
set -euo pipefail

base="${1:?usage: check-migration-compat.sh <base-sha>}"
failed=0

while IFS= read -r file; do
  [[ -n "$file" ]] || continue
  grep -q -- '-- contract-phase:' "$file" && continue
  # One statement per line, comments removed.
  statements=$(sed 's/--.*$//' "$file" | tr '\n' ' ' | tr ';' '\n')
  bad=$(
    grep -iE 'DROP +(TABLE|COLUMN|TYPE)|RENAME +(TO|COLUMN|VALUE)|SET +NOT +NULL|ALTER +COLUMN +[^ ]+ +(SET +DATA +)?TYPE' <<<"$statements" || true
    grep -iE 'ADD +COLUMN .*NOT +NULL' <<<"$statements" | grep -viE 'DEFAULT|GENERATED' || true
  )
  if [[ -n "$bad" ]]; then
    echo "::error file=${file}::not compatible with the previous version:"
    printf '%s\n' "$bad" | sed 's/^ */  /' | cut -c1-200
    failed=1
  fi
done < <(git diff --name-only --diff-filter=A "$base" HEAD -- 'prisma/migrations/*/migration.sql')

exit "$failed"
