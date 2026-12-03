import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApolloMultiSelect } from '../apollo-multi-select'

vi.setConfig({ testTimeout: 20_000 })

const OPTIONS = ['Brazil', 'São Paulo, Brazil'] as const

function Harness({ onChange }: { onChange: (next: string[]) => void }) {
  const [value, setValue] = useState<string[]>([])
  return (
    <ApolloMultiSelect
      id='field'
      value={value}
      options={OPTIONS}
      placeholder='Adicionar'
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('ApolloMultiSelect', () => {
  it('adds a custom value typed outside the list with Enter', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByPlaceholderText('Adicionar')

    fireEvent.change(input, { target: { value: 'Santos, Brazil' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onChange).toHaveBeenLastCalledWith(['Santos, Brazil'])
  })

  it('does not duplicate a value that is already selected', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByPlaceholderText('Adicionar')

    fireEvent.change(input, { target: { value: 'Health Care' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.change(input, { target: { value: 'health care' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
