import { describe, expect, it } from 'vitest'
import {
  CrmDashboardSettingsSchema,
  MAX_DASHBOARD_FILTERS,
  parseDashboardSettings,
  UpdateCrmDashboardSchema,
} from '../crm-dashboard.schema'

const SOURCE_FILTER = {
  kind: 'field',
  key: 'source',
  label: 'Campanha',
  field: 'source',
} as const
const PERIOD_FILTER = { kind: 'period', key: 'period', label: 'Período' }

describe('dashboard filters in the settings', () => {
  it('keeps dashboards without filters working', () => {
    expect(CrmDashboardSettingsSchema.parse({ pages: ['A'] })).toEqual({
      pages: ['A'],
    })
    expect(parseDashboardSettings({})).toEqual({ pages: ['Tela 1'] })
  })

  it('accepts period and field filters', () => {
    const parsed = CrmDashboardSettingsSchema.parse({
      pages: ['A'],
      filters: [PERIOD_FILTER, SOURCE_FILTER],
    })
    expect(parsed.filters).toEqual([PERIOD_FILTER, SOURCE_FILTER])
  })

  it('takes up to 6 filters', () => {
    const many = Array.from({ length: MAX_DASHBOARD_FILTERS + 1 }, (_, i) => ({
      ...SOURCE_FILTER,
      key: `f${i}`,
    }))
    expect(
      CrmDashboardSettingsSchema.safeParse({ filters: many }).success,
    ).toBe(false)
    expect(
      CrmDashboardSettingsSchema.safeParse({ filters: many.slice(0, 6) })
        .success,
    ).toBe(true)
  })

  it.each([
    ['an unknown kind', { ...SOURCE_FILTER, kind: 'range' }],
    ['a field filter without field', { kind: 'field', key: 'a', label: 'A' }],
    ['an empty label', { ...SOURCE_FILTER, label: '  ' }],
    ['a key unsafe for the URL', { ...SOURCE_FILTER, key: 'a b&c' }],
    ['an extra key', { ...PERIOD_FILTER, field: 'createdAt' }],
  ])('rejects %s', (_name, filter) => {
    expect(
      CrmDashboardSettingsSchema.safeParse({ filters: [filter] }).success,
    ).toBe(false)
  })

  it('rejects two filters with the same key', () => {
    expect(
      CrmDashboardSettingsSchema.safeParse({
        filters: [SOURCE_FILTER, { ...SOURCE_FILTER, label: 'Outra' }],
      }).success,
    ).toBe(false)
  })

  it('keeps stripping legacy settings keys', () => {
    expect(
      parseDashboardSettings({
        pages: ['A'],
        rotateSeconds: 60,
        filters: [PERIOD_FILTER],
      }),
    ).toEqual({ pages: ['A'], filters: [PERIOD_FILTER] })
  })

  it('drops broken stored filters but keeps the screens', () => {
    expect(
      parseDashboardSettings({ pages: ['A', 'B'], filters: [{ kind: 'x' }] }),
    ).toEqual({ pages: ['A', 'B'] })
  })

  it('accepts filters in the dashboard update', () => {
    expect(
      UpdateCrmDashboardSchema.parse({
        settings: { pages: ['A'], filters: [SOURCE_FILTER] },
      }).settings?.filters,
    ).toEqual([SOURCE_FILTER])
    expect(
      UpdateCrmDashboardSchema.safeParse({
        settings: { pages: ['A'], filters: [{ kind: 'field' }] },
      }).success,
    ).toBe(false)
  })
})
