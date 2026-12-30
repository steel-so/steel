import type { CrmLead, CrmLeadStage, CrmPerson } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import {
  crmLeadAlreadyClosed,
  crmLeadDuplicate,
  crmLeadOriginLocked,
  crmLeadProposalNotFound,
  crmLeadReopenNotAllowed,
  crmLeadStageRequirementsNotMet,
  crmLeadStageTransitionInvalid,
  validationError,
} from '@/src/errors'
import { normalizeCnpj } from '@/src/lib/crm-cnpj'
import {
  canCloseLeadWonFrom,
  isClosedLeadStage,
  isStageAfter,
  leadStageIndex,
} from '@/src/lib/crm-funnel'
import { contactKeys } from '@/src/lib/crm-lead-contacts'
import { leadCreatedRange } from '@/src/lib/crm-lead-list-filters'
import { crmLeadLossColumns, crmLeadLossLabel } from '@/src/lib/crm-lead-loss'
import {
  computeLeadScore,
  findLeadRoutingOwner,
} from '@/src/lib/crm-lead-rules'
import { emitLeadScoreChanged } from '@/src/lib/crm-workflow/emit-score'
import type { QueryWindow } from '@/src/lib/page-window'
import { err, ok, type Result } from '@/src/lib/result'
import { indexSearchDocument } from '@/src/lib/search/index-hooks'
import {
  crmLeadCreatedData,
  crmLeadDealData,
} from '@/src/lib/webhooks/payloads'
import {
  toCrmLeadContactAttemptDTO,
  toCrmLeadDTO,
  toCrmLeadMeetingDTO,
  toCrmLeadProposalPresentationDTO,
  toCrmLeadQualificationDTO,
  toCrmLeadReopeningDTO,
} from '@/src/mappers/crm-lead.mapper'
import { toCrmPersonDTO } from '@/src/mappers/crm-person.mapper'
import { toCrmDocumentSummaryDTO } from '@/src/mappers/document-crm.mapper'
import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import {
  CrmLeadRepository,
  type CrmLeadStageEventInput,
} from '@/src/repositories/crm-lead.repository'
import { CrmLeadRoutingRuleRepository } from '@/src/repositories/crm-lead-routing-rule.repository'
import { CrmLeadScoringRuleRepository } from '@/src/repositories/crm-lead-scoring-rule.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { CrmProposalRepository } from '@/src/repositories/crm-proposal.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  type CloseCrmLeadLostDTO,
  type CloseCrmLeadWonDTO,
  type CompleteCrmLeadMeetingDTO,
  type CreateCrmLeadDTO,
  type CreateCrmLeadProposalDTO,
  CreateCrmLeadSchema,
  type CrmLeadIntakeInput,
  type ListCrmLeadsDTO,
  type RegisterCrmLeadContactAttemptDTO,
  type RegisterCrmLeadMeetingDTO,
  type RegisterCrmLeadProposalPresentationDTO,
  type ReopenCrmLeadDTO,
  type UpdateCrmLeadDTO,
  type UpsertCrmLeadQualificationDTO,
} from '@/src/schemas/crm-lead.schema'
import type { CrmWorkflowLeadEvent } from '@/src/schemas/crm-workflow.schema'
import { CrmCompanyService } from '@/src/services/crm-company.service'
import type { CrmDocumentSummaryDTO } from '@/types/crm-document-summary'
import type {
  CrmLeadContactAttemptDTO,
  CrmLeadDTO,
  CrmLeadMeetingDTO,
  CrmLeadProposalPresentationDTO,
  CrmLeadQualificationDTO,
  CrmLeadReopeningDTO,
} from '@/types/crm-lead'
import type { CrmPersonDTO } from '@/types/crm-person'
import { assertModuleEnabled, assertModuleMember } from './authz'
import { recordCrmActivity } from './crm-activity-recorder'
import { syncLeadContacts } from './crm-lead-contact-sync'
import { ensureCustomerForWonLead } from './crm-lead-customer-hook'
import { CrmLeadFunnelTrigger } from './crm-lead-funnel-trigger'
import {
  notifyCrmDealClosed,
  notifyCrmLeadAssigned,
  notifyCrmLeadCreated,
} from './crm-notifications'
import { CrmSettingsService } from './crm-settings.service'
import { dispatchCrmWorkflowRecordEvent } from './crm-workflow-dispatcher'
import { DocumentCrmService } from './document-crm.service'
import { DocumentLegacyImportService } from './document-legacy-import.service'
import { dispatchSteelAgentEvent } from './steel-agent-dispatcher'
import { emitWebhookEvent } from './webhook-emitter'

/**
 * Quem está criando o lead. Canais públicos (API de integração, formulário)
 * não têm usuário autenticado: o registro é atribuído ao dono do canal
 * (`createdById` da chave/form) e a auditoria registra `actorId: null` com o
 * canal em `meta`, para não se passar por uma ação humana.
 */
export type CrmLeadIntakeActor =
  | { kind: 'user'; userId: string }
  | {
      kind: 'system'
      createdById: string
      via:
        | 'integration_api_key'
        | 'form'
        | 'apollo'
        | 'whatsapp_ad'
        | 'whatsapp_capture'
        | 'whatsapp_flow'
        | 'meeting'
        | 'crm_workflow'
        | 'sd_automation'
        | 'whatsapp_chatbot'
      refId: string
    }

