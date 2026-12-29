import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { SYSTEM_PROFILE_PERMISSIONS } from '@/src/lib/permissions'
import {
  CrmGoalsSettingsSection,
  parseThresholds,
} from '../crm-goals-settings-section'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const URL = `/api/workspaces/${WS}/crm/settings`

const DEFAULTS = {
  workspaceId: WS,
  leadReopenStage: 'RECEIVED',
  proposalValidityDays: 15,
  notifyProposalExpiry: true,
  goalNotificationsEnabled: true,
  goalAlertThresholds: [50, 80, 100],
  goalNotifyManagers: false,
  isDefault: true,
  updatedById: null,
  updatedAt: null,
}

function setup(privileged: boolean) {
  const spy = mockFetch([
    { match: URL, data: DEFAULTS },
    {
      method: 'PATCH',
      match: URL,
      handler: (_url, init) => ({
        ...DEFAULTS,
        ...JSON.parse(String(init?.body)),
        isDefault: false,
      }),
    },
  ])
  renderWithQuery(
    <WorkspacePermissionsProvider
      value={{
        isPrivileged: privileged,
        permissions: privileged ? null : SYSTEM_PROFILE_PERMISSIONS.MEMBER,
      }}
    >
      <CrmGoalsSettingsSection workspaceId={WS} />
    </WorkspacePermissionsProvider>,
  )
  return spy
}

describe('parseThresholds()', () => {
  it('accepts commas and spaces and sorts the result', () => {
    expect(parseThresholds('90, 30 30;60')).toEqual([30, 60, 90])
  })

  it('refuses empty, fractional, out-of-range and too many values', () => {
    expect(parseThresholds('')).toBeNull()
    expect(parseThresholds('10.5')).toBeNull()
    expect(parseThresholds('0, 50')).toBeNull()
    expect(parseThresholds('101')).toBeNull()
    expect(parseThresholds('1,2,3,4,5,6,7')).toBeNull()
    expect(parseThresholds('a, b')).toBeNull()
  })
})

describe('<CrmGoalsSettingsSection />', () => {
  it('is read-only for members', async () => {
    setup(false)
    const input = await screen.findByLabelText('Percentuais de aviso')
    expect((input as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
  })
})
