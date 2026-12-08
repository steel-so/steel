import { notFound } from '@/src/errors'
import type { AppError } from '@/src/errors/app-error'
import {
  type IntegrationKind,
  isIntegrationKind,
} from '@/src/lib/integrations/registry'
import { err, ok, type Result } from '@/src/lib/result'

/** `google-business` / `GOOGLE_BUSINESS` in the URL → the registry kind. */
export function parseIntegrationKindParam(
  value: string,
): Result<IntegrationKind, AppError> {
  const normalized = value.toUpperCase().replace(/-/g, '_')
  return isIntegrationKind(normalized)
    ? ok(normalized)
    : err(notFound('Integration'))
}