/** Extras of the trusted internal channels (never accepted from the public). */
export interface CrmLeadIntakeOptions {
  /**
   * Bulk mode (imports): keeps scoring, routing, workflows and the search
   * index but skips the per-lead Slack message, outbound webhook and owner
   * notification — the importer sends one summary at the end.
   */
  quiet?: boolean
  /** Origin system and id, unique per workspace (`CrmLead.externalSource`). */
  external?: { source: string; id: string }
}

export interface CrmLeadIntakeResult {
  lead: CrmLeadDTO
  /** false = já existia um lead em aberto com o mesmo e-mail/telefone. */
  created: boolean
}

/**
 * Troca `newCompany` por um `companyId`: reaproveita a empresa viva com o
 * mesmo CNPJ ou cria uma nova. O lead duplicado é checado antes, para não
 * deixar uma empresa órfã quando a criação do lead seria recusada.
 */
async function resolveNewCompany(
  actorId: string,
  workspaceId: string,
  input: CrmLeadIntakeInput,
): Promise<Result<CrmLeadIntakeInput>> {
  const { newCompany, ...rest } = input
  if (!newCompany) return ok(rest)

  const parsed = CreateCrmLeadSchema.safeParse(input)
  if (!parsed.success) {
    return err(validationError('Dados inválidos', parsed.error.issues))
  }

  const duplicate = await CrmLeadRepository.findOpenByContacts(
    workspaceId,
    contactKeys(parsed.data.emails, parsed.data.phones),
  )
  if (!duplicate.ok) return duplicate
  if (duplicate.value) return err(crmLeadDuplicate())

  const cnpj = normalizeCnpj(newCompany.cnpj)
  const existing = await CrmCompanyRepository.findByCnpj(workspaceId, cnpj)
  if (!existing.ok) return existing

  const company = existing.value
    ? ok(existing.value)
    : await CrmCompanyService.create(actorId, workspaceId, {
        name: newCompany.name ?? cnpj,
        cnpj,
        icp: false,
      })
  if (!company.ok) return company

  return ok({
    ...rest,
    companyId: company.value.id,
    company: rest.company ?? company.value.name,
  })
}

/**
 * Pessoa que representa o lead convertido. Idempotente: reaproveita a já
 * vinculada ao lead; senão uma pessoa existente da workspace com o mesmo
 * e-mail/telefone; só então cria uma nova.
 */
export async function resolvePersonForLead(
  workspaceId: string,
  actorId: string,
  lead: CrmLead,
): Promise<Result<{ person: CrmPerson; created: boolean }>> {
  if (lead.convertedPersonId) {
    const linked = await CrmPersonRepository.findById(
      lead.convertedPersonId,
      workspaceId,
    )
    if (linked.ok) return ok({ person: linked.value, created: false })
    // Pessoa vinculada foi excluída: segue para o dedupe/criação.
    if (linked.error.code !== 'RESOURCE_NOT_FOUND') return linked
  }

  const existing = await CrmPersonRepository.findFirstByContacts(
    workspaceId,
    contactKeys(lead.emails, lead.phones),
  )
  if (!existing.ok) return existing
  if (existing.value) return ok({ person: existing.value, created: false })

  const created = await CrmPersonRepository.create({
    workspaceId,
    createdById: actorId,
    name: lead.name,
    emails: lead.emails,
    phones: lead.phones,
    city: lead.city ?? undefined,
    jobTitle: lead.jobTitle ?? undefined,
    linkedin: lead.linkedin ?? undefined,
  })
  if (!created.ok) return created
  return ok({ person: created.value, created: true })
}

/** Movimento feito por uma pessoa pelas ações do funil (não pela automação). */
function manualStageEvent(
  actorId: string,
  source: string,
  snapshot?: Record<string, unknown>,
): CrmLeadStageEventInput {
  return { mode: 'MANUAL', source, actorId, snapshot }
}

/** `target` só se avançar o lead; as ações do funil nunca andam para trás. */
function forwardStage(
  current: CrmLeadStage,
  target: CrmLeadStage,
): CrmLeadStage | undefined {
  return isStageAfter(target, current) ? target : undefined
}

/**
 * Etapa mais avançada que os registros do lead sustentam: uma tentativa de
 * contato leva a IN_SERVICE, a qualificação a QUALIFIED, uma reunião a
 * DEMO_SCHEDULED e uma proposta vinculada a PROPOSAL_SENT. Reabrir nunca
 * pula o que os registros do lead não provam.
 */
