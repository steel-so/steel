export const QueueName = {
  DataRetention: 'data-retention',
  AccountLifecycle: 'account-lifecycle',
  DataExport: 'data-export',
  TrialLifecycle: 'trial-lifecycle',
  WhatsappMedia: 'whatsapp-media',
  WhatsappAiReply: 'whatsapp-ai-reply',
  WhatsappSentiment: 'whatsapp-sentiment',
  WhatsappTranscription: 'whatsapp-transcription',
  WhatsappBroadcast: 'whatsapp-broadcast',
  WhatsappTemplateSync: 'whatsapp-template-sync',
  WhatsappConversationLifecycle: 'whatsapp-conversation-lifecycle',
  CrmScheduledSend: 'crm-scheduled-send',
  CrmWorkflowSchedule: 'crm-workflow-schedule',
  CrmCompetitorSync: 'crm-competitor-sync',
  ApolloKeywordValidation: 'apollo-keyword-validation',
  IntegrationStatusScan: 'integration-status-scan',
  CrmGoogleSync: 'crm-google-sync',
  CrmNotifications: 'crm-notifications',
  CrmSocialPostsTick: 'crm-social-posts-tick',
  CrmSocialPublish: 'crm-social-publish',
  CrmApolloImport: 'crm-apollo-import',
  CrmProposalExpiry: 'crm-proposal-expiry',
  Changelog: 'changelog',
  DatabaseBackup: 'database-backup',
  StatusCollect: 'status-collect',
  UsageRollup: 'usage-rollup',
  ServicedeskSla: 'servicedesk-sla',
  ServicedeskAi: 'servicedesk-ai',
  ServicedeskMail: 'servicedesk-mail',
  ServicedeskDigest: 'servicedesk-digest',
  ServicedeskRecurring: 'servicedesk-recurring',
  ServicedeskBilling: 'servicedesk-billing',
  ServicedeskReports: 'servicedesk-reports',
  ServicedeskRisk: 'servicedesk-risk',
  ServicedeskInventory: 'servicedesk-inventory',
  ServicedeskIntegrations: 'servicedesk-integrations',
  CrmTaskReminders: 'crm-task-reminders',
  CrmCadences: 'crm-cadences',
  WhatsappAutomations: 'whatsapp-automations',
  CrmHealth: 'crm-health',
  CrmGoals: 'crm-goals',
  CrmDuplicates: 'crm-duplicates',
  CrmDeals: 'crm-deals',
  ServicedeskTaskReminders: 'servicedesk-task-reminders',
  SteelAgents: 'steel-agents',
  Notifications: 'notifications',
  SearchReindex: 'search-reindex',
  AiUsageWeeklyEmail: 'ai-usage-weekly-email',
  WorkspaceExport: 'workspace-export',
  WorkspaceIntegrations: 'workspace-integrations',
  CrmCampaigns: 'crm-campaigns',
  CrmWorkflowDelay: 'crm-workflow-delay',
  CrmWorkflowTriggers: 'crm-workflow-triggers',
  WhatsappButtonActions: 'whatsapp-button-actions',
  SatisfactionSurvey: 'satisfaction-survey',
  QaReview: 'qa-review',
  SitePosts: 'site-posts',
  WebhooksDelivery: 'webhooks-delivery',
  AiIndex: 'ai-index',
  AiEval: 'ai-eval',
  PhoneCallAi: 'phone-call-ai',
  AiProactive: 'ai-proactive',
  WhatsappArchive: 'whatsapp-archive',
  SendingDomains: 'sending-domains',
  // zap-spend-cap (ADR 0064)
  WhatsappMetaSpend: 'whatsapp-meta-spend',
  CrmNewsletter: 'crm-newsletter',
  CrmNewsletterAutomation: 'crm-newsletter-automation',
  WhatsappChatbot: 'whatsapp-chatbot',
  CrmCnpjEnrichment: 'crm-cnpj-enrichment',
  // documents-pdf: PDF export of CRM > Documentos (ADR 0063).
  DocumentsPdf: 'documents-pdf',
  DocumentsAi: 'documents-ai',
  // documents backend (ADR 0063): daily expiry of sent documents
  DocumentsExpiry: 'documents-expiry',
  CrmLeadInactivity: 'crm-lead-inactivity',
  DocumentsAnalytics: 'documents-analytics',
  DocumentsLegacyImport: 'documents-legacy-import',
  // site-ai fidelity: Chromium capture of a reference page (docs/site-ai-fidelity.md)
  SiteReferenceCapture: 'site-reference-capture',
} as const

export type QueueName = (typeof QueueName)[keyof typeof QueueName]

export const DataRetentionJob = {
  CleanupExpiredSessions: 'cleanup-expired-sessions',
  CleanupExpiredVerificationTokens: 'cleanup-expired-verification-tokens',
  ExpireStaleInvitations: 'expire-stale-invitations',
  CleanupWebhookDeliveries: 'cleanup-webhook-deliveries',
  CleanupApiTokens: 'cleanup-api-tokens',
  PruneDeadIntegrationGrants: 'prune-dead-integration-grants',
  PurgeCallRecordings: 'purge-call-recordings',
  CleanupWorkspaceAccessLogs: 'cleanup-workspace-access-logs',
  CleanupChatbotNodeStats: 'cleanup-chatbot-node-stats',
  CleanupCrmOutbound: 'cleanup-crm-outbound',
  AnonymizeLinkClickOrigin: 'anonymize-link-click-origin',
} as const

export type DataRetentionJob =
  (typeof DataRetentionJob)[keyof typeof DataRetentionJob]

export type DataRetentionJobPayload = {
  [DataRetentionJob.CleanupExpiredSessions]: Record<string, never>
  [DataRetentionJob.CleanupExpiredVerificationTokens]: Record<string, never>
  [DataRetentionJob.ExpireStaleInvitations]: Record<string, never>
  [DataRetentionJob.CleanupWebhookDeliveries]: Record<string, never>
  [DataRetentionJob.CleanupApiTokens]: Record<string, never>
  [DataRetentionJob.PruneDeadIntegrationGrants]: Record<string, never>
  [DataRetentionJob.PurgeCallRecordings]: Record<string, never>
  [DataRetentionJob.CleanupWorkspaceAccessLogs]: Record<string, never>
  [DataRetentionJob.CleanupChatbotNodeStats]: Record<string, never>
  [DataRetentionJob.CleanupCrmOutbound]: Record<string, never>
  [DataRetentionJob.AnonymizeLinkClickOrigin]: Record<string, never>
}

export const AccountLifecycleJob = {
  DeleteAccount: 'delete-account',
} as const

export type AccountLifecycleJob =
  (typeof AccountLifecycleJob)[keyof typeof AccountLifecycleJob]

export type AccountLifecycleJobPayload = {
  [AccountLifecycleJob.DeleteAccount]: { userId: string }
}

export const DataExportJob = {
  ExportUserData: 'export-user-data',
} as const

export type DataExportJob = (typeof DataExportJob)[keyof typeof DataExportJob]

export type DataExportJobPayload = {
  [DataExportJob.ExportUserData]: { userId: string }
}

export const TrialLifecycleJob = {
  RevertExpiredTrials: 'revert-expired-trials',
} as const

export type TrialLifecycleJob =
  (typeof TrialLifecycleJob)[keyof typeof TrialLifecycleJob]

