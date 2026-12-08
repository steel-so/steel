import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmPriceListRepository } from '../crm-price-list.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmPriceListRepository', () => {
  it('should create, find, list, update and soft delete scoped to the workspace', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    const list = expectOk(
      await CrmPriceListRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Tabela A',
      }),
    )
    expect(list.items).toEqual([])
    expect(list.currency).toBe('BRL')

    expect(
      expectOk(await CrmPriceListRepository.listByWorkspace(workspace.id)).map(
        (l) => l.id,
      ),
    ).toEqual([list.id])
    expectErr(
      await CrmPriceListRepository.findById(list.id, other.id),
      'RESOURCE_NOT_FOUND',
    )

    const updated = expectOk(
      await CrmPriceListRepository.update(list.id, {
        name: 'Tabela B',
        active: false,
      }),
    )
    expect(updated.name).toBe('Tabela B')
    expect(updated.active).toBe(false)

    expectOk(await CrmPriceListRepository.softDelete(list.id))
    expectErr(
      await CrmPriceListRepository.findById(list.id, workspace.id),
      'RESOURCE_NOT_FOUND',
    )
    expect(
      expectOk(await CrmPriceListRepository.listByWorkspace(workspace.id)),
    ).toHaveLength(0)
  })

  it('should replace the items and list entries for a set of products', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const [p1, p2] = await Promise.all([
      seedCrmProduct(workspace.id, user.id),
      seedCrmProduct(workspace.id, user.id),
    ])
    const list = expectOk(
      await CrmPriceListRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Tabela',
      }),
    )

    const first = expectOk(
      await CrmPriceListRepository.replaceItems(list.id, [
        { productId: p1.id, price: 10 },
        { productId: p2.id, price: 20, validFrom: new Date() },
      ]),
    )
    expect(first.items).toHaveLength(2)

    const second = expectOk(
      await CrmPriceListRepository.replaceItems(list.id, [
        { productId: p1.id, price: 15 },
      ]),
    )
    expect(second.items.map((i) => Number(i.price))).toEqual([15])

    const entries = expectOk(
      await CrmPriceListRepository.listEntries(list.id, [p1.id, p2.id]),
    )
    expect(entries.map((i) => i.productId)).toEqual([p1.id])
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmPriceList, 'findMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmPriceList, 'findFirst').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmPriceList, 'create').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmPriceList, 'update').mockRejectedValue(boom)
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmPriceListItem, 'findMany').mockRejectedValueOnce(boom)

    expectErr(
      await CrmPriceListRepository.listByWorkspace('w'),
      'DATABASE_ERROR',
    )
    expectErr(await CrmPriceListRepository.findById('i', 'w'), 'DATABASE_ERROR')
    expectErr(
      await CrmPriceListRepository.create({
        workspaceId: 'w',
        createdById: 'u',
        name: 'n',
      }),
      'DATABASE_ERROR',
    )
    expectErr(await CrmPriceListRepository.update('i', {}), 'DATABASE_ERROR')
    expectErr(await CrmPriceListRepository.softDelete('i'), 'DATABASE_ERROR')
    expectErr(
      await CrmPriceListRepository.replaceItems('i', []),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmPriceListRepository.listEntries('i', ['p']),
      'DATABASE_ERROR',
    )
  })
})
