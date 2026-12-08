import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import type { CustomerAudienceRecord } from '@/src/lib/crm-campaign/customer-audience'
import { err, ok } from '@/src/lib/result'
import { CrmCampaignCustomerFiltersSchema } from '@/src/schemas/crm-customer-campaign.schema'

vi.mock('@/lib/axiom/audit')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/repositories/crm-campaign.repository')
vi.mock('@/src/repositories/crm-customer-campaign.repository')
vi.mock('@/src/repositories/crm-email-template.repository')

import { auditMutation } from '@/lib/axiom/audit'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'
import { CrmCustomerCampaignRepository } from '@/src/repositories/crm-customer-campaign.repository'
import { CrmEmailTemplateRepository } from '@/src/repositories/crm-email-template.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmCustomerCampaignService as Service } from '../crm-customer-campaign.service'

const members = vi.mocked(MembershipRepository)
const access = vi.mocked(WorkspaceModuleAccessRepository)
const campaigns = vi.mocked(CrmCampaignRepository)
const customers = vi.mocked(CrmCustomerCampaignRepository)
const templates = vi.mocked(CrmEmailTemplateRepository)

const WS = 'ws1'
const ACTOR = 'u1'
const NOW = new Date('2026-12-20T12:00:00.000Z')

function asRole(role: 'OWNER' | 'MEMBER' | 'VIEWER') {
  members.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role, userId: ACTOR, workspaceId: WS })),
  )
}

function filters(input: Record<string, unknown> = {}) {
  return CrmCampaignCustomerFiltersSchema.parse(input)
}

function record(
  overrides: Partial<CustomerAudienceRecord> = {},
): CustomerAudienceRecord {
  return {
    id: 'cu1',
    status: 'INACTIVE',
    customerSince: new Date('2026-01-01T12:00:00.000Z'),
    lastActivityAt: new Date('2026-06-01T12:00:00.000Z'),
    accountOwnerId: null,
    sourceLeadId: null,
    person: {
      id: 'p1',
      name: 'Maria Souza',
      emails: ['maria@acme.com'],
      phones: [],
    },
    company: null,
    contracts: [],
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  access.isEnabled.mockResolvedValue(ok(true))
  asRole('OWNER')
})

describe('resolveCandidates', () => {
  it('should return nothing when the customers source is off', async () => {
    expect(expectOk(await Service.resolveCandidates(WS, undefined))).toEqual([])
    expect(customers.listAudienceRecords).not.toHaveBeenCalled()
  })

  it('should apply the filters the database could not', async () => {
    customers.listAudienceRecords.mockResolvedValue(
      ok([
        record({ id: 'old', status: 'INACTIVE' }),
        record({ id: 'active', status: 'ACTIVE' }),
      ]),
    )
    const candidates = expectOk(
      await Service.resolveCandidates(
        WS,
        filters({ statuses: ['INACTIVE'] }),
        NOW,
      ),
    )
    expect(candidates.map((c) => c.customerId)).toEqual(['old'])
    expect(customers.listAudienceRecords).toHaveBeenCalledWith(
      WS,
      filters({ statuses: ['INACTIVE'] }),
    )
  })

  it('should propagate a database failure', async () => {
    customers.listAudienceRecords.mockResolvedValue(err(databaseError('boom')))
    expectErr(
      await Service.resolveCandidates(WS, filters(), NOW),
      'DATABASE_ERROR',
    )
  })
})

describe('validateFilters', () => {
  it('should accept filters with no product', async () => {
    expectOk(await Service.validateFilters(WS, filters()))
    expectOk(await Service.validateFilters(WS, undefined))
    expect(customers.productsExist).not.toHaveBeenCalled()
  })

  it('should refuse a product of another workspace', async () => {
    customers.productsExist.mockResolvedValue(ok(false))
    expectErr(
      await Service.validateFilters(WS, filters({ productIds: ['x'] })),
      'VALIDATION_ERROR',
    )
  })
})

