import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import '@/src/__tests__/helpers/dom-matchers'
import { CrmCompaniesTable } from '../crm-companies-table'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/companies',
}))

vi.mock('@/app/_components/crm/table/record-panel', () => ({
  RecordPanel: (props: {
    record: { id: string; name: string }
    title: string
    columns: { key: string }[]
    renderExtra?: (record: { id: string; name: string }) => ReactNode
  }) => (
    <aside aria-label='Painel do registro'>
      {props.title}: {props.record.name} ({props.columns.length} campos)
      {props.renderExtra?.(props.record)}
    </aside>
  ),
}))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => {
  const kinds = [
    'users',
    'companies',
    'people',
    'opportunities',
    'pipelines',
    'stages',
    'products',
  ]
  return {
    useCrmWorkspaceLookups: () => ({
      lookups: {
        maps: Object.fromEntries(
          kinds.map((kind) => [
            kind,
            kind === 'users' ? { u1: 'Ana Souza' } : {},
          ]),
        ),
        options: Object.fromEntries(kinds.map((kind) => [kind, []])),
      },
    }),
  }
})
vi.mock('@/app/_components/customer-360/customer-contact-buttons', () => ({
  CustomerContactButtons: () => <div>stub-contact-buttons</div>,
}))
vi.mock('@/app/_components/customer-360/customer-360-panel', () => ({
  Customer360Panel: () => <div>stub-360</div>,
}))
vi.mock('@/app/_components/crm/health/health-panel', () => ({
  CustomerHealthPanel: () => <div>stub-health</div>,
}))
vi.mock('@/app/_components/crm/cnpj/company-enrichment-panel', () => ({
  CompanyEnrichmentPanel: () => <div>stub-enrichment</div>,
}))
vi.mock('@/app/_components/documents/record-documents-section', () => ({
  RecordDocumentsSection: () => <div>stub-documents</div>,
}))
vi.mock('@/app/_components/crm/crm-record-timeline', () => ({
  CrmRecordTimeline: () => <div>stub-record-timeline</div>,
}))
vi.mock('@/app/_components/crm/timeline/crm-timeline', () => ({
  CrmTimeline: () => <div>stub-timeline</div>,
}))

// Valid check digits (11.222.333/0001-81).

const COMPANY = {
  id: 'c1',
  cnpj: null,
  name: 'Acme Ltda',
  legalName: null,
  tradeName: null,
  emails: [],
  phones: [],
  cnaeCode: null,
  cnaeDescription: null,
  size: null,
  legalNature: null,
  registrationStatus: null,
  openedAt: null,
  shareCapital: null,
  domain: 'acme.com',
  employees: 120,
  linkedin: null,
  address: null,
  arr: 250000,
  icp: true,
  accountOwnerId: 'u1',
  createdById: 'u1',
  updatedById: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  customFields: { cf_seg: 'Varejo' },
}

function baseRoutes(companies: unknown[] = [COMPANY]): FetchRoute[] {
  return [
    { match: /\/crm\/companies$/, data: companies },
    { match: /\/crm\/members$/, data: [{ id: 'u1', name: 'Ana Souza' }] },
    {
      match: '/crm/custom-fields',
      data: [
        {
          id: 'seg',
          entity: 'COMPANY',
          label: 'Segmento',
          type: 'TEXT',
          required: false,
          options: [],
        },
      ],
    },
    { match: '/crm/activities', data: [] },
  ]
}

function renderTable() {
  return renderWithQuery(<CrmCompaniesTable workspaceId='ws1' slug='acme' />)
}

describe('<CrmCompaniesTable />', { timeout: 15_000 }, () => {
  it('creates a company only after the required name is filled', async () => {
    const fetchSpy = mockFetch([
      ...baseRoutes([]),
      {
        method: 'POST',
        match: /\/crm\/companies$/,
        data: { ...COMPANY, id: 'c2', name: 'Acme Inc', customFields: {} },
      },
    ])
    renderTable()
    await screen.findByText('Nenhuma empresa ainda.')

    fireEvent.click(screen.getByRole('button', { name: 'Nova empresa' }))

    const dialog = await screen.findByRole('dialog')
    const submit = within(dialog).getByRole('button', {
      name: 'Criar',
    }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(
      fetchSpy.mock.calls.some(([, init]) => init?.method === 'POST'),
    ).toBe(false)

    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: 'Acme Inc' },
    })
    await waitFor(() => expect(submit.disabled).toBe(false))
    fireEvent.click(submit)

    await waitFor(() =>
      expect(fetchBody(fetchSpy, /\/crm\/companies$/)).toMatchObject({
        name: 'Acme Inc',
        icp: false,
      }),
    )
    expect(fetchBody(fetchSpy, /\/crm\/companies$/)).not.toHaveProperty('cnpj')
  })

  it('shows a company created from the dialog with a CNPJ autofill', async () => {
    const created = {
      ...COMPANY,
      id: 'c9',
      name: 'SOCIEDADE VISCONDE DE S LEOPOLDO',
      cnpj: '58191008000162',
      customFields: {},
    }
    mockFetch([
      ...baseRoutes([]),
      {
        method: 'POST',
        match: '/crm/companies/cnpj-lookup',
        handler: () => ({
          cnpj: '58191008000162',
          legalName: 'SOCIEDADE VISCONDE DE S LEOPOLDO',
          tradeName: null,
          address: null,
        }),
      },
      { method: 'POST', match: /\/crm\/companies$/, data: created },
    ])
    renderTable()
    await screen.findByText('Nenhuma empresa ainda.')
    fireEvent.click(screen.getByRole('button', { name: 'Nova empresa' }))
    const dialog = await screen.findByRole('dialog')

    const input = within(dialog).getByPlaceholderText('00.000.000/0000-00')
    fireEvent.change(input, { target: { value: '58191008000162' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    await waitFor(() =>
      expect(
        (within(dialog).getByLabelText('Nome') as HTMLInputElement).value,
      ).toBe('SOCIEDADE VISCONDE DE S LEOPOLDO'),
    )
    const submit = within(dialog).getByRole('button', { name: 'Criar' })
    await waitFor(() =>
      expect((submit as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(submit)

    expect(
      (await screen.findAllByText('SOCIEDADE VISCONDE DE S LEOPOLDO')).length,
    ).toBeGreaterThan(0)
  })
})