async function furthestReachableStage(
  workspaceId: string,
  leadId: string,
): Promise<Result<CrmLeadStage>> {
  const [attempts, qualification, meetings, document, legacy] =
    await Promise.all([
      CrmLeadRepository.listContactAttempts(leadId),
      CrmLeadRepository.findQualification(leadId),
      CrmLeadRepository.listMeetings(leadId),
      DocumentCrmService.latestProposalForLead(workspaceId, leadId),
      // Until the migration reaches it, a legacy proposal still counts.
      CrmProposalRepository.findLatestByLeadId(leadId, workspaceId),
    ])
  if (!attempts.ok) return attempts
  if (!qualification.ok) return qualification
  if (!meetings.ok) return meetings
  if (!document.ok) return document
  if (!legacy.ok) return legacy

  let furthest: CrmLeadStage = 'RECEIVED'
  const reached = (stage: CrmLeadStage, proven: boolean) => {
    if (proven && isStageAfter(stage, furthest)) furthest = stage
  }
  reached('QUALIFIED', Boolean(qualification.value))
  reached('IN_SERVICE', attempts.value.length > 0)
  reached('DEMO_SCHEDULED', meetings.value.length > 0)
  reached('PROPOSAL_SENT', Boolean(document.value ?? legacy.value))
  return ok(furthest)
}

/** Dispara os workflows de lead para um update (best-effort, não bloqueia). */
export function emitLeadUpdated(
  workspaceId: string,
  actorUserId: string,
  before: CrmLead,
  after: CrmLead,
  changedFields: string[],
): void {
  const leadEvents: CrmWorkflowLeadEvent[] = []
  if (before.stage !== after.stage) leadEvents.push('stage-changed')
  if (before.closeResult !== after.closeResult) {
    if (after.closeResult === 'WON') leadEvents.push('won')
    if (after.closeResult === 'LOST') leadEvents.push('lost')
  }
  void dispatchCrmWorkflowRecordEvent({
    workspaceId,
    actorUserId,
    entity: 'lead',
    event: 'updated',
    record: toCrmLeadDTO(after),
    changedFields,
    leadEvents,
  })
}

/**
 * The proposal document `documentId` of the lead (ADR 0063); not found
 * when it is gone, belongs to another lead or is not a proposal.
 */
async function leadProposalDocument(
  workspaceId: string,
  leadId: string,
  documentId: string,
): Promise<Result<true>> {
  const document = await DocumentCrmService.findInWorkspace(
    workspaceId,
    documentId,
  )
  if (!document.ok) return document
  const doc = document.value
  if (!doc || doc.leadId !== leadId || doc.kind !== 'PROPOSAL') {
    return err(crmLeadProposalNotFound())
  }
  return ok(true)
}

