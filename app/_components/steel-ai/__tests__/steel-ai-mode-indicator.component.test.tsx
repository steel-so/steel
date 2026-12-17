import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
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
