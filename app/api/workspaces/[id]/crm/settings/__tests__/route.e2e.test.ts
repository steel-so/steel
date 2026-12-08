import { describe, expect, it } from 'vitest'
import {
  addMember,
  authenticatedOwner,
  createAuthenticatedUser,
  defaultHeaders,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

describe('GET & PATCH /api/workspaces/[id]/crm/settings', () => {
  it('should serve the defaults and let the owner customize them', async () => {
    const { user, workspace } = await authenticatedOwner()

    const initial = await getJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      user.cookie,
    )
    expect(initial.status).toBe(200)
    const initialBody = await initial.json()
    expect(initialBody.data).toMatchObject({
      leadReopenStage: 'RECEIVED',
      proposalValidityDays: 15,
      notifyProposalExpiry: true,
      customerInactiveAfterDays: 90,
      isDefault: true,
    })

    const updated = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      { leadReopenStage: 'IN_CONTACT', proposalValidityDays: 30 },
      user.cookie,
    )
    expect(updated.status).toBe(200)
    const updatedBody = await updated.json()
    expect(updatedBody.data).toMatchObject({
      leadReopenStage: 'IN_CONTACT',
      proposalValidityDays: 30,
      isDefault: false,
    })
  })

  it('should round-trip the customer win-back settings', async () => {
    const { user, workspace } = await authenticatedOwner()
    const url = `/api/workspaces/${workspace.id}/crm/settings`
    const campaigns = `/api/workspaces/${workspace.id}/crm/campaigns`

    const initial = (await (await getJson(url, user.cookie)).json()).data
    expect(initial).toMatchObject({
      customerWinbackEnabled: false,
      customerWinbackCampaignId: null,
    })

    const enableWithoutCampaign = await patchJson(
      url,
      { customerWinbackEnabled: true },
      user.cookie,
    )
    expect(enableWithoutCampaign.status).toBe(422)

    const sales = await postJson(campaigns, { name: 'Vendas' }, user.cookie)
    const salesId = (await sales.json()).data.id as string
    const wrongPurpose = await patchJson(
      url,
      { customerWinbackEnabled: true, customerWinbackCampaignId: salesId },
      user.cookie,
    )
    expect(wrongPurpose.status).toBe(422)

    const relationship = await postJson(
      campaigns,
      { name: 'Relacionamento' },
      user.cookie,
    )
    const relId = (await relationship.json()).data.id as string
    await patchJson(
      `${campaigns}/${relId}`,
      { purpose: 'RELATIONSHIP' },
      user.cookie,
    )

    const saved = await patchJson(
      url,
      { customerWinbackEnabled: true, customerWinbackCampaignId: relId },
      user.cookie,
    )
    expect(saved.status).toBe(200)
    expect((await saved.json()).data).toMatchObject({
      customerWinbackEnabled: true,
      customerWinbackCampaignId: relId,
    })
    expect((await (await getJson(url, user.cookie)).json()).data).toMatchObject(
      { customerWinbackEnabled: true, customerWinbackCampaignId: relId },
    )
  })

  it('should let a member read but not change the settings', async () => {
    const { workspace } = await authenticatedOwner()
    const member = await addMember(workspace.id, 'MEMBER')

    const read = await getJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      member.cookie,
    )
    expect(read.status).toBe(200)

    const write = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      { proposalValidityDays: 30 },
      member.cookie,
    )
    expect(write.status).toBe(403)
  })

  it('should reject invalid values', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await patchJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      { proposalValidityDays: 0, leadReopenStage: 'CLOSED' },
      user.cookie,
    )
    expect(res.status).toBe(422)
  })

  it('should reject a malformed JSON body with 422 (not a silent no-op)', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await fetch(
      `${BASE_URL}/api/workspaces/${workspace.id}/crm/settings`,
      {
        method: 'PATCH',
        headers: { ...defaultHeaders, Cookie: user.cookie },
        body: '{"proposalValidityDays": 30,',
      },
    )
    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('VALIDATION_ERROR')
  })

  it('should return 403 to a non-member', async () => {
    const { workspace } = await authenticatedOwner()
    const stranger = await createAuthenticatedUser()

    const res = await getJson(
      `/api/workspaces/${workspace.id}/crm/settings`,
      stranger.cookie,
    )
    expect(res.status).toBe(403)
  })
})
