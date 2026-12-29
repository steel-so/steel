import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VALID_CNPJ } from '@/src/__tests__/factories/nov-c2-cnpj-enrichment.factory'

import type { CrmCompanyEnrichmentDTO } from '@/types/crm-cnpj'

const hooks = vi.hoisted(() => ({
  enrichment: vi.fn(),
  enrich: vi.fn(),
  runs: vi.fn(),
  start: vi.fn(),
  cancel: vi.fn(),
}))

vi.mock('@/src/hooks/use-crm-cnpj-enrichment', () => ({
  LIVE_CNPJ_RUN_STATUSES: ['QUEUED', 'RUNNING'],
  useCrmCompanyEnrichment: hooks.enrichment,
  useEnrichCrmCompany: hooks.enrich,
  useCrmCnpjRuns: hooks.runs,
  useStartCnpjRun: hooks.start,
  useCancelCnpjRun: hooks.cancel,
}))
vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

import { CompanyEnrichmentPanel } from '../company-enrichment-panel'

const PROFILE: CrmCompanyEnrichmentDTO = {
  id: 'e1',
  companyId: 'c1',
  cnpj: VALID_CNPJ,
  legalName: 'ACME LTDA',
  tradeName: 'Acme Mercado',
  cnaeCode: '4711302',
  cnaeDescription: 'Comércio varejista',
  secondaryCnaes: [{ code: '4712100', description: 'Minimercados' }],
  size: 'EPP',
  legalNature: 'Sociedade Limitada',
  registrationStatus: 'ATIVA',
  openedAt: '2015-03-02',
  shareCapital: 50000,
  partners: [
    {
      name: 'MARIA DA SILVA',
      qualification: 'Administrador',
      enteredAt: '2015-03-02',
    },
  ],
  source: 'brasilapi',
  fetchedAt: '2026-11-03T15:30:00.000Z',
}

const mutation = (over = {}) => ({ mutate: vi.fn(), isPending: false, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  hooks.enrichment.mockReturnValue({
    data: PROFILE,
    isLoading: false,
    error: null,
  })
  hooks.enrich.mockReturnValue(mutation())
  hooks.runs.mockReturnValue({ data: [] })
  hooks.start.mockReturnValue(mutation())
  hooks.cancel.mockReturnValue(mutation())
})

const panel = (
  over: Partial<Parameters<typeof CompanyEnrichmentPanel>[0]> = {},
) =>
  render(
    <CompanyEnrichmentPanel
      workspaceId='ws'
      companyId='c1'
      cnpj={VALID_CNPJ}
      canEdit
      onApplied={vi.fn()}
      {...over}
    />,
  )

describe('<CompanyEnrichmentPanel />', () => {
  it('asks to fetch before the first enrichment and sends overwrite', () => {
    const mutate = vi.fn()
    hooks.enrichment.mockReturnValue({
      data: null,
      isLoading: false,
      error: null,
    })
    hooks.enrich.mockReturnValue(mutation({ mutate }))
    panel()
    expect(screen.getByText(/Ainda não consultado/)).toBeTruthy()
    fireEvent.click(screen.getByRole('switch'))
    fireEvent.click(screen.getByRole('button', { name: /Buscar na Receita/ }))
    expect(mutate).toHaveBeenCalledWith({ overwrite: true }, expect.anything())
  })

  it('hides the actions from users who cannot edit', () => {
    panel({ canEdit: false })
    expect(screen.queryByRole('button')).toBeNull()
  })
})
