import { describe, expect, it } from 'vitest'
import { providerFailureMessage } from '../ai/provider-failure'

describe('providerFailureMessage()', () => {
  it('should say the model was refused on 401, 403 and 404', () => {
    for (const status of [401, 403, 404]) {
      const text = providerFailureMessage({ status }, 'generic')
      expect(text).toContain('recusou o modelo')
    }
  })

  it('should say the model was refused when the org must be verified', () => {
    const cause = new Error('Your organization must be verified to stream')
    expect(providerFailureMessage(cause, 'generic')).toContain('recusou')
  })

  it('should keep the generic text for other failures', () => {
    const cause = new Error('socket hang up')
    expect(providerFailureMessage(cause, 'generic')).toBe('generic')
    expect(providerFailureMessage({ status: 500 }, 'generic')).toBe('generic')
  })
})
