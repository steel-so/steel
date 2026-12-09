import { describe, expect, it } from 'vitest'
import {
  buildGridColumns,
  DATA_COL_WIDTH,
  type GridColumn,
  PRIMARY_COL_WIDTH,
} from '@/app/_components/crm/table/grid'
import type { Lookups } from '@/src/hooks/use-crm-workspace-lookups'

const EMPTY = {
  users: {},
  companies: {},
  people: {},
  opportunities: {},
  pipelines: {},
  stages: {},
  products: {},
}
const LOOKUPS: Lookups = {
  maps: EMPTY,
  options: {
    users: [],
    companies: [],
    people: [],
    opportunities: [],
    pipelines: [],
    stages: [],
    products: [],
  },
}

describe('buildGridColumns sizing', () => {
  it('gives the primary column more room than the other data columns', () => {
    const cols: GridColumn[] = [
      { key: 'title', header: 'Título', kind: 'text', primary: true },
      { key: 'status', header: 'Status', kind: 'text' },
    ]
    const [title, status] = buildGridColumns<{ id: string }>(cols, LOOKUPS)
    expect(title.size).toBe(PRIMARY_COL_WIDTH)
    expect(status.size).toBe(DATA_COL_WIDTH)
    expect(PRIMARY_COL_WIDTH).toBeGreaterThan(DATA_COL_WIDTH)
  })
})
