import type { Role } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { createFakeCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-product.repository')
vi.mock('@/src/repositories/crm-price-list.repository')

import { CrmPriceListRepository } from '@/src/repositories/crm-price-list.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CrmPriceListService } from '../crm-price-list.service'

const membershipRepo = vi.mocked(MembershipRepository)
const productRepo = vi.mocked(CrmProductRepository)
const listRepo = vi.mocked(CrmPriceListRepository)

function asRole(role: Role) {
  membershipRepo.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

function fakeList(overrides: Record<string, unknown> = {}) {
  const now = new Date()
  return {
    id: 'pl1',
    workspaceId: 'ws1',
    name: 'Varejo',
    currency: 'BRL',
    active: true,
    validFrom: null,
    validUntil: null,
    createdById: 'u1',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    items: [
      {
        id: 'i1',
        priceListId: 'pl1',
        productId: 'p1',
        price: new Prisma.Decimal(80),
        validFrom: null,
        validUntil: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    ...overrides,
  }
}

describe('CrmPriceListService', () => {
  it('forbids a viewer from creating a price list', async () => {
    asRole('VIEWER')
    const result = await CrmPriceListService.create('u1', 'ws1', {
      name: 'X',
      currency: 'BRL',
      active: true,
    })
    expectErr(result, 'FORBIDDEN')
    expect(listRepo.create).not.toHaveBeenCalled()
  })

  it('refuses to price a product that is not in the workspace catalog', async () => {
    asRole('OWNER')
    listRepo.findById.mockResolvedValue(ok(fakeList() as never))
    productRepo.listByWorkspace.mockResolvedValue(ok([]))

    const result = await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', {
      items: [{ productId: 'ghost', price: 10 }],
    })

    expectErr(result, 'VALIDATION_ERROR')
    expect(listRepo.replaceItems).not.toHaveBeenCalled()
  })

  it('returns not found for a list of another workspace', async () => {
    asRole('OWNER')
    listRepo.findById.mockResolvedValue(err(notFound('CrmPriceList')))
    const result = await CrmPriceListService.getById('u1', 'ws1', 'other')
    expectErr(result, 'RESOURCE_NOT_FOUND')
  })

  describe('resolvePrices', () => {
    const product = createFakeCrmProduct({
      id: 'p1',
      unitPrice: new Prisma.Decimal(100),
    })
    const unlisted = createFakeCrmProduct({
      id: 'p2',
      unitPrice: new Prisma.Decimal(50),
    })

    it('prefers the price list and falls back to the catalog per product', async () => {
      asRole('MEMBER')
      productRepo.listByWorkspace.mockResolvedValue(ok([product, unlisted]))
      listRepo.findById.mockResolvedValue(ok(fakeList() as never))

      const result = await CrmPriceListService.resolvePrices('u1', 'ws1', {
        priceListId: 'pl1',
        productIds: ['p1', 'p2'],
      })

      const prices = expectOk(result)
      expect(prices).toEqual([
        {
          productId: 'p1',
          unitPrice: 80,
          source: 'PRICE_LIST',
          priceListId: 'pl1',
          currency: 'BRL',
        },
        {
          productId: 'p2',
          unitPrice: 50,
          source: 'CATALOG',
          priceListId: null,
          currency: 'BRL',
        },
      ])
    })

    it('uses catalog prices when no list is given', async () => {
      asRole('MEMBER')
      productRepo.listByWorkspace.mockResolvedValue(ok([product]))

      const result = await CrmPriceListService.resolvePrices('u1', 'ws1', {
        productIds: ['p1'],
      })

      expect(expectOk(result)[0]?.unitPrice).toBe(100)
      expect(listRepo.findById).not.toHaveBeenCalled()
    })

    it('ignores an expired list', async () => {
      asRole('MEMBER')
      productRepo.listByWorkspace.mockResolvedValue(ok([product]))
      listRepo.findById.mockResolvedValue(
        ok(fakeList({ validUntil: new Date('2020-01-01') }) as never),
      )

      const result = await CrmPriceListService.resolvePrices('u1', 'ws1', {
        priceListId: 'pl1',
        productIds: ['p1'],
      })

      expect(expectOk(result)[0]?.source).toBe('CATALOG')
    })
  })

  describe('crud and failure paths', () => {
    const boom = err(notFound('CrmPriceList'))

    it('lists the workspace price lists', async () => {
      asRole('MEMBER')
      listRepo.listByWorkspace.mockResolvedValue(ok([fakeList() as never]))
      expect(
        expectOk(await CrmPriceListService.list('u1', 'ws1')),
      ).toHaveLength(1)
    })

    it('propagates a list failure and a forbidden list', async () => {
      asRole('MEMBER')
      listRepo.listByWorkspace.mockResolvedValue(boom)
      expectErr(await CrmPriceListService.list('u1', 'ws1'))
      membershipRepo.findByUserAndWorkspace.mockResolvedValue(ok(null as never))
      expectErr(await CrmPriceListService.list('u1', 'ws1'))
    })

    it('gets a list by id', async () => {
      asRole('MEMBER')
      listRepo.findById.mockResolvedValue(ok(fakeList() as never))
      expect(
        expectOk(await CrmPriceListService.getById('u1', 'ws1', 'pl1')).id,
      ).toBe('pl1')
    })

    it('creates a list and propagates a create failure', async () => {
      asRole('OWNER')
      const dto = { name: 'X', currency: 'BRL', active: true }
      listRepo.create.mockResolvedValue(ok(fakeList() as never))
      expectOk(await CrmPriceListService.create('u1', 'ws1', dto))
      listRepo.create.mockResolvedValue(boom)
      expectErr(await CrmPriceListService.create('u1', 'ws1', dto))
    })

    it('updates a list and propagates each failure', async () => {
      asRole('OWNER')
      listRepo.findById.mockResolvedValue(ok(fakeList() as never))
      listRepo.update.mockResolvedValue(ok(fakeList() as never))
      expectOk(
        await CrmPriceListService.update('u1', 'ws1', 'pl1', { name: 'Y' }),
      )

      listRepo.update.mockResolvedValue(boom)
      expectErr(
        await CrmPriceListService.update('u1', 'ws1', 'pl1', { name: 'Y' }),
      )

      listRepo.findById.mockResolvedValue(boom)
      expectErr(
        await CrmPriceListService.update('u1', 'ws1', 'pl1', { name: 'Y' }),
      )

      asRole('VIEWER')
      expectErr(
        await CrmPriceListService.update('u1', 'ws1', 'pl1', { name: 'Y' }),
        'FORBIDDEN',
      )
    })

    it('removes a list and propagates each failure', async () => {
      asRole('OWNER')
      listRepo.findById.mockResolvedValue(ok(fakeList() as never))
      listRepo.softDelete.mockResolvedValue(ok(undefined as never))
      expectOk(await CrmPriceListService.remove('u1', 'ws1', 'pl1'))

      listRepo.softDelete.mockResolvedValue(boom)
      expectErr(await CrmPriceListService.remove('u1', 'ws1', 'pl1'))

      listRepo.findById.mockResolvedValue(boom)
      expectErr(await CrmPriceListService.remove('u1', 'ws1', 'pl1'))

      asRole('VIEWER')
      expectErr(
        await CrmPriceListService.remove('u1', 'ws1', 'pl1'),
        'FORBIDDEN',
      )
    })

    it('replaces the items and propagates each failure', async () => {
      asRole('OWNER')
      const items = [{ productId: 'p1', price: 10 }]
      listRepo.findById.mockResolvedValue(ok(fakeList() as never))
      productRepo.listByWorkspace.mockResolvedValue(
        ok([createFakeCrmProduct({ id: 'p1' })]),
      )
      listRepo.replaceItems.mockResolvedValue(ok(fakeList() as never))
      expectOk(
        await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', { items }),
      )

      listRepo.replaceItems.mockResolvedValue(boom)
      expectErr(
        await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', { items }),
      )

      productRepo.listByWorkspace.mockResolvedValue(boom as never)
      expectErr(
        await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', { items }),
      )

      listRepo.findById.mockResolvedValue(boom)
      expectErr(
        await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', { items }),
      )

      asRole('VIEWER')
      expectErr(
        await CrmPriceListService.replaceItems('u1', 'ws1', 'pl1', { items }),
        'FORBIDDEN',
      )
    })

    it('fails resolvePrices on forbidden, product and list failures', async () => {
      const input = { priceListId: 'pl1', productIds: ['p1'] }
      membershipRepo.findByUserAndWorkspace.mockResolvedValue(ok(null as never))
      expectErr(await CrmPriceListService.resolvePrices('u1', 'ws1', input))

      asRole('MEMBER')
      productRepo.listByWorkspace.mockResolvedValue(boom as never)
      expectErr(await CrmPriceListService.resolvePrices('u1', 'ws1', input))

      productRepo.listByWorkspace.mockResolvedValue(ok([]))
      listRepo.findById.mockResolvedValue(boom)
      expectErr(await CrmPriceListService.resolvePrices('u1', 'ws1', input))
    })
  })
})
