import { afterEach, vi } from 'vitest'
import { ok } from '@/src/lib/result'

// Services de módulo (CRM, Comunicação) passam por `assertModuleMember`, que
// consulta se o módulo está habilitado. Nos testes unitários o padrão é
// "habilitado" — testes que exercitam o bloqueio sobrescrevem `isEnabled`
// (ou re-mockam o módulo no próprio arquivo).
vi.mock('@/src/repositories/workspace-module-access.repository', () => ({
  WorkspaceModuleAccessRepository: {
    listByWorkspace: vi.fn(async () => ok([])),
    upsert: vi.fn(),
    isEnabled: vi.fn(async () => ok(true)),
  },
}))

// AI actions (T3): the WhatsApp auto-reply asks for its tool allow-list on
// every reply. Unit tests default to "feature off" (no row); the tests of the
// feature re-mock this module in their own file.
vi.mock('@/src/repositories/ai-action-settings.repository', () => ({
  AiActionSettingsRepository: {
    find: vi.fn(async () => ok(null)),
    upsert: vi.fn(),
  },
}))

// Trilha do painel admin (`recordAdminAction`): nos unitários, gravar a
// linha é no-op; testes que verificam a trilha mockam `@/src/lib/admin-audit`.
vi.mock('@/src/repositories/admin-audit-log.repository', () => ({
  AdminAuditLogRepository: {
    create: vi.fn(async () => ok({})),
    listRecent: vi.fn(async () => ok([])),
    listByTarget: vi.fn(async () => ok([])),
  },
}))

// Search index hooks (`indexSearchDocument`, fire-and-forget after writes):
// no-op in unit tests; `search-index-hooks.test.ts` un-mocks the module.
vi.mock('@/src/lib/search/index-hooks', () => ({
  indexSearchDocument: vi.fn(async () => undefined),
  removeSearchDocument: vi.fn(async () => undefined),
}))

// Steel AI knowledge index hooks (fire-and-forget after writes, ADR 0037):
// no-op in unit tests; `ai-knowledge-index-hooks.test.ts` un-mocks them.
vi.mock('@/src/lib/ai/knowledge/index-hooks', () => ({
  KNOWLEDGE_INDEX_DEBOUNCE_MS: 30_000,
  knowledgeSourceOfSearchEntity: vi.fn(() => null),
  scheduleKnowledgeIndex: vi.fn(async () => undefined),
  scheduleKnowledgeReindex: vi.fn(async () => undefined),
  removeKnowledgeSource: vi.fn(async () => undefined),
  onWorkspaceAiSwitch: vi.fn(async () => undefined),
}))

// Communication blocklist guard: every send path asks it before sending.
// Unit default = nobody is blocked and no cache; `crm-communication-block*.test.ts`
// drive the repository mocks to exercise the guard, and the send-path tests
// override `CrmCommunicationBlockService` to assert the skip.
vi.mock('@/src/cache/crm-communication-block.cache', () => ({
  CrmCommunicationBlockAnswerCache: {
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
    invalidate: vi.fn(async () => undefined),
  },
  CrmCommunicationBlockVersion: {
    current: vi.fn(async () => 0),
    bump: vi.fn(async () => undefined),
  },
}))
vi.mock('@/src/repositories/crm-communication-block.repository', () => ({
  CrmCommunicationBlockRepository: {
    findActiveMatches: vi.fn(async () => ok([])),
    findLegacyEmailOptOuts: vi.fn(async () => ok([])),
    findLegacyWhatsAppOptOuts: vi.fn(async () => ok([])),
    list: vi.fn(async () => ok({ rows: [], total: 0 })),
    listAllActive: vi.fn(async () => ok([])),
    findById: vi.fn(async () => ok(null)),
    closeExpired: vi.fn(async () => ok(0)),
    create: vi.fn(async () => ok(null)),
    createMany: vi.fn(async () => ok(0)),
    findActiveByTargets: vi.fn(async () => ok([])),
    remove: vi.fn(),
  },
}))

// Equipes (Comunicação): the conversation visibility reads the team snapshot
// through Redis. Unit default = cache miss + a workspace without teams;
// `whatsapp-team*.test.ts` drive these mocks to exercise the rule.
vi.mock('@/src/cache/whatsapp-team.cache', () => ({
  WhatsAppTeamSnapshotCache: {
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
    invalidate: vi.fn(async () => undefined),
  },
}))
vi.mock('@/src/repositories/whatsapp-team.repository', () => ({
  WhatsAppTeamRepository: {
    listByWorkspace: vi.fn(async () => ok([])),
    findById: vi.fn(async () => ok(null)),
    listMembershipSnapshot: vi.fn(async () => ok([])),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(async () => ok(undefined)),
  },
}))

