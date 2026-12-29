import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { createBuilderDocument } from '@/src/lib/crm-email-builder/layouts'
import type {
  CrmEmailBrandDTO,
  CrmEmailTemplateDTO,
} from '@/types/crm-email-marketing'
import { EmailBuilderEditor } from '../email-builder-editor'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => ({
  useCrmWorkspaceLookups: () => ({
    lookups: { maps: { companies: { c1: 'Acme Ltda.' } } },
  }),
}))
// TipTap needs layout APIs jsdom lacks; a textarea stands in for it.
vi.mock('../rich-text-field', () => ({
  RichTextField: (props: {
    id: string
    value: string
    onChange: (v: string) => void
  }) => (
    <textarea
      id={props.id}
      aria-label='Texto rico'
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  ),
}))

const WS = 'ws_1'

const template: CrmEmailTemplateDTO = {
  id: 't1',
  name: 'Newsletter de outubro',
  subject: 'Oi {{primeiro_nome}}',
  contentHtml: '',
  contentJson: null,
  templateId: null,
  templateProps: null,
  kind: 'BUILDER',
  builderDocument: createBuilderDocument('newsletter'),
  contentText: null,
  workspaceId: WS,
  createdById: 'u1',
  updatedById: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
}

const brand: CrmEmailBrandDTO = {
  companyName: 'Acme',
  logoUrl: '',
  primaryColor: '#2893CC',
  address: 'Rua das Flores, 10',
  website: '',
  saved: true,
  updatedAt: null,
}

function setup() {
  const spy = mockFetch([
    {
      method: 'PATCH',
      match: '/crm/email-templates/t1',
      handler: (_url, init) => ({
        ...template,
        ...JSON.parse(String(init?.body)),
      }),
    },
    {
      method: 'POST',
      match: '/crm/email-templates/t1/test-send',
      data: { to: 'eu@acme.com' },
    },
    {
      method: 'PUT',
      match: '/crm/email-brand',
      handler: (_url, init) => ({
        ...brand,
        ...JSON.parse(String(init?.body)),
      }),
    },
    {
      match: '/crm/email-builder/links',
      data: {
        forms: [],
      },
    },
    {
      match: '/crm/people',
      data: [
        {
          id: 'p1',
          name: 'Carla Dias',
          emails: ['carla@x.com'],
          phones: [],
          city: null,
          jobTitle: null,
          companyId: 'c1',
        },
      ],
    },
  ])
  renderWithQuery(
    <EmailBuilderEditor
      workspaceId={WS}
      slug='acme'
      template={template}
      brand={brand}
    />,
  )
  return spy
}

function frame() {
  return screen.getByTestId('email-preview-frame') as HTMLIFrameElement
}

async function previewText() {
  await waitFor(() =>
    expect(frame().contentDocument?.body?.textContent ?? '').not.toBe(''),
  )
  return frame().contentDocument?.body?.textContent ?? ''
}

async function clickSection(id: string) {
  await previewText()
  const node = frame().contentDocument?.querySelector(
    `[data-section-id="${id}"]`,
  ) as HTMLElement
  expect(node).not.toBeNull()
  fireEvent.click(node)
}

beforeEach(() => {
  notify.success.mockClear()
  notify.error.mockClear()
})

describe('<EmailBuilderEditor />', () => {
  it('does not save an invalid draft', async () => {
    const spy = setup()
    await clickSection('hero')
    fireEvent.change(screen.getByLabelText('Link do botão'), {
      target: { value: 'javascript:alert(1)' },
    })
    await waitFor(
      () =>
        expect(screen.getByRole('status').textContent).toContain(
          'Corrija os campos destacados',
        ),
      { timeout: 3000 },
    )
    expect(
      spy.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false)
  })

  it('sends a test e-mail', async () => {
    const spy = setup()
    fireEvent.click(screen.getByRole('button', { name: /enviar teste/i }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Teste enviado para eu@acme.com',
      ),
    )
    expect(fetchBody(spy, '/test-send')).toMatchObject({
      sample: { name: 'Maria Silva' },
    })
  })
})
