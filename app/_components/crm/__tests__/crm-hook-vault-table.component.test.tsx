import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import { CrmHookVaultTable } from '../crm-hook-vault-table'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@/app/_components/crm/table/record-panel', () => ({
  RecordPanel: (props: {
    record: { text: string }
    title: string
    columns: { key: string }[]
  }) => (
    <aside aria-label='Painel do registro'>
      {props.title}: {props.record.text} ({props.columns.length} campos)
    </aside>
  ),
}))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => ({
  useCrmWorkspaceLookups: () => ({
    lookups: { maps: {}, options: {} },
  }),
}))

describe('<CrmHookVaultTable />', () => {
  it('lists hooks and opens the record panel on row click', async () => {
    mockFetch([
      {
        match: '/crm/hook-vault',
        data: [
          {
            id: 'h1',
            text: 'Você sabia que...',
            platform: 'INSTAGRAM',
            usageCount: 3,
            notes: null,
            createdAt: '2026-01-10T12:00:00.000Z',
            updatedAt: '2026-01-10T12:00:00.000Z',
          },
        ],
      },
    ])
    render(<CrmHookVaultTable workspaceId='ws_1' slug='acme' />)
    expect(await screen.findByText('Instagram')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Novo hook' })).toBeTruthy()
    fireEvent.click(screen.getByText('Você sabia que...'))
    expect(screen.getByLabelText('Painel do registro')).toHaveTextContent(
      'hook: Você sabia que... (6 campos)',
    )
  })

  it('shows the empty state', async () => {
    mockFetch([{ match: '/crm/hook-vault', data: [] }])
    render(<CrmHookVaultTable workspaceId='ws_1' slug='acme' />)
    expect(
      await screen.findByText('Você ainda não guardou hooks.'),
    ).toBeInTheDocument()
  })
})
