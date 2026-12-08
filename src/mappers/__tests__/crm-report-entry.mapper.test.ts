import { describe, expect, it } from 'vitest'
import {
  toCrmReportEntryDTO,
  toCrmReportSavedViewDTO,
} from '../crm-report-entry.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')

describe('toCrmReportEntryDTO', () => {
  const entry = (filters: unknown) =>
    ({
      id: 'e1',
      reportKey: 'pipeline',
      name: 'Meu',
      isDefault: true,
      isSystem: false,
      filters,
      createdAt: date,
    }) as never

  it('maps the entry with the definition description', () => {
    expect(
      toCrmReportEntryDTO(entry({ a: 'x', b: 2 }), { description: 'desc' }),
    ).toEqual({
      id: 'e1',
      reportKey: 'pipeline',
      name: 'Meu',
      description: 'desc',
      isDefault: true,
      isSystem: false,
      filters: { a: 'x' },
      createdAt: date.toISOString(),
    })
  })

  it.each([null, 'str', ['a']])('treats %j filters as empty', (filters) => {
    expect(
      toCrmReportEntryDTO(entry(filters), { description: 'd' }).filters,
    ).toEqual({})
  })
})

describe('toCrmReportSavedViewDTO', () => {
  it('maps the saved view', () => {
    expect(
      toCrmReportSavedViewDTO({
        reportKey: 'k',
        filters: { s: 'v' },
        updatedAt: date,
      } as never),
    ).toEqual({
      reportKey: 'k',
      filters: { s: 'v' },
      updatedAt: date.toISOString(),
    })
  })
})
