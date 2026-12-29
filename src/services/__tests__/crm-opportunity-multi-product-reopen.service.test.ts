import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmOpportunity,
  createFakeCrmOpportunityLineItem,
} from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  createFakeCrmPipeline,
  createFakeCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { createFakeCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-linked-records', () => ({
  assertLinkedRecords: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/services/crm-opportunity-webhooks', () => ({
  emitCrmOpportunityStageWebhooks: vi.fn(async () => undefined),
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/crm-pipeline.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/repositories/crm-custom-field.repository')
vi.mock('@/src/repositories/crm-product.repository')
vi.mock('@/src/services/crm-workflow-dispatcher', () => ({
  dispatchCrmWorkflowRecordEvent: vi.fn(async () => undefined),
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmCustomFieldValueRepository } from '@/src/repositories/crm-custom-field.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import {
  CrmOpportunityLineItemRepository,
  CrmOpportunityRepository,
} from '@/src/repositories/crm-opportunity.repository'
import {
  CrmPipelineRepository,
  CrmPipelineStageRepository,
} from '@/src/repositories/crm-pipeline.repository'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { notifyCrmOpportunityReopened } from '@/src/services/crm-notifications'
import { emitCrmOpportunityStageWebhooks } from '@/src/services/crm-opportunity-webhooks'
import { CrmOpportunityService } from '../crm-opportunity.service'

const memberships = vi.mocked(MembershipRepository)
const opportunities = vi.mocked(CrmOpportunityRepository)
const leads = vi.mocked(CrmLeadRepository)
const pipelines = vi.mocked(CrmPipelineRepository)
const stages = vi.mocked(CrmPipelineStageRepository)
const products = vi.mocked(CrmProductRepository)
const customValues = vi.mocked(CrmCustomFieldValueRepository)

const OPEN = createFakeCrmPipelineStage({
  id: 's-open',
  pipelineId: 'pl1',
  category: 'OPEN',
  position: 0,
})
const OPEN_2 = createFakeCrmPipelineStage({
  id: 's-open-2',
  pipelineId: 'pl1',
  category: 'OPEN',
  position: 1,
})
const LOST = createFakeCrmPipelineStage({
  id: 's-lost',
  pipelineId: 'pl1',
  category: 'LOST',
  position: 2,
})
const WON = createFakeCrmPipelineStage({
  id: 's-won',
  pipelineId: 'pl1',
  category: 'WON',
  position: 3,
})
const ALL_STAGES = [OPEN, OPEN_2, LOST, WON]

function stageById(id: string) {
  const stage = ALL_STAGES.find((candidate) => candidate.id === id)
  return stage ? ok(stage) : err(notFound('CrmPipelineStage'))
}

beforeEach(() => {
  vi.clearAllMocks()
  memberships.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  customValues.listByRecords.mockResolvedValue(ok([]))
  pipelines.findById.mockResolvedValue(ok(createFakeCrmPipeline({ id: 'pl1' })))
  stages.findById.mockImplementation(async (id) => stageById(id))
  stages.listByPipeline.mockResolvedValue(ok(ALL_STAGES))
  leads.findById.mockResolvedValue(ok({ id: 'lead1' } as never))
  products.findById.mockResolvedValue(
    ok(createFakeCrmProduct({ id: 'prod1', name: 'Plano' })),
  )
  opportunities.findOpenByLeadAndProduct.mockResolvedValue(ok(null))
  vi.mocked(CrmOpportunityLineItemRepository).create.mockResolvedValue(
    ok(createFakeCrmOpportunityLineItem()),
  )
  opportunities.create.mockImplementation(async (data) =>
    ok(createFakeCrmOpportunity({ ...data, id: 'new1' } as never)),
  )
  opportunities.update.mockImplementation(async (id, data) =>
    ok(createFakeCrmOpportunity({ id, ...(data as object) } as never)),
  )
})

function lastCreate() {
  return opportunities.create.mock.calls.at(-1)?.[0]
}
function lastUpdate() {
  return opportunities.update.mock.calls.at(-1)?.[1]
}

describe('create() with a lead', () => {
  it('links the opportunity to a lead of the workspace', async () => {
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Plano Pro',
        pipelineId: 'pl1',
        stageId: 's-open',
        leadId: 'lead1',
      }),
    )
    expect(leads.findById).toHaveBeenCalledWith('lead1', 'ws1')
    expect(lastCreate()?.leadId).toBe('lead1')
  })

  it('refuses a lead from another workspace', async () => {
    leads.findById.mockResolvedValue(err(notFound('CrmLead')))
    expectErr(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'X',
        pipelineId: 'pl1',
        stageId: 's-open',
        leadId: 'foreign',
      }),
      'RESOURCE_NOT_FOUND',
    )
    expect(opportunities.create).not.toHaveBeenCalled()
  })

  it('allows several opportunities for the same lead when the products differ', async () => {
    for (const productId of ['prod1', 'prod2']) {
      expectOk(
        await CrmOpportunityService.create('u1', 'ws1', {
          name: `Negócio ${productId}`,
          pipelineId: 'pl1',
          stageId: 's-open',
          leadId: 'lead1',
          productId,
        }),
      )
    }
    expect(opportunities.create).toHaveBeenCalledTimes(2)
  })

  it('creates without a lead (0 opportunities per lead stays valid)', async () => {
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Sem lead',
        pipelineId: 'pl1',
        stageId: 's-open',
      }),
    )
    expect(leads.findById).not.toHaveBeenCalled()
    expect(lastCreate()?.leadId).toBeUndefined()
  })
})