// Communication SLA (ADR 0048): the webhook, send and close paths call the SLA
// bookkeeping, which reads these repositories. Unit default = no policy and no
// open cycle (a no-op); `whatsapp-sla*.test.ts` re-mock them in the file.
vi.mock('@/src/repositories/whatsapp-sla-policy.repository', () => ({
  WhatsAppSlaPolicyRepository: {
    resolveForTeam: vi.fn(async () => ok(null)),
  },
}))
vi.mock('@/src/repositories/whatsapp-sla-cycle.repository', () => ({
  WhatsAppSlaCycleRepository: {
    findOpenByConversation: vi.fn(async () => ok(null)),
    resolveOpen: vi.fn(async () => ok(0)),
  },
}))

// Outbound webhooks (`emitWebhookEvent`, fire-and-forget after writes):
// no-op in unit tests; `webhook-emitter.test.ts` un-mocks the module and the
// webhook service tests drive `dispatchWebhookEvent`/`enqueueWebhookDelivery`.
vi.mock('@/src/services/webhook-emitter', () => ({
  emitWebhookEvent: vi.fn(async () => undefined),
  dispatchWebhookEvent: vi.fn(),
  enqueueWebhookDelivery: vi.fn(async () => true),
  webhookEventId: vi.fn(() => 'evt_test'),
}))

// zap-spend-cap (ADR 0064): every paid Meta send reads the number's cap and
// every `failed` status zeroes its ledger entry. Unit default = no cap and
// nothing to reverse; `whatsapp-spend-cap*.test.ts` re-mock it in the file.
vi.mock('@/src/repositories/whatsapp-spend-cap.repository', () => ({
  WhatsAppSpendCapRepository: {
    findCap: vi.fn(async () => ok(null)),
    listCaps: vi.fn(async () => ok([])),
    upsertCap: vi.fn(),
    deleteCap: vi.fn(async () => ok(false)),
    findSnapshot: vi.fn(async () => ok(null)),
    findLatestSnapshot: vi.fn(async () => ok(null)),
    upsertSnapshot: vi.fn(),
    sumLedgerSince: vi.fn(async () => ok(0)),
    reverseFailedEntries: vi.fn(async () => ok(0)),
    listMetaConnections: vi.fn(async () => ok([])),
    listCappedConnections: vi.fn(async () => ok([])),
  },
}))

// zap-block-contacts: every send and every inbound message looks the
// recipient up in the number's block list. Unit default = nobody blocked;
// `whatsapp-contact-block*.test.ts` drive these mocks in the file.
vi.mock('@/src/repositories/whatsapp-contact-block.repository', () => ({
  WhatsAppContactBlockRepository: {
    findActive: vi.fn(async () => ok(null)),
    findById: vi.fn(async () => ok(null)),
    findWithRefs: vi.fn(async () => ok(null)),
    listByWorkspace: vi.fn(async () => ok([])),
    listBlockedContactIds: vi.fn(async () => ok(new Set())),
    listUnapplied: vi.fn(async () => ok([])),
    listWaIds: vi.fn(async () => ok(new Set())),
    create: vi.fn(),
    createMany: vi.fn(async () => ok(0)),
    updateProviderStatus: vi.fn(),
    recordDropped: vi.fn(async () => ok(undefined)),
    delete: vi.fn(async () => ok(true)),
    listBlockableConnections: vi.fn(async () => ok([])),
    findUserNames: vi.fn(async () => ok(new Map())),
  },
}))

// Workflow system triggers (`emitWorkflowTrigger`, fire-and-forget from the
// webhooks, trackers and score writes): no-op in unit tests so a host test
// never reaches the workflow tables. `crm-workflow-emit*.test.ts` un-mock the
// module; host tests assert the call with `vi.mocked(emitWorkflowTrigger)`.
vi.mock('@/src/lib/crm-workflow/emit', () => ({
  emitWorkflowTrigger: vi.fn(async () => undefined),
  resolveTriggerContext: vi.fn(async () => ({ leadId: null, personId: null })),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})
