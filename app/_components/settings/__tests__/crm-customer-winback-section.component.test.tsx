import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SYSTEM_PROFILE_PERMISSIONS } from '@/src/lib/permissions'
import { CrmCustomerWinbackSection } from '../crm-customer-winback-section'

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
  customerWinbackEnabled: false,
  customerWinbackCampaignId: null as string | null,
  isDefault: true,
  updatedById: null,
  updatedAt: null,
}

function setup(privileged: boolean) {
  const spy = mockFetch([
    { match: SETTINGS_URL, data: SETTINGS },
    {
      method: 'PATCH',
      match: SETTINGS_URL,
      handler: (_url, init) => ({
        ...SETTINGS,
        ...JSON.parse(String(init?.body)),
        isDefault: false,
      }),
    },
    {
      match: `/api/workspaces/${WS}/crm/campaigns/options`,
      data: {
        relationshipCampaigns: [{ id: 'cmp1', name: 'Recuperação' }],
      },
    },
  ])
  renderWithQuery(
    <WorkspacePermissionsProvider
      value={{
        isPrivileged: privileged,
        permissions: privileged ? null : SYSTEM_PROFILE_PERMISSIONS.MEMBER,
      }}
    >
      <CrmCustomerWinbackSection workspaceId={WS} />
    </WorkspacePermissionsProvider>,
  )
  return spy
}

describe('<CrmCustomerWinbackSection />', () => {
  it('should show "Nenhuma" instead of the raw sentinel value', async () => {
    setup(true)
    const trigger = await screen.findByRole('combobox')
    expect(trigger.textContent).toContain('Nenhuma')
    expect(trigger.textContent).not.toContain('__none__')
  })

  it('should start disabled with the save button off', async () => {
    setup(true)
    const toggle = await screen.findByRole('switch')
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    const save = screen.getByRole('button', { name: 'Salvar' })
    expect((save as HTMLButtonElement).disabled).toBe(true)
  })

  it('should refuse to save enabled without a campaign', async () => {
    const spy = setup(true)
    fireEvent.click(await screen.findByRole('switch'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(fetchBody(spy, SETTINGS_URL)).toBeUndefined()
  })

  it('should let a member only read', async () => {
    setup(false)
    const toggle = await screen.findByRole('switch')
    expect(
      toggle.getAttribute('aria-disabled') === 'true' ||
        toggle.hasAttribute('data-disabled'),
    ).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })
})