export type TrialLifecycleJobPayload = {
  [TrialLifecycleJob.RevertExpiredTrials]: Record<string, never>
}

export const WhatsappMediaJob = {
  DownloadInboundMedia: 'download-inbound-media',
} as const

export type WhatsappMediaJob =
  (typeof WhatsappMediaJob)[keyof typeof WhatsappMediaJob]

export type WhatsappMediaJobPayload = {
  [WhatsappMediaJob.DownloadInboundMedia]: { messageId: string }
}

export const WhatsappAiReplyJob = {
  GenerateAiReply: 'generate-ai-reply',
} as const

export type WhatsappAiReplyJob =
  (typeof WhatsappAiReplyJob)[keyof typeof WhatsappAiReplyJob]

export type WhatsappAiReplyJobPayload = {
  [WhatsappAiReplyJob.GenerateAiReply]: {
    conversationId: string
    messageId: string
    /** Extra instruction for this answer (e.g. a campaign follow-up). */
    instruction?: string
  }
}

/** Click on a reply button (template or quick reply): runs the actions the
 * workspace configured for it, in order. */
export const WhatsappButtonActionsJob = {
  RunButtonActions: 'run-button-actions',
} as const

export type WhatsappButtonActionsJob =
  (typeof WhatsappButtonActionsJob)[keyof typeof WhatsappButtonActionsJob]

export type WhatsappButtonActionsJobPayload = {
  [WhatsappButtonActionsJob.RunButtonActions]: {
    workspaceId: string
    conversationId: string
    /** The IN message that carried the click. */
    messageId: string
    sourceType: 'TEMPLATE' | 'QUICK_REPLY'
    sourceId: string
    buttonId: string
    clickedAt: string
  }
}

export const WhatsappSentimentJob = {
  AnalyzeMessage: 'analyze-message',
} as const

export type WhatsappSentimentJob =
  (typeof WhatsappSentimentJob)[keyof typeof WhatsappSentimentJob]

export type WhatsappSentimentJobPayload = {
  [WhatsappSentimentJob.AnalyzeMessage]: { messageId: string }
}

/** Audio messages turned into text (ADR 0106). */
export const WhatsappTranscriptionJob = {
  TranscribeMessage: 'transcribe-message',
} as const

export type WhatsappTranscriptionJob =
  (typeof WhatsappTranscriptionJob)[keyof typeof WhatsappTranscriptionJob]

export type WhatsappTranscriptionJobPayload = {
  [WhatsappTranscriptionJob.TranscribeMessage]: {
    messageId: string
    /** Someone asked for it: runs with the automatic switch off too. */
    requested: boolean
  }
}

export const WhatsappBroadcastJob = {
  SendBroadcastMessage: 'send-broadcast-message',
  RunScheduleTick: 'run-schedule-tick',
  /** Legacy auto outreach chain (replaced by AI campaigns): dropped. */
  SendAutoOutreachNext: 'send-auto-outreach-next',
  /** AI campaign: sends the next queued contact, then chains itself. */
  SendAiCampaignNext: 'send-ai-campaign-next',
  /** AI campaign action FOLLOW_UP: the AI writes again if no reply came. */
  AiCampaignFollowUp: 'ai-campaign-follow-up',
  /** "Tem zap?" bulk check of a contact set through Z-API. */
  ValidateWhatsappNumbers: 'validate-whatsapp-numbers',
} as const

export type WhatsappBroadcastJob =
  (typeof WhatsappBroadcastJob)[keyof typeof WhatsappBroadcastJob]

export type WhatsappBroadcastJobPayload = {
  [WhatsappBroadcastJob.SendBroadcastMessage]: {
    broadcastListId: string
    recipientId: string
  }
  [WhatsappBroadcastJob.RunScheduleTick]: Record<string, never>
  [WhatsappBroadcastJob.SendAutoOutreachNext]: Record<string, unknown>
  [WhatsappBroadcastJob.SendAiCampaignNext]: {
    campaignId: string
    runToken: string
  }
  [WhatsappBroadcastJob.ValidateWhatsappNumbers]: {
    validationId: string
  }
  [WhatsappBroadcastJob.AiCampaignFollowUp]: {
    workspaceId: string
    campaignId: string
    conversationId: string
    actionId: string
    reason: string
    /** ISO — a contact message after this cancels the follow-up. */
    scheduledAt: string
  }
}

export const WhatsappConversationLifecycleJob = {
  AutoCloseInactive: 'auto-close-inactive',
  /** Every minute: drains the unassigned queue and sends reminders (ADR 0047). */
  DistributionTick: 'distribution-tick',
  SlaTick: 'sla-tick',
} as const

export type WhatsappConversationLifecycleJob =
  (typeof WhatsappConversationLifecycleJob)[keyof typeof WhatsappConversationLifecycleJob]

export type WhatsappConversationLifecycleJobPayload = {
  [WhatsappConversationLifecycleJob.AutoCloseInactive]: Record<string, never>
  [WhatsappConversationLifecycleJob.DistributionTick]: Record<string, never>
  [WhatsappConversationLifecycleJob.SlaTick]: Record<string, never>
}

export const WhatsappTemplateSyncJob = {
  SyncTemplates: 'sync-templates',
} as const

export type WhatsappTemplateSyncJob =
  (typeof WhatsappTemplateSyncJob)[keyof typeof WhatsappTemplateSyncJob]

export type WhatsappTemplateSyncJobPayload = {
  [WhatsappTemplateSyncJob.SyncTemplates]: { connectionId: string }
}

export const CrmScheduledSendJob = {
  RunTick: 'run-tick',
} as const

export type CrmScheduledSendJob =
  (typeof CrmScheduledSendJob)[keyof typeof CrmScheduledSendJob]

export type CrmScheduledSendJobPayload = {
  [CrmScheduledSendJob.RunTick]: Record<string, never>
}

export const CrmWorkflowScheduleJob = {
  RunTick: 'run-tick',
  /** Daily retention: deletes the finished runs past `workflowRunRetentionDays`. */
  CleanupRuns: 'cleanup-runs',
} as const

export type CrmWorkflowScheduleJob =
  (typeof CrmWorkflowScheduleJob)[keyof typeof CrmWorkflowScheduleJob]

export type CrmWorkflowScheduleJobPayload = {
  [CrmWorkflowScheduleJob.RunTick]: Record<string, never>
  [CrmWorkflowScheduleJob.CleanupRuns]: Record<string, never>
}

export const CrmSocialPostsTickJob = {
  RunTick: 'run-tick',
} as const

export type CrmSocialPostsTickJob =
  (typeof CrmSocialPostsTickJob)[keyof typeof CrmSocialPostsTickJob]

export type CrmSocialPostsTickJobPayload = {
  [CrmSocialPostsTickJob.RunTick]: Record<string, never>
}

/**
 * Tick diário que marca como EXPIRED as propostas enviadas/vistas com a
 * validade vencida e avisa o responsável (`CrmProposalService.expireDue`).
 */
export const CrmProposalExpiryJob = {
  RunTick: 'run-tick',
} as const

export type CrmProposalExpiryJob =
  (typeof CrmProposalExpiryJob)[keyof typeof CrmProposalExpiryJob]

export type CrmProposalExpiryJobPayload = {
  [CrmProposalExpiryJob.RunTick]: Record<string, never>
}

/**
 * On-demand Apollo.io lead import (enqueued by the API, never scheduled).
 * One job per import run; a rate-limit pause re-enqueues the same payload
 * delayed by Apollo's `retry-after`.
 */