describe('assertAudienceAccess', () => {
  it('should let a member that sees people and companies read the customers', async () => {
    asRole('MEMBER')
    expectOk(await Service.assertAudienceAccess(ACTOR, WS))
  })

  it('should refuse someone outside the workspace', async () => {
    members.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(await Service.assertAudienceAccess(ACTOR, WS), 'FORBIDDEN')
  })
})

describe('recordLaunch', () => {
  it('should record the customers of the snapshot with their status', async () => {
    customers.statusByIds.mockResolvedValue(
      ok(
        new Map([
          ['cu1', 'INACTIVE' as const],
          ['cu2', 'ACTIVE' as const],
        ]),
      ),
    )
    customers.createEnrollments.mockResolvedValue(ok(2))

    await Service.recordLaunch(
      WS,
      'cmp1',
      [
        { customerId: 'cu1' },
        { customerId: 'cu2' },
        { customerId: 'cu1' },
        {},
      ] as never,
      NOW,
    )

    expect(customers.statusByIds).toHaveBeenCalledWith(WS, ['cu1', 'cu2'])
    expect(customers.createEnrollments).toHaveBeenCalledWith(
      WS,
      'cmp1',
      'AUDIENCE',
      [
        { customerId: 'cu1', customerStatus: 'INACTIVE' },
        { customerId: 'cu2', customerStatus: 'ACTIVE' },
      ],
      NOW,
    )
  })

  it('should not touch the database when no row is a customer', async () => {
    await Service.recordLaunch(WS, 'cmp1', [{}] as never, NOW)
    expect(customers.statusByIds).not.toHaveBeenCalled()
    expect(customers.createEnrollments).not.toHaveBeenCalled()
  })

  it('should never throw when the enrollments fail', async () => {
    customers.statusByIds.mockResolvedValue(ok(new Map([['cu1', 'ACTIVE']])))
    customers.createEnrollments.mockResolvedValue(err(databaseError('boom')))
    await expect(
      Service.recordLaunch(WS, 'cmp1', [{ customerId: 'cu1' }] as never, NOW),
    ).resolves.toBeUndefined()
  })
})

describe('contractVariables', () => {
  it('should build the variables from the contracts of the customer', async () => {
    customers.listContracts.mockResolvedValue(
      ok([
        {
          productId: 'p',
          name: 'Plano Pro',
          status: 'ACTIVE',
          endDate: null,
          renewalDate: new Date('2027-01-05T15:00:00.000Z'),
        },
      ]),
    )
    expect(expectOk(await Service.contractVariables(WS, 'cu1', NOW))).toEqual({
      contractedProduct: 'Plano Pro',
      contractDueDate: '05/01/2027',
    })
  })
})

describe('listPresets', () => {
  it('should list the three presets for a member that sees campaigns', async () => {
    const presets = expectOk(await Service.listPresets(ACTOR, WS))
    expect(presets.map((preset) => preset.id)).toEqual([
      'winback-inactive',
      'winback-expired-contract',
      'at-risk',
    ])
  })
})

