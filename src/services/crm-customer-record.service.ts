import type { CrmLead, CrmPerson } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logger } from '@/lib/axiom/logger'
import {
  crmCustomerConflict,
  crmCustomerNotFound,
  crmLeadStageTransitionInvalid,
  validationError,
} from '@/src/errors'
import {
  contractsFromLineItems,
  inactivityCutoff,
  inactivityVerdict,
  isContractLive,
  summarizeContracts,
} from '@/src/lib/crm-customer-rules'
import { err, ok, type Result } from '@/src/lib/result'
import {
  toContractLike,
  toCrmCustomerContractDTO,
  toCrmCustomerDetailDTO,
  toCrmCustomerRecordDTO,
} from '@/src/mappers/crm-customer-record.mapper'
import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import {
  type CrmCustomerRow,
  CrmCustomerRecordRepository as Repo,
} from '@/src/repositories/crm-customer-record.repository'
import { CrmHealthRepository } from '@/src/repositories/crm-health.repository'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import type {
  CreateCrmCustomerContractDTO,
  CreateCrmCustomerDTO,
  CreateCrmCustomerFromLeadDTO,
  CrmCustomerContractDTO,
  CrmCustomerDetailDTO,
  CrmCustomerInactivityScanDTO,
  CrmCustomerRecordListDTO,
  ListCrmCustomerRecordsQuery,
  SetCrmCustomerStatusDTO,
  UpdateCrmCustomerContractDTO,
  UpdateCrmCustomerDTO,
} from '@/src/schemas/crm-customer-record.schema'
import { assertModuleMember } from './authz'
import { CrmCustomerWinbackService } from './crm-customer-winback.service'
import { CrmSettingsService } from './crm-settings.service'

type Action = 'VIEW' | 'CREATE' | 'EDIT' | 'DELETE'

const access = (actorId: string, workspaceId: string, action: Action) =>
  assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: 'companies',
    action,
  })

export interface EnsureCustomerFromLeadInput {
  workspaceId: string
  leadId: string
  opportunityId?: string
  actorId?: string | null
}

function phoneVariants(raw: string): string[] {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return []
  const hasCountryCode =
    digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
  if (hasCountryCode) return [digits, digits.slice(2)]
  return digits.length === 10 || digits.length === 11
    ? [`55${digits}`, digits]
    : [digits]
}

function contactKeys(emails: string[], phones: string[]) {
  return {
    emails: [
      ...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean)),
    ],
    phones: [...new Set(phones.flatMap(phoneVariants))],
  }
}

/** The person of the lead: the converted one, a same-contact one, or new. */
async function personForLead(
  workspaceId: string,
  lead: CrmLead,
  actorId: string,
): Promise<Result<CrmPerson>> {
  if (lead.convertedPersonId) {
    const linked = await CrmPersonRepository.findById(
      lead.convertedPersonId,
      workspaceId,
    )
    if (linked.ok) return linked
    if (linked.error.code !== 'RESOURCE_NOT_FOUND') return linked
  }
  const existing = await CrmPersonRepository.findFirstByContacts(
    workspaceId,
    contactKeys(lead.emails, lead.phones),
  )
  if (!existing.ok) return existing
  if (existing.value) return ok(existing.value)

  return CrmPersonRepository.create({
    workspaceId,
    createdById: actorId,
    name: lead.name,
    emails: lead.emails,
    phones: lead.phones,
    city: lead.city ?? undefined,
    jobTitle: lead.jobTitle ?? undefined,
    linkedin: lead.linkedin ?? undefined,
  })
}

/** The company of the lead, when it has one: linked, of the person, or by name. */
async function companyForLead(
  workspaceId: string,
  lead: CrmLead,
  person: CrmPerson,
  actorId: string,
) {
  for (const id of [lead.companyId, person.companyId]) {
    if (!id) continue
    const found = await CrmCompanyRepository.findById(id, workspaceId)
    if (found.ok) return found
    if (found.error.code !== 'RESOURCE_NOT_FOUND') return found
  }

  const name = lead.company?.trim()
  if (!name) return ok(null)

  const byName = await CrmCompanyRepository.search(
    {
      workspaceId,
      deletedAt: null,
      name: { equals: name, mode: 'insensitive' },
    },
    [{ createdAt: 'asc' }],
    1,
  )
  if (!byName.ok) return byName
  if (byName.value[0]) return ok(byName.value[0])

  return CrmCompanyRepository.create({
    workspaceId,
    createdById: actorId,
    name,
  })
}

