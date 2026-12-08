import { describe, expect, it } from 'vitest'
import {
  customFieldContextKey,
  formatCustomFieldValue,
} from '../crm-campaign/custom-field-values'

describe('campaign custom field values', () => {
  it('should key values by entity and field key', () => {
    expect(customFieldContextKey('PERSON', 'cargo')).toBe('PERSON:cargo')
  })

  it('should format stored values for a message', () => {
    expect(formatCustomFieldValue('TEXT', ' Diretor ')).toBe('Diretor')
    expect(formatCustomFieldValue('NUMBER', 12)).toBe('12')
    expect(formatCustomFieldValue('BOOLEAN', true)).toBe('Sim')
    expect(formatCustomFieldValue('BOOLEAN', false)).toBe('Não')
    expect(formatCustomFieldValue('DATE', '2026-12-08T00:00:00.000Z')).toBe(
      '08/12/2026',
    )
  })

  it('should treat empty values as missing', () => {
    expect(formatCustomFieldValue('TEXT', null)).toBeNull()
    expect(formatCustomFieldValue('TEXT', '  ')).toBeNull()
  })
})
