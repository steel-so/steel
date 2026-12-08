import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmProductRelationRepository } from '../crm-product-relation.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

async function seedPair() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const [product, related] = await Promise.all([
    seedCrmProduct(workspace.id, user.id),
    seedCrmProduct(workspace.id, user.id),
  ])
  return { workspace, user, product, related }
}

describe('CrmProductRelationRepository', () => {
  it('should create, list, find, update and remove a relation', async () => {
    const { workspace, user, product, related } = await seedPair()

    const row = expectOk(
      await CrmProductRelationRepository.create({
        workspaceId: workspace.id,
        productId: product.id,
        relatedProductId: related.id,
        relation: 'UPGRADE',
        createdById: user.id,
      }),
    )
    expect(row.relatedProduct.id).toBe(related.id)

    expect(
      expectOk(
        await CrmProductRelationRepository.listByProduct(
          workspace.id,
          product.id,
        ),
      ).map((r) => r.id),
    ).toEqual([row.id])
    expect(
      expectOk(
        await CrmProductRelationRepository.listByWorkspace(workspace.id),
      ),
    ).toHaveLength(1)
    expect(
      expectOk(
        await CrmProductRelationRepository.findById(
          row.id,
          workspace.id,
          product.id,
        ),
      ).id,
    ).toBe(row.id)
    expectErr(
      await CrmProductRelationRepository.findById(
        row.id,
        workspace.id,
        related.id,
      ),
      'CRM_PRODUCT_RELATION_NOT_FOUND',
    )

    const updated = expectOk(
      await CrmProductRelationRepository.update(row.id, {
        minContractAgeDays: 30,
        note: 'x',
      }),
    )
    expect(updated.minContractAgeDays).toBe(30)

    await prisma.crmProduct.update({
      where: { id: related.id },
      data: { deletedAt: new Date() },
    })
    expect(
      expectOk(
        await CrmProductRelationRepository.listByWorkspace(workspace.id),
      ),
    ).toHaveLength(0)

    expectOk(await CrmProductRelationRepository.remove(row.id))
    expect(
      expectOk(
        await CrmProductRelationRepository.listByProduct(
          workspace.id,
          product.id,
        ),
      ),
    ).toHaveLength(0)
  })

  it('should return a conflict on a duplicate relation and on a colliding update', async () => {
    const { workspace, user, product, related } = await seedPair()
    const base = {
      workspaceId: workspace.id,
      productId: product.id,
      relatedProductId: related.id,
      createdById: user.id,
    }
    expectOk(
      await CrmProductRelationRepository.create({
        ...base,
        relation: 'UPGRADE',
      }),
    )
    expectErr(
      await CrmProductRelationRepository.create({
        ...base,
        relation: 'UPGRADE',
      }),
      'CRM_PRODUCT_RELATION_CONFLICT',
    )
    const other = expectOk(
      await CrmProductRelationRepository.create({
        ...base,
        relation: 'COMPLEMENT',
      }),
    )
    expectErr(
      await CrmProductRelationRepository.update(other.id, {
        relation: 'UPGRADE',
      }),
      'CRM_PRODUCT_RELATION_CONFLICT',
    )
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmProductRelation, 'findMany').mockRejectedValue(boom)
    vi.spyOn(prisma.crmProductRelation, 'findFirst').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmProductRelation, 'create').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmProductRelation, 'update').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmProductRelation, 'delete').mockRejectedValueOnce(boom)

    expectErr(
      await CrmProductRelationRepository.listByProduct('w', 'p'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmProductRelationRepository.listByWorkspace('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmProductRelationRepository.findById('i', 'w', 'p'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmProductRelationRepository.create({
        workspaceId: 'w',
        productId: 'p',
        relatedProductId: 'r',
        relation: 'UPGRADE',
        createdById: 'u',
      }),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmProductRelationRepository.update('i', {}),
      'DATABASE_ERROR',
    )
    expectErr(await CrmProductRelationRepository.remove('i'), 'DATABASE_ERROR')
  })
})