export const CrmApolloImportJob = {
  Run: 'run-import',
} as const

export type CrmApolloImportJob =
  (typeof CrmApolloImportJob)[keyof typeof CrmApolloImportJob]

export type CrmApolloImportJobPayload = {
  [CrmApolloImportJob.Run]: { importId: string }
}

/**
 * Catálogo de notificações do CRM: varredura diária de propostas pendentes e
 * liberação (a cada 5 min) dos avisos retidos pelo horário de silêncio.
 */
export const CrmNotificationsJob = {
  ProposalPendingScan: 'proposal-pending-scan',
  ReleaseDeferred: 'release-deferred',
} as const

export type CrmNotificationsJob =
  (typeof CrmNotificationsJob)[keyof typeof CrmNotificationsJob]

export type CrmNotificationsJobPayload = {
  [CrmNotificationsJob.ProposalPendingScan]: Record<string, never>
  [CrmNotificationsJob.ReleaseDeferred]: Record<string, never>
}

export const CrmGoogleSyncJob = {
  RunTick: 'run-tick',
} as const

export type CrmGoogleSyncJob =
  (typeof CrmGoogleSyncJob)[keyof typeof CrmGoogleSyncJob]

export type CrmGoogleSyncJobPayload = {
  [CrmGoogleSyncJob.RunTick]: Record<string, never>
}

/** Zero-credit count of the global Apollo keyword catalog (recurring tick). */
export const ApolloKeywordValidationJob = {
  RunTick: 'run-tick',
} as const

export type ApolloKeywordValidationJob =
  (typeof ApolloKeywordValidationJob)[keyof typeof ApolloKeywordValidationJob]

export type ApolloKeywordValidationJobPayload = {
  [ApolloKeywordValidationJob.RunTick]: Record<string, never>
}

export const CrmCompetitorSyncJob = {
  RunTick: 'run-tick',
} as const

export type CrmCompetitorSyncJob =
  (typeof CrmCompetitorSyncJob)[keyof typeof CrmCompetitorSyncJob]

export type CrmCompetitorSyncJobPayload = {
  [CrmCompetitorSyncJob.RunTick]: Record<string, never>
}

/** Daily scan that alerts when an integration errors or its token is expiring. */
export const IntegrationStatusScanJob = {
  RunTick: 'run-tick',
} as const

export type IntegrationStatusScanJob =
  (typeof IntegrationStatusScanJob)[keyof typeof IntegrationStatusScanJob]

export type IntegrationStatusScanJobPayload = {
  [IntegrationStatusScanJob.RunTick]: Record<string, never>
}

/**
 * Publish interativo (disparado pela UI, não pelo agendador) de mídia grande
 * demais pra caber num único request síncrono sem esbarrar em timeout de
 * proxy — a rota grava os bytes num bucket temporário e enfileira aqui; o
 * worker chama o mesmo `publishVideo`/`publishPost` que o `crm-social-posts-tick`
 * já usa pros posts agendados. Sem retry automático (`attempts: 1` na
 * chamada de `add`) — publicar não é idempotente, então uma falha após o
 * post já ter ido ao ar não deve tentar de novo.
 */
export const CrmSocialPublishJob = {
  PublishYoutubeVideo: 'publish-youtube-video',
  PublishInstagramMedia: 'publish-instagram-media',
  PublishFacebookVideo: 'publish-facebook-video',
} as const

export type CrmSocialPublishJob =
  (typeof CrmSocialPublishJob)[keyof typeof CrmSocialPublishJob]

export type CrmSocialPublishJobPayload = {
  [CrmSocialPublishJob.PublishYoutubeVideo]: {
    actorId: string
    workspaceId: string
    objectKey: string
    contentType: string
    title: string
    description: string
    tags: string[]
    privacyStatus: 'private' | 'unlisted' | 'public'
  }
  [CrmSocialPublishJob.PublishInstagramMedia]: {
    actorId: string
    workspaceId: string
    connectionId?: string
    objectKey: string
    contentType: string
    kind: 'IMAGE' | 'VIDEO'
    caption: string
    postType: 'FEED' | 'REELS' | 'STORIES'
    /** Capa opcional (só Reels) — mesmo bucket temporário da mídia principal. */
    coverObjectKey?: string
    coverContentType?: string
  }
  [CrmSocialPublishJob.PublishFacebookVideo]: {
    actorId: string
    workspaceId: string
    connectionId?: string
    objectKey: string
    contentType: string
    message: string
    link: string | null
  }
}

export const ChangelogJob = {
  SendChangelogEmail: 'send-changelog-email',
} as const

export type ChangelogJob = (typeof ChangelogJob)[keyof typeof ChangelogJob]

export type ChangelogJobPayload = {
  [ChangelogJob.SendChangelogEmail]: {
    changelogId: string
    recipientId: string
  }
}

/**
 * `DeleteWorkspace` e `RestoreWorkspace` são operações do painel admin
 * (`admin_operations`) e rodam nesta mesma fila de propósito: o worker de
 * backup processa um job por vez, então exclusão/restauração nunca correm em
 * paralelo com um backup do mesmo banco. Enfileiradas com `attempts: 1` —
 * operação destrutiva não é refeita sozinha; o admin decide repetir.
 */
export const DatabaseBackupJob = {
  RunFullBackup: 'run-full-backup',
  RunWorkspaceBackup: 'run-workspace-backup',
  PruneExpiredBackups: 'prune-expired-backups',
  CopyToOffsite: 'copy-to-offsite',
  DeleteWorkspace: 'delete-workspace',
  RestoreWorkspace: 'restore-workspace',
} as const

export type DatabaseBackupJob =
  (typeof DatabaseBackupJob)[keyof typeof DatabaseBackupJob]

export type DatabaseBackupJobPayload = {
  /** `triggeredById` = admin que disparou pelo painel (cron/CLI: ausente). */
  [DatabaseBackupJob.RunFullBackup]: { triggeredById?: string }
  [DatabaseBackupJob.RunWorkspaceBackup]: {
    workspaceId: string
    triggeredById?: string
  }
  [DatabaseBackupJob.PruneExpiredBackups]: Record<string, never>
  [DatabaseBackupJob.CopyToOffsite]: { backupId: string }
  [DatabaseBackupJob.DeleteWorkspace]: { operationId: string }
  [DatabaseBackupJob.RestoreWorkspace]: { operationId: string }
}

/**
 * Coleta periódica do status page (`/status`). Cada job roda os probes de um
 * tier e grava `HealthCheck`/`ComponentDaily`/incidentes via `StatusService`.
 * As rotas `POST /api/status/collect/{core,peripheral}` seguem existindo para
 * disparo manual.
 */
export const StatusCollectJob = {
  CollectCore: 'collect-core',
  CollectPeripheral: 'collect-peripheral',
} as const

export type StatusCollectJob =
  (typeof StatusCollectJob)[keyof typeof StatusCollectJob]

export type StatusCollectJobPayload = {
  [StatusCollectJob.CollectCore]: Record<string, never>
  [StatusCollectJob.CollectPeripheral]: Record<string, never>
}

/**
 * Copia os contadores de uso por módulo do Redis (hash por dia, alimentado
 * pelo `withAxiom`) para `module_usage_daily`. Grava valor absoluto, então
 * reprocessar o mesmo dia é idempotente.
 */
