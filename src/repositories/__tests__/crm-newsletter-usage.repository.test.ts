import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { CrmNewsletterUsageRepository as Repo } from '../crm-newsletter-usage.repository'

describe('CrmNewsletterUsageRepository', () => {
  it('reads the plan and saves the override', async () => {
    const [workspace, user] = await Promise.all([
      seedWorkspace({ activePlan: 'PRO' }),
      seedUser(),
    ])
    expect(expectOk(await Repo.findWorkspacePlan(workspace.id))).toEqual({
      activePlan: 'PRO',
      slug: workspace.slug,
    })
    expect(expectOk(await Repo.findWorkspacePlan('missing'))).toBeNull()

    expect(expectOk(await Repo.findSettings(workspace.id))).toBeNull()
    const saved = expectOk(
      await Repo.upsertSettings(workspace.id, {
        monthlyEmailLimitOverride: 500,
        updatedById: user.id,
      }),
    )
    expect(saved.monthlyEmailLimitOverride).toBe(500)
    const cleared = expectOk(
      await Repo.upsertSettings(workspace.id, {
        monthlyEmailLimitOverride: null,
        updatedById: user.id,
      }),
    )
    expect(cleared.monthlyEmailLimitOverride).toBeNull()
  })

  it('increments the month and claims each threshold once', async () => {
    const workspace = await seedWorkspace()
    expect(expectOk(await Repo.findUsage(workspace.id, '2026-10'))).toBeNull()
    expectOk(await Repo.increment(workspace.id, '2026-10', 40))
    const usage = expectOk(await Repo.increment(workspace.id, '2026-10', 10))
    expect(usage.emailsSent).toBe(50)

    expect(
      expectOk(await Repo.claimThreshold(workspace.id, '2026-10', 50)),
    ).toBe(true)
    expect(
      expectOk(await Repo.claimThreshold(workspace.id, '2026-10', 50)),
    ).toBe(false)
    const read = expectOk(await Repo.findUsage(workspace.id, '2026-10'))
    expect(read?.notifiedThresholds).toEqual([50])
  })
})
