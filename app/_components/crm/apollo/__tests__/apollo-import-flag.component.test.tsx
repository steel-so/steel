import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloListsTab } from '../apollo-lists-tab'
import { ApolloSearchTab } from '../apollo-search-tab'

const WARNING =
  'Já está na plataforma: não gasta crédito e o lead não é recriado.'
const WARNING_WITH_LIST =
  'Já está na plataforma: não gasta crédito e o lead não é recriado, mas será adicionado à lista escolhida.'

const searchMutate = vi.fn()
const searchMutateAsync = vi.fn()

const SEARCH_PEOPLE = [
  {
    id: 'p1',
    name: 'Ana Li***a',
    title: 'CTO',
    organizationName: 'Acme',
    hasEmail: true,
    directPhone: 'NO',
    alreadyImported: true,
  },
  {
    id: 'p2',
    name: 'Bia Sa***a',
    title: 'CEO',
    organizationName: 'Beta',
    hasEmail: true,
    directPhone: 'NO',
    alreadyImported: false,
  },
]

const SEARCH_RESULT = {
  totalEntries: 2,
  page: 1,
  perPage: 25,
  totalPages: 1,
  people: SEARCH_PEOPLE,
  rateLimit: { minuteLeft: 40, hourLeft: 100, dayLeft: 500 },
}

const LIST_CONTACTS = [
  {
    id: 'c1',
    personId: 'p1',
    name: 'Carla Ma***o',
    title: 'Gerente',
    organizationName: 'Gama',
    email: 'carla@gama.com',
    alreadyImported: true,
  },
  {
    id: 'c2',
    personId: 'p2',
    name: 'Davi Lo***s',
    title: 'Analista',
    organizationName: 'Delta',
    email: 'davi@delta.com',
    alreadyImported: false,
  },
]

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/src/hooks/use-crm-apollo', () => ({
  useCrmApolloSearch: () => ({
    mutate: searchMutate,
    mutateAsync: searchMutateAsync,
    isPending: false,
  }),
  useCreateCrmApolloImport: () => ({ mutate: vi.fn(), isPending: false }),
  useCrmApolloFunnel: () => ({
    mutate: vi.fn(),
    isPending: false,
    data: undefined,
  }),
  useCrmApolloMailingLists: () => ({ data: [] }),
  useCrmApolloLists: () => ({
    isLoading: false,
    error: null,
    data: [{ id: 'l1', name: 'Clientes', count: 2 }],
  }),
  useCrmApolloListContacts: () => ({
    isLoading: false,
    isFetching: false,
    error: null,
    data: {
      page: 1,
      totalPages: 1,
      totalEntries: 2,
      contacts: LIST_CONTACTS,
    },
  }),
}))

