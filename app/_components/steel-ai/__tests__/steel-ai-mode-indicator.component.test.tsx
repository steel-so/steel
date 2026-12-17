import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SteelAiEffortSelect } from '../steel-ai-effort-select'
import { SteelAiModeIndicator } from '../steel-ai-mode-switch'
import { renderSteelAi } from './steel-ai-test-utils'

describe('<SteelAiModeIndicator />', () => {
  it('shows the mode as a label, with no selector', () => {
    renderSteelAi(
      <SteelAiModeIndicator
        mode='AUTOPILOT'
        testing={false}
        onToggleTest={vi.fn()}
      />,
    )
    expect(screen.getByText('Autopilot')).toBeTruthy()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })

  it('keeps the Teste shortcut as a toggle', () => {
    const onToggleTest = vi.fn()
    renderSteelAi(
      <SteelAiModeIndicator mode='EXPLORE' testing onToggleTest={onToggleTest} />,
    )
    const button = screen.getByRole('button', { name: 'Teste' })
    expect(button.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button)
    expect(onToggleTest).toHaveBeenCalledTimes(1)
  })
})

describe('<SteelAiEffortSelect />', () => {
  it('selects an effort and clears it when clicked again', () => {
    const onChange = vi.fn()
    const { rerender } = renderSteelAi(
      <SteelAiEffortSelect value={null} onChange={onChange} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Alto' }))
    expect(onChange).toHaveBeenLastCalledWith('high')
    rerender(<SteelAiEffortSelect value='high' onChange={onChange} />)
    expect(
      screen.getByRole('button', { name: 'Alto' }).getAttribute('aria-pressed'),
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Alto' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('is inert when disabled', () => {
    renderSteelAi(
      <SteelAiEffortSelect value={null} onChange={vi.fn()} disabled />,
    )
    expect(
      (screen.getByRole('button', { name: 'Baixo' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})
