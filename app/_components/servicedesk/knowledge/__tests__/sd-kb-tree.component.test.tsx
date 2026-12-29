import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { SdKbTree } from '../sd-kb-tree'
import { WS } from './sd-kb-fixtures'

const push = vi.fn()
let pathname = '/acme/servicedesk/knowledge'
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => pathname,
}))

describe('<SdKbTree />', () => {
  it('hides editing controls from readers and shows the empty state', async () => {
    pathname = '/acme/servicedesk/knowledge'
    mockFetch([{ match: /\/servicedesk\/knowledge$/, data: [] }])
    renderWithQuery(
      <SdKbTree
        workspaceId={WS}
        workspaceSlug='acme'
        canEdit={false}
        canCreate={false}
        canDelete={false}
      />,
    )
    expect(await screen.findByText('Nenhum artigo ainda.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Arquivados/ })).toBeNull()
  })
})
