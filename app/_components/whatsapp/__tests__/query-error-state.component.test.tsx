import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/src/hooks/_fetch'
import { QueryErrorState } from '../query-error-state'

describe('<QueryErrorState />', () => {
  it('explains a rate limit and offers a retry', () => {
    const onRetry = vi.fn()
    render(
      <QueryErrorState
        error={new ApiError('x', 'RATE_LIMITED', 429)}
        onRetry={onRetry}
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain(
      'Muitas requisições em pouco tempo',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('shows the server message, else the fallback', () => {
    const { rerender } = render(
      <QueryErrorState error={new Error('Falhou')} onRetry={vi.fn()} />,
    )
    expect(screen.getByText('Falhou')).toBeTruthy()
    rerender(
      <QueryErrorState
        error={null}
        onRetry={vi.fn()}
        fallback='Não foi possível carregar os contatos.'
      />,
    )
    expect(
      screen.getByText('Não foi possível carregar os contatos.'),
    ).toBeTruthy()
  })
})
