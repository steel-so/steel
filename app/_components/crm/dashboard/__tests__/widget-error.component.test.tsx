import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WidgetError } from '@/app/_components/crm/dashboard/widget-error'

describe('WidgetError', () => {
  it('shows the failure as an alert, not as an empty state, and retries', () => {
    const onRetry = vi.fn()
    render(<WidgetError message='Muitas tentativas.' onRetry={onRetry} />)

    expect(screen.getByRole('alert').textContent).toContain(
      'Muitas tentativas.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
