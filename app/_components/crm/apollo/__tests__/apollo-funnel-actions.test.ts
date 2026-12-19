import { describe, expect, it } from 'vitest'
import { APOLLO_ADJUSTMENTS } from '../apollo-funnel-actions'
import { EMPTY_FILTERS } from '../apollo-labels'

const adjust = (id: string) => {
  const found = APOLLO_ADJUSTMENTS.find((item) => item.id === id)
  if (!found) throw new Error(id)
  return found.apply
}

describe('apollo funnel adjustments', () => {
  it('widens by dropping titles and seniorities, and is off when empty', () => {
    const filters = {
      ...EMPTY_FILTERS,
      personTitles: ['Contador'],
      seniorities: ['director'],
    }
    expect(adjust('widen')(filters)).toEqual({
      ...filters,
      personTitles: [],
      seniorities: [],
    })
    expect(adjust('widen')(EMPTY_FILTERS)).toBeNull()
  })

  it('replaces cities by their country and is off without a city', () => {
    const filters = {
      ...EMPTY_FILTERS,
      organizationLocations: ['Santos, Brazil', 'Campinas, Brazil'],
    }
    expect(adjust('country')(filters)?.organizationLocations).toEqual([
      'Brazil',
    ])
    expect(adjust('country')(EMPTY_FILTERS)).toBeNull()
    expect(
      adjust('country')({ ...EMPTY_FILTERS, organizationLocations: ['Brazil'] }),
    ).toBeNull()
  })

  it('asks for e-mails apollo trusts and is off once applied', () => {
    const next = adjust('email')(EMPTY_FILTERS)
    expect(next?.emailStatuses).toEqual(['verified', 'likely to engage'])
    expect(next && adjust('email')(next)).toBeNull()
  })

  it('focuses on decision-level seniorities', () => {
    expect(adjust('roles')(EMPTY_FILTERS)?.seniorities).toEqual([
      'owner',
      'founder',
      'c_suite',
      'partner',
      'director',
    ])
  })
})