async function reload(
  id: string,
  workspaceId: string,
): Promise<Result<CrmCustomerDetailDTO>> {
  const row = await Repo.findById(id, workspaceId)
  if (!row.ok) return row
  return ok(toCrmCustomerDetailDTO(row.value))
}

/**
 * A live contract (new or edited) or a new won deal brings an inactive
 * customer back; either way the customer just showed activity.
 */
async function registerActivity(
  customer: Pick<CrmCustomerRow, 'id' | 'status'>,
  reason: string,
  actorId: string | null,
  workspaceId: string,
): Promise<void> {
  if (customer.status === 'INACTIVE') {
    const back = await Repo.setStatus(customer.id, {
      status: 'ACTIVE',
      statusReason: reason,
      statusAuto: true,
    })
    if (back.ok) {
      auditMutation({
        entity: 'crm_customer',
        action: 'update',
        actorId,
        targetId: customer.id,
        meta: { workspaceId, status: 'ACTIVE', reason },
      })
    }
    return
  }
  await Repo.touch(customer.id)
}

async function applyOpportunity(
  workspaceId: string,
  customerId: string,
  opportunityId: string,
  fallbackStart: Date | null,
): Promise<Result<number>> {
  const deal = await Repo.listOpportunityLineItems(workspaceId, opportunityId)
  if (!deal.ok) return deal
  if (!deal.value) return ok(0)

  const startDate = deal.value.wonAt ?? fallbackStart ?? new Date()
  const contracts = contractsFromLineItems(deal.value.items, startDate)
  return Repo.createContractsFromLineItems(
    contracts.map((contract) => ({
      ...contract,
      workspaceId,
      customerId,
      opportunityId,
    })),
  )
}