describe('createFromPreset', () => {
  beforeEach(() => {
    campaigns.listSlugsLike.mockResolvedValue(ok([]))
    campaigns.findLatestDefaults.mockResolvedValue(
      ok({
        emailFrom: 'vendas@acme.com',
        emailLegalBasis: 'CONTRACT',
        whatsappLegalBasis: 'CONTRACT',
      }),
    )
    customers.findZapiConnectionId.mockResolvedValue(ok('conn1'))
    templates.create.mockResolvedValue(ok({ id: 'tpl1' } as never))
    campaigns.create.mockResolvedValue(
      ok(createFakeCrmCampaign({ id: 'cmp1', workspaceId: WS })),
    )
    campaigns.update.mockImplementation(async (id, data) =>
      ok(
        createFakeCrmCampaign({
          id,
          workspaceId: WS,
          name: 'Recuperação de clientes inativos',
          slug: 'recuperacao-de-clientes-inativos',
          whatsappEnabled: data.whatsappEnabled === true,
        }),
      ),
    )
  })

  it('should create a DRAFT with the audience, send rules and texts of the preset', async () => {
    const created = expectOk(
      await Service.createFromPreset(ACTOR, WS, {
        presetId: 'winback-inactive',
      }),
    )

    expect(created).toMatchObject({ id: 'cmp1', whatsappEnabled: true })
    expect(templates.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        createdById: ACTOR,
        kind: 'LEGACY',
        subject: '{{primeiro_nome}}, sentimos a sua falta',
        contentHtml: expect.stringContaining('{{produto_contratado}}'),
      }),
    )
    expect(campaigns.update).toHaveBeenCalledWith(
      'cmp1',
      expect.objectContaining({
        purpose: 'RELATIONSHIP',
        firstChannel: 'EMAIL',
        stopOnReply: true,
        maxAttemptsPerLead: 3,
        whatsappDelayHours: 48,
        emailEnabled: true,
        emailTemplateId: 'tpl1',
        whatsappEnabled: true,
        whatsappConnectionId: 'conn1',
        whatsappText: expect.stringContaining('{produto_contratado}'),
        audience: {
          mailingListIds: [],
          allPeople: false,
          leadStages: [],
          customers: expect.objectContaining({ statuses: ['INACTIVE'] }),
        },
      }),
    )
    expect(auditMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_campaign',
        action: 'create',
        meta: { workspaceId: WS, preset: 'winback-inactive' },
      }),
    )
  })

  it('should name the campaign after the preset unless a name is given', async () => {
    await Service.createFromPreset(ACTOR, WS, { presetId: 'at-risk' })
    expect(campaigns.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ativos em risco' }),
    )
    await Service.createFromPreset(ACTOR, WS, {
      presetId: 'at-risk',
      name: 'Risco do Q1',
    })
    expect(campaigns.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'Risco do Q1' }),
    )
  })

  it('should keep only the e-mail when the workspace has no Z-API connection', async () => {
    customers.findZapiConnectionId.mockResolvedValue(ok(null))
    expectOk(
      await Service.createFromPreset(ACTOR, WS, {
        presetId: 'winback-inactive',
      }),
    )
    expect(campaigns.update).toHaveBeenCalledWith(
      'cmp1',
      expect.objectContaining({
        whatsappEnabled: false,
        whatsappConnectionId: null,
        whatsappText: expect.any(String),
      }),
    )
  })

  it('should keep only the e-mail when Comunicação is off', async () => {
    access.isEnabled.mockImplementation(async (_ws, module) =>
      ok(module !== 'COMMUNICATION'),
    )
    expectOk(
      await Service.createFromPreset(ACTOR, WS, {
        presetId: 'winback-inactive',
      }),
    )
    expect(campaigns.update).toHaveBeenCalledWith(
      'cmp1',
      expect.objectContaining({ whatsappEnabled: false }),
    )
  })

  it('should not send anything: the campaign stays a draft', async () => {
    expectOk(await Service.createFromPreset(ACTOR, WS, { presetId: 'at-risk' }))
    const data = campaigns.update.mock.calls[0][1]
    expect(data).not.toHaveProperty('status')
    expect(data).not.toHaveProperty('launchedAt')
  })

  it('should refuse a viewer: creating campaigns is an e-mail permission', async () => {
    asRole('VIEWER')
    expectErr(
      await Service.createFromPreset(ACTOR, WS, { presetId: 'at-risk' }),
      'FORBIDDEN',
    )
    expect(campaigns.create).not.toHaveBeenCalled()
  })

  it('should refuse someone outside the workspace', async () => {
    members.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(
      await Service.createFromPreset(ACTOR, WS, { presetId: 'at-risk' }),
      'FORBIDDEN',
    )
  })

  it('should propagate a failure to create the e-mail template', async () => {
    templates.create.mockResolvedValue(err(databaseError('boom')))
    expectErr(
      await Service.createFromPreset(ACTOR, WS, { presetId: 'at-risk' }),
      'DATABASE_ERROR',
    )
    expect(campaigns.create).not.toHaveBeenCalled()
  })
})

