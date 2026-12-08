import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmReportEntryRepository } from '../crm-report-entry.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmReportEntryRepository', () => {
  it('should position, create, list, find and soft delete entries', async () => {
    const workspace = await seedWorkspace()

    expect(
      expectOk(await CrmReportEntryRepository.nextPosition(workspace.id)),
    ).toBe(0)

    const first = expectOk(
      await CrmReportEntryRepository.create({
        workspaceId: workspace.id,
        reportKey: 'campaigns',
        name: 'Campanhas',
        position: 0,
        isSystem: true,
      }),
    )
    const second = expectOk(
      await CrmReportEntryRepository.create({
        workspaceId: workspace.id,
        reportKey: 'sales',
        name: 'Vendas',
        position: 1,
        isDefault: true,
      }),
    )

    expect(
      expectOk(await CrmReportEntryRepository.nextPosition(workspace.id)),
    ).toBe(2)
    expect(
      expectOk(
        await CrmReportEntryRepository.listByWorkspace(workspace.id),
      ).map((e) => e.id),
    ).toEqual([second.id, first.id])
    expect(
      expectOk(await CrmReportEntryRepository.findById(workspace.id, first.id))
        ?.id,
    ).toBe(first.id)
    expect(
      expectOk(
        await CrmReportEntryRepository.findSystem(workspace.id, 'campaigns'),
      )?.id,
    ).toBe(first.id)
    expect(
      expectOk(
        await CrmReportEntryRepository.findSystem(workspace.id, 'sales'),
      ),
    ).toBeNull()

    expectOk(await CrmReportEntryRepository.softDelete(first.id))
    expect(
      expectOk(await CrmReportEntryRepository.findById(workspace.id, first.id)),
    ).toBeNull()
  })

  it('should return a conflict when the system entry already exists', async () => {
    const workspace = await seedWorkspace()
    const data = {
      workspaceId: workspace.id,
      reportKey: 'campaigns',
      name: 'Campanhas',
      isSystem: true,
    }
    expectOk(await CrmReportEntryRepository.create(data))

    expectErr(await CrmReportEntryRepository.create(data), 'CONFLICT')
  })

  it('should upsert, read and delete a saved view', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])

    expect(
      expectOk(
        await CrmReportEntryRepository.findSavedView(
          workspace.id,
          user.id,
          'sales',
        ),
      ),
    ).toBeNull()
    expectOk(
      await CrmReportEntryRepository.upsertSavedView(
        workspace.id,
        user.id,
        'sales',
        { a: 1 },
      ),
    )
    const view = expectOk(
      await CrmReportEntryRepository.upsertSavedView(
        workspace.id,
        user.id,
        'sales',
        { a: 2 },
      ),
    )
    expect(view.filters).toEqual({ a: 2 })

    expectOk(
      await CrmReportEntryRepository.deleteSavedView(
        workspace.id,
        user.id,
        'sales',
      ),
    )
    expect(
      expectOk(
        await CrmReportEntryRepository.findSavedView(
          workspace.id,
          user.id,
          'sales',
        ),
      ),
    ).toBeNull()
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmReportEntry, 'findMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmReportEntry, 'findFirst').mockRejectedValue(boom)
    vi.spyOn(prisma.crmReportEntry, 'create').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmReportEntry, 'update').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmReportEntry, 'aggregate').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmReportSavedView, 'findUnique').mockRejectedValueOnce(
      boom,
    )
    vi.spyOn(prisma.crmReportSavedView, 'upsert').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmReportSavedView, 'deleteMany').mockRejectedValueOnce(
      boom,
    )

    expectErr(
      await CrmReportEntryRepository.listByWorkspace('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.findById('w', 'i'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.findSystem('w', 'k'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.create({
        workspaceId: 'w',
        reportKey: 'k',
        name: 'n',
      }),
      'DATABASE_ERROR',
    )
    expectErr(await CrmReportEntryRepository.softDelete('i'), 'DATABASE_ERROR')
    expectErr(
      await CrmReportEntryRepository.nextPosition('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.findSavedView('w', 'u', 'k'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.upsertSavedView('w', 'u', 'k', {}),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportEntryRepository.deleteSavedView('w', 'u', 'k'),
      'DATABASE_ERROR',
    )
  })
})
