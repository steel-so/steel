import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApolloImportFooter } from '../apollo-import-footer'

const mutateAsync = vi.fn()

vi.mock('@/src/hooks/use-crm-apollo', () => ({
  useCrmApolloMailingLists: () => ({
    data: [{ id: 'list-a', name: 'Lista A' }],
  }),
}))

vi.mock('@/src/hooks/use-crm-email-marketing', () => ({
  useCreateCrmMailingList: () => ({ mutateAsync, isPending: false }),
}))

function renderFooter() {
  const onMailingListChange = vi.fn()
  render(
    <ApolloImportFooter
      workspaceId='ws-1'
      count={3}
      creditsPerPerson={1}
      revealPhones={false}
      onRevealPhonesChange={vi.fn()}
      phoneRevealAvailable={false}
      mailingListId={null}
      onMailingListChange={onMailingListChange}
      pending={false}
      onImport={vi.fn()}
      onClear={vi.fn()}
    />,
  )
  return onMailingListChange
}

async function chooseNewList() {
  fireEvent.click(
    screen.getByRole('combobox', { name: 'Lista de e-mail de destino' }),
  )
  const option = await screen.findByRole('option', { name: 'Nova lista…' })
  // Base UI picks the option on pointer events, like the other tests do.
  fireEvent.pointerDown(option)
  fireEvent.pointerUp(option)
  fireEvent.click(option)
}

describe('<ApolloImportFooter /> quick list creation', () => {
  beforeEach(() => {
    mutateAsync.mockReset()
  })

  it('creates a list with only a name and selects it as the destination', async () => {
    mutateAsync.mockResolvedValue({ id: 'list-new', name: 'Leads Apollo' })
    const onMailingListChange = renderFooter()

    await chooseNewList()
    fireEvent.change(screen.getByLabelText('Nome da nova lista'), {
      target: { value: '  Leads Apollo  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }))

    await waitFor(() =>
      expect(onMailingListChange).toHaveBeenLastCalledWith('list-new'),
    )
    expect(mutateAsync).toHaveBeenCalledWith({ name: 'Leads Apollo' })
  })

  it('blocks an empty name and does not call the server', async () => {
    renderFooter()

    await chooseNewList()
    const create = screen.getByRole('button', {
      name: 'Criar lista',
    }) as HTMLButtonElement

    expect(create.disabled).toBe(true)
    fireEvent.click(create)
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('shows the permission error and keeps the import possible without a list', async () => {
    mutateAsync.mockRejectedValue(
      new Error('Sem permissão para gerenciar e-mails'),
    )
    const onMailingListChange = renderFooter()

    await chooseNewList()
    fireEvent.change(screen.getByLabelText('Nome da nova lista'), {
      target: { value: 'Leads Apollo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Sem permissão para gerenciar e-mails',
    )
    expect(onMailingListChange).not.toHaveBeenCalledWith('list-new')
    expect(onMailingListChange).toHaveBeenLastCalledWith(null)
    expect(
      (
        screen.getByRole('button', {
          name: 'Importar todos',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false)
  })
})
