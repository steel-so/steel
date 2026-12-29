import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NewsletterSegment } from '@/src/schemas/crm-newsletter-segment.schema'
import { SegmentBuilder } from '../segment-builder'

const OPTIONS = {
  companies: [{ id: 'c1', name: 'Acme' }],
  customFields: [{ id: 'd1', label: 'Plano', type: 'TEXT', options: [] }],
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ success: true, data: OPTIONS }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  )
})
afterEach(() => vi.unstubAllGlobals())

function renderBuilder(value: NewsletterSegment) {
  const onChange = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SegmentBuilder
        workspaceId='ws1'
        newsletterId='nl1'
        value={value}
        onChange={onChange}
      />
    </QueryClientProvider>,
  )
  return onChange
}

describe('SegmentBuilder', () => {
  it('edits and removes rows', () => {
    const onChange = renderBuilder({
      conditions: [{ type: 'city', op: 'contains', value: '' }],
      groups: [
        {
          conditions: [
            { type: 'opened', op: 'any', lastIssues: 3 },
            { type: 'neverOpened' },
          ],
        },
      ],
    })
    expect(screen.getAllByTestId('segment-condition')).toHaveLength(3)
    expect(screen.getByText('Qualquer uma destas')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Valor'), {
      target: { value: 'Campinas' },
    })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conditions: [{ type: 'city', op: 'contains', value: 'Campinas' }],
      }),
    )
    fireEvent.change(screen.getByLabelText('Número de edições'), {
      target: { value: '5' },
    })
    expect(onChange.mock.lastCall?.[0].groups[0].conditions[0]).toEqual({
      type: 'opened',
      op: 'any',
      lastIssues: 5,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar opção' }))
    expect(onChange.mock.lastCall?.[0].groups[0].conditions).toHaveLength(3)

    const remove = screen.getAllByRole('button', { name: 'Remover condição' })
    fireEvent.click(remove[0])
    expect(onChange.mock.lastCall?.[0].conditions).toEqual([])
    fireEvent.click(remove[2])
    expect(onChange.mock.lastCall?.[0].groups[0].conditions).toEqual([
      { type: 'opened', op: 'any', lastIssues: 3 },
    ])
  })

  it('drops a group when its last option is removed', () => {
    const onChange = renderBuilder({
      conditions: [],
      groups: [{ conditions: [{ type: 'neverOpened' }] }],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remover condição' }))
    expect(onChange).toHaveBeenLastCalledWith({ conditions: [], groups: [] })
  })
})
