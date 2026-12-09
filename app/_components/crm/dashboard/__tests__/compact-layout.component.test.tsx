import { describe, expect, it } from 'vitest'
import {
  COMPACT_BELOW_PX,
  compactLayout,
  findFreeSlot,
  isCompactWidth,
} from '@/app/_components/crm/dashboard/compact-layout'

const kpi = (id: string, x: number, y: number) => ({
  id,
  type: 'CHART' as const,
  config: { chartType: 'aggregate' },
  x,
  y,
  h: 4,
})
const chart = (id: string, x: number, y: number, h = 6) => ({
  id,
  type: 'CHART' as const,
  config: { chartType: 'pie' },
  x,
  y,
  h,
})

describe('compactLayout', () => {
  it('is compact only below the breakpoint', () => {
    expect(isCompactWidth(COMPACT_BELOW_PX - 1)).toBe(true)
    expect(isCompactWidth(COMPACT_BELOW_PX)).toBe(false)
    expect(isCompactWidth(0)).toBe(false)
  })

  it('puts numbers two per row and charts on a row of their own', () => {
    const layout = compactLayout([
      chart('c2', 4, 4),
      kpi('k3', 6, 0),
      kpi('k1', 0, 0),
      kpi('k2', 3, 0),
      chart('c1', 0, 4),
    ])
    const at = (id: string) => layout.find((item) => item.i === id)
    expect(at('k1')).toMatchObject({ x: 0, y: 0, w: 6, h: 4 })
    expect(at('k2')).toMatchObject({ x: 6, y: 0, w: 6 })
    expect(at('k3')).toMatchObject({ x: 0, y: 4, w: 6 })
    expect(at('c1')).toMatchObject({ x: 0, y: 8, w: 12 })
    expect(at('c2')).toMatchObject({ x: 0, y: 16, w: 12 })
  })

  it('gives charts a height their axes and legends fit in', () => {
    const [item] = compactLayout([chart('c1', 0, 0, 3)])
    expect(item.h).toBeGreaterThanOrEqual(8)
    const [tall] = compactLayout([chart('c2', 0, 0, 12)])
    expect(tall.h).toBe(12)
  })
})

describe('findFreeSlot', () => {
  const at = (x: number, y: number, w = 6, h = 7) => ({ x, y, w, h })

  it('starts at the top left of an empty board', () => {
    expect(findFreeSlot([], { w: 6, h: 7 })).toEqual({ x: 0, y: 0 })
  })

  it('puts a second half-width widget beside the first, not below', () => {
    expect(findFreeSlot([at(0, 0)], { w: 6, h: 7 })).toEqual({ x: 6, y: 0 })
  })

  it('goes below when the row is full', () => {
    expect(findFreeSlot([at(0, 0), at(6, 0)], { w: 6, h: 7 })).toEqual({
      x: 0,
      y: 7,
    })
  })

  it('does not overflow the grid with a full-width widget', () => {
    expect(findFreeSlot([at(0, 0, 4, 3)], { w: 12, h: 3 })).toEqual({
      x: 0,
      y: 3,
    })
  })
})