export const UsageRollupJob = {
  RollupModuleUsage: 'rollup-module-usage',
} as const

export type UsageRollupJob =
  (typeof UsageRollupJob)[keyof typeof UsageRollupJob]

export type UsageRollupJobPayload = {
  [UsageRollupJob.RollupModuleUsage]: Record<string, never>
}

/**
 * Tick de SLA do ServiceDesk (1×/min): marca risco/violação, dispara
 * escalonamentos/automações e fecha chamados resolvidos
 * (`SdSlaMonitorService.runTick`).
 */
export const ServicedeskSlaJob = {
  RunTick: 'run-tick',
} as const

export type ServicedeskSlaJob =
  (typeof ServicedeskSlaJob)[keyof typeof ServicedeskSlaJob]

export type ServicedeskSlaJobPayload = {
  [ServicedeskSlaJob.RunTick]: Record<string, never>
}

/**
 * Agente de IA do ServiceDesk (`SdAiService`): triagem automática de um
 * chamado recém-aberto e a resposta da IA a uma mensagem recebida numa
 * conversa do WhatsApp do ServiceDesk (pré-atendimento ou resposta
 * automática enquanto o chamado não tem atendente).
 */
export const ServicedeskAiJob = {
  TriageTicket: 'triage-ticket',
  WhatsappReply: 'whatsapp-reply',
} as const

export type ServicedeskAiJob =
  (typeof ServicedeskAiJob)[keyof typeof ServicedeskAiJob]

export type ServicedeskAiJobPayload = {
  [ServicedeskAiJob.TriageTicket]: { ticketId: string }
  [ServicedeskAiJob.WhatsappReply]: {
    conversationId: string
    messageId: string
  }
}

/**
 * Canal de e-mail do ServiceDesk (1×/min): lê por IMAP as caixas ativas
 * (`SdMailbox`) e abre/atualiza chamados com o que chegou
 * (`SdMailInboundService`). `SyncMailbox` é a leitura de uma caixa só,
 * enfileirada pela tela de configurações.
 */
export const ServicedeskMailJob = {
  PollMailboxes: 'poll-mailboxes',
  SyncMailbox: 'sync-mailbox',
  /** Status-page notices of a major incident update (e-mail + WhatsApp). */
  NotifyStatusUpdate: 'notify-status-update',
  /** Status-page notice of a scheduled maintenance window (scheduled, rescheduled or canceled). */
  NotifyMaintenance: 'notify-maintenance',
} as const

export type ServicedeskMailJob =
  (typeof ServicedeskMailJob)[keyof typeof ServicedeskMailJob]

export type ServicedeskMailJobPayload = {
  [ServicedeskMailJob.PollMailboxes]: Record<string, never>
  [ServicedeskMailJob.SyncMailbox]: { mailboxId: string }
  [ServicedeskMailJob.NotifyStatusUpdate]: { updateId: string }
  [ServicedeskMailJob.NotifyMaintenance]: {
    maintenanceId: string
    kind: 'scheduled' | 'rescheduled' | 'canceled'
  }
}

/**
 * Resumo diário opcional do ServiceDesk (`SdDigestService.runTick`). O tick
 * roda de hora em hora e só envia aos agentes do workspace cuja hora local é
 * a combinada (`SD_DIGEST_HOUR`) — por isso cada agente recebe no máximo um
 * resumo por dia sem precisar de carimbo de controle.
 */
export const ServicedeskDigestJob = {
  RunTick: 'run-tick',
} as const

export type ServicedeskDigestJob =
  (typeof ServicedeskDigestJob)[keyof typeof ServicedeskDigestJob]

export type ServicedeskDigestJobPayload = {
  [ServicedeskDigestJob.RunTick]: Record<string, never>
}

/**
 * Chamados recorrentes do ServiceDesk (manutenção preventiva), a cada 5
 * min: abre os chamados das regras com `nextRunAt` vencido
 * (`SdRecurringTicketRunner.runTick`). Idempotente pelo par
 * `(recurringId, scheduledFor)`.
 */
export const ServicedeskRecurringJob = {
  RunTick: 'run-tick',
} as const

export type ServicedeskRecurringJob =
  (typeof ServicedeskRecurringJob)[keyof typeof ServicedeskRecurringJob]

export type ServicedeskRecurringJobPayload = {
  [ServicedeskRecurringJob.RunTick]: Record<string, never>
}

/**
 * Faturamento dos contratos de atendimento
 * (`SdContractBillingService.runTick`). O tick diário abre o período do
 * ciclo corrente de cada contrato ativo e fecha os anteriores já vencidos,
 * consolidando os apontamentos de hora. Idempotente por
 * `(contractId, periodStart)`.
 */
export const ServicedeskBillingJob = {
  RunTick: 'run-tick',
} as const

export type ServicedeskBillingJob =
  (typeof ServicedeskBillingJob)[keyof typeof ServicedeskBillingJob]

export type ServicedeskBillingJobPayload = {
  [ServicedeskBillingJob.RunTick]: Record<string, never>
}

/**
 * Relatórios agendados do ServiceDesk (`SdReportService`). O tick horário
 * procura os agendamentos com `nextRunAt` vencido e enfileira um
 * `generate-report` por agendamento; `generate-report` apura o período, grava
 * PDF/CSV no MinIO e manda o e-mail para os destinatários. Idempotente por
 * `(reportId, periodStart)` — a execução é registrada em `SdReportRun`.
 * `reportId` ausente = relatório sob demanda (`requestedById` preenchido).
 */
export const ServicedeskReportsJob = {
  RunTick: 'run-tick',
  GenerateReport: 'generate-report',
} as const

export type ServicedeskReportsJob =
  (typeof ServicedeskReportsJob)[keyof typeof ServicedeskReportsJob]

export type ServicedeskReportsJobPayload = {
  [ServicedeskReportsJob.RunTick]: Record<string, never>
  [ServicedeskReportsJob.GenerateReport]: {
    workspaceId: string
    reportId?: string
    /** Sob demanda: quem pediu (recebe o link quando fica pronto). */
    requestedById?: string
    periodStart?: string
    periodEnd?: string
    /** Sobrepõe os destinatários do agendamento (envio pontual). */
    recipients?: string[]
  }
}

/**
 * Análise preditiva do ServiceDesk (`SdRiskService`, heurística explicável —
 * sem modelo treinado). `recompute-risk` recalcula o risco de violação de
 * SLA dos chamados abertos de um workspace (a cada 10 min); `scan-clusters`
 * agrupa incidentes parecidos e sugere abrir um problema (de hora em hora).
 * Sem `workspaceId` o tick varre todos os workspaces com o módulo ligado.
 */
export const ServicedeskRiskJob = {
  RecomputeRisk: 'recompute-risk',
  ScanClusters: 'scan-clusters',
} as const

export type ServicedeskRiskJob =
  (typeof ServicedeskRiskJob)[keyof typeof ServicedeskRiskJob]

export type ServicedeskRiskJobPayload = {
  [ServicedeskRiskJob.RecomputeRisk]: { workspaceId?: string }
  [ServicedeskRiskJob.ScanClusters]: { workspaceId?: string }
}

/**
 * Saída para Slack e GitHub (`SdIntegrationDispatcher`). Fica em fila
 * própria porque depende de serviço externo: uma indisponibilidade do Slack
 * não pode atrasar o SLA nem o e-mail. `sync-github-state` reconcilia o
 * estado das issues/PRs vinculadas (de hora em hora), para o caso de um
 * webhook ter sido perdido.
 */
