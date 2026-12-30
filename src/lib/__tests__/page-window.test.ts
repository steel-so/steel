import { describe, expect, it } from 'vitest'
import {
  appendPage,
  PAGE_MAX,
  pageLimiterKey,
  pageUrl,
  parsePageWindow,
  toQueryWindow,
} from '../page-window'

const parse = (query: string) => parsePageWindow(new URLSearchParams(query))

describe('parsePageWindow', () => {
  it('asks for the whole list when there is no valid limit', () => {
    for (const query of ['', 'limit=0', 'limit=-1', 'limit=abc']) {
      expect(parse(query)).toBeNull()
    }
    expect(toQueryWindow(null)).toBeUndefined()
  })

  it('caps the limit and reads one row past the page', () => {
    const page = parse('limit=999999&offset=20')

    expect(page).toEqual({ limit: PAGE_MAX, offset: 20 })
    expect(toQueryWindow(page)).toEqual({ skip: 20, take: PAGE_MAX + 1 })
  })
})

describe('pageLimiterKey', () => {
  it('charges only the following pages to their own quota', () => {
    expect(pageLimiterKey('u1', null)).toBe('user:u1')
    expect(pageLimiterKey('u1', { limit: 10, offset: 0 })).toBe('user:u1')
    expect(pageLimiterKey('u1', { limit: 10, offset: 10 })).toBe('pages:u1')
  })
})

describe('page helpers', () => {
  it('keeps the query string of the list', () => {
    expect(pageUrl('/a', 0)).toBe(`/a?limit=${PAGE_MAX}&offset=0`)
    expect(pageUrl('/a?q=1', 5)).toBe(`/a?q=1&limit=${PAGE_MAX}&offset=5`)
  })

  it('does not repeat a row that moved between pages', () => {
    expect(
      appendPage([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]),
    ).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  })
})
