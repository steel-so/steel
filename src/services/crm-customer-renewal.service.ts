import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import { validationError } from '@/src/errors'
import {
  daysUntil,
  extendContractTerm,
  isRenewable,
  LOST_RENEWAL_STATUSES,
  needsRenewalOpportunity,
  RENEWAL_NOTICE_BODY,
  renewalDueAt,
  renewalKpis,
  renewalNoticeKey,
  renewalNoticeStage,
  shouldExpire,
  summarizeBuckets,
} from '@/src/lib/crm-customer-renewals'
import { customerOpportunityName } from '@/src/lib/crm-opportunity-kind'
import { err, ok, type Result } from '@/src/lib/result'
import {
  renewalCustomerName,
  renewalOwner,
  toCrmRenewalRowDTO,
} from '@/src/mappers/crm-customer-growth.mapper'
import { toCrmCustomerContractDTO } from '@/src/mappers/crm-customer-record.mapper'
import {
  type CrmRenewalContractRow,
  CrmCustomerGrowthRepository as Growth,
} from '@/src/repositories/crm-customer-growth.repository'
import { CrmCustomerRecordRepository as Records } from '@/src/repositories/crm-customer-record.repository'
import { CrmHealthRepository } from '@/src/repositories/crm-health.repository'
import {
  CrmOpportunityLineItemRepository,
  CrmOpportunityRepository,
} from '@/src/repositories/crm-opportunity.repository'
import { CrmRetentionRepository } from '@/src/repositories/crm-retention.repository'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import type {
  CrmRenewalBoardDTO,
  CrmRenewalRowDTO,
  CrmRenewalScanResultDTO,
  ListCrmRenewalsQuery,
  UpdateCrmRenewalStatusDTO,
} from '@/src/schemas/crm-customer-growth.schema'
import type { CrmCustomerContractDTO } from '@/src/schemas/crm-customer-record.schema'
import { assertModuleMember } from './authz'
import { notifyCrmCustomerRenewal } from './crm-notifications'
import { CrmPipelineService } from './crm-pipeline.service'
import { CrmSettingsService } from './crm-settings.service'

const DAY_MS = 86_400_000

const access = (
  actorId: string,
  workspaceId: string,
  action: 'VIEW' | 'EDIT',
) =>
  assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'companies',
    action,
  })

function matches(row: CrmRenewalRowDTO, query: ListCrmRenewalsQuery): boolean {
  if (query.ownerId && row.ownerId !== query.ownerId) return false
  if (query.productId && row.productId !== query.productId) return false
  if (query.autoRenew && row.autoRenew !== (query.autoRenew === 'yes')) {
    return false
  }
  const term = query.q?.toLowerCase()
  if (term) {
    return `${row.customerName} ${row.contractName}`
      .toLowerCase()
      .includes(term)
  }
  return true
}

/**
 * Opens the renewal deal of one contract term, assigned to the account owner,
 * with its follow-up task. One per contract and term: an existing deal for
 * the term makes this a no-op.
 */
