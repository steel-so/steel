import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { createSiteDocument } from '@/src/__tests__/factories/site.factory'

import type {
  SiteExperimentDTO,
  SiteExperimentResultsDTO,
} from '@/types/site-experiment'

import { ExperimentSettingsDialog } from '../experiments/experiment-settings-dialog'

import { PAGES, SITE_ID, WS } from './harness'

const BASE = `/api/workspaces/${WS}/crm/sites/${SITE_ID}`

function results(
  overrides: Partial<SiteExperimentResultsDTO> = {},
): SiteExperimentResultsDTO {
  return {
    run: 1,
    variants: [
      {
        key: 'A',
        name: 'Original',
        visitors: 40,
        conversions: 2,
        rate: 0.05,
        uplift: null,
        probabilityToBeat: null,
      },
      {
        key: 'B',
        name: 'Variante B',
        visitors: 38,
        conversions: 5,
        rate: 0.1316,
        uplift: 1.63,
        probabilityToBeat: 0.91,
      },
    ],
    enoughData: false,
    winner: null,
    totals: { visitors: 78, conversions: 7 },
    minVisitorsPerVariant: 100,
    minConversions: 10,
    ...overrides,
  }
}

function experiment(
  overrides: Partial<SiteExperimentDTO> = {},
): SiteExperimentDTO {
  return {
    id: 'e1',
    siteId: SITE_ID,
    pageId: 'home',
    name: 'Hero com depoimentos',
    kind: 'SECTION',
    status: 'RUNNING',
    state: 'RUNNING',
    controlNodeId: 's1',
    variants: [
      { key: 'A', name: 'Original', weight: 50, nodeId: 's1' },
      { key: 'B', name: 'Variante B', weight: 50, nodeId: 's1b' },
    ],
    goal: { type: 'FORM' },
    startsAt: null,
    endsAt: null,
    run: 1,
    startedAt: '2026-10-10T12:00:00.000Z',
    endedAt: null,
    winnerKey: null,
    createdAt: '2026-10-10T12:00:00.000Z',
    updatedAt: '2026-10-10T12:00:00.000Z',
    results: results(),
    unpublishedVariants: [],
    ...overrides,
  }
}

describe('ExperimentSettingsDialog', () => {
  it('requires a 100% split and confirms a restart of a running test', async () => {
    let calls = 0
    const onSave = vi.fn(async () => {
      calls++
      if (calls === 1) {
        const { ApiError } = await import('@/src/hooks/_fetch')
        throw new ApiError('Reinicia', 'SITE_EXPERIMENT_RUNNING', 409)
      }
      return experiment()
    })
    mockFetch([
      {
        match: `${BASE}/pages/home`,
        data: { id: 'home', document: createSiteDocument() },
      },
      { match: `/api/workspaces/${WS}/crm/forms`, data: [] },
    ])
    const onOpenChange = vi.fn()
    renderWithQuery(
      <ExperimentSettingsDialog
        open
        onOpenChange={onOpenChange}
        workspaceId={WS}
        siteId={SITE_ID}
        timezone='America/Sao_Paulo'
        experiment={experiment()}
        pages={PAGES}
        onSave={onSave}
      />,
    )
    const dialog = await screen.findByTestId('experiment-settings')
    const save = within(dialog).getByRole('button', { name: 'Salvar' })
    fireEvent.change(
      within(dialog).getByLabelText('Tráfego da variante A (%)'),
      { target: { value: '70' } },
    )
    expect(within(dialog).getByRole('alert').textContent).toContain(
      'Total: 120% — precisa somar 100%',
    )
    expect((save as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(
      within(dialog).getByLabelText('Tráfego da variante B (%)'),
      { target: { value: '30' } },
    )
    expect((save as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(save)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Salvar e reiniciar' }),
    )
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(onSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        restart: true,
        variants: [
          expect.objectContaining({ key: 'A', weight: 70 }),
          expect.objectContaining({ key: 'B', weight: 30 }),
        ],
        goal: { type: 'FORM' },
        startsAt: null,
        endsAt: null,
      }),
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})
