import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SYSTEM_PROFILE_PERMISSIONS } from '@/src/lib/permissions'
import { CrmOpportunityOwnerSection } from '../crm-opportunity-owner-section'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const SETTINGS_URL = `/api/workspaces/${WS}/crm/settings`

const SETTINGS = {
  workspaceId: WS,
  leadReopenStage: 'RECEIVED',
  proposalValidityDays: 15,
  notifyProposalExpiry: true,
  opportunityOwnerStrategy: [] as string[],
  opportunityOwnerPool: [] as string[],
  isDefault: true,
  updatedById: null,
  updatedAt: null,
}

const MEMBERS = [
  { id: 'u_ana', name: 'Ana Vendas', email: 'ana@empresa.com', image: null },
  { id: 'u_beto', name: 'Beto Vendas', email: 'beto@empresa.com', image: null },
]

function setup(privileged: boolean, settings = SETTINGS) {
  const spy = mockFetch([
    { match: SETTINGS_URL, data: settings },
    {
      method: 'PATCH',
      match: SETTINGS_URL,
      handler: (_url, init) => ({
        ...settings,
        ...JSON.parse(String(init?.body)),
        isDefault: false,
      }),
    },
    { match: `/api/workspaces/${WS}/crm/members`, data: MEMBERS },
  ])
  renderWithQuery(
    <WorkspacePermissionsProvider
      value={{
        isPrivileged: privileged,
        permissions: privileged ? null : SYSTEM_PROFILE_PERMISSIONS.MEMBER,
      }}
    >
      <CrmOpportunityOwnerSection workspaceId={WS} />
    </WorkspacePermissionsProvider>,
  )
  return spy
}

describe('<CrmOpportunityOwnerSection />', () => {
  it('starts as manual only, with every rule off and no pool', async () => {
    setup(true)
    const portfolio = await screen.findByRole('switch', {
      name: /Carteira de clientes/,
    })
    expect(portfolio.getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByText('Membros do rodízio')).toBeNull()
  })

  it('saves the enabled rules in the chosen order together with the pool', async () => {
    const spy = setup(true)
    fireEvent.click(
      await screen.findByRole('switch', { name: /Carteira de clientes/ }),
    )
    fireEvent.click(screen.getByRole('switch', { name: /^Rodízio/ }))

    fireEvent.click(await screen.findByLabelText('Ana Vendas'))
    fireEvent.click(screen.getByLabelText('Beto Vendas'))

    fireEvent.click(screen.getByRole('button', { name: 'Subir Rodízio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Configurações salvas'),
    )
    expect(fetchBody(spy, SETTINGS_URL, 'PATCH')).toEqual({
      opportunityOwnerStrategy: ['ROUND_ROBIN', 'PORTFOLIO'],
      opportunityOwnerPool: ['u_ana', 'u_beto'],
    })
  })

  it('refuses to save the rotation without members', async () => {
    const spy = setup(true)
    fireEvent.click(await screen.findByRole('switch', { name: /^Rodízio/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Escolha ao menos um membro para o rodízio.',
      ),
    )
    expect(fetchBody(spy, SETTINGS_URL, 'PATCH')).toBeUndefined()
  })

  it('shows the saved order and lets a member only read it', async () => {
    setup(false, {
      ...SETTINGS,
      opportunityOwnerStrategy: ['PRODUCT', 'PORTFOLIO'],
      isDefault: false,
    })
    const product = await screen.findByRole('switch', { name: /1\. Produto/ })
    expect(product.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('switch', { name: /2\. Carteira/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Subir/ })).toBeNull()
    expect(
      screen.getByText(/Somente proprietários e administradores/),
    ).toBeTruthy()
  })
})