export const ServicedeskIntegrationsJob = {
  DeliverEvent: 'deliver-event',
  SyncGithubState: 'sync-github-state',
} as const

export type ServicedeskIntegrationsJob =
  (typeof ServicedeskIntegrationsJob)[keyof typeof ServicedeskIntegrationsJob]

export type ServicedeskIntegrationsJobPayload = {
  [ServicedeskIntegrationsJob.DeliverEvent]: {
    workspaceId: string
    integrationId: string
    /** Chave do catálogo de notificações (`SD_NOTIFICATION_EVENTS`). */
    event: string
    ticketId?: string
    payload?: Record<string, unknown>
  }
  [ServicedeskIntegrationsJob.SyncGithubState]: { workspaceId?: string }
}

/**
 * CRM task reminders: every 15 min, notifies the assignee of tasks due within
 * the next hour and of tasks that just became overdue — once each, through
 * the notification `dedupeKey`.
 */
export const CrmTaskRemindersJob = {
  RunTick: 'run-tick',
} as const

export type CrmTaskRemindersJob =
  (typeof CrmTaskRemindersJob)[keyof typeof CrmTaskRemindersJob]

export type CrmTaskRemindersJobPayload = {
  [CrmTaskRemindersJob.RunTick]: Record<string, never>
}

/**
 * CRM health scores (nov-health-scores): hourly recompute of the customer
 * churn risk (T4) and of the open-deal risk (C4), with the alert on the
 * records that enter the high band.
 */
export const CrmHealthJob = {
  Recompute: 'recompute-health',
} as const

export type CrmHealthJob = (typeof CrmHealthJob)[keyof typeof CrmHealthJob]

export type CrmHealthJobPayload = {
  [CrmHealthJob.Recompute]: { workspaceId?: string }
}

/**
 * CRM goals: `evaluate-alerts` (every 15 min) announces progress, completion
 * and risk of the goals in their current period; `close-periods` (hourly)
 * snapshots the periods that ended into `crm_goal_period_results`.
 */
export const CrmGoalsJob = {
  EvaluateAlerts: 'evaluate-alerts',
  ClosePeriods: 'close-periods',
} as const

export type CrmGoalsJob = (typeof CrmGoalsJob)[keyof typeof CrmGoalsJob]

export type CrmGoalsJobPayload = {
  [CrmGoalsJob.EvaluateAlerts]: Record<string, never>
  [CrmGoalsJob.ClosePeriods]: Record<string, never>
}

/**
 * CRM workflow system triggers: the timer based ones. `no-response-scan`
 * (every 15 min) fires the workflows waiting for an unanswered message and
 * `contract-expiry-scan` (daily) the ones watching contracts near their end.
 * Both claim every (workflow, event) once, so a retry never repeats a run.
 */
export const CrmWorkflowTriggersJob = {
  NoResponseScan: 'no-response-scan',
  ContractExpiryScan: 'contract-expiry-scan',
} as const

export type CrmWorkflowTriggersJob =
  (typeof CrmWorkflowTriggersJob)[keyof typeof CrmWorkflowTriggersJob]

export type CrmWorkflowTriggersJobPayload = {
  [CrmWorkflowTriggersJob.NoResponseScan]: Record<string, never>
  [CrmWorkflowTriggersJob.ContractExpiryScan]: Record<string, never>
}

/**
 * CRM deals (nov: crm-deals, C9): daily scan of the customer contracts. It
 * warns the owner when one enters the renewal window, opens the renewal deal
 * on its own, rolls auto-renewing contracts forward and expires the ended.
 */
export const CrmDealsJob = {
  RenewalScan: 'renewal-scan',
  /** Daily: inactivates customers with no live contract and no activity. */
  CustomerInactivityScan: 'customer-inactivity-scan',
  /** Daily: opens renewal deals, warns owners and expires overdue customer contracts. */
  CustomerRenewalScan: 'customer-renewal-scan',
} as const

export type CrmDealsJob = (typeof CrmDealsJob)[keyof typeof CrmDealsJob]

export type CrmDealsJobPayload = {
  [CrmDealsJob.RenewalScan]: { workspaceId?: string }
  [CrmDealsJob.CustomerInactivityScan]: { workspaceId?: string }
  [CrmDealsJob.CustomerRenewalScan]: { workspaceId?: string }
}

/**
 * Sales cadences (c1-sales-cadences): every minute the worker claims the
 * enrollments whose next step is due and runs it (e-mail, WhatsApp, task).
 */
export const CrmCadencesJob = {
  RunTick: 'run-tick',
} as const

export type CrmCadencesJob =
  (typeof CrmCadencesJob)[keyof typeof CrmCadencesJob]

export type CrmCadencesJobPayload = {
  [CrmCadencesJob.RunTick]: Record<string, never>
}

/**
 * Duplicate detection (crm-ops C7): a daily scan of every workspace with the
 * CRM on, which refreshes the review queue and tells the admins once.
 */
export const CrmDuplicatesJob = {
  RunScan: 'run-scan',
} as const

export type CrmDuplicatesJob =
  (typeof CrmDuplicatesJob)[keyof typeof CrmDuplicatesJob]

export type CrmDuplicatesJobPayload = {
  [CrmDuplicatesJob.RunScan]: Record<string, never>
}

/**
 * WhatsApp automations (appointments): every minute the worker sends the
 * appointment confirmations and reminders that are due.
 */
export const WhatsappAutomationsJob = {
  SchedulingTick: 'scheduling-tick',
} as const

export type WhatsappAutomationsJob =
  (typeof WhatsappAutomationsJob)[keyof typeof WhatsappAutomationsJob]

export type WhatsappAutomationsJobPayload = {
  [WhatsappAutomationsJob.SchedulingTick]: Record<string, never>
}

/**
 * Due-date notices of ticket tasks (`SdTaskReminderService`): every 15 min
 * the tick tells each assignee once when a task is due within the hour and
 * once when it is past due. Idempotent through the stamps on the task.
 */
export const ServicedeskTaskRemindersJob = {
  RunTick: 'run-tick',
} as const

export type ServicedeskTaskRemindersJob =
  (typeof ServicedeskTaskRemindersJob)[keyof typeof ServicedeskTaskRemindersJob]

export type ServicedeskTaskRemindersJobPayload = {
  [ServicedeskTaskRemindersJob.RunTick]: Record<string, never>
}

/**
 * Steel Agents: `tick` (every minute) dispatches SCHEDULE agents whose cron
 * occurrence is due (croner + `lastRunAt` dedupe) and expires overdue
 * approvals; `run` executes (or resumes, after an approval decision) one
 * `SteelAgentRun`. Single attempt — a retry could repeat automatic writes;
 * failures are persisted on the run.
 */
export const SteelAgentsJob = {
  Tick: 'tick',
  Run: 'run',
  /** Persona simulation: whole conversations against the agent (A3). */
  Simulate: 'simulate',
} as const

export type SteelAgentsJob =
  (typeof SteelAgentsJob)[keyof typeof SteelAgentsJob]

export type SteelAgentsJobPayload = {
  [SteelAgentsJob.Tick]: Record<string, never>
  [SteelAgentsJob.Run]: { runId: string }
  [SteelAgentsJob.Simulate]: { simulationId: string }
}

