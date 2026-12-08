import { describe, expect, it } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { parseIntegrationKindParam } from '@/src/lib/integrations/route-kind'

describe('parseIntegrationKindParam', () => {
  it('normalizes kebab-case to the registry kind', () => {
    expect(expectOk(parseIntegrationKindParam('google-business'))).toBe(
      'GOOGLE_BUSINESS',
    )
    expect(expectOk(parseIntegrationKindParam('whatsapp'))).toBe('WHATSAPP')
  })

  it('returns not found for unknown kinds', () => {
    expectErr(parseIntegrationKindParam('nope'), 'RESOURCE_NOT_FOUND')
  })
})