describe('primary product', () => {
  it('defaults to the product of the first line item', async () => {
    products.findById.mockResolvedValue(
      ok(createFakeCrmProduct({ id: 'prod-first' })),
    )
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Itens',
        pipelineId: 'pl1',
        stageId: 's-open',
        lineItems: [
          { productId: 'prod-first', quantity: 1, discountPct: 0 },
          { productId: 'prod-second', quantity: 1, discountPct: 0 },
        ],
      }),
    )
    expect(lastCreate()?.productId).toBe('prod-first')
  })

  it('keeps an explicit productId over the line items', async () => {
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Explícito',
        pipelineId: 'pl1',
        stageId: 's-open',
        productId: 'prod-explicit',
        lineItems: [{ productId: 'prod1', quantity: 1, discountPct: 0 }],
      }),
    )
    expect(lastCreate()?.productId).toBe('prod-explicit')
  })

  it('rejects an unknown product', async () => {
    products.findById.mockResolvedValue(err(notFound('CrmProduct')))
    expectErr(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'X',
        pipelineId: 'pl1',
        stageId: 's-open',
        productId: 'ghost',
      }),
      'RESOURCE_NOT_FOUND',
    )
  })
})

describe('one open opportunity per lead and product', () => {
  const input = {
    name: 'Segundo',
    pipelineId: 'pl1',
    stageId: 's-open',
    leadId: 'lead1',
    productId: 'prod1',
  }

  it('refuses a second open opportunity with CRM_OPPORTUNITY_DUPLICATE_PRODUCT', async () => {
    opportunities.findOpenByLeadAndProduct.mockResolvedValue(
      ok(createFakeCrmOpportunity({ id: 'existing' })),
    )
    expectErr(
      await CrmOpportunityService.create('u1', 'ws1', input),
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
    expect(opportunities.create).not.toHaveBeenCalled()
  })

  it('accepts it with allowDuplicateProduct', async () => {
    opportunities.findOpenByLeadAndProduct.mockResolvedValue(
      ok(createFakeCrmOpportunity({ id: 'existing' })),
    )
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        ...input,
        allowDuplicateProduct: true,
      }),
    )
    expect(opportunities.findOpenByLeadAndProduct).not.toHaveBeenCalled()
    expect(opportunities.create).toHaveBeenCalled()
  })

  it('does not run the guard for a deal created already closed', async () => {
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        ...input,
        stageId: 's-won',
      }),
    )
    expect(opportunities.findOpenByLeadAndProduct).not.toHaveBeenCalled()
  })

  it('checks the guard when an update moves the lead or product, excluding itself', async () => {
    opportunities.findById.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          pipelineId: 'pl1',
          stageId: 's-open',
        }),
      ),
    )
    opportunities.findOpenByLeadAndProduct.mockResolvedValue(
      ok(createFakeCrmOpportunity({ id: 'other' })),
    )
    expectErr(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        leadId: 'lead1',
        productId: 'prod1',
      }),
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
    expect(opportunities.findOpenByLeadAndProduct).toHaveBeenCalledWith(
      'ws1',
      'lead1',
      'prod1',
      'op1',
    )
  })

  it('does not run the guard on an unrelated edit', async () => {
    opportunities.findById.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          pipelineId: 'pl1',
          stageId: 's-open',
          leadId: 'lead1',
          productId: 'prod1',
        }),
      ),
    )
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', { name: 'Novo' }),
    )
    expect(opportunities.findOpenByLeadAndProduct).not.toHaveBeenCalled()
  })
})