export const CrmCustomerRecordService = {
  async listRecords(
    actorId: string,
    workspaceId: string,
    query: ListCrmCustomerRecordsQuery,
  ): Promise<Result<CrmCustomerRecordListDTO>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed

    const [rows, counts] = await Promise.all([
      Repo.list(workspaceId, query),
      Repo.counts(workspaceId),
    ])
    if (!rows.ok) return rows
    if (!counts.ok) return counts

    const now = new Date()
    return ok({
      items: rows.value.map((row) => toCrmCustomerRecordDTO(row, now)),
      counts: {
        all: counts.value.active + counts.value.inactive,
        ...counts.value,
      },
    })
  },

  async getRecord(
    actorId: string,
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    return reload(customerId, workspaceId)
  },

  /** The customer a lead became, for the lead page badge. */
  async findByLead(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<{ id: string; status: 'ACTIVE' | 'INACTIVE' } | null>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    return Repo.findBySourceLead(workspaceId, leadId)
  },

  async createRecord(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmCustomerDTO,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    const allowed = await access(actorId, workspaceId, 'CREATE')
    if (!allowed.ok) return allowed

    let ownerId = dto.accountOwnerId ?? null
    if (dto.personId) {
      const person = await CrmPersonRepository.findById(
        dto.personId,
        workspaceId,
      )
      if (!person.ok) return person
    }
    if (dto.companyId) {
      const company = await CrmCompanyRepository.findById(
        dto.companyId,
        workspaceId,
      )
      if (!company.ok) return company
      ownerId ??= company.value.accountOwnerId
    }

    const existing = await Repo.findExisting(workspaceId, dto)
    if (!existing.ok) return existing
    if (existing.value) return err(crmCustomerConflict())

    const created = await Repo.create({
      workspaceId,
      personId: dto.personId,
      companyId: dto.companyId,
      accountOwnerId: ownerId,
      customerSince: dto.customerSince,
      createdById: actorId,
    })
    if (!created.ok) return created

    auditMutation({
      entity: 'crm_customer',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId },
    })
    return reload(created.value.id, workspaceId)
  },

  async updateRecord(
    actorId: string,
    workspaceId: string,
    customerId: string,
    dto: UpdateCrmCustomerDTO,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const current = await Repo.findById(customerId, workspaceId)
    if (!current.ok) return current

    const updated = await Repo.update(customerId, dto)
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_customer',
      action: 'update',
      actorId,
      targetId: customerId,
      meta: { workspaceId, fields: Object.keys(dto) },
    })
    return reload(customerId, workspaceId)
  },

  async removeRecord(
    actorId: string,
    workspaceId: string,
    customerId: string,
  ): Promise<Result<void>> {
    const allowed = await access(actorId, workspaceId, 'DELETE')
    if (!allowed.ok) return allowed
    const current = await Repo.findById(customerId, workspaceId)
    if (!current.ok) return current

    const removed = await Repo.remove(customerId)
    if (!removed.ok) return removed

    auditMutation({
      entity: 'crm_customer',
      action: 'delete',
      actorId,
      targetId: customerId,
      meta: { workspaceId },
    })
    return ok(undefined)
  },

  async markInactive(
    actorId: string,
    workspaceId: string,
    customerId: string,
    reason: string,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const current = await Repo.findById(customerId, workspaceId)
    if (!current.ok) return current

    const trimmed = reason.trim()
    if (!trimmed) return err(validationError('Informe o motivo'))

    const updated = await Repo.setStatus(customerId, {
      status: 'INACTIVE',
      statusReason: trimmed,
      statusAuto: false,
    })
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_customer',
      action: 'update',
      actorId,
      targetId: customerId,
      meta: { workspaceId, status: 'INACTIVE', reason: trimmed },
    })
    await CrmCustomerWinbackService.onInactivated(workspaceId, customerId)
    return reload(customerId, workspaceId)
  },

  async markActive(
    actorId: string,
    workspaceId: string,
    customerId: string,
    reason?: string,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const current = await Repo.findById(customerId, workspaceId)
    if (!current.ok) return current

    const updated = await Repo.setStatus(customerId, {
      status: 'ACTIVE',
      statusReason: reason?.trim() || null,
      statusAuto: false,
    })
    if (!updated.ok) return updated
    await Repo.touch(customerId)

    auditMutation({
      entity: 'crm_customer',
      action: 'update',
      actorId,
      targetId: customerId,
      meta: { workspaceId, status: 'ACTIVE', reason: reason?.trim() ?? null },
    })
    return reload(customerId, workspaceId)
  },

  async setStatus(
    actorId: string,
    workspaceId: string,
    customerId: string,
    dto: SetCrmCustomerStatusDTO,
  ): Promise<Result<CrmCustomerDetailDTO>> {
    return dto.status === 'INACTIVE'
      ? CrmCustomerRecordService.markInactive(
          actorId,
          workspaceId,
          customerId,
          dto.reason ?? '',
        )
      : CrmCustomerRecordService.markActive(
          actorId,
          workspaceId,
          customerId,
          dto.reason,
        )
  },

  // --- contracts ---

  async listContracts(
    actorId: string,
    workspaceId: string,
    customerId: string,
  ): Promise<Result<CrmCustomerContractDTO[]>> {
    const allowed = await access(actorId, workspaceId, 'VIEW')
    if (!allowed.ok) return allowed
    const customer = await Repo.findById(customerId, workspaceId)
    if (!customer.ok) return customer

    const rows = await Repo.listContracts(customerId, workspaceId)
    if (!rows.ok) return rows
    return ok(rows.value.map(toCrmCustomerContractDTO))
  },

  async createContract(
    actorId: string,
    workspaceId: string,
    customerId: string,
    dto: CreateCrmCustomerContractDTO,
  ): Promise<Result<CrmCustomerContractDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const customer = await Repo.findById(customerId, workspaceId)
    if (!customer.ok) return customer

    const created = await Repo.createContract({
      ...dto,
      workspaceId,
      customerId,
    })
    if (!created.ok) return created

    if (isContractLive(toContractLike(created.value), new Date())) {
      await registerActivity(
        customer.value,
        'Contrato ativo',
        actorId,
        workspaceId,
      )
    } else {
      await Repo.touch(customerId)
    }

    auditMutation({
      entity: 'crm_customer_contract',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: { workspaceId, customerId },
    })
    return ok(toCrmCustomerContractDTO(created.value))
  },

  async updateContract(
    actorId: string,
    workspaceId: string,
    customerId: string,
    contractId: string,
    dto: UpdateCrmCustomerContractDTO,
  ): Promise<Result<CrmCustomerContractDTO>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const customer = await Repo.findById(customerId, workspaceId)
    if (!customer.ok) return customer
    const current = await Repo.findContract(contractId, customerId, workspaceId)
    if (!current.ok) return current

    const updated = await Repo.updateContract(contractId, dto)
    if (!updated.ok) return updated

    if (isContractLive(toContractLike(updated.value), new Date())) {
      await registerActivity(
        customer.value,
        'Contrato ativo',
        actorId,
        workspaceId,
      )
    } else {
      await Repo.touch(customerId)
    }

    auditMutation({
      entity: 'crm_customer_contract',
      action: 'update',
      actorId,
      targetId: contractId,
      meta: { workspaceId, customerId, fields: Object.keys(dto) },
    })
    return ok(toCrmCustomerContractDTO(updated.value))
  },

  async removeContract(
    actorId: string,
    workspaceId: string,
    customerId: string,
    contractId: string,
  ): Promise<Result<void>> {
    const allowed = await access(actorId, workspaceId, 'EDIT')
    if (!allowed.ok) return allowed
    const current = await Repo.findContract(contractId, customerId, workspaceId)
    if (!current.ok) return current

    const removed = await Repo.removeContract(contractId)
    if (!removed.ok) return removed

    auditMutation({
      entity: 'crm_customer_contract',
      action: 'delete',
      actorId,
      targetId: contractId,
      meta: { workspaceId, customerId },
    })
    return ok(undefined)
  },

  // --- lead -> customer ---

  /**
   * Turns a won lead into a customer, on the lead page. The lead itself is
   * never touched.
   */
  async convertLead(
    actorId: string,
    workspaceId: string,
    dto: CreateCrmCustomerFromLeadDTO,
  ): Promise<Result<{ customerId: string; created: boolean }>> {
    const allowed = await access(actorId, workspaceId, 'CREATE')
    if (!allowed.ok) return allowed

    const lead = await CrmLeadRepository.findById(dto.leadId, workspaceId)
    if (!lead.ok) return lead
    if (lead.value.closeResult !== 'WON') {
      return err(crmLeadStageTransitionInvalid('Só um lead ganho vira cliente'))
    }

    return CrmCustomerRecordService.ensureFromLead({
      workspaceId,
      leadId: dto.leadId,
      opportunityId: dto.opportunityId,
      actorId,
    })
  },

  /**
   * Contract with the sale-confirmed hook: finds or creates the person and
   * company of the lead, registers the customer once and (given the deal)
   * the contracts of its line items. Safe to call again for the same lead:
   * the customer, its contracts and the lead stay as they are, and a customer
   * that had gone inactive comes back. No permission check: the caller has
   * already authorized the sale.
   */
  async ensureFromLead(
    input: EnsureCustomerFromLeadInput,
  ): Promise<Result<{ customerId: string; created: boolean }>> {
    const { workspaceId, leadId, opportunityId } = input

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    const actorId =
      input.actorId ?? lead.value.updatedById ?? lead.value.createdById

    const person = await personForLead(workspaceId, lead.value, actorId)
    if (!person.ok) return person
    const company = await companyForLead(
      workspaceId,
      lead.value,
      person.value,
      actorId,
    )
    if (!company.ok) return company

    if (company.value && !person.value.companyId) {
      const linked = await CrmPersonRepository.update(person.value.id, {
        companyId: company.value.id,
      })
      if (!linked.ok) return linked
    }

    const known = await Repo.findExisting(workspaceId, {
      personId: person.value.id,
      companyId: company.value?.id,
    })
    if (!known.ok) return known

    let customer = known.value
    let created = false
    if (!customer) {
      const made = await Repo.create({
        workspaceId,
        personId: person.value.id,
        companyId: company.value?.id ?? null,
        sourceLeadId: leadId,
        accountOwnerId: company.value?.accountOwnerId ?? lead.value.ownerId,
        customerSince: lead.value.closedAt ?? new Date(),
        createdById: input.actorId ?? null,
      })
      if (made.ok) {
        customer = made.value
        created = true
      } else if (made.error.code === 'CRM_CUSTOMER_CONFLICT') {
        const raced = await Repo.findExisting(workspaceId, {
          personId: person.value.id,
          companyId: company.value?.id,
        })
        if (!raced.ok) return raced
        customer = raced.value
      } else {
        return made
      }
    }
    if (!customer) return err(crmCustomerNotFound())

    if (!created) {
      await registerActivity(
        customer,
        'Novo negócio ganho',
        input.actorId ?? null,
        workspaceId,
      )
      if (!customer.sourceLeadId) {
        await Repo.update(customer.id, { sourceLeadId: leadId })
      }
    }

    if (opportunityId) {
      const contracts = await applyOpportunity(
        workspaceId,
        customer.id,
        opportunityId,
        lead.value.contractSignedAt,
      )
      if (!contracts.ok) return contracts
    }

    if (created) {
      auditMutation({
        entity: 'crm_customer',
        action: 'create',
        actorId: input.actorId ?? null,
        targetId: customer.id,
        meta: { workspaceId, leadId, opportunityId: opportunityId ?? null },
      })
    }
    return ok({ customerId: customer.id, created })
  },

  // --- worker ---

  /**
   * Daily rule: an active customer with no live contract and no activity for
   * `customerInactiveAfterDays` becomes inactive; one the worker inactivated
   * comes back when a live contract exists.
   */
  async inactivityTick(
    input: { workspaceId?: string } = {},
    now: Date = new Date(),
  ): Promise<Result<CrmCustomerInactivityScanDTO>> {
    const tally: CrmCustomerInactivityScanDTO = {
      workspaces: 0,
      inactivated: 0,
      reactivated: 0,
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
        tally.inactivated += done.value.inactivated
        tally.reactivated += done.value.reactivated
      } catch (error) {
        tally.errors++
        logger.error('crm.customers.inactivity_failed', {
          workspaceId,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    return ok(tally)
  },
}

async function scanWorkspace(
  workspaceId: string,
  now: Date,
): Promise<Result<{ inactivated: number; reactivated: number }>> {
  const settings = await CrmSettingsService.resolve(workspaceId)
  if (!settings.ok) return settings
  const cutoff = inactivityCutoff(now, settings.value.customerInactiveAfterDays)

  const customers = await Repo.listForInactivityScan(workspaceId)
  if (!customers.ok) return customers
  if (customers.value.length === 0)
    return ok({ inactivated: 0, reactivated: 0 })

  const activity = await Repo.latestActivity(workspaceId, {
    personIds: customers.value.flatMap((c) => (c.personId ? [c.personId] : [])),
    companyIds: customers.value.flatMap((c) =>
      c.companyId ? [c.companyId] : [],
    ),
  })
  if (!activity.ok) return activity

  let inactivated = 0
  let reactivated = 0
  for (const customer of customers.value) {
    const dates = [
      customer.lastActivityAt,
      customer.personId ? activity.value.byPerson.get(customer.personId) : null,
      customer.companyId
        ? activity.value.byCompany.get(customer.companyId)
        : null,
    ].filter((date): date is Date => !!date)
    const lastActivityAt = new Date(Math.max(...dates.map((d) => d.getTime())))

    const hasLiveContract =
      summarizeContracts(customer.contracts, now).activeContracts > 0
    const verdict = inactivityVerdict(
      {
        status: customer.status,
        statusAuto: customer.statusAuto,
        hasLiveContract,
        lastActivityAt,
      },
      cutoff,
    )
    if (verdict === 'KEEP') continue

    const next =
      verdict === 'INACTIVATE'
        ? {
            status: 'INACTIVE' as const,
            statusReason: `Sem contrato ativo e sem atividade há mais de ${settings.value.customerInactiveAfterDays} dias`,
          }
        : { status: 'ACTIVE' as const, statusReason: 'Contrato ativo' }
    const saved = await Repo.setStatus(customer.id, {
      ...next,
      statusAuto: true,
    })
    if (!saved.ok) continue
    if (verdict === 'INACTIVATE') inactivated++
    else reactivated++

    auditMutation({
      entity: 'crm_customer',
      action: 'update',
      actorId: null,
      targetId: customer.id,
      meta: { workspaceId, status: next.status, reason: next.statusReason },
    })
    if (verdict === 'INACTIVATE') {
      await CrmCustomerWinbackService.onInactivated(
        workspaceId,
        customer.id,
        now,
      )
    }
  }
  return ok({ inactivated, reactivated })
}