/**
 * Inbox housekeeping: `ai-action-expiry-tick` (every minute) warns the
 * requester ~5 minutes before a pending Steel AI action expires, once per
 * action (`dedupeKey`).
 */
export const NotificationsJob = {
  AiActionExpiryTick: 'ai-action-expiry-tick',
  /** Sends one inbox notice to the WhatsApp of the users who opted in. */
  WhatsappDeliver: 'whatsapp-deliver',
} as const

export type NotificationsJob =
  (typeof NotificationsJob)[keyof typeof NotificationsJob]

export type NotificationsJobPayload = {
  [NotificationsJob.AiActionExpiryTick]: Record<string, never>
  /** Numbers are looked up at send time: no phone ever sits in Redis. */
  [NotificationsJob.WhatsappDeliver]: {
    workspaceId: string
    userIds: string[]
    kind: string
    title: string
    body: string
    href: string | null
  }
}

/**
 * Global search index (`search_documents`): `reindex-all` (nightly) rebuilds
 * every workspace and drops documents of records deleted behind the
 * services' backs; `reindex-workspace` rebuilds one workspace on demand.
 * Idempotent — a retry just rewrites the same rows.
 */
export const SearchReindexJob = {
  ReindexAll: 'reindex-all',
  ReindexWorkspace: 'reindex-workspace',
} as const

export type SearchReindexJob =
  (typeof SearchReindexJob)[keyof typeof SearchReindexJob]

export type SearchReindexJobPayload = {
  [SearchReindexJob.ReindexAll]: Record<string, never>
  [SearchReindexJob.ReindexWorkspace]: { workspaceId: string }
}

/**
 * Weekly Steel AI usage e-mail to the workspace owners: `tick` (Mondays
 * 08:00 America/Sao_Paulo) plans the previous UTC week and fans out one
 * `send-workspace` per eligible workspace, with a deterministic job id
 * (`ai-usage-weekly-email-<workspaceId>-<weekKey>`); a Redis marker per
 * owner keeps retries from mailing twice.
 */
export const AiUsageWeeklyEmailJob = {
  Tick: 'tick',
  SendWorkspace: 'send-workspace',
} as const

export type AiUsageWeeklyEmailJob =
  (typeof AiUsageWeeklyEmailJob)[keyof typeof AiUsageWeeklyEmailJob]

export type AiUsageWeeklyEmailJobPayload = {
  [AiUsageWeeklyEmailJob.Tick]: Record<string, never>
  /** `weekStart`: Monday of the reported week, `YYYY-MM-DD` (UTC). */
  [AiUsageWeeklyEmailJob.SendWorkspace]: {
    workspaceId: string
    weekStart: string
  }
}

/**
 * Ajustes › Exportações: `run` builds one requested export (complete data
 * or Axiom logs) into a ZIP in MinIO and notifies the requester; the daily
 * `prune-expired` deletes the files past their 7 days.
 */
export const WorkspaceExportJob = {
  Run: 'run',
  PruneExpired: 'prune-expired',
} as const

export type WorkspaceExportJob =
  (typeof WorkspaceExportJob)[keyof typeof WorkspaceExportJob]

export type WorkspaceExportJobPayload = {
  [WorkspaceExportJob.Run]: { exportId: string }
  [WorkspaceExportJob.PruneExpired]: Record<string, never>
}

/**
 * Workspace-level integrations (Ajustes > Integrações, ADR 0024):
 * `slack-notify` delivers one routed event of any module to its Slack
 * channel(s), off the request path; `communication-waiting-tick` (every 5
 * min) announces WhatsApp conversations waiting longer than the workspace's
 * threshold.
 */
export const WorkspaceIntegrationsJob = {
  SlackNotify: 'slack-notify',
  CommunicationWaitingTick: 'communication-waiting-tick',
} as const

export type WorkspaceIntegrationsJob =
  (typeof WorkspaceIntegrationsJob)[keyof typeof WorkspaceIntegrationsJob]

export type WorkspaceIntegrationsJobPayload = {
  [WorkspaceIntegrationsJob.SlackNotify]: {
    workspaceId: string
    integrationId: string
    /** Catalog key (`crm.deal.won`, `agents.approval.pending`…). */
    event: string
    title: string
    body: string
    /** Absolute link to the record in Steel. */
    url: string | null
  }
  [WorkspaceIntegrationsJob.CommunicationWaitingTick]: Record<string, never>
}

/**
 * CRM multichannel campaigns (ADR 0025): `dispatch` (delayed until a
 * channel's start or the next send-window opening) queues a batch of
 * `send` jobs; `send` claims one recipient row and sends one message;
 * `tick` (every 5 min) starts due campaigns, re-dispatches pending work,
 * frees rows stuck in SENDING and closes drained campaigns.
 */
export const CrmCampaignsJob = {
  Dispatch: 'dispatch',
  Send: 'send',
  Tick: 'tick',
} as const

export type CrmCampaignsJob =
  (typeof CrmCampaignsJob)[keyof typeof CrmCampaignsJob]

export type CrmCampaignsJobPayload = {
  [CrmCampaignsJob.Dispatch]: {
    campaignId: string
    channel: 'EMAIL' | 'WHATSAPP'
  }
  [CrmCampaignsJob.Send]: {
    campaignId: string
    recipientId: string
    channel: 'EMAIL' | 'WHATSAPP'
  }
  [CrmCampaignsJob.Tick]: Record<string, never>
}

/**
 * CRM workflow "Atraso" (delay) step: a delayed job that resumes the paused
 * run when the delay is over. The run is persisted as WAITING with its scope
 * and pending steps (`run.state`), so nothing is held in memory meanwhile.
 */
export const CrmWorkflowDelayJob = {
  Resume: 'resume',
} as const

export type CrmWorkflowDelayJob =
  (typeof CrmWorkflowDelayJob)[keyof typeof CrmWorkflowDelayJob]

export type CrmWorkflowDelayJobPayload = {
  [CrmWorkflowDelayJob.Resume]: { runId: string; stepId: string }
}

/**
 * Site blog (slice site-blog): publishes scheduled posts whose date arrived
 * and expires the published site's route index. Every minute.
 */
export const SitePostsJob = {
  PublishDue: 'publish-due',
  /** CRM > SEO: daily SEO/AEO/GEO snapshot of every site (05:10). */
  SeoSnapshot: 'seo-snapshot',
} as const

export type SitePostsJob = (typeof SitePostsJob)[keyof typeof SitePostsJob]

export type SitePostsJobPayload = {
  [SitePostsJob.PublishDue]: Record<string, never>
  [SitePostsJob.SeoSnapshot]: Record<string, never>
}

/**
 * Outbound webhooks (ADR 0036): `deliver` POSTs one signed event to one
 * endpoint (`WebhookDelivery` row). Up to 6 attempts with exponential
 * backoff; a manual re-delivery is a single-attempt job.
 */
export const WebhooksDeliveryJob = {
  Deliver: 'deliver',
} as const

export type WebhooksDeliveryJob =
  (typeof WebhooksDeliveryJob)[keyof typeof WebhooksDeliveryJob]

export type WebhooksDeliveryJobPayload = {
  [WebhooksDeliveryJob.Deliver]: {
    deliveryId: string
    /** Manual re-delivery: also sent to a disabled endpoint. */
    manual?: boolean
  }
}