async function openRenewalDeal(
  workspaceId: string,
  row: CrmRenewalContractRow,
  due: Date,
  now: Date,
): Promise<Result<boolean>> {
  const existing = await Growth.findRenewalOpportunity(row.id, due)
  if (!existing.ok) return existing
  if (existing.value) return ok(false)

  const owner = renewalOwner(row)
  const fallback = owner.id
    ? null
    : await CrmRetentionRepository.findFallbackUserId(workspaceId)
  if (fallback && !fallback.ok) return fallback
  const creatorId = owner.id ?? fallback?.value ?? null
  if (!creatorId) return ok(false)

  const stage = await CrmPipelineService.resolveDefaultStage(workspaceId)
  if (!stage.ok) return stage

  const customerName = renewalCustomerName(row)
  const created = await CrmOpportunityRepository.create({
    workspaceId,
    createdById: creatorId,
    name: customerOpportunityName('RENEWAL', customerName, row.name),
    amount: Number(row.value),
    closeDate: due,
    pipelineId: stage.value.pipelineId,
    stageId: stage.value.stageId,
    companyId: row.customer.companyId ?? undefined,
    pointOfContactId: row.customer.personId ?? undefined,
    productId: row.productId ?? undefined,
    ownerId: owner.id ?? undefined,
    ownerStrategy: owner.id ? 'PORTFOLIO' : undefined,
    source: 'renewal',
    kind: 'RENEWAL',
    customerId: row.customerId,
    renewalContractId: row.id,
    renewalTermEnd: due,
  })
  if (!created.ok) return created

  if (row.productId) {
    await CrmOpportunityLineItemRepository.create({
      opportunityId: created.value.id,
      productId: row.productId,
      name: row.name,
      quantity: 1,
      unitPrice: Number(row.value),
      discountPct: 0,
      billingType: row.billingType,
    })
  }
  await Records.updateContract(row.id, { renewalStatus: 'IN_NEGOTIATION' })

  const task = await CrmTaskRepository.create({
    workspaceId,
    createdById: creatorId,
    title: `Renovar ${row.name} · ${customerName}`,
    body: `O contrato vence em ${due.toISOString().slice(0, 10)}. Fale com o cliente e feche a renovação.`,
    dueDate:
      due.getTime() < now.getTime()
        ? now
        : new Date(due.getTime() - 7 * DAY_MS),
    assigneeId: owner.id ?? creatorId,
    companyId: row.customer.companyId ?? undefined,
    personId: row.customer.personId ?? undefined,
    opportunityId: created.value.id,
  })
  if (!task.ok) {
    logger.warn('crm.customer_renewal.task_failed', {
      workspaceId,
      contractId: row.id,
      code: task.error.code,
    })
  }

  auditMutation({
    entity: 'crm_opportunity',
    action: 'create',
    actorId: null,
    targetId: created.value.id,
    meta: {
      workspaceId,
      origin: 'renewal',
      contractId: row.id,
      customerId: row.customerId,
    },
  })
  return ok(true)
}

async function scanWorkspace(
  workspaceId: string,
  now: Date,
): Promise<Result<Omit<CrmRenewalScanResultDTO, 'workspaces' | 'errors'>>> {
  const settings = await CrmSettingsService.resolve(workspaceId)
  if (!settings.ok) return settings
  const contracts = await Growth.listRenewalContracts(workspaceId, ['ACTIVE'])
  if (!contracts.ok) return contracts

  const tally = { opportunitiesCreated: 0, notified: 0, expired: 0 }
  for (const row of contracts.value) {
    if (!isRenewable(row)) continue
    const due = renewalDueAt(row)
    if (!due) continue

    let expiredNow = false
    if (shouldExpire(row, now)) {
      const saved = await Records.updateContract(row.id, { status: 'EXPIRED' })
      if (saved.ok) {
        expiredNow = true
        tally.expired++
        auditMutation({
          entity: 'crm_customer_contract',
          action: 'update',
          actorId: null,
          targetId: row.id,
          meta: { workspaceId, status: 'EXPIRED', origin: 'renewal-scan' },
        })
      }
    }

    if (
      settings.value.renewalAutoCreateOpportunity &&
      needsRenewalOpportunity(row, now, settings.value.renewalLeadDays)
    ) {
      const opened = await openRenewalDeal(workspaceId, row, due, now)
      if (opened.ok && opened.value) tally.opportunitiesCreated++
      if (!opened.ok) {
        logger.warn('crm.customer_renewal.deal_failed', {
          workspaceId,
          contractId: row.id,
          code: opened.error.code,
        })
      }
    }

    const stage = renewalNoticeStage(daysUntil(due, now))
    const lost = LOST_RENEWAL_STATUSES.includes(row.renewalStatus)
    if (!stage || lost || (stage === 'EXPIRED' && !expiredNow)) continue
    const sent = await notifyCrmCustomerRenewal({
      workspaceId,
      contractName: row.name,
      customerName: renewalCustomerName(row),
      recipientId: renewalOwner(row).id,
      body: RENEWAL_NOTICE_BODY[stage],
      dedupeKey: renewalNoticeKey(row.id, due, stage),
    })
    if (sent > 0) tally.notified++
  }
  return ok(tally)
}

