import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AiChatModelDTO } from '@/types/steel-ai'
import {
  filterModels,
  modelProviders,
  SteelAiModelSelector,
} from '../steel-ai-model-selector'
import { capabilities } from './steel-ai-test-utils'

const GPT5: AiChatModelDTO = {
  key: 'openai:gpt-5',
  provider: 'openai',
  providerLabel: 'OpenAI',
  label: 'GPT-5',
  inputUsdPer1M: 1.25,
  outputUsdPer1M: 10,
}
// gpt-4o-mini (default, no effort), gpt-5 (effort), claude-sonnet-5 (effort)
const [MINI, SONNET] = capabilities().models
const MODELS = [MINI, GPT5, SONNET]

function setup(
  props: Partial<Parameters<typeof SteelAiModelSelector>[0]> = {},
) {
  const onChange = vi.fn()
  const onEffortChange = vi.fn()
  render(
    <SteelAiModelSelector
      models={MODELS}
      defaultKey='openai:gpt-4o-mini'
      value={null}
      onChange={onChange}
      effort={null}
      onEffortChange={onEffortChange}
      {...props}
    />,
  )
  return { onChange, onEffortChange }
}

/** The open model list (the trigger label also shows a model name). */
function modelList() {
  return within(screen.getByRole('list', { name: 'Modelos' }))
}

function openPopover() {
  fireEvent.click(screen.getByRole('button', { name: /^Modelo:/ }))
}

describe('filterModels / modelProviders', () => {
  it('filters one provider by label and key, every word, without the provider name', () => {
    expect(filterModels(MODELS, 'openai', '').map((m) => m.key)).toEqual([
      'openai:gpt-4o-mini',
      'openai:gpt-5',
    ])
    expect(filterModels(MODELS, 'openai', 'GPT mini')).toHaveLength(1)
    expect(filterModels(MODELS, 'openai', 'sonnet')).toHaveLength(0)
    expect(filterModels(MODELS, 'anthropic', 'sonnet')).toHaveLength(1)
    // The provider label is not part of what is searched.
    expect(filterModels(MODELS, 'openai', 'anthropic')).toHaveLength(0)
  })

  it('lists each configured provider once, in server order', () => {
    expect(modelProviders(MODELS)).toEqual([
      { provider: 'openai', label: 'OpenAI' },
      { provider: 'anthropic', label: 'Anthropic (Claude)' },
    ])
  })
})

describe('SteelAiModelSelector', () => {
  it('shows the default model as current, with the check and the "predefinido" tag', async () => {
    setup()
    expect(
      screen.getByRole('button', { name: 'Modelo: GPT-4o mini' }),
    ).toBeTruthy()
    openPopover()
    expect(await screen.findByText('predefinido')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /^GPT-4o mini/, pressed: true }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: /^GPT-5$/, pressed: false }),
    ).toBeTruthy()
  })

  it('lists model names only, with no provider prefix', async () => {
    setup()
    openPopover()
    await screen.findByLabelText('Pesquisar modelos')
    expect(screen.queryByText(/OpenAI GPT/)).toBeNull()
    expect(modelList().getByText('GPT-5')).toBeTruthy()
  })

  it('filters by the search box', async () => {
    setup()
    openPopover()
    fireEvent.change(await screen.findByLabelText('Pesquisar modelos'), {
      target: { value: 'gpt-5' },
    })
    expect(modelList().getByText('GPT-5')).toBeTruthy()
    expect(modelList().queryByText('GPT-4o mini')).toBeNull()
    fireEvent.change(screen.getByLabelText('Pesquisar modelos'), {
      target: { value: 'zzz' },
    })
    expect(modelList().getByText('Nenhum modelo encontrado.')).toBeTruthy()
  })

  it('reports a picked model by key', async () => {
    const { onChange } = setup()
    openPopover()
    fireEvent.click(await screen.findByRole('button', { name: /^GPT-5$/ }))
    expect(onChange).toHaveBeenCalledWith('openai:gpt-5')
  })

  it('reports null when the picked model is the workspace default', async () => {
    const { onChange } = setup({ value: 'openai:gpt-5' })
    openPopover()
    fireEvent.click(await screen.findByRole('button', { name: /^GPT-4o mini/ }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('reports the stale effort clear in the same change', async () => {
    const { onChange, onEffortChange } = setup({
      value: 'openai:gpt-5',
      effort: 'high',
    })
    openPopover()
    fireEvent.click(await screen.findByRole('button', { name: /^GPT-4o mini/ }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(null, { clearEffort: true })
    expect(onEffortChange).not.toHaveBeenCalled()
  })

  it('keeps the effort when the new model supports effort', async () => {
    const { onChange, onEffortChange } = setup({
      models: [MINI, GPT5, SONNET],
      value: 'openai:gpt-5',
      effort: 'high',
    })
    openPopover()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Anthropic (Claude)' }),
    )
    fireEvent.click(screen.getByRole('button', { name: /^Claude Sonnet 5/ }))
    expect(onChange).toHaveBeenCalledWith('anthropic:claude-sonnet-5')
    expect(onEffortChange).not.toHaveBeenCalled()
  })

  it('does not report the model already selected', async () => {
    const { onChange } = setup()
    openPopover()
    fireEvent.click(
      await screen.findByRole('button', {
        name: /^GPT-4o mini/,
        pressed: true,
      }),
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it('switches provider from the left column', async () => {
    const { onChange } = setup()
    openPopover()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Anthropic (Claude)' }),
    )
    expect(modelList().queryByText('GPT-5')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Claude Sonnet 5/ }))
    expect(onChange).toHaveBeenCalledWith('anthropic:claude-sonnet-5')
  })

  it('hides the provider column when only one provider is configured', async () => {
    setup({ models: [MINI, GPT5] })
    openPopover()
    await screen.findByLabelText('Pesquisar modelos')
    expect(screen.queryByRole('button', { name: 'OpenAI' })).toBeNull()
  })

  it('hides the effort footer for a model without effort', async () => {
    setup()
    openPopover()
    await screen.findByLabelText('Pesquisar modelos')
    expect(screen.queryByLabelText('Esforço')).toBeNull()
  })

  it('hides the effort footer when the caller does not store it', async () => {
    setup({ value: 'openai:gpt-5', onEffortChange: undefined })
    openPopover()
    await screen.findByLabelText('Pesquisar modelos')
    expect(screen.queryByLabelText('Esforço')).toBeNull()
  })

  it('offers only the efforts the model supports and reports the choice', async () => {
    const { onEffortChange } = setup({ value: 'openai:gpt-5', effort: 'low' })
    openPopover()
    const select = await screen.findByRole('combobox', { name: 'Esforço' })
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Padrão', 'Baixo', 'Médio', 'Alto'])
    expect((select as HTMLSelectElement).value).toBe('low')
    fireEvent.change(select, { target: { value: 'high' } })
    expect(onEffortChange).toHaveBeenLastCalledWith('high')
    fireEvent.change(select, { target: { value: '' } })
    expect(onEffortChange).toHaveBeenLastCalledWith(null)
  })

  it('is read-only text, with nothing to open, without permission', () => {
    setup({ readOnly: true })
    expect(screen.getByText('GPT-4o mini')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('does not open while disabled', () => {
    setup({ disabled: true })
    const trigger = screen.getByRole('button', { name: /^Modelo:/ })
    expect((trigger as HTMLButtonElement).disabled).toBe(true)
  })

  it('renders nothing without models', () => {
    setup({ models: [] })
    expect(screen.queryByRole('button')).toBeNull()
  })
})
