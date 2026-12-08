import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../notification-emitter', () => ({
  emitNotification: vi.fn(),
  workspaceAdminIds: vi.fn(),
}))

import { notifyCrmLeadStageAutomated } from '../crm-notifications'
import { emitNotification, workspaceAdminIds } from '../notification-emitter'

const mockedEmit = vi.mocked(emitNotification)
const mockedAdmins = vi.mocked(workspaceAdminIds)

beforeEach(() => {
  vi.clearAllMocks()
  mockedEmit.mockResolvedValue(2)
  mockedAdmins.mockResolvedValue(['admin1', 'admin2'])
})

describe('notifyCrmLeadStageAutomated()', () => {
  it('should notify the owner and the managers with a dedupe key per event', async () => {
    const created = await notifyCrmLeadStageAutomated({
      workspaceId: 'ws1',
      lead: { id: 'l1', name: 'Jane', ownerId: 'owner1' },
      fromStageLabel: 'Lead recebido',
      toStageLabel: 'Em atendimento',
      stageEventId: 'e1',
    })

    expect(created).toBe(2)
    expect(mockedAdmins).toHaveBeenCalledWith('ws1')
    expect(mockedEmit).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      recipients: ['owner1', 'admin1', 'admin2'],
      actorId: null,
      kind: 'CRM_LEAD_STAGE_AUTOMATED',
      title: 'Lead movido automaticamente: Jane',
      body: 'Lead recebido → Em atendimento. Abra o histórico do lead para desfazer.',
      path: '/crm/leads?record=l1',
      dedupeKey: 'crm-lead-stage-automated:e1',
    })
  })

  it('should still reach the managers when the lead has no owner', async () => {
    await notifyCrmLeadStageAutomated({
      workspaceId: 'ws1',
      lead: { id: 'l1', name: 'Jane', ownerId: null },
      fromStageLabel: 'A',
      toStageLabel: 'B',
      stageEventId: 'e1',
    })
    expect(mockedEmit).toHaveBeenCalledWith(
      expect.objectContaining({
        recipients: [null, 'admin1', 'admin2'],
      }),
    )
  })
})