/** Renewals board and the daily scan of the customer contracts. */
export const CrmCustomerRenewalService = {
  async list(
    actorId: string,
    workspaceId: string,
    query: ListCrmRenewalsQuery,
    now: Date = new Date(),
  ): Promise<Result<CrmRenewalBoardDTO>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed

    const since = new Date(now.getTime() - query.periodDays * DAY_MS)
    const [contracts, resolved] = await Promise.all([
      Growth.listRenewalContracts(workspaceId, ['ACTIVE', 'EXPIRED']),
      Growth.listResolvedRenewals(workspaceId, since),
    ])
    if (!contracts.ok) return contracts
    if (!resolved.ok) return resolved

    const wantedStatuses = query.status
      ? [query.status]
      : (['PENDING', 'IN_NEGOTIATION'] as const)
    const rows = contracts.value
      .filter(
        (row) =>
          isRenewable(row) &&
          (wantedStatuses as readonly string[]).includes(row.renewalStatus),
      )
      .flatMap((row) => toCrmRenewalRowDTO(row, now) ?? [])
      .filter((row) => matches(row, query))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))

    const facts = rows.map((row) => ({
      value: row.value,
      status: row.renewalStatus,
      dueAt: new Date(row.dueAt),
    }))
    const kpis = renewalKpis(
      resolved.value.map((row) => ({
        value: row.value,
        status: row.renewalStatus,
      })),
      facts,
      now,
    )

    return ok({
      rows: query.bucket
        ? rows.filter((row) => row.bucket === query.bucket)
        : rows,
      buckets: summarizeBuckets(facts, now),
      kpis: { ...kpis, periodDays: query.periodDays },
    })
  },

  /**
   * Manual decision on a renewal. Renewed pushes the contract term forward
   * (like a won renewal deal); lost ones need a reason. The customer's own
   * status is left to the inactivity rules.
   */
  async setRenewalStatus(
    actorId: string,
    workspaceId: string,
    customerId: string,
    contractId: string,
    dto: UpdateCrmRenewalStatusDTO,
    now: Date = new Date(),
  ): Promise<Result<CrmCustomerContractDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const contract = await Records.findContract(
      contractId,
      customerId,
      workspaceId,
    )
    if (!contract.ok) return contract

    const resolvedNow =
      dto.renewalStatus !== 'PENDING' && dto.renewalStatus !== 'IN_NEGOTIATION'
    const extension =
      dto.renewalStatus === 'RENEWED' &&
      contract.value.renewalStatus !== 'RENEWED'
        ? extendContractTerm(contract.value, now)
        : null
    if (
      dto.renewalStatus === 'RENEWED' &&
      !extension &&
      !renewalDueAt(contract.value)
    ) {
      return err(validationError('O contrato não tem data de vencimento'))
    }

    const updated = await Records.updateContract(contractId, {
      renewalStatus: dto.renewalStatus,
      churnReason: LOST_RENEWAL_STATUSES.includes(dto.renewalStatus)
        ? (dto.churnReason ?? null)
        : null,
      renewalResolvedAt: resolvedNow ? now : null,
      ...(extension
        ? {
            endDate: extension.endDate,
            renewalDate: extension.renewalDate,
            status: 'ACTIVE' as const,
          }
        : {}),
    })
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_customer_contract',
      action: 'update',
      actorId,
      targetId: contractId,
      meta: {
        workspaceId,
        customerId,
        renewalStatus: dto.renewalStatus,
        churnReason: dto.churnReason,
      },
    })
    return ok(toCrmCustomerContractDTO(updated.value))
  },

  /**
   * Daily scan: opens the renewal deals of the contracts that entered the
   * lead window, warns the owners at 90/60/30/7 days and when expired, and
   * expires the overdue ones. Safe to run again: deals are unique per contract
   * and term and notices carry a dedupe key.
   */
  async renewalTick(
    input: { workspaceId?: string } = {},
    now: Date = new Date(),
  ): Promise<Result<CrmRenewalScanResultDTO>> {
    const tally: CrmRenewalScanResultDTO = {
      workspaces: 0,
      opportunitiesCreated: 0,
      notified: 0,
      expired: 0,
      errors: 0,
    }
    const workspaces = input.workspaceId
      ? ok([input.workspaceId])
      : await CrmHealthRepository.listCrmWorkspaceIds()
    if (!workspaces.ok) return workspaces

    for (const workspaceId of workspaces.value) {
      tally.workspaces++
      try {
        const done = await scanWorkspace(workspaceId, now)
        if (!done.ok) {
          tally.errors++
          continue
        }
        tally.opportunitiesCreated += done.value.opportunitiesCreated
        tally.notified += done.value.notified
        tally.expired += done.value.expired
      } catch (error) {
        tally.errors++
        logger.error('crm.customer_renewal.scan_failed', {
          workspaceId,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return ok(tally)
  },
}