export const CrmLeadService = {
  async list(
    actorId: string,
    workspaceId: string,
    filters: ListCrmLeadsDTO,
    page?: QueryWindow,
  ): Promise<Result<CrmLeadDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    if (filters.ownerId) {
      const owner = await MembershipRepository.findByUserAndWorkspace(
        filters.ownerId,
        workspaceId,
      )
      if (!owner.ok) return owner
      if (!owner.value) {
        return err(
          validationError('O responsável não é membro deste workspace', {
            ownerId: filters.ownerId,
          }),
        )
      }
    }

    const result = await CrmLeadRepository.listByWorkspace(workspaceId, {
      stage: filters.stage,
      ownerId: filters.ownerId,
      createdAt: leadCreatedRange(filters),
      ...(page && { page }),
    })
    if (!result.ok) return result

    return ok(result.value.map(toCrmLeadDTO))
  },

  async getById(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const result = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!result.ok) return result

    return ok(toCrmLeadDTO(result.value))
  },

  /**
   * Porta de entrada única de leads — criação manual, API de integração e
   * formulário público. Aplica o mesmo contrato (`CreateCrmLeadSchema`),
   * dedupe contra leads em aberto, pontuação, roteamento de dono, auditoria
   * e workflows. Não checa membership (quem chama já autenticou o canal),
   * mas recusa quando o módulo CRM está desabilitado para a workspace.
   */
  async intake(
    workspaceId: string,
    actor: CrmLeadIntakeActor,
    input: CrmLeadIntakeInput,
    options: CrmLeadIntakeOptions = {},
  ): Promise<Result<CrmLeadIntakeResult>> {
    const parsed = CreateCrmLeadSchema.safeParse(input)
    if (!parsed.success) {
      return err(validationError('Dados inválidos', parsed.error.issues))
    }
    const dto: CreateCrmLeadDTO = parsed.data

    // Porta única de todos os canais (inclusive os públicos, sem sessão):
    // nenhum lead entra numa workspace com o CRM desabilitado.
    const moduleEnabled = await assertModuleEnabled(workspaceId, 'CRM')
    if (!moduleEnabled.ok) return moduleEnabled

    const createdById = actor.kind === 'user' ? actor.userId : actor.createdById
    const auditActorId = actor.kind === 'user' ? actor.userId : null
    const channelMeta =
      actor.kind === 'system'
        ? { actor: 'system', via: actor.via, refId: actor.refId }
        : {}

    if (dto.companyId) {
      const company = await CrmCompanyRepository.findById(
        dto.companyId,
        workspaceId,
      )
      if (!company.ok) return company
    }

    const duplicate = await CrmLeadRepository.findOpenByContacts(
      workspaceId,
      contactKeys(dto.emails, dto.phones),
    )
    if (!duplicate.ok) return duplicate
    if (duplicate.value) {
      auditMutation({
        entity: 'crm_lead',
        action: 'create',
        actorId: auditActorId,
        targetId: duplicate.value.id,
        meta: { ...channelMeta, deduplicated: true },
      })
      return ok({ lead: toCrmLeadDTO(duplicate.value), created: false })
    }

    const subject = {
      name: dto.name,
      emails: dto.emails,
      phones: dto.phones,
      company: dto.company ?? null,
      jobTitle: dto.jobTitle ?? null,
      source: dto.source ?? null,
      city: dto.city ?? null,
    }

    const [scoringRules, routingRules] = await Promise.all([
      CrmLeadScoringRuleRepository.listActiveByWorkspace(workspaceId),
      CrmLeadRoutingRuleRepository.listActiveByWorkspace(workspaceId),
    ])
    if (!scoringRules.ok) return scoringRules
    if (!routingRules.ok) return routingRules

    const score = computeLeadScore(subject, scoringRules.value)
    const ownerId = findLeadRoutingOwner(subject, routingRules.value)

    const result = await CrmLeadRepository.create({
      workspaceId,
      createdById,
      name: dto.name,
      emails: dto.emails,
      phones: dto.phones,
      company: dto.company,
      jobTitle: dto.jobTitle,
      city: dto.city,
      state: dto.state,
      segment: dto.segment,
      website: dto.website,
      linkedin: dto.linkedin,
      source: dto.source,
      channel: dto.channel,
      campaign: dto.campaign,
      companyId: dto.companyId,
      score,
      ownerId,
      externalSource: options.external?.source,
      externalId: options.external?.id,
    })

    if (!result.ok) {
      auditMutation({
        entity: 'crm_lead',
        action: 'create',
        actorId: auditActorId,
        outcome: 'failure',
        reason: result.error.code,
        meta: channelMeta,
      })
      return result
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'create',
      actorId: auditActorId,
      targetId: result.value.id,
      meta: { ...channelMeta, score, ownerId },
    })

    const lead = toCrmLeadDTO(result.value)
    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: createdById,
      entity: 'lead',
      event: 'created',
      record: lead,
    })
    void dispatchSteelAgentEvent(workspaceId, 'crm.lead.created', {
      leadId: lead.id,
      name: lead.name,
    })
    if (!options.quiet) {
      void notifyCrmLeadCreated({ workspaceId, lead })
      void emitWebhookEvent(workspaceId, 'crm.lead.created', () =>
        crmLeadCreatedData(lead),
      )
    }
    if (ownerId && !options.quiet) {
      void notifyCrmLeadAssigned({
        workspaceId,
        lead: result.value,
        ownerId,
        actorId: auditActorId,
        routed: true,
      })
    }

    void syncLeadContacts(workspaceId, result.value.name, result.value.phones)
    void indexSearchDocument('crm-lead', workspaceId, lead.id)
    return ok({ lead, created: true })
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CrmLeadIntakeInput,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const resolved = await resolveNewCompany(actorId, workspaceId, dto)
    if (!resolved.ok) return resolved

    const result = await CrmLeadService.intake(
      workspaceId,
      { kind: 'user', userId: actorId },
      resolved.value,
    )
    if (!result.ok) return result
    // Na criação manual o usuário precisa saber que o lead já existe.
    if (!result.value.created) return err(crmLeadDuplicate())

    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'lead',
      event: 'created',
      record: result.value.lead,
    })

    return ok(result.value.lead)
  },

  async update(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: UpdateCrmLeadDTO,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const existing = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!existing.ok) return existing

    if (
      dto.source !== undefined &&
      existing.value.source &&
      dto.source !== existing.value.source
    ) {
      return err(crmLeadOriginLocked())
    }

    let score: number | undefined
    const resetScore = dto.scoreAuto === true && dto.score === undefined
    const scoreRelevantFields =
      dto.name !== undefined ||
      dto.emails !== undefined ||
      dto.phones !== undefined ||
      dto.company !== undefined ||
      dto.jobTitle !== undefined ||
      dto.source !== undefined ||
      dto.city !== undefined

    const recomputeScore =
      resetScore ||
      (scoreRelevantFields &&
        !existing.value.scoreManual &&
        dto.score === undefined)

    if (recomputeScore) {
      const scoringRules =
        await CrmLeadScoringRuleRepository.listActiveByWorkspace(workspaceId)
      if (!scoringRules.ok) return scoringRules

      score = computeLeadScore(
        {
          name: dto.name ?? existing.value.name,
          emails: dto.emails ?? existing.value.emails,
          phones: dto.phones ?? existing.value.phones,
          company: dto.company ?? existing.value.company,
          jobTitle: dto.jobTitle ?? existing.value.jobTitle,
          source: dto.source ?? existing.value.source,
          city: dto.city ?? existing.value.city,
        },
        scoringRules.value,
      )
    }

    let temperature = dto.temperature
    if (temperature === undefined && dto.temperatureAuto) {
      const automatic =
        await CrmLeadSignalRepository.automaticTemperature(leadId)
      if (!automatic.ok) return automatic
      temperature = automatic.value
    }

    const result = await CrmLeadRepository.update(leadId, {
      name: dto.name,
      emails: dto.emails,
      phones: dto.phones,
      company: dto.company,
      jobTitle: dto.jobTitle,
      city: dto.city,
      state: dto.state,
      segment: dto.segment,
      website: dto.website,
      linkedin: dto.linkedin,
      source: dto.source,
      channel: dto.channel,
      campaign: dto.campaign,
      ownerId: dto.ownerId,
      score,
      manualScore: dto.score,
      scoreManual:
        dto.score !== undefined ? true : resetScore ? false : undefined,
      temperature,
      temperatureManual:
        dto.temperature !== undefined
          ? true
          : dto.temperatureAuto
            ? false
            : undefined,
      updatedById: actorId,
    })
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { fields: Object.keys(dto) },
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'lead',
      event: 'updated',
      record: result.value,
      fields: Object.keys(dto),
    })

    emitLeadUpdated(
      workspaceId,
      actorId,
      existing.value,
      result.value,
      Object.keys(dto),
    )
    void emitLeadScoreChanged({
      workspaceId,
      leadId,
      previousScore: existing.value.score,
      newScore: result.value.score,
      reason: 'manual-update',
      eventKey: `update:${result.value.updatedAt.getTime()}`,
    })
    if (
      result.value.ownerId &&
      result.value.ownerId !== existing.value.ownerId
    ) {
      void notifyCrmLeadAssigned({
        workspaceId,
        lead: result.value,
        ownerId: result.value.ownerId,
        actorId,
      })
    }

    if (dto.phones !== undefined || dto.name !== undefined) {
      void syncLeadContacts(workspaceId, result.value.name, result.value.phones)
    }
    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok(toCrmLeadDTO(result.value))
  },

  async remove(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'DELETE',
    })
    if (!membership.ok) return membership

    const existing = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!existing.ok) return existing

    const result = await CrmLeadRepository.softDelete(leadId)
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_lead',
      action: 'delete',
      actorId,
      targetId: leadId,
    })
    void recordCrmActivity({
      workspaceId,
      actorUserId: actorId,
      entity: 'lead',
      event: 'deleted',
      record: existing.value,
    })

    void dispatchCrmWorkflowRecordEvent({
      workspaceId,
      actorUserId: actorId,
      entity: 'lead',
      event: 'deleted',
      record: toCrmLeadDTO(existing.value),
    })

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok(undefined)
  },

  async reorder(
    actorId: string,
    workspaceId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    return CrmLeadRepository.reorder(workspaceId, orderedIds)
  },

  /**
   * Rota legada `POST .../convert`. A conversão em pessoa faz parte do
   * pipeline: só acontece ao fechar como ganho (`closeWon`). Aqui apenas
   * devolvemos, de forma idempotente, a pessoa de um lead já ganho — para
   * leads ainda abertos o cliente recebe um erro explicando o caminho.
   */
  async convert(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmPersonDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    if (lead.value.closeResult !== 'WON') {
      return err(
        crmLeadStageTransitionInvalid(
          'A conversão em pessoa acontece ao fechar o lead como ganho',
        ),
      )
    }

    const resolved = await resolvePersonForLead(
      workspaceId,
      actorId,
      lead.value,
    )
    if (!resolved.ok) return resolved

    if (lead.value.convertedPersonId !== resolved.value.person.id) {
      const linked = await CrmLeadRepository.update(leadId, {
        convertedPersonId: resolved.value.person.id,
        updatedById: actorId,
      })
      if (!linked.ok) return linked

      auditMutation({
        entity: 'crm_lead',
        action: 'update',
        actorId,
        targetId: leadId,
        meta: {
          converted: true,
          personId: resolved.value.person.id,
          personCreated: resolved.value.created,
        },
      })
    }

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    void indexSearchDocument(
      'crm-person',
      workspaceId,
      resolved.value.person.id,
    )
    return ok(toCrmPersonDTO(resolved.value.person))
  },

  /**
   * The lead's proposal document (ADR 0063). A legacy proposal the
   * migration hasn't reached yet is converted now.
   */
  async getActiveProposal(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmDocumentSummaryDTO | null>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'documents',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const document = await DocumentCrmService.latestProposalForLead(
      workspaceId,
      leadId,
    )
    if (!document.ok) return document
    if (document.value) return ok(toCrmDocumentSummaryDTO(document.value))

    const legacy = await CrmProposalRepository.findLatestByLeadId(
      leadId,
      workspaceId,
    )
    if (!legacy.ok) return legacy
    if (!legacy.value) return ok(null)

    const imported = await DocumentLegacyImportService.importProposal(
      legacy.value.id,
    )
    if (!imported.ok) return imported
    const migrated = await DocumentCrmService.findInWorkspace(
      workspaceId,
      imported.value.documentId,
    )
    if (!migrated.ok) return migrated
    return ok(migrated.value ? toCrmDocumentSummaryDTO(migrated.value) : null)
  },

  // --- Recebido -> Em atendimento ---

  async registerContactAttempt(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: RegisterCrmLeadContactAttemptDTO,
  ): Promise<Result<{ lead: CrmLeadDTO; attempt: CrmLeadContactAttemptDTO }>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())

    const attempt = await CrmLeadRepository.createContactAttempt({
      leadId,
      workspaceId,
      createdById: actorId,
      contactedWith: dto.contactedWith,
      channel: dto.channel,
      outcome: dto.outcome,
      occurredAt: dto.occurredAt,
      note: dto.note,
    })
    if (!attempt.ok) return attempt

    const nextStage = forwardStage(lead.value.stage, 'IN_SERVICE')

    let updatedLead = lead.value
    if (nextStage) {
      const advanced = await CrmLeadRepository.update(
        leadId,
        { stage: nextStage, updatedById: actorId },
        manualStageEvent(actorId, 'contact-attempt'),
      )
      if (!advanced.ok) return advanced
      updatedLead = advanced.value
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { contactAttempt: dto.outcome, stage: updatedLead.stage },
    })

    if (nextStage) {
      emitLeadUpdated(workspaceId, actorId, lead.value, updatedLead, ['stage'])
    }

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok({
      lead: toCrmLeadDTO(updatedLead),
      attempt: toCrmLeadContactAttemptDTO(attempt.value),
    })
  },

  async listContactAttempts(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadContactAttemptDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const result = await CrmLeadRepository.listContactAttempts(leadId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmLeadContactAttemptDTO))
  },

  // --- 02: produtos/serviços de interesse ---

  async setInterestProducts(
    actorId: string,
    workspaceId: string,
    leadId: string,
    productIds: string[],
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const result = await CrmLeadRepository.setInterestProducts(
      leadId,
      productIds,
    )
    if (!result.ok) return result

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { interestProducts: productIds.length },
    })

    if (productIds.length > 0) {
      void CrmLeadFunnelTrigger.fire(
        { workspaceId, leadId },
        'COMMERCIAL_INTEREST',
        'interest_products',
        leadId,
      )
    }

    return ok(toCrmLeadDTO(lead.value))
  },

  // --- Lead qualificado ---

  async upsertQualification(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: UpsertCrmLeadQualificationDTO,
  ): Promise<
    Result<{ lead: CrmLeadDTO; qualification: CrmLeadQualificationDTO }>
  > {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())

    const qualification = await CrmLeadRepository.upsertQualification({
      leadId,
      qualifiedById: actorId,
      expectedCloseAt: dto.expectedCloseAt,
      decisionMakerName: dto.decisionMakerName,
      decisionMakerRole: dto.decisionMakerRole,
    })
    if (!qualification.ok) return qualification

    let updatedLead = lead.value
    const qualifiedStage = forwardStage(lead.value.stage, 'QUALIFIED')
    if (qualifiedStage) {
      const advanced = await CrmLeadRepository.update(
        leadId,
        { stage: qualifiedStage, updatedById: actorId },
        manualStageEvent(actorId, 'qualification'),
      )
      if (!advanced.ok) return advanced
      updatedLead = advanced.value
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { qualification: true, stage: updatedLead.stage },
    })

    if (updatedLead.stage !== lead.value.stage) {
      emitLeadUpdated(workspaceId, actorId, lead.value, updatedLead, ['stage'])
    }

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok({
      lead: toCrmLeadDTO(updatedLead),
      qualification: toCrmLeadQualificationDTO(qualification.value),
    })
  },

  async getQualification(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadQualificationDTO | null>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const result = await CrmLeadRepository.findQualification(leadId)
    if (!result.ok) return result

    return ok(result.value ? toCrmLeadQualificationDTO(result.value) : null)
  },

  // --- Demonstração ---

  async registerMeeting(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: RegisterCrmLeadMeetingDTO,
  ): Promise<Result<{ lead: CrmLeadDTO; meeting: CrmLeadMeetingDTO }>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())

    const meeting = await CrmLeadRepository.createMeeting({
      leadId,
      workspaceId,
      createdById: actorId,
      scheduledAt: dto.scheduledAt,
      format: dto.format,
      contactPersonId: dto.contactPersonId,
      contactPersonName: dto.contactPersonName,
      interestDetails: dto.interestDetails,
      identifiedNeed: dto.identifiedNeed,
    })
    if (!meeting.ok) return meeting

    let updatedLead = lead.value
    const demoStage = forwardStage(lead.value.stage, 'DEMO_SCHEDULED')
    if (demoStage) {
      const advanced = await CrmLeadRepository.update(
        leadId,
        { stage: demoStage, updatedById: actorId },
        manualStageEvent(actorId, 'meeting'),
      )
      if (!advanced.ok) return advanced
      updatedLead = advanced.value
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { meeting: true, stage: updatedLead.stage },
    })

    if (updatedLead.stage !== lead.value.stage) {
      emitLeadUpdated(workspaceId, actorId, lead.value, updatedLead, ['stage'])
    }

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok({
      lead: toCrmLeadDTO(updatedLead),
      meeting: toCrmLeadMeetingDTO(meeting.value),
    })
  },

  async completeMeeting(
    actorId: string,
    workspaceId: string,
    leadId: string,
    meetingId: string,
    dto: CompleteCrmLeadMeetingDTO,
  ): Promise<Result<CrmLeadMeetingDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const meeting = await CrmLeadRepository.completeMeeting(
      meetingId,
      leadId,
      dto.completedAt ?? new Date(),
    )
    if (!meeting.ok) return meeting

    let updatedLead = lead.value
    const doneStage = forwardStage(lead.value.stage, 'DEMO_DONE')
    if (doneStage) {
      const advanced = await CrmLeadRepository.update(
        leadId,
        { stage: doneStage, updatedById: actorId },
        manualStageEvent(actorId, 'meeting-completed'),
      )
      if (!advanced.ok) return advanced
      updatedLead = advanced.value
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { meetingCompleted: meetingId, stage: updatedLead.stage },
    })

    if (updatedLead.stage !== lead.value.stage) {
      emitLeadUpdated(workspaceId, actorId, lead.value, updatedLead, ['stage'])
      void indexSearchDocument('crm-lead', workspaceId, leadId)
    }

    return ok(toCrmLeadMeetingDTO(meeting.value))
  },

  async listMeetings(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadMeetingDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const result = await CrmLeadRepository.listMeetings(leadId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmLeadMeetingDTO))
  },

  // Criar a proposta leva o lead a PROPOSAL_SENT. A proposta é um documento
  // do tipo PROPOSAL (ADR 0063).
  async createProposal(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: CreateCrmLeadProposalDTO,
  ): Promise<Result<{ lead: CrmLeadDTO; proposal: CrmDocumentSummaryDTO }>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'documents',
      action: 'CREATE',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())

    const meetings = await CrmLeadRepository.listMeetings(leadId)
    if (!meetings.ok) return meetings
    if (meetings.value.length === 0) {
      return err(
        crmLeadStageRequirementsNotMet(
          'Registre ao menos uma reunião antes de criar a proposta',
        ),
      )
    }

    const proposal = await DocumentCrmService.createProposal(
      actorId,
      workspaceId,
      {
        title: dto.name,
        templateId: dto.templateId,
        leadId,
        validUntil: dto.validUntil,
      },
    )
    if (!proposal.ok) return proposal

    const proposalStage = forwardStage(lead.value.stage, 'PROPOSAL_SENT')
    const advanced = proposalStage
      ? await CrmLeadRepository.update(
          leadId,
          { stage: proposalStage, updatedById: actorId },
          manualStageEvent(actorId, 'proposal'),
        )
      : ok(lead.value)
    if (!advanced.ok) return advanced

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { proposalDocumentCreated: proposal.value.id },
    })

    emitLeadUpdated(workspaceId, actorId, lead.value, advanced.value, ['stage'])

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok({ lead: toCrmLeadDTO(advanced.value), proposal: proposal.value })
  },

  // --- Proposta (inclui o Termômetro de Interesse) ---

  async registerProposalPresentation(
    actorId: string,
    workspaceId: string,
    leadId: string,
    documentId: string,
    dto: RegisterCrmLeadProposalPresentationDTO,
  ): Promise<
    Result<{ lead: CrmLeadDTO; presentation: CrmLeadProposalPresentationDTO }>
  > {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (!canCloseLeadWonFrom(lead.value.stage)) {
      return err(
        crmLeadStageTransitionInvalid(
          'Registre apresentações somente a partir da etapa "Proposta enviada"',
        ),
      )
    }

    const document = await leadProposalDocument(workspaceId, leadId, documentId)
    if (!document.ok) return document

    const presentation = await CrmLeadRepository.createProposalPresentation({
      leadId,
      documentId,
      createdById: actorId,
      presentedAt: dto.presentedAt,
      format: dto.format,
      amount: dto.amount,
      interestLevel: dto.interestLevel,
      interactionsCount: dto.interactionsCount,
    })
    if (!presentation.ok) return presentation

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { proposalPresentation: true, interestLevel: dto.interestLevel },
    })

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok({
      lead: toCrmLeadDTO(lead.value),
      presentation: toCrmLeadProposalPresentationDTO(presentation.value),
    })
  },

  async listProposalPresentations(
    actorId: string,
    workspaceId: string,
    leadId: string,
    documentId: string,
  ): Promise<Result<CrmLeadProposalPresentationDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const document = await leadProposalDocument(workspaceId, leadId, documentId)
    if (!document.ok) return document

    const result = await CrmLeadRepository.listProposalPresentations(
      leadId,
      documentId,
    )
    if (!result.ok) return result

    return ok(result.value.map(toCrmLeadProposalPresentationDTO))
  },

  // --- Venda realizada / perdida ---

  async closeWon(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: CloseCrmLeadWonDTO,
  ): Promise<Result<CrmPersonDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())
    if (!canCloseLeadWonFrom(lead.value.stage)) {
      return err(
        crmLeadStageTransitionInvalid(
          'Só é possível fechar como ganho a partir da etapa "Proposta enviada"',
        ),
      )
    }

    const presentations =
      await CrmLeadRepository.listProposalPresentations(leadId)
    if (!presentations.ok) return presentations
    if (presentations.value.length === 0) {
      return err(
        crmLeadStageRequirementsNotMet(
          'Registre a apresentação da proposta antes de fechar como ganho',
        ),
      )
    }

    const resolved = await resolvePersonForLead(
      workspaceId,
      actorId,
      lead.value,
    )
    if (!resolved.ok) return resolved
    const person = resolved.value.person

    const updated = await CrmLeadRepository.update(
      leadId,
      {
        stage: 'WON',
        closeResult: 'WON',
        closedAt: new Date(),
        contractSignedAt: dto.contractSignedAt,
        billingType: dto.billingType,
        closedAmount: dto.closedAmount,
        convertedPersonId: person.id,
        updatedById: actorId,
      },
      manualStageEvent(
        actorId,
        'close-won',
        resolved.value.created ? { createdPersonId: person.id } : undefined,
      ),
    )
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: {
        closed: 'WON',
        personId: person.id,
        personCreated: resolved.value.created,
      },
    })

    emitLeadUpdated(workspaceId, actorId, lead.value, updated.value, [
      'stage',
      'closeResult',
      'convertedPersonId',
    ])
    void notifyCrmDealClosed({
      workspaceId,
      lead: updated.value,
      result: 'WON',
      actorId,
    })
    void emitWebhookEvent(workspaceId, 'crm.deal.won', () =>
      crmLeadDealData({ lead: updated.value, actorId }),
    )
    void ensureCustomerForWonLead({ workspaceId, leadId, actorId })

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    void indexSearchDocument('crm-person', workspaceId, person.id)
    return ok(toCrmPersonDTO(person))
  },

  async closeLost(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: CloseCrmLeadLostDTO,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (isClosedLeadStage(lead.value.stage)) return err(crmLeadAlreadyClosed())

    if (lead.value.stage === 'PROPOSAL_SENT') {
      const presentations =
        await CrmLeadRepository.listProposalPresentations(leadId)
      if (!presentations.ok) return presentations
      if (presentations.value.length === 0) {
        return err(
          crmLeadStageRequirementsNotMet(
            'Registre a apresentação da proposta antes de registrar o resultado',
          ),
        )
      }
    }

    const updated = await CrmLeadRepository.update(
      leadId,
      {
        stage: 'LOST',
        closeResult: 'LOST',
        closedAt: new Date(),
        ...crmLeadLossColumns(dto),
        updatedById: actorId,
      },
      manualStageEvent(actorId, 'close-lost'),
    )
    if (!updated.ok) return updated

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: { closed: 'LOST', reason: dto.lossReason },
    })

    emitLeadUpdated(workspaceId, actorId, lead.value, updated.value, [
      'stage',
      'closeResult',
      'lostReason',
      'lossReason',
    ])
    void notifyCrmDealClosed({
      workspaceId,
      lead: updated.value,
      result: 'LOST',
      actorId,
    })
    void emitWebhookEvent(workspaceId, 'crm.deal.lost', () =>
      crmLeadDealData({ lead: updated.value, actorId }),
    )
    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok(toCrmLeadDTO(updated.value))
  },

  /**
   * Reabre um lead perdido: volta para a etapa configurada em CrmSettings
   * (padrão: a 1ª etapa), limitada à etapa mais avançada que os registros
   * do lead sustentam. Limpa motivo/data da perda no lead, mas guarda o
   * snapshot em `crm_lead_reopenings` (histórico) e na auditoria. Leads
   * ganhos não reabrem. Dispara o gatilho de workflow "stage changed".
   */
  async reopen(
    actorId: string,
    workspaceId: string,
    leadId: string,
    dto: ReopenCrmLeadDTO,
  ): Promise<Result<CrmLeadDTO>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'EDIT',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead
    if (lead.value.closeResult === 'WON') {
      return err(
        crmLeadReopenNotAllowed(
          'Leads ganhos não podem ser reabertos — o negócio já foi fechado',
        ),
      )
    }
    if (lead.value.closeResult !== 'LOST') return err(crmLeadReopenNotAllowed())

    const settings = await CrmSettingsService.resolve(workspaceId)
    if (!settings.ok) return settings
    const configuredStage = settings.value.leadReopenStage

    const reachable = await furthestReachableStage(workspaceId, leadId)
    if (!reachable.ok) return reachable

    const toStage =
      leadStageIndex(reachable.value) < leadStageIndex(configuredStage)
        ? reachable.value
        : configuredStage

    const reopened = await CrmLeadRepository.reopen(leadId, {
      workspaceId,
      toStage,
      reason: dto.reason,
      reopenedById: actorId,
      stageEvent: manualStageEvent(actorId, 'reopen'),
    })

    if (!reopened.ok) {
      auditMutation({
        entity: 'crm_lead',
        action: 'update',
        actorId,
        targetId: leadId,
        outcome: 'failure',
        reason: reopened.error.code,
        meta: { reopened: true },
      })
      return reopened
    }

    auditMutation({
      entity: 'crm_lead',
      action: 'update',
      actorId,
      targetId: leadId,
      meta: {
        reopened: true,
        toStage,
        configuredStage,
        previousLostReason: crmLeadLossLabel(lead.value),
      },
    })

    emitLeadUpdated(workspaceId, actorId, lead.value, reopened.value, [
      'stage',
      'closeResult',
      'lostReason',
      'lossReason',
    ])

    void indexSearchDocument('crm-lead', workspaceId, leadId)
    return ok(toCrmLeadDTO(reopened.value))
  },

  async listReopenings(
    actorId: string,
    workspaceId: string,
    leadId: string,
  ): Promise<Result<CrmLeadReopeningDTO[]>> {
    const membership = await assertModuleMember(actorId, workspaceId, 'CRM', {
      resource: 'leads',
      action: 'VIEW',
    })
    if (!membership.ok) return membership

    const lead = await CrmLeadRepository.findById(leadId, workspaceId)
    if (!lead.ok) return lead

    const result = await CrmLeadRepository.listReopenings(leadId)
    if (!result.ok) return result

    return ok(result.value.map(toCrmLeadReopeningDTO))
  },
}
