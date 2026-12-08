import { describe, expect, it } from 'vitest'
import { clickRatePercent } from '../crm-email-click-rate'

describe('clickRatePercent', () => {
  it.each([
    [{ delivered: 200, clicked: 25 }, 12.5],
    [{ delivered: 3, clicked: 1 }, 33.3],
    [{ delivered: 10, clicked: 0 }, 0],
    [{ delivered: 0, clicked: 0 }, null],
  ])('should turn %j into %s', (counts, expected) => {
    expect(clickRatePercent(counts)).toBe(expected)
  })
})