describe('recovery', () => {
  const ENROLLED_AT = new Date('2026-12-01T12:00:00.000Z')

  beforeEach(() => {
    campaigns.findById.mockResolvedValue(
      ok(createFakeCrmCampaign({ id: 'cmp1', workspaceId: WS })),
    )
    customers.listEnrollments.mockResolvedValue(
      ok([
        {
          id: 'e1',
          customerId: 'cu1',
          source: 'WINBACK',
          customerStatus: 'INACTIVE',
          enrolledAt: ENROLLED_AT,
        },
        {
          id: 'e2',
          customerId: 'cu2',
          source: 'AUDIENCE',
          customerStatus: 'INACTIVE',
          enrolledAt: ENROLLED_AT,
        },
      ]),
    )
    customers.recoveryCustomers.mockResolvedValue(
      ok([
        {
          id: 'cu1',
          name: 'Acme',
          status: 'ACTIVE',
          statusChangedAt: new Date('2026-12-10T12:00:00.000Z'),
          personId: null,
          companyId: 'c1',
          sourceLeadId: null,
          leadPersonIds: [],
        },
        {
          id: 'cu2',
          name: 'Beta',
          status: 'INACTIVE',
          statusChangedAt: new Date('2026-11-01T12:00:00.000Z'),
          personId: null,
          companyId: 'c2',
          sourceLeadId: null,
          leadPersonIds: [],
        },
      ]),
    )
    customers.wonDealsSince.mockResolvedValue(ok([]))
  })

  it('should report the customers back to ACTIVE after the enrollment', async () => {
    const recovery = expectOk(await Service.recovery(ACTOR, WS, 'cmp1'))

    expect(recovery).toMatchObject({
      enrolled: 2,
      wereInactive: 2,
      recovered: 1,
      reactivated: 1,
      wonDeal: 0,
      rate: 0.5,
    })
    expect(recovery.customers).toEqual([
      {
        customerId: 'cu1',
        name: 'Acme',
        reasons: ['REACTIVATED'],
        recoveredAt: '2026-12-10T12:00:00.000Z',
      },
    ])
  })

  it('should look for deals won since the first enrollment', async () => {
    await Service.recovery(ACTOR, WS, 'cmp1')
    expect(customers.wonDealsSince).toHaveBeenCalledWith(WS, ENROLLED_AT, {
      companyIds: ['c1', 'c2'],
      leadIds: [],
    })
  })

  it('should count a new won deal as a recovery', async () => {
    customers.wonDealsSince.mockResolvedValue(
      ok([
        {
          wonAt: new Date('2026-12-12T12:00:00.000Z'),
          companyId: 'c2',
          leadId: null,
          convertedPersonId: null,
        },
      ]),
    )
    const recovery = expectOk(await Service.recovery(ACTOR, WS, 'cmp1'))
    expect(recovery).toMatchObject({ recovered: 2, wonDeal: 1 })
  })

  it('should answer without customers', async () => {
    customers.listEnrollments.mockResolvedValue(ok([]))
    customers.recoveryCustomers.mockResolvedValue(ok([]))
    const recovery = expectOk(await Service.recovery(ACTOR, WS, 'cmp1'))
    expect(recovery).toMatchObject({ enrolled: 0, recovered: 0, rate: null })
    expect(customers.wonDealsSince).not.toHaveBeenCalled()
  })

  it('should refuse someone outside the workspace', async () => {
    members.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(await Service.recovery(ACTOR, WS, 'cmp1'), 'FORBIDDEN')
  })
})