describe('loss reason', () => {
  function existingIn(stageId: string, extra = {}) {
    opportunities.findById.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          pipelineId: 'pl1',
          stageId,
          ...extra,
        }),
      ),
    )
  }

  it('is required when moving to a LOST stage (422 code)', async () => {
    existingIn('s-open')
    expectErr(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
      }),
      'CRM_OPPORTUNITY_LOSS_REASON_REQUIRED',
    )
    expect(opportunities.update).not.toHaveBeenCalled()
  })

  it('is stored with the detail when moving to a LOST stage', async () => {
    existingIn('s-open')
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
        lossReason: 'PRICE',
        lossDetail: '  caro demais  ',
      }),
    )
    expect(lastUpdate()).toMatchObject({
      lossReason: 'PRICE',
      lossDetail: 'caro demais',
      lossResumeAt: null,
    })
  })

  it('keeps the resume date only for PROJECT_POSTPONED', async () => {
    existingIn('s-open')
    const resume = new Date('2027-02-01')
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
        lossReason: 'PROJECT_POSTPONED',
        lossResumeAt: resume,
      }),
    )
    expect(lastUpdate()?.lossResumeAt).toBe(resume)

    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
        lossReason: 'NO_BUDGET',
        lossResumeAt: resume,
      }),
    )
    expect(lastUpdate()?.lossResumeAt).toBeNull()
  })

  it('is required when creating straight into a LOST stage', async () => {
    expectErr(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Perdido',
        pipelineId: 'pl1',
        stageId: 's-lost',
      }),
      'CRM_OPPORTUNITY_LOSS_REASON_REQUIRED',
    )
    expectOk(
      await CrmOpportunityService.create('u1', 'ws1', {
        name: 'Perdido',
        pipelineId: 'pl1',
        stageId: 's-lost',
        lossReason: 'NO_RESPONSE',
      }),
    )
    expect(lastCreate()?.lossReason).toBe('NO_RESPONSE')
  })

  it('is cleared when the deal leaves a LOST stage', async () => {
    existingIn('s-lost', { lossReason: 'PRICE' })
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-open',
      }),
    )
    expect(lastUpdate()).toMatchObject({
      lossReason: null,
      lossDetail: null,
      lossResumeAt: null,
    })
  })

  it('is refused for a stage that is not LOST', async () => {
    existingIn('s-open')
    expectErr(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-open-2',
        lossReason: 'PRICE',
      }),
      'BAD_REQUEST',
    )
  })

  it('does not ask again when the deal stays in the LOST stage', async () => {
    existingIn('s-lost', { lossReason: 'PRICE' })
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
        name: 'Renomeado',
      }),
    )
    expect(lastUpdate()?.lossReason).toBeUndefined()
  })
})