/**
 * Steel AI knowledge index (ADR 0037): `refresh` re-reads the sources a
 * write touched (debounced per source by `scheduleKnowledgeIndex`) and
 * embeds what is missing; `reindex-workspace` rebuilds one workspace
 * (Steel AI switched back on, `pnpm ai:index <ws>`); `reindex-all` is the
 * nightly rebuild that also enables pgvector where it appeared.
 */
export const AiIndexJob = {
  Refresh: 'refresh',
  ReindexWorkspace: 'reindex-workspace',
  ReindexAll: 'reindex-all',
} as const

export type AiIndexJob = (typeof AiIndexJob)[keyof typeof AiIndexJob]

export type AiIndexJobPayload = {
  [AiIndexJob.Refresh]: {
    workspaceId: string
    /** `KnowledgeSourceType` (`src/lib/ai/knowledge/sources.ts`). */
    sourceType: string
    sourceIds: string[]
  }
  [AiIndexJob.ReindexWorkspace]: {
    workspaceId: string
    /** Only these source types (default: all). */
    sourceTypes?: string[]
  }
  [AiIndexJob.ReindexAll]: Record<string, never>
}

/**
 * Steel AI eval sets (ADR 0039): `run` answers and grades every case of one
 * `AiEvalRun`. Single attempt — a retry would pay for the calls again.
 */
export const AiEvalJob = {
  Run: 'run',
} as const

export type AiEvalJob = (typeof AiEvalJob)[keyof typeof AiEvalJob]

export type AiEvalJobPayload = {
  [AiEvalJob.Run]: { runId: string }
}

/**
 * PABX call recordings (ADR 0043): `process-recording` transcribes one
 * uploaded recording, summarizes it and attaches the call to its records.
 */
export const PhoneCallAiJob = {
  ProcessRecording: 'process-recording',
} as const

export type PhoneCallAiJob =
  (typeof PhoneCallAiJob)[keyof typeof PhoneCallAiJob]

export type PhoneCallAiJobPayload = {
  [PhoneCallAiJob.ProcessRecording]: { callId: string }
}

/**
 * Proactive AI (ADR 0040): `insights-tick` recomputes every workspace's
 * insights (every 15 min); `digest-tick` sends the daily digest to whoever
 * is at the digest hour in their time zone (hourly). Single attempt: a
 * retry could only duplicate work the next tick does anyway.
 */
export const AiProactiveJob = {
  InsightsTick: 'insights-tick',
  DigestTick: 'digest-tick',
} as const

export type AiProactiveJob =
  (typeof AiProactiveJob)[keyof typeof AiProactiveJob]

export type AiProactiveJobPayload = {
  [AiProactiveJob.InsightsTick]: Record<string, never>
  [AiProactiveJob.DigestTick]: Record<string, never>
}

/**
 * WhatsApp archive for banks (ADR 0052): `schedule-weekly` (Monday 02:00)
 * and `schedule-monthly` (day 1, 02:30) queue one package per opted-in
 * workspace; `build` streams one package (PDFs in a zip) to MinIO;
 * `copy-to-offsite` copies it to `BACKUP_OFFSITE_*` (own job, so a provider
 * failure retries alone); `prune-expired` deletes packages past retention.
 */
export const WhatsappArchiveJob = {
  ScheduleWeekly: 'schedule-weekly',
  ScheduleMonthly: 'schedule-monthly',
  Build: 'build',
  CopyToOffsite: 'copy-to-offsite',
  PruneExpired: 'prune-expired',
} as const

export type WhatsappArchiveJob =
  (typeof WhatsappArchiveJob)[keyof typeof WhatsappArchiveJob]

export type WhatsappArchiveJobPayload = {
  [WhatsappArchiveJob.ScheduleWeekly]: Record<string, never>
  [WhatsappArchiveJob.ScheduleMonthly]: Record<string, never>
  [WhatsappArchiveJob.Build]: { archiveId: string }
  [WhatsappArchiveJob.CopyToOffsite]: { archiveId: string }
  [WhatsappArchiveJob.PruneExpired]: Record<string, never>
}

/**
 * Sending domains of the CRM newsletter (ADR 0054): `check-tick` every 10
 * min re-checks young pending domains each tick and the rest once a day.
 */
export const SendingDomainsJob = {
  CheckTick: 'check-tick',
} as const

export type SendingDomainsJob =
  (typeof SendingDomainsJob)[keyof typeof SendingDomainsJob]

export type SendingDomainsJobPayload = {
  [SendingDomainsJob.CheckTick]: Record<string, never>
}

/**
 * zap-spend-cap (ADR 0064): `refresh-tick` every 15 min re-reads Meta's spend
 * of every number with a monthly cap, so the block works when nobody opens
 * the costs page.
 */
export const WhatsappMetaSpendJob = {
  RefreshTick: 'refresh-tick',
} as const

export type WhatsappMetaSpendJob =
  (typeof WhatsappMetaSpendJob)[keyof typeof WhatsappMetaSpendJob]

export type WhatsappMetaSpendJobPayload = {
  [WhatsappMetaSpendJob.RefreshTick]: Record<string, never>
}

/**
 * CRM newsletter issues (ADR 0054): `tick` (every minute) starts the due
 * SCHEDULED issues, gives stuck rows back and re-dispatches what is still
 * pending; `dispatch` claims one batch of recipients of an issue, sends it
 * through the Resend batch API and queues the next batch.
 */
export const CrmNewsletterJob = {
  Tick: 'tick',
  Dispatch: 'dispatch',
  /** nl2-engage: one batch of the WhatsApp version of an issue. */
  WhatsAppDispatch: 'whatsapp-dispatch',
  /** newsletter2 nl2-digest-ai: due automatic digests (every 5 min). */
  DigestTick: 'digest-tick',
  /** newsletter2 nl2-digest-ai: due subject A/B decisions (every 5 min). */
  AbTick: 'ab-tick',
} as const

export type CrmNewsletterJob =
  (typeof CrmNewsletterJob)[keyof typeof CrmNewsletterJob]

export type CrmNewsletterJobPayload = {
  [CrmNewsletterJob.Tick]: Record<string, never>
  [CrmNewsletterJob.Dispatch]: { issueId: string }
  [CrmNewsletterJob.WhatsAppDispatch]: { issueId: string }
  [CrmNewsletterJob.DigestTick]: Record<string, never>
  [CrmNewsletterJob.AbTick]: Record<string, never>
}

/**
 * Newsletter automation (newsletter2, nl2-automation): `welcome-tick`
 * (every 5 minutes) sends the due welcome-series e-mails;
 * `reengagement-monthly` (1st of the month) mails the inactive subscribers;
 * `reengagement-resolve` (daily) closes the attempts whose grace period
 * ended.
 */
export const CrmNewsletterAutomationJob = {
  WelcomeTick: 'welcome-tick',
  ReengagementMonthly: 'reengagement-monthly',
  ReengagementResolve: 'reengagement-resolve',
} as const

export type CrmNewsletterAutomationJob =
  (typeof CrmNewsletterAutomationJob)[keyof typeof CrmNewsletterAutomationJob]

export type CrmNewsletterAutomationJobPayload = {
  [CrmNewsletterAutomationJob.WelcomeTick]: Record<string, never>
  [CrmNewsletterAutomationJob.ReengagementMonthly]: Record<string, never>
  [CrmNewsletterAutomationJob.ReengagementResolve]: Record<string, never>
}

