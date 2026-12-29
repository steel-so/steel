import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'

import { SdKbPortalBrowser } from '../sd-kb-portal-browser'

import { article, summary, WS } from './sd-kb-fixtures'

vi.mock('@/components/editor/kb-viewer', () => ({
  KbRichViewer: () => <div>Conteúdo do artigo</div>,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/servicedesk/knowledge',
}))
const LIST = [
  summary({
    id: 'a1',
    title: 'VPN corporativa',
    viewCount: 9,
    helpfulCount: 4,
  }),
  summary({
    id: 'a2',
    title: 'Rascunho interno',
    status: 'DRAFT',
    visibility: 'INTERNAL',
  }),
]

describe('<SdKbPortalBrowser />', () => {
  it('lists portal articles, opens one and goes back', async () => {
    const onChange = vi.fn()
    mockFetch([
      { match: '/knowledge/categories', data: [] },
      {
        method: 'POST',
        match: '/knowledge/a1/view',
        data: { viewCount: 1, counted: true },
      },
      { match: '/knowledge/a1/related', data: [] },
      { match: /\/knowledge\/a1$/, data: article() },
      { match: /\/servicedesk\/knowledge$/, data: LIST },
    ])
    renderWithQuery(
      <SdKbPortalBrowser workspaceId={WS} onArticleChange={onChange} />,
    )
    expect(await screen.findByText('Como podemos ajudar?')).toBeTruthy()
    fireEvent.click(
      await screen.findByRole('button', { name: /VPN corporativa/ }),
    )
    expect(screen.queryByText('Rascunho interno')).toBeNull()
    expect(onChange).toHaveBeenCalledWith('a1')
    expect(await screen.findByText('Conteúdo do artigo')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('searches only published portal articles', async () => {
    const spy = mockFetch([
      { match: '/knowledge/categories', data: [] },
      { match: '/knowledge/search', data: [] },
      { match: /\/servicedesk\/knowledge$/, data: [] },
    ])
    renderWithQuery(<SdKbPortalBrowser workspaceId={WS} />)
    expect(
      await screen.findByText('Ainda não há artigos publicados no portal.'),
    ).toBeTruthy()
    const box = screen.getByLabelText('Buscar artigos')
    fireEvent.change(box, { target: { value: 'senha' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(
      await screen.findByText(
        'Nenhum artigo encontrado. Se precisar, abra um chamado.',
      ),
    ).toBeTruthy()
    const url = String(
      spy.mock.calls.find(([u]) => String(u).includes('/search'))?.[0],
    )
    expect(url).toContain('status=PUBLISHED')
    expect(url).toContain('visibility=PORTAL')
  })
})
