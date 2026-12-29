import { afterAll, describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWikiPage } from '@/src/__tests__/factories/wiki-page.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WikiLabelRepository } from '../wiki-label.repository'
import { WikiPageRepository } from '../wiki-page.repository'
import { WikiSettingsRepository } from '../wiki-settings.repository'

afterAll(() => {
  vi.restoreAllMocks()
})

async function seedLabel(workspaceId: string, name = 'RH') {
  return expectOk(
    await WikiLabelRepository.create({ workspaceId, name, color: 'green' }),
  )
}

describe('WikiLabelRepository', () => {
  it('should refuse a duplicate name in the same workspace', async () => {
    const workspace = await seedWorkspace()
    const first = await seedLabel(workspace.id, 'RH')
    await seedLabel(workspace.id, 'TI')

    expectErr(
      await WikiLabelRepository.create({
        workspaceId: workspace.id,
        name: 'RH',
        color: 'red',
      }),
      'WIKI_LABEL_CONFLICT',
    )
    expectErr(
      await WikiLabelRepository.update(first.id, { name: 'TI' }),
      'WIKI_LABEL_CONFLICT',
    )
  })

  it('should count live pages per label and keep it on the page', async () => {
    const workspace = await seedWorkspace()
    const user = await seedUser()
    const label = await seedLabel(workspace.id)
    const page = await seedWikiPage(workspace.id, user.id)
    const archived = await seedWikiPage(workspace.id, user.id)
    await prisma.wikiPage.update({
      where: { id: archived.id },
      data: { archivedAt: new Date() },
    })

    expectOk(await WikiLabelRepository.setPageLabels(page.id, [label.id]))
    expectOk(await WikiLabelRepository.setPageLabels(archived.id, [label.id]))

    const [listed] = expectOk(
      await WikiLabelRepository.listByWorkspace(workspace.id),
    )
    expect(listed.pageCount).toBe(1)
    expect(expectOk(await WikiPageRepository.findById(page.id)).labels).toEqual(
      [{ labelId: label.id }],
    )
    expect(
      expectOk(
        await WikiLabelRepository.countInWorkspace(workspace.id, [
          label.id,
          'foreign',
        ]),
      ),
    ).toBe(1)

    expectOk(await WikiLabelRepository.setPageLabels(page.id, []))
    expect(expectOk(await WikiPageRepository.findById(page.id)).labels).toEqual(
      [],
    )
  })
})

describe('WikiSettingsRepository', () => {
  it('should start off and flip the workspace toggle', async () => {
    const workspace = await seedWorkspace()

    expect(expectOk(await WikiSettingsRepository.isEnabled(workspace.id))).toBe(
      false,
    )
    expect(
      expectOk(await WikiSettingsRepository.setEnabled(workspace.id, true)),
    ).toBe(true)
    expect(expectOk(await WikiSettingsRepository.isEnabled(workspace.id))).toBe(
      true,
    )
  })
})