describe('reopen()', () => {
  function lostOpportunity(extra = {}) {
    opportunities.findById.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          pipelineId: 'pl1',
          stageId: 's-lost',
          ownerId: 'owner1',
          lossReason: 'PRICE',
          ...extra,
        }),
      ),
    )
    opportunities.reopen.mockImplementation(async (id, data) =>
      ok(
        createFakeCrmOpportunity({
          id,
          pipelineId: 'pl1',
          stageId: data.toStageId,
          ownerId: 'owner1',
          lossReason: null,
        }),
      ),
    )
  }

  it('moves to the first OPEN stage and records the history', async () => {
    lostOpportunity()
    const dto = expectOk(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', {
        reason: 'Cliente voltou a pedir proposta',
      }),
    )
    expect(dto.stageId).toBe('s-open')
    expect(dto.lossReason).toBeNull()
    expect(opportunities.reopen).toHaveBeenCalledWith('op1', {
      workspaceId: 'ws1',
      reason: 'Cliente voltou a pedir proposta',
      fromStageId: 's-lost',
      toStageId: 's-open',
      pipelineId: 'pl1',
      reopenedById: 'u1',
    })
  })

  it('audits, notifies the owner and emits the stage webhooks', async () => {
    lostOpportunity()
    expectOk(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', {
        reason: 'Voltou',
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_opportunity',
        targetId: 'op1',
        meta: expect.objectContaining({
          reopened: true,
          previousLossReason: 'PRICE',
        }),
      }),
    )
    expect(notifyCrmOpportunityReopened).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'owner1', reason: 'Voltou' }),
    )
    expect(emitCrmOpportunityStageWebhooks).toHaveBeenCalledWith(
      expect.objectContaining({
        before: expect.objectContaining({ stageId: 's-lost' }),
        after: expect.objectContaining({ stageId: 's-open' }),
      }),
    )
  })

  it('honours a chosen OPEN stage', async () => {
    lostOpportunity()
    expectOk(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', {
        reason: 'Voltou',
        stageId: 's-open-2',
      }),
    )
    expect(opportunities.reopen.mock.calls[0]?.[1].toStageId).toBe('s-open-2')
  })

  it('refuses a chosen stage that is not OPEN', async () => {
    lostOpportunity()
    expectErr(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', {
        reason: 'Voltou',
        stageId: 's-won',
      }),
      'BAD_REQUEST',
    )
    expect(opportunities.reopen).not.toHaveBeenCalled()
  })

  it('refuses an opportunity that is not LOST', async () => {
    opportunities.findById.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          pipelineId: 'pl1',
          stageId: 's-open',
        }),
      ),
    )
    expectErr(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', { reason: 'x' }),
      'CRM_OPPORTUNITY_REOPEN_NOT_ALLOWED',
    )
    expect(opportunities.reopen).not.toHaveBeenCalled()
  })

  it('refuses when another open opportunity holds the same lead and product', async () => {
    lostOpportunity({ leadId: 'lead1', productId: 'prod1' })
    opportunities.findOpenByLeadAndProduct.mockResolvedValue(
      ok(createFakeCrmOpportunity({ id: 'other' })),
    )
    expectErr(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', { reason: 'x' }),
      'CRM_OPPORTUNITY_DUPLICATE_PRODUCT',
    )
    expectOk(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', {
        reason: 'x',
        allowDuplicateProduct: true,
      }),
    )
  })

  it('maps a lost race (no longer in the LOST stage) to reopen-not-allowed', async () => {
    lostOpportunity()
    opportunities.reopen.mockResolvedValue(ok(null))
    expectErr(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', { reason: 'x' }),
      'CRM_OPPORTUNITY_REOPEN_NOT_ALLOWED',
    )
  })

  it('needs EDIT access', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(
      await CrmOpportunityService.reopen('u1', 'ws1', 'op1', { reason: 'x' }),
      'FORBIDDEN',
    )
  })
})

describe('listReopenings()', () => {
  it('returns the history as DTOs', async () => {
    opportunities.findById.mockResolvedValue(
      ok(createFakeCrmOpportunity({ id: 'op1' })),
    )
    opportunities.listReopenings.mockResolvedValue(
      ok([
        {
          id: 'r1',
          opportunityId: 'op1',
          workspaceId: 'ws1',
          reason: 'Voltou',
          previousStageId: 's-lost',
          toStageId: 's-open',
          previousLossReason: 'PRICE',
          previousLossDetail: null,
          reopenedById: 'u1',
          createdAt: new Date('2026-12-01T10:00:00.000Z'),
        },
      ]),
    )
    const [first] = expectOk(
      await CrmOpportunityService.listReopenings('u1', 'ws1', 'op1'),
    )
    expect(first).toMatchObject({
      id: 'r1',
      previousLossReason: 'PRICE',
      createdAt: '2026-12-01T10:00:00.000Z',
    })
  })
})