/**
 * Chatbot flow step (Z2): one inbound message of a running session. The
 * queue runs with concurrency 1 so two answers of the same contact never
 * advance a session at the same time.
 */
export const WhatsappChatbotJob = {
  RunStep: 'run-chatbot-step',
} as const

export type WhatsappChatbotJob =
  (typeof WhatsappChatbotJob)[keyof typeof WhatsappChatbotJob]

export type WhatsappChatbotJobPayload = {
  [WhatsappChatbotJob.RunStep]: {
    sessionId: string
    /** The inbound message that triggered the step. */
    messageId: string
  }
}

/**
 * On-demand bulk CNPJ re-enrichment (enqueued by the API, never scheduled):
 * one job per run, walking the workspace's companies in pages.
 */
export const CrmCnpjEnrichmentJob = {
  Run: 'run-enrichment',
} as const

export type CrmCnpjEnrichmentJob =
  (typeof CrmCnpjEnrichmentJob)[keyof typeof CrmCnpjEnrichmentJob]

export type CrmCnpjEnrichmentJobPayload = {
  [CrmCnpjEnrichmentJob.Run]: { runId: string }
}

/** NPS/CSAT/CES invitations (t1-nps-whatsapp): a delayed job per survey. */
export const SatisfactionSurveyJob = {
  DeliverSurvey: 'deliver-survey',
} as const

export type SatisfactionSurveyJob =
  (typeof SatisfactionSurveyJob)[keyof typeof SatisfactionSurveyJob]

export type SatisfactionSurveyJobPayload = {
  [SatisfactionSurveyJob.DeliverSurvey]: {
    surveyId: string
  }
}

/**
 * Inventário de ativos por SNMP (S1). `scan-due` roda a cada 5 minutos e
 * enfileira um `scan-target` para cada alvo ativo cuja hora chegou; o
 * `scan-target` varre as faixas do alvo, grava os equipamentos e agenda a
 * próxima execução. Idempotente: o equipamento é gravado por identidade
 * estável, então um retry só atualiza.
 */
export const ServicedeskInventoryJob = {
  ScanDue: 'scan-due',
  ScanTarget: 'scan-target',
  /** Faixas de descoberta por ping/ARP com opt-in ligado e a hora chegada. */
  DiscoveryDue: 'discovery-due',
  DiscoveryRange: 'discovery-range',
  /** nov: sd-ops (S7) — avisos diários de licença perto de vencer ou vencida. */
  LicenseExpiry: 'license-expiry',
} as const

export type ServicedeskInventoryJob =
  (typeof ServicedeskInventoryJob)[keyof typeof ServicedeskInventoryJob]

export type ServicedeskInventoryJobPayload = {
  [ServicedeskInventoryJob.ScanDue]: Record<string, never>
  [ServicedeskInventoryJob.ScanTarget]: { targetId: string }
  [ServicedeskInventoryJob.DiscoveryDue]: Record<string, never>
  [ServicedeskInventoryJob.DiscoveryRange]: { rangeId: string }
  [ServicedeskInventoryJob.LicenseExpiry]: Record<string, never>
}

/** Automatic QA by AI (t2-qa-review): one job per conversation or ticket. */
export const QaReviewJob = {
  Review: 'review',
} as const

export type QaReviewJob = (typeof QaReviewJob)[keyof typeof QaReviewJob]

export type QaReviewJobPayload = {
  [QaReviewJob.Review]: {
    reviewId: string
  }
}

/**
 * documents-pdf: PDF export of CRM > Documentos (ADR 0063). `render` prints
 * one export with headless Chromium (job id = export id); `prune-expired`
 * runs daily and deletes exports past retention (file + row).
 */
export const DocumentsPdfJob = {
  Render: 'render',
  PruneExpired: 'prune-expired',
} as const

export type DocumentsPdfJob =
  (typeof DocumentsPdfJob)[keyof typeof DocumentsPdfJob]

export type DocumentsPdfJobPayload = {
  [DocumentsPdfJob.Render]: { exportId: string }
  [DocumentsPdfJob.PruneExpired]: Record<string, never>
}

/**
 * AI import of CRM > Documentos (ADR 0063): one job per `DocumentImport`
 * (jobId = import id). `title` is the title the user typed, if any.
 */
export const DocumentsAiJob = {
  Import: 'import',
} as const

export type DocumentsAiJob =
  (typeof DocumentsAiJob)[keyof typeof DocumentsAiJob]

export type DocumentsAiJobPayload = {
  [DocumentsAiJob.Import]: { importId: string; title?: string }
}

/**
 * documents backend (ADR 0063): daily tick that expires sent/viewed
 * documents past their validity (`DocumentExpiryService.expireDue`).
 */
export const DocumentsExpiryJob = {
  RunTick: 'run-tick',
} as const

export type DocumentsExpiryJob =
  (typeof DocumentsExpiryJob)[keyof typeof DocumentsExpiryJob]

export type DocumentsExpiryJobPayload = {
  [DocumentsExpiryJob.RunTick]: Record<string, never>
}

/**
 * Daily tick that marks open leads with no interaction for the idle window as
 * `no_interaction` (negative points, one level colder), once per stretch of
 * silence (`CrmLeadSignalService.markIdleLeads`).
 */
export const CrmLeadInactivityJob = {
  RunTick: 'run-tick',
} as const

export type CrmLeadInactivityJob =
  (typeof CrmLeadInactivityJob)[keyof typeof CrmLeadInactivityJob]

export type CrmLeadInactivityJobPayload = {
  [CrmLeadInactivityJob.RunTick]: Record<string, never>
}

/**
 * documents analytics (ADR 0063): every minute, the reading buffer of the
 * public document links goes from Redis to Postgres.
 */
export const DocumentsAnalyticsJob = {
  Flush: 'flush',
} as const

export type DocumentsAnalyticsJob =
  (typeof DocumentsAnalyticsJob)[keyof typeof DocumentsAnalyticsJob]

export type DocumentsAnalyticsJobPayload = {
  [DocumentsAnalyticsJob.Flush]: Record<string, never>
}

/**
 * Migration of the legacy CRM proposals into documents (ADR 0063). `run` is
 * enqueued once on worker boot (fixed job id) and fans out one
 * `import-workspace` per workspace with legacy templates or proposals.
 * Idempotent by `legacyTemplateId`/`legacyProposalId`.
 */
export const DocumentsLegacyImportJob = {
  Run: 'run',
  ImportWorkspace: 'import-workspace',
} as const

export type DocumentsLegacyImportJob =
  (typeof DocumentsLegacyImportJob)[keyof typeof DocumentsLegacyImportJob]

export type DocumentsLegacyImportJobPayload = {
  [DocumentsLegacyImportJob.Run]: Record<string, never>
  [DocumentsLegacyImportJob.ImportWorkspace]: { workspaceId: string }
}

/**
 * site-reference-capture: captures one reference page (desktop + mobile
 * strips and DOM blocks) for the fidelity site generation. The result goes
 * to Redis (`site-ai:capture:<requestId>`, 15 min), never to disk or S3.
 */
export const SiteReferenceCaptureJob = {
  Capture: 'capture',
} as const

export type SiteReferenceCaptureJob =
  (typeof SiteReferenceCaptureJob)[keyof typeof SiteReferenceCaptureJob]

export type SiteReferenceCaptureJobPayload = {
  [SiteReferenceCaptureJob.Capture]: {
    workspaceId: string
    url: string
    requestId: string
  }
}
