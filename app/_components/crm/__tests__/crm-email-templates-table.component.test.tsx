import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { CrmEmailTemplatesTable } from '../crm-email-templates-table'

const WS = 'ws_1'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/app/_components/crm/table/record-panel', () => ({
  RecordPanel: (props: { record: { name: string } }) => (
    <aside aria-label='Painel do registro'>{props.record.name}</aside>
  ),
}))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => {
  const kinds = [
    'users',
    'companies',
    'people',
    'opportunities',
    'pipelines',
    'stages',
    'products',
  ]
  return {
    useCrmWorkspaceLookups: () => ({
      lookups: {
        maps: Object.fromEntries(kinds.map((kind) => [kind, {}])),
        options: Object.fromEntries(kinds.map((kind) => [kind, []])),
      },
    }),
  }
})

function setup() {
  mockFetch([
    {
      match: '/crm/email-templates',
      data: [
        {
          id: 't1',
          name: 'Newsletter visual',
          kind: 'BUILDER',
          builderDocument: { version: 1, layout: 'newsletter', sections: [] },
        },
        { id: 't2', name: 'HTML antigo', kind: 'LEGACY' },
        {
          id: 't3',
          name: 'Promoção arrastar e soltar',
          kind: 'BUILDER',
          builderDocument: {
            catalog: 'email',
            version: 2,
            rootId: 'root',
            nodes: {},
          },
        },
      ],
    },
  ])
  renderWithQuery(<CrmEmailTemplatesTable workspaceId={WS} slug='acme' />)
}

describe('<CrmEmailTemplatesTable />', () => {
  it('links "Novo template" to the starter gallery', async () => {
    setup()
    await screen.findByText('Newsletter visual')
    expect(
      screen
        .getByText(/novo template/i)
        .closest('a')
        ?.getAttribute('href'),
    ).toBe('/acme/crm/email-templates/new')
  })

  it('opens builder templates in the visual editor', async () => {
    setup()
    fireEvent.click(await screen.findByText('Newsletter visual'))
    expect(push).toHaveBeenCalledWith('/acme/crm/email-templates/t1')
  })

  it('marks drag-and-drop (v2) templates and opens them in the editor', async () => {
    setup()
    const v2 = await screen.findByText('Promoção arrastar e soltar')
    expect(screen.getByText('Arrastar e soltar')).toBeTruthy()
    expect(screen.getByText('Modelo antigo')).toBeTruthy()
    expect(screen.getByText('Código HTML')).toBeTruthy()
    push.mockClear()
    fireEvent.click(v2)
    expect(push).toHaveBeenCalledWith('/acme/crm/email-templates/t3')
  })

  it('opens the record panel for free-HTML templates', async () => {
    setup()
    push.mockClear()
    fireEvent.click(await screen.findByText('HTML antigo'))
    expect(push).not.toHaveBeenCalled()
    expect(
      (await screen.findByLabelText('Painel do registro')).textContent,
    ).toBe('HTML antigo')
  })
})
