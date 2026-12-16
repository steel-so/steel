import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { notify } from '@/lib/notify'
import type {
  AdminApolloKeywordDTO,
  AdminApolloSegmentDTO,
} from '@/types/apollo-catalog'
import { ApolloCatalogPanel } from '../apollo-catalog/apollo-catalog-panel'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}))

const SEGMENT: AdminApolloSegmentDTO = {
  id: 's1',
  slug: 'saude',
  name: 'Saúde',
  synonyms: ['saude', 'hospital'],
  naicsCodes: ['62'],
  sicCodes: ['8062'],
  active: false,
  keywordCount: 10,
  activeKeywordCount: 4,
  updatedAt: '2026-12-16T12:00:00.000Z',
}

const KEYWORD: AdminApolloKeywordDTO = {
  id: 'k1',
  term: 'hospitals & health care',
  origin: 'SEED',
  status: 'ACTIVE',
  lastCount: 1500,
  lastCountAt: '2026-12-16T12:00:00.000Z',
}

describe('<ApolloCatalogPanel />', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the segments as pending review with the keyword counts', async () => {
    mockFetch([{ match: '/api/admin/apollo-segments', data: [SEGMENT] }])
    renderWithQuery(<ApolloCatalogPanel />)
    expect(await screen.findByText('Saúde')).toBeTruthy()
    expect(screen.getByText('4 de 10 ativas')).toBeTruthy()
    expect(
      screen.getByLabelText('Ativar Saúde').getAttribute('aria-checked'),
    ).toBe('false')
  })

  it('activates a segment after the review', async () => {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/api/admin/apollo-segments/s1',
        data: { ...SEGMENT, active: true },
      },
      { match: '/api/admin/apollo-segments', data: [SEGMENT] },
    ])
    renderWithQuery(<ApolloCatalogPanel />)
    fireEvent.click(await screen.findByLabelText('Ativar Saúde'))
    await waitFor(() =>
      expect(fetchBody(spy, '/api/admin/apollo-segments/s1', 'PATCH')).toEqual({
        active: true,
      }),
    )
  })

  it('shows the keyword counts and switches a keyword off', async () => {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/api/admin/apollo-keywords/k1',
        data: { ...KEYWORD, status: 'DISABLED' },
      },
      { match: '/apollo-segments/s1/keywords', data: [KEYWORD] },
      { match: '/api/admin/apollo-segments', data: [SEGMENT] },
    ])
    renderWithQuery(<ApolloCatalogPanel />)
    fireEvent.click(await screen.findByText('Ver palavras-chave'))
    expect(await screen.findByText('hospitals & health care')).toBeTruthy()
    expect(screen.getByText('1.500')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Ativar hospitals & health care'))
    await waitFor(() =>
      expect(fetchBody(spy, '/api/admin/apollo-keywords/k1', 'PATCH')).toEqual({
        status: 'DISABLED',
      }),
    )
  })

  it('edits the synonyms and codes of a segment', async () => {
    const spy = mockFetch([
      { method: 'PATCH', match: '/api/admin/apollo-segments/s1', data: SEGMENT },
      { match: '/api/admin/apollo-segments', data: [SEGMENT] },
    ])
    renderWithQuery(<ApolloCatalogPanel />)
    fireEvent.click(await screen.findByText('Editar'))
    fireEvent.change(screen.getByLabelText('Códigos NAICS (ex.: 62, 31-33)'), {
      target: { value: '62, 621' },
    })
    fireEvent.click(screen.getByText('Salvar segmento'))
    await waitFor(() =>
      expect(
        fetchBody(spy, '/api/admin/apollo-segments/s1', 'PATCH'),
      ).toMatchObject({
        naicsCodes: ['62', '621'],
        synonyms: ['saude', 'hospital'],
        sicCodes: ['8062'],
      }),
    )
  })

  it('loads the initial segments and reports what was created', async () => {
    const spy = mockFetch([
      {
        method: 'POST',
        match: '/api/admin/apollo-segments/seed',
        data: { segments: 15, keywordsCreated: 40 },
      },
      { match: '/api/admin/apollo-segments', data: [] },
    ])
    renderWithQuery(<ApolloCatalogPanel />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Carregar segmentos iniciais' }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        '15 segmento(s) avaliados, 40 palavra(s)-chave nova(s)',
      ),
    )
    const posted = spy.mock.calls.filter(
      ([, init]) => init?.method === 'POST',
    )
    expect(posted).toHaveLength(1)
  })

  it('shows an error when the seed fails', async () => {
    mockFetch([
      {
        method: 'POST',
        match: '/api/admin/apollo-segments/seed',
        status: 500,
        error: 'falhou',
      },
      { match: '/api/admin/apollo-segments', data: [SEGMENT] },
    ])
    renderWithQuery(<ApolloCatalogPanel />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Carregar segmentos iniciais' }),
    )
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
  })
})
