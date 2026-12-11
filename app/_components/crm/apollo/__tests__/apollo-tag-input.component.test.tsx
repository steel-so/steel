import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  APOLLO_DOMAIN_ERROR,
  normalizeApolloDomain,
} from '@/src/lib/integrations/apollo-domain'
import { ApolloTagInput } from '../apollo-tag-input'

vi.setConfig({ testTimeout: 20_000 })

function Harness({ onChange }: { onChange: (next: string[]) => void }) {
  const [value, setValue] = useState<string[]>([])
  return (
    <ApolloTagInput
      id='domains'
      value={value}
      placeholder='Adicionar domínio'
      normalize={normalizeApolloDomain}
      invalidMessage={APOLLO_DOMAIN_ERROR}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('ApolloTagInput with domain validation', () => {
  it('adds a normalized chip for a pasted URL', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByPlaceholderText('Adicionar domínio')

    fireEvent.change(input, {
      target: { value: 'https://www.empresa.com.br/x' },
    })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onChange).toHaveBeenLastCalledWith(['empresa.com.br'])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('refuses text that is not a domain and shows the message', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByPlaceholderText('Adicionar domínio')

    fireEvent.change(input, { target: { value: 'nao é dominio' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe(APOLLO_DOMAIN_ERROR)
    expect(screen.queryByLabelText(/Remover/)).toBeNull()
  })

  it('keeps the valid values of a comma list and flags the invalid one', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByPlaceholderText('Adicionar domínio')

    fireEvent.change(input, { target: { value: 'a.com, lixo, b.io' } })

    expect(onChange).toHaveBeenLastCalledWith(['a.com', 'b.io'])
    expect(screen.getByRole('alert')).toBeTruthy()
  })
})
