import { describe, expect, it } from 'vitest'
import {
  keywordFromApollo,
  keywordToApollo,
  locationFromApollo,
  locationToApollo,
} from '../integrations/apollo-translate'

describe('apollo-translate', () => {
  it('translates the country of a location to English', () => {
    expect(locationToApollo('Santos, Brasil')).toBe('Santos, Brazil')
    expect(locationToApollo('Brasil')).toBe('Brazil')
    expect(locationToApollo('Nova York, Estados Unidos')).toBe(
      'Nova York, United States',
    )
  })

  it('ignores case and accents when matching a country', () => {
    expect(locationToApollo('canada')).toBe('Canada')
    expect(locationToApollo('MEXICO')).toBe('Mexico')
  })

  it('keeps a location already in English and unknown places untouched', () => {
    expect(locationToApollo('São Paulo, Brazil')).toBe('São Paulo, Brazil')
    expect(locationToApollo('Santos')).toBe('Santos')
  })

  it('shows an Apollo location in Portuguese', () => {
    expect(locationFromApollo('São Paulo, Brazil')).toBe('São Paulo, Brasil')
    expect(locationFromApollo('United States')).toBe('Estados Unidos')
  })

  it('translates catalog keywords and leaves custom ones as typed', () => {
    expect(keywordToApollo('saúde')).toBe('healthcare')
    expect(keywordToApollo('Saude')).toBe('healthcare')
    expect(keywordToApollo(' Health Care ')).toBe('Health Care')
  })

  it('shows catalog keywords in Portuguese', () => {
    expect(keywordFromApollo('healthcare')).toBe('saúde')
    expect(keywordFromApollo('Health Care')).toBe('Health Care')
  })
})