vi.mock('@/src/hooks/use-crm-email-marketing', () => ({
  useCreateCrmMailingList: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))

vi.mock('../apollo-filters-form', () => ({
  ApolloFiltersForm: ({
    onChange,
  }: {
    onChange: (value: Record<string, unknown>) => void
  }) => (
    <button
      type='button'
      onClick={() =>
        onChange({
          personTitles: ['CTO'],
          includeSimilarTitles: true,
          seniorities: [],
          personLocations: [],
          organizationLocations: [],
          organizationDomains: [],
          employeeRanges: [],
          keywords: '',
          keywordTags: [],
          emailStatuses: [],
        })
      }
    >
      Preencher filtros
    </button>
  ),
}))

function checkbox(name: string): HTMLElement {
  return screen.getByRole('checkbox', { name })
}

function isChecked(name: string): boolean {
  return checkbox(name).hasAttribute('data-checked')
}

async function pickList(name: string) {
  fireEvent.click(screen.getByRole('combobox', { name: 'Lista da Apollo' }))
  const option = await screen.findByRole('option', { name })
  // Base UI picks the option on pointer events, like the other tests do.
  fireEvent.pointerDown(option)
  fireEvent.pointerUp(option)
  fireEvent.click(option)
}

async function runSearch() {
  fireEvent.click(screen.getByRole('button', { name: 'Preencher filtros' }))
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
}

describe('<ApolloSearchTab /> already-imported people', () => {
  beforeEach(() => {
    searchMutate.mockReset()
    searchMutateAsync.mockReset()
    searchMutate.mockImplementation(
      (_vars: unknown, options: { onSuccess: (data: unknown) => void }) =>
        options.onSuccess(SEARCH_RESULT),
    )
  })

  function renderSearch() {
    render(
      <ApolloSearchTab
        workspaceId='ws-1'
        defaultMailingListId={null}
        phoneRevealAvailable={false}
        onImported={vi.fn()}
      />,
    )
  }

  it('shows the badge and the page summary for an already-imported person', async () => {
    renderSearch()
    await runSearch()
    expect(screen.getAllByText('já na plataforma')).toHaveLength(1)
    expect(
      screen.getByText(
        '1 pessoa nesta página já está na plataforma (desmarcadas por padrão).',
      ),
    ).toBeTruthy()
  })

  it('leaves already-imported people unchecked by default', async () => {
    renderSearch()
    await runSearch()
    expect(isChecked('Selecionar Ana Li***a')).toBe(false)
    expect(isChecked('Selecionar Bia Sa***a')).toBe(false)
  })

  it('"select this page" skips already-imported people', async () => {
    renderSearch()
    await runSearch()
    fireEvent.click(checkbox('Selecionar esta página'))
    expect(isChecked('Selecionar Ana Li***a')).toBe(false)
    expect(isChecked('Selecionar Bia Sa***a')).toBe(true)
  })

  it('"select all results" skips already-imported people', async () => {
    searchMutateAsync.mockResolvedValue(SEARCH_RESULT)
    renderSearch()
    await runSearch()
    fireEvent.click(
      screen.getByRole('button', {
        name: /Selecionar todos os resultados/,
      }),
    )
    await waitFor(() => expect(isChecked('Selecionar Bia Sa***a')).toBe(true))
    expect(isChecked('Selecionar Ana Li***a')).toBe(false)
  })

  it('warns when the user checks an already-imported person by hand', async () => {
    renderSearch()
    await runSearch()
    expect(screen.queryByText(WARNING)).toBeNull()
    fireEvent.click(checkbox('Selecionar Ana Li***a'))
    expect(isChecked('Selecionar Ana Li***a')).toBe(true)
    expect(screen.getByText(WARNING)).toBeTruthy()
  })
})

describe('<ApolloListsTab /> already-imported contacts', () => {
  function renderLists(defaultMailingListId: string | null = null) {
    render(
      <ApolloListsTab
        workspaceId='ws-1'
        defaultMailingListId={defaultMailingListId}
        phoneRevealAvailable={false}
        onImported={vi.fn()}
      />,
    )
  }

  it('shows the badge and leaves already-imported contacts unchecked', async () => {
    renderLists()
    await pickList('Clientes (2)')
    expect(screen.getAllByText('já na plataforma')).toHaveLength(1)
    expect(
      screen.getByText(
        '1 pessoa nesta página já está na plataforma (desmarcadas por padrão).',
      ),
    ).toBeTruthy()
    expect(isChecked('Selecionar Carla Ma***o')).toBe(false)
  })

  it('"select this page" skips already-imported contacts', async () => {
    renderLists()
    await pickList('Clientes (2)')
    fireEvent.click(checkbox('Selecionar esta página'))
    expect(isChecked('Selecionar Carla Ma***o')).toBe(false)
    expect(isChecked('Selecionar Davi Lo***s')).toBe(true)
  })

  it('does not count credits for already-imported contacts in the footer', async () => {
    renderLists()
    await pickList('Clientes (2)')
    fireEvent.click(checkbox('Selecionar Carla Ma***o'))
    expect(screen.getByText(/sem custo de créditos/)).toBeTruthy()
    fireEvent.click(checkbox('Selecionar Davi Lo***s'))
    expect(screen.queryByText(/sem custo de créditos/)).toBeNull()
  })

  it('warns when the user checks an already-imported contact by hand', async () => {
    renderLists()
    await pickList('Clientes (2)')
    expect(screen.queryByText(WARNING)).toBeNull()
    fireEvent.click(checkbox('Selecionar Carla Ma***o'))
    expect(isChecked('Selecionar Carla Ma***o')).toBe(true)
    expect(screen.getByText(WARNING)).toBeTruthy()
  })

  it('mentions the destination list in the warning only when one is chosen', async () => {
    renderLists('list-a')
    await pickList('Clientes (2)')
    fireEvent.click(checkbox('Selecionar Carla Ma***o'))
    expect(screen.getByText(WARNING_WITH_LIST)).toBeTruthy()
  })
})
