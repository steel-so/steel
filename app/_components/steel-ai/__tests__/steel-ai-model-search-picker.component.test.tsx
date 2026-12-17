import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  filterModels,
  SteelAiModelSearchPicker,
} from '../steel-ai-model-search-picker'
import { capabilities } from './steel-ai-test-utils'

const MODELS = capabilities().models

describe('filterModels', () => {
  it('matches label, provider and key, every word', () => {
    expect(filterModels(MODELS, '')).toHaveLength(2)
    expect(filterModels(MODELS, 'sonnet').map((m) => m.key)).toEqual([
      'anthropic:claude-sonnet-5',
    ])
    expect(filterModels(MODELS, 'openai mini')).toHaveLength(1)
    expect(filterModels(MODELS, 'nada')).toHaveLength(0)
  })
})

describe('SteelAiModelSearchPicker', () => {
  function open(onChange = vi.fn(), value: string | null = null) {
    render(
      <SteelAiModelSearchPicker
        models={MODELS}
        defaultKey='openai:gpt-4o-mini'
        value={value}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Modelo:/ }))
    return onChange
  }

  it('shows the default model as current, tagged "predefinido"', async () => {
    open()
    expect(
      screen.getByRole('button', { name: 'Modelo: GPT-4o mini' }),
    ).toBeTruthy()
    expect(await screen.findByText('predefinido')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /GPT-4o mini/, pressed: true }),
    ).toBeTruthy()
  })

  it('filters by the search box', async () => {
    open()
    fireEvent.change(await screen.findByLabelText('Pesquisar modelos'), {
      target: { value: 'claude' },
    })
    expect(screen.queryByText('predefinido')).toBeNull()
    fireEvent.change(screen.getByLabelText('Pesquisar modelos'), {
      target: { value: 'zzz' },
    })
    expect(screen.getByText('Nenhum modelo encontrado.')).toBeTruthy()
  })

  it('reports the picked model, and null for the default one', async () => {
    const onChange = open(vi.fn(), 'anthropic:claude-sonnet-5')
    fireEvent.click(await screen.findByRole('button', { name: /GPT-4o mini/ }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('reports a non-default model by key', async () => {
    const onChange = open()
    fireEvent.click(
      await screen.findByRole('button', { name: /Claude Sonnet 5/ }),
    )
    expect(onChange).toHaveBeenCalledWith('anthropic:claude-sonnet-5')
  })

  it('does not report the model already selected', async () => {
    const onChange = open()
    fireEvent.click(
      await screen.findByRole('button', { name: /GPT-4o mini/, pressed: true }),
    )
    expect(onChange).not.toHaveBeenCalled()
  })
})
