import { describe, expect, it } from 'vitest'
import { seedCrmEmailBuilderTemplate } from '@/src/__tests__/factories/crm-email-marketing.factory'
import {
  createSiteDocument,
  seedSite,
  seedSiteGlobal,
  seedSitePage,
} from '@/src/__tests__/factories/site.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CanvasCollabRepository } from '../canvas-collab.repository'

async function fixture() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const site = await seedSite(workspace.id, user.id)
  return { workspace, user, site }
}

describe('CanvasCollabRepository', () => {
  it('resolves pages and globals to their site and workspace', async () => {
    const { workspace, site } = await fixture()
    const page = await seedSitePage(site.id)
    const global = await seedSiteGlobal(site.id)
    expect(
      expectOk(await CanvasCollabRepository.findSitePage(page.id)),
    ).toEqual({
      workspaceId: workspace.id,
      siteId: site.id,
      document: createSiteDocument(),
    })
    expect(
      expectOk(await CanvasCollabRepository.findSiteGlobal(global.id)),
    ).toMatchObject({ workspaceId: workspace.id, siteId: site.id })
    expectErr(
      await CanvasCollabRepository.findSitePage('missing'),
      'CANVAS_COLLAB_NOT_FOUND',
    )
    expectErr(
      await CanvasCollabRepository.findSiteGlobal('missing'),
      'CANVAS_COLLAB_NOT_FOUND',
    )
  })

  it('resolves only live visual-builder e-mail templates', async () => {
    const { workspace, user } = await fixture()
    const template = await seedCrmEmailBuilderTemplate(workspace.id, user.id)
    const found = expectOk(
      await CanvasCollabRepository.findEmailTemplate(template.id),
    )
    expect(found).toMatchObject({ workspaceId: workspace.id, siteId: null })
    expect(found.document).toEqual(template.builderDocument)

    await prisma.crmEmailTemplate.update({
      where: { id: template.id },
      data: { deletedAt: new Date() },
    })
    expectErr(
      await CanvasCollabRepository.findEmailTemplate(template.id),
      'CANVAS_COLLAB_NOT_FOUND',
    )
  })
})
