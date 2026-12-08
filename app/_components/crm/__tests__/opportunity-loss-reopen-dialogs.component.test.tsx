import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { LeadNewOpportunityDialog } from '../lead-new-opportunity-dialog'
import { OpportunityLossDialog } from '../opportunity-loss-dialog'
import { OpportunityReopenDialog } from '../opportunity-reopen-dialog'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

function duplicateResponse() {
  return new Response(
    JSON.stringify({
      success: false,
      statusCode: 409,
      message: 'duplicado',
      error: { code: 'CRM_OPPORTUNITY_DUPLICATE_PRODUCT' },
    }),
    { status: 409, headers: { 'content-type': 'application/json' } },
  )
}

describe('<OpportunityLossDialog />', () => {
  it('lists the eight reasons and blocks confirming without one', () => {
    render_loss()
    const options = Array.from(
      (screen.getByLabelText('Motivo') as HTMLSelectElement).options,
    ).map((option) => option.textContent)
    expect(options).toEqual([
      'Selecione um motivo',
      'Preço',
      'Contratação de concorrente',
      'Falta de orçamento',
      'Falta de interesse',
      'Ausência de retorno',
      'Produto incompatível com a necessidade',
      'Projeto cancelado',
      'Projeto adiado',
    ])
    expect(
      (screen.getByText('Confirmar perda') as HTMLButtonElement).disabled,
    ).toBe(true)
  })

  it('confirms with the reason and detail', () => {
    const onConfirm = vi.fn()
    render_loss({ onConfirm })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'PRICE' },
    })
    fireEvent.change(screen.getByLabelText('Detalhes (opcional)'), {
      target: { value: 'Concorrente mais barato' },
    })
    fireEvent.click(screen.getByText('Confirmar perda'))

    expect(onConfirm).toHaveBeenCalledWith({
      lossReason: 'PRICE',
      lossDetail: 'Concorrente mais barato',
    })
  })

  it('offers the resume date only for "Projeto adiado"', () => {
    const onConfirm = vi.fn()
    render_loss({ onConfirm })
    expect(screen.queryByLabelText('Data de retomada (opcional)')).toBeNull()

    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'PROJECT_POSTPONED' },
    })
    fireEvent.change(screen.getByLabelText('Data de retomada (opcional)'), {
      target: { value: '2027-03-01' },
    })
    fireEvent.click(screen.getByText('Confirmar perda'))

    expect(onConfirm).toHaveBeenCalledWith({
      lossReason: 'PROJECT_POSTPONED',
      lossResumeAt: '2027-03-01',
    })
  })

  it('cancels', () => {
    const onCancel = vi.fn()
    render_loss({ onCancel })
    fireEvent.click(screen.getByText('Cancelar'))
    expect(onCancel).toHaveBeenCalled()
  })
})

function render_loss(
  props: Partial<Parameters<typeof OpportunityLossDialog>[0]> = {},
) {
  return renderWithQuery(
    <OpportunityLossDialog
      open
      stageName='Perdido'
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
      {...props}
    />,
  )
}

describe('<OpportunityReopenDialog />', () => {
  function renderReopen(onReopened = vi.fn()) {
    return renderWithQuery(
      <OpportunityReopenDialog
        workspaceId='ws1'
        opportunityId='o1'
        opportunityName='Plano Pro'
        open
        onOpenChange={vi.fn()}
        onReopened={onReopened}
      />,
    )
  }

  it('requires a reason, then posts to the reopen route', async () => {
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: '/crm/opportunities/o1/reopen',
        data: { id: 'o1' },
      },
    ])
    const onReopened = vi.fn()
    renderReopen(onReopened)
    const submit = screen.getByRole('button', {
      name: 'Reabrir',
    }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Motivo da reabertura'), {
      target: { value: 'Cliente voltou' },
    })
    fireEvent.click(submit)

    await waitFor(() =>
      expect(
        fetchBody(fetchSpy, '/crm/opportunities/o1/reopen', 'POST'),
      ).toEqual({ reason: 'Cliente voltou' }),
    )
    await waitFor(() => expect(onReopened).toHaveBeenCalled())
    expect(notify.success).toHaveBeenCalledWith('Oportunidade reaberta')
  })

  it('offers to reopen anyway on a duplicate product', async () => {
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: '/crm/opportunities/o1/reopen',
        handler: () => duplicateResponse(),
      },
    ])
    renderReopen()
    fireEvent.change(screen.getByLabelText('Motivo da reabertura'), {
      target: { value: 'Voltou' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))

    expect(
      await screen.findByRole('button', { name: 'Reabrir mesmo assim' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir mesmo assim' }))

    await waitFor(() => {
      const bodies = fetchSpy.mock.calls
        .filter(([, init]) => init?.method === 'POST')
        .map(([, init]) => JSON.parse(String(init?.body)))
      expect(bodies.at(-1)).toEqual({
        reason: 'Voltou',
        allowDuplicateProduct: true,
      })
    })
  })
})

describe('<LeadNewOpportunityDialog />', () => {
  const PRODUCTS = [
    {
      id: 'prod1',
      name: 'Internet 500',
      active: true,
      unitPrice: 100,
      billingType: 'MONTHLY',
    },
  ]

  function renderNew() {
    return renderWithQuery(
      <LeadNewOpportunityDialog
        workspaceId='ws1'
        leadId='lead1'
        open
        onOpenChange={vi.fn()}
      />,
    )
  }

  it('creates an opportunity linked to the lead with the chosen product', async () => {
    const fetchSpy = mockFetch([
      { match: /\/crm\/products$/, data: PRODUCTS },
      {
        method: 'POST',
        match: /\/crm\/opportunities$/,
        data: { id: 'o9', leadId: 'lead1' },
      },
    ])
    renderNew()
    await screen.findByRole('option', { name: 'Internet 500' })

    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Internet para a matriz' },
    })
    fireEvent.change(screen.getByLabelText('Produto'), {
      target: { value: 'prod1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar oportunidade' }))

    await waitFor(() =>
      expect(fetchBody(fetchSpy, /\/crm\/opportunities$/, 'POST')).toEqual({
        name: 'Internet para a matriz',
        leadId: 'lead1',
        productId: 'prod1',
      }),
    )
  })

  it('asks before creating a second open opportunity for the same product', async () => {
    const fetchSpy = mockFetch([
      { match: /\/crm\/products$/, data: PRODUCTS },
      {
        method: 'POST',
        match: /\/crm\/opportunities$/,
        handler: (_url, init) => {
          const body = JSON.parse(String(init?.body))
          return body.allowDuplicateProduct
            ? { id: 'o10' }
            : duplicateResponse()
        },
      },
    ])
    renderNew()
    await screen.findByRole('option', { name: 'Internet 500' })
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Outra' },
    })
    fireEvent.change(screen.getByLabelText('Produto'), {
      target: { value: 'prod1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar oportunidade' }))

    const again = await screen.findByRole('button', {
      name: 'Criar mesmo assim',
    })
    fireEvent.click(again)

    await waitFor(() => {
      const bodies = fetchSpy.mock.calls
        .filter(([, init]) => init?.method === 'POST')
        .map(([, init]) => JSON.parse(String(init?.body)))
      expect(bodies.at(-1)).toMatchObject({ allowDuplicateProduct: true })
    })
  })
})
