import type { Layout } from 'react-grid-layout'
import type { CrmDashboardWidgetDTO } from '@/types/crm-dashboard'

/** Below this container width (px) the 12-column grid stops being legible. */
export const COMPACT_BELOW_PX = 640

const FULL = 12
const HALF = 6
const KPI_ROWS = 4
const CHART_MIN_ROWS = 8
const TABLE_MIN_ROWS = 8

export function isCompactWidth(width: number): boolean {
  return width > 0 && width < COMPACT_BELOW_PX
}

function isKpi(widget: Pick<CrmDashboardWidgetDTO, 'type' | 'config'>) {
  if (widget.type !== 'CHART') return false
  const { chartType, calculated } = widget.config as {
    chartType?: unknown
    calculated?: { trend?: unknown }
  }
  return (
    chartType === 'aggregate' ||
    (chartType === 'calculated' && !calculated?.trend)
  )
}

/**
 * Phone layout of a dashboard: the widgets in reading order (top to bottom,
 * left to right), the numbers two per row and everything else on a full
 * row, with a height the charts need for their axes and legends.
 */
export function compactLayout(
  widgets: Pick<
    CrmDashboardWidgetDTO,
    'id' | 'type' | 'config' | 'x' | 'y' | 'h'
  >[],
): Layout {
  const ordered = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x)
  const layout: Layout[number][] = []
  let y = 0
  let column = 0
  let rowHeight = 0
  const closeRow = () => {
    y += rowHeight
    column = 0
    rowHeight = 0
  }

  for (const widget of ordered) {
    if (isKpi(widget)) {
      layout.push({
        i: widget.id,
        x: column * HALF,
        y,
        w: HALF,
        h: KPI_ROWS,
      })
      rowHeight = KPI_ROWS
      column += 1
      if (column === 2) closeRow()
      continue
    }
    if (column > 0) closeRow()
    const minRows = widget.type === 'CHART' ? CHART_MIN_ROWS : TABLE_MIN_ROWS
    const h = Math.max(widget.h, minRows)
    layout.push({ i: widget.id, x: 0, y, w: FULL, h })
    y += h
  }
  return layout
}

/**
 * First free spot (top to bottom, left to right) for a new widget of size
 * `w` × `h` on a `cols`-wide grid, so widgets fill the width instead of
 * stacking in the left column.
 */
export function findFreeSlot(
  widgets: Pick<CrmDashboardWidgetDTO, 'x' | 'y' | 'w' | 'h'>[],
  size: { w: number; h: number },
  cols = FULL,
): { x: number; y: number } {
  const w = Math.min(size.w, cols)
  const collides = (x: number, y: number) =>
    widgets.some(
      (o) => x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + size.h > o.y,
    )
  const bottom = widgets.reduce((max, o) => Math.max(max, o.y + o.h), 0)
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + w <= cols; x++) {
      if (!collides(x, y)) return { x, y }
    }
  }
  return { x: 0, y: bottom }
}
