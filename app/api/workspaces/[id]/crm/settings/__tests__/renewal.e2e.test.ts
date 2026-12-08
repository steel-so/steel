import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
} from '@/src/__tests__/helpers/e2e'

describe('renewal settings round trip', () => {
  it('should save and read the renewal lead days and auto-create flag', async () => {
    const { user, workspace } = await authenticatedOwner()
    const url = `/api/workspaces/${workspace.id}/crm/settings`

    const initial = await (await getJson(url, user.cookie)).json()
    expect(initial.data).toMatchObject({
      renewalLeadDays: 60,
      renewalAutoCreateOpportunity: true,
    })

    const updated = await patchJson(
      url,
      { renewalLeadDays: 45, renewalAutoCreateOpportunity: false },
      user.cookie,
    )
    expect(updated.status).toBe(200)

    const read = await (await getJson(url, user.cookie)).json()
    expect(read.data).toMatchObject({
      renewalLeadDays: 45,
      renewalAutoCreateOpportunity: false,
      isDefault: false,
    })

    const invalid = await patchJson(url, { renewalLeadDays: 3 }, user.cookie)
    expect(invalid.status).toBe(422)
  })
})
