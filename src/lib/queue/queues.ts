import { Queue } from 'bullmq'
import { getQueueConnection } from './connection'
import {
  type AccountLifecycleJob,
  type AccountLifecycleJobPayload,
  type AiEvalJob,
  type AiEvalJobPayload,
  type AiIndexJob,
  type AiIndexJobPayload,
  type AiProactiveJob,
  type AiProactiveJobPayload,
  type AiUsageWeeklyEmailJob,
  type AiUsageWeeklyEmailJobPayload,
  type ApolloKeywordValidationJob,
  type ApolloKeywordValidationJobPayload,
  type ChangelogJob,
  type ChangelogJobPayload,
  type CrmApolloImportJob,
  type CrmApolloImportJobPayload,
  type CrmCadencesJob,
  type CrmCadencesJobPayload,
  type CrmCampaignsJob,
  type CrmCampaignsJobPayload,
  type CrmCnpjEnrichmentJob,
  type CrmCnpjEnrichmentJobPayload,
  type CrmCompetitorSyncJob,
  type CrmCompetitorSyncJobPayload,
  type CrmDealsJob,
  type CrmDealsJobPayload,
  type CrmDuplicatesJob,
  type CrmDuplicatesJobPayload,
  type CrmGoalsJob,
  type CrmGoalsJobPayload,
  type CrmGoogleSyncJob,
  type CrmGoogleSyncJobPayload,
  type CrmHealthJob,
  type CrmHealthJobPayload,
  type CrmLeadInactivityJob,
  type CrmLeadInactivityJobPayload,
  type CrmNewsletterAutomationJob,
  type CrmNewsletterAutomationJobPayload,
  type CrmNewsletterJob,
  type CrmNewsletterJobPayload,
  type CrmNotificationsJob,
  type CrmNotificationsJobPayload,
  type CrmProposalExpiryJob,
  type CrmProposalExpiryJobPayload,
  type CrmScheduledSendJob,
  type CrmScheduledSendJobPayload,
  type CrmSocialPostsTickJob,
  type CrmSocialPostsTickJobPayload,
  type CrmSocialPublishJob,
  type CrmSocialPublishJobPayload,
  type CrmTaskRemindersJob,
  type CrmTaskRemindersJobPayload,
  type CrmWorkflowDelayJob,
  type CrmWorkflowDelayJobPayload,
  type CrmWorkflowScheduleJob,
  type CrmWorkflowScheduleJobPayload,
  type CrmWorkflowTriggersJob,
  type CrmWorkflowTriggersJobPayload,
  type DatabaseBackupJob,
  type DatabaseBackupJobPayload,
  type DataExportJob,
  type DataExportJobPayload,
  type DataRetentionJob,
  type DataRetentionJobPayload,
  type DocumentsAiJob,
  type DocumentsAiJobPayload,
  type DocumentsAnalyticsJob,
  type DocumentsAnalyticsJobPayload,
  type DocumentsExpiryJob,
  type DocumentsExpiryJobPayload,
  type DocumentsLegacyImportJob,
  type DocumentsLegacyImportJobPayload,
  type DocumentsPdfJob,
  type DocumentsPdfJobPayload,
  type IntegrationStatusScanJob,
  type IntegrationStatusScanJobPayload,
  type NotificationsJob,
  type NotificationsJobPayload,
  type PhoneCallAiJob,
  type PhoneCallAiJobPayload,
  type QaReviewJob,
  type QaReviewJobPayload,
  QueueName,
  type SatisfactionSurveyJob,
  type SatisfactionSurveyJobPayload,
  type SearchReindexJob,
  type SearchReindexJobPayload,
  type SendingDomainsJob,
  type SendingDomainsJobPayload,
  type ServicedeskAiJob,
  type ServicedeskAiJobPayload,
  type ServicedeskBillingJob,
  type ServicedeskBillingJobPayload,
  type ServicedeskDigestJob,
  type ServicedeskDigestJobPayload,
  type ServicedeskIntegrationsJob,
  type ServicedeskIntegrationsJobPayload,
  type ServicedeskInventoryJob,
  type ServicedeskInventoryJobPayload,
  type ServicedeskMailJob,
  type ServicedeskMailJobPayload,
  type ServicedeskRecurringJob,
  type ServicedeskRecurringJobPayload,
  type ServicedeskReportsJob,
  type ServicedeskReportsJobPayload,
  type ServicedeskRiskJob,
  type ServicedeskRiskJobPayload,
  type ServicedeskSlaJob,
  type ServicedeskSlaJobPayload,
  type ServicedeskTaskRemindersJob,
  type ServicedeskTaskRemindersJobPayload,
  type SitePostsJob,
  type SitePostsJobPayload,
  type SiteReferenceCaptureJob,
  type SiteReferenceCaptureJobPayload,
  type StatusCollectJob,
  type StatusCollectJobPayload,
  type SteelAgentsJob,
  type SteelAgentsJobPayload,
  type TrialLifecycleJob,
  type TrialLifecycleJobPayload,
  type UsageRollupJob,
  type UsageRollupJobPayload,
  type WebhooksDeliveryJob,
  type WebhooksDeliveryJobPayload,
  type WhatsappAiReplyJob,
  type WhatsappAiReplyJobPayload,
  type WhatsappArchiveJob,
  type WhatsappArchiveJobPayload,
  type WhatsappAutomationsJob,
  type WhatsappAutomationsJobPayload,
  type WhatsappBroadcastJob,
  type WhatsappBroadcastJobPayload,
  type WhatsappButtonActionsJob,
  type WhatsappButtonActionsJobPayload,
  type WhatsappChatbotJob,
  type WhatsappChatbotJobPayload,
  type WhatsappConversationLifecycleJob,
  type WhatsappConversationLifecycleJobPayload,
  type WhatsappMediaJob,
  type WhatsappMediaJobPayload,
  type WhatsappMetaSpendJob,
  type WhatsappMetaSpendJobPayload,
  type WhatsappSentimentJob,
  type WhatsappSentimentJobPayload,
  type WhatsappTemplateSyncJob,
  type WhatsappTemplateSyncJobPayload,
  type WhatsappTranscriptionJob,
  type WhatsappTranscriptionJobPayload,
  type WorkspaceExportJob,
  type WorkspaceExportJobPayload,
  type WorkspaceIntegrationsJob,
  type WorkspaceIntegrationsJobPayload,
} from './jobs'

const defaultJobOptions = {
  removeOnComplete: { age: 60 * 60 * 24, count: 1000 },
  removeOnFail: { age: 60 * 60 * 24 * 7 },
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5000 },
} as const

let dataRetentionQueue: Queue | null = null
let accountLifecycleQueue: Queue | null = null
let dataExportQueue: Queue | null = null
let trialLifecycleQueue: Queue | null = null
let whatsappMediaQueue: Queue | null = null
let whatsappTranscriptionQueue: Queue | null = null
let whatsappAiReplyQueue: Queue | null = null
let whatsappButtonActionsQueue: Queue | null = null
let satisfactionSurveyQueue: Queue | null = null
let qaReviewQueue: Queue | null = null
let sitePostsQueue: Queue | null = null
let whatsappSentimentQueue: Queue | null = null
let whatsappBroadcastQueue: Queue | null = null
let whatsappTemplateSyncQueue: Queue | null = null
let whatsappConversationLifecycleQueue: Queue | null = null
let crmScheduledSendQueue: Queue | null = null
let crmWorkflowScheduleQueue: Queue | null = null
let crmCompetitorSyncQueue: Queue | null = null
let apolloKeywordValidationQueue: Queue | null = null
let integrationStatusScanQueue: Queue | null = null
let crmGoogleSyncQueue: Queue | null = null
let crmNotificationsQueue: Queue | null = null
let crmApolloImportQueue: Queue | null = null
let crmCnpjEnrichmentQueue: Queue | null = null
let crmProposalExpiryQueue: Queue | null = null
let crmTaskRemindersQueue: Queue | null = null
let crmWorkflowTriggersQueue: Queue | null = null
let crmCadencesQueue: Queue | null = null
let whatsappAutomationsQueue: Queue | null = null
let crmHealthQueue: Queue | null = null
let crmGoalsQueue: Queue | null = null
let crmDealsQueue: Queue | null = null
let crmDuplicatesQueue: Queue | null = null
let crmSocialPostsTickQueue: Queue | null = null
let crmSocialPublishQueue: Queue | null = null
let changelogQueue: Queue | null = null
let databaseBackupQueue: Queue | null = null
let statusCollectQueue: Queue | null = null
let usageRollupQueue: Queue | null = null
let servicedeskSlaQueue: Queue | null = null
let servicedeskAiQueue: Queue | null = null
let servicedeskMailQueue: Queue | null = null
let servicedeskDigestQueue: Queue | null = null
let servicedeskRecurringQueue: Queue | null = null
let servicedeskBillingQueue: Queue | null = null
let servicedeskReportsQueue: Queue | null = null
let servicedeskRiskQueue: Queue | null = null
let servicedeskInventoryQueue: Queue | null = null
let servicedeskIntegrationsQueue: Queue | null = null
let servicedeskTaskRemindersQueue: Queue | null = null
let steelAgentsQueue: Queue | null = null
let notificationsQueue: Queue | null = null
let searchReindexQueue: Queue | null = null
let aiUsageWeeklyEmailQueue: Queue | null = null
let workspaceExportQueue: Queue | null = null
let workspaceIntegrationsQueue: Queue | null = null
let webhooksDeliveryQueue: Queue | null = null
let aiIndexQueue: Queue | null = null
let aiEvalQueue: Queue | null = null
let phoneCallAiQueue: Queue | null = null
let aiProactiveQueue: Queue | null = null
let crmCampaignsQueue: Queue | null = null
let crmWorkflowDelayQueue: Queue | null = null
let whatsappArchiveQueue: Queue | null = null
let sendingDomainsQueue: Queue | null = null
let documentsPdfQueue: Queue | null = null
let siteReferenceCaptureQueue: Queue | null = null
let documentsAiQueue: Queue | null = null

export function getDataRetentionQueue(): Queue<
  DataRetentionJobPayload[DataRetentionJob],
  unknown,
  DataRetentionJob
> {
  if (!dataRetentionQueue) {
    dataRetentionQueue = new Queue(QueueName.DataRetention, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return dataRetentionQueue as Queue<
    DataRetentionJobPayload[DataRetentionJob],
    unknown,
    DataRetentionJob
  >
}

export function getAccountLifecycleQueue(): Queue<
  AccountLifecycleJobPayload[AccountLifecycleJob],
  unknown,
  AccountLifecycleJob
> {
  if (!accountLifecycleQueue) {
    accountLifecycleQueue = new Queue(QueueName.AccountLifecycle, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return accountLifecycleQueue as Queue<
    AccountLifecycleJobPayload[AccountLifecycleJob],
    unknown,
    AccountLifecycleJob
  >
}

export function getDataExportQueue(): Queue<
  DataExportJobPayload[DataExportJob],
  unknown,
  DataExportJob
> {
  if (!dataExportQueue) {
    dataExportQueue = new Queue(QueueName.DataExport, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return dataExportQueue as Queue<
    DataExportJobPayload[DataExportJob],
    unknown,
    DataExportJob
  >
}

export function getTrialLifecycleQueue(): Queue<
  TrialLifecycleJobPayload[TrialLifecycleJob],
  unknown,
  TrialLifecycleJob
> {
  if (!trialLifecycleQueue) {
    trialLifecycleQueue = new Queue(QueueName.TrialLifecycle, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return trialLifecycleQueue as Queue<
    TrialLifecycleJobPayload[TrialLifecycleJob],
    unknown,
    TrialLifecycleJob
  >
}

export function getWhatsappMediaQueue(): Queue<
  WhatsappMediaJobPayload[WhatsappMediaJob],
  unknown,
  WhatsappMediaJob
> {
  if (!whatsappMediaQueue) {
    whatsappMediaQueue = new Queue(QueueName.WhatsappMedia, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappMediaQueue as Queue<
    WhatsappMediaJobPayload[WhatsappMediaJob],
    unknown,
    WhatsappMediaJob
  >
}

export function getWhatsappAiReplyQueue(): Queue<
  WhatsappAiReplyJobPayload[WhatsappAiReplyJob],
  unknown,
  WhatsappAiReplyJob
> {
  if (!whatsappAiReplyQueue) {
    whatsappAiReplyQueue = new Queue(QueueName.WhatsappAiReply, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappAiReplyQueue as Queue<
    WhatsappAiReplyJobPayload[WhatsappAiReplyJob],
    unknown,
    WhatsappAiReplyJob
  >
}

export function getWhatsappButtonActionsQueue(): Queue<
  WhatsappButtonActionsJobPayload[WhatsappButtonActionsJob],
  unknown,
  WhatsappButtonActionsJob
> {
  if (!whatsappButtonActionsQueue) {
    whatsappButtonActionsQueue = new Queue(QueueName.WhatsappButtonActions, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappButtonActionsQueue as Queue<
    WhatsappButtonActionsJobPayload[WhatsappButtonActionsJob],
    unknown,
    WhatsappButtonActionsJob
  >
}

export function getSatisfactionSurveyQueue(): Queue<
  SatisfactionSurveyJobPayload[SatisfactionSurveyJob],
  unknown,
  SatisfactionSurveyJob
> {
  if (!satisfactionSurveyQueue) {
    satisfactionSurveyQueue = new Queue(QueueName.SatisfactionSurvey, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return satisfactionSurveyQueue as Queue<
    SatisfactionSurveyJobPayload[SatisfactionSurveyJob],
    unknown,
    SatisfactionSurveyJob
  >
}

export function getQaReviewQueue(): Queue<
  QaReviewJobPayload[QaReviewJob],
  unknown,
  QaReviewJob
> {
  if (!qaReviewQueue) {
    qaReviewQueue = new Queue(QueueName.QaReview, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return qaReviewQueue as Queue<
    QaReviewJobPayload[QaReviewJob],
    unknown,
    QaReviewJob
  >
}

export function getWhatsappSentimentQueue(): Queue<
  WhatsappSentimentJobPayload[WhatsappSentimentJob],
  unknown,
  WhatsappSentimentJob
> {
  if (!whatsappSentimentQueue) {
    whatsappSentimentQueue = new Queue(QueueName.WhatsappSentiment, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappSentimentQueue as Queue<
    WhatsappSentimentJobPayload[WhatsappSentimentJob],
    unknown,
    WhatsappSentimentJob
  >
}

export function getWhatsappTranscriptionQueue(): Queue<
  WhatsappTranscriptionJobPayload[WhatsappTranscriptionJob],
  unknown,
  WhatsappTranscriptionJob
> {
  if (!whatsappTranscriptionQueue) {
    whatsappTranscriptionQueue = new Queue(QueueName.WhatsappTranscription, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappTranscriptionQueue as Queue<
    WhatsappTranscriptionJobPayload[WhatsappTranscriptionJob],
    unknown,
    WhatsappTranscriptionJob
  >
}

export function getWhatsappBroadcastQueue(): Queue<
  WhatsappBroadcastJobPayload[WhatsappBroadcastJob],
  unknown,
  WhatsappBroadcastJob
> {
  if (!whatsappBroadcastQueue) {
    whatsappBroadcastQueue = new Queue(QueueName.WhatsappBroadcast, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappBroadcastQueue as Queue<
    WhatsappBroadcastJobPayload[WhatsappBroadcastJob],
    unknown,
    WhatsappBroadcastJob
  >
}

export function getWhatsappConversationLifecycleQueue(): Queue<
  WhatsappConversationLifecycleJobPayload[WhatsappConversationLifecycleJob],
  unknown,
  WhatsappConversationLifecycleJob
> {
  if (!whatsappConversationLifecycleQueue) {
    whatsappConversationLifecycleQueue = new Queue(
      QueueName.WhatsappConversationLifecycle,
      { connection: getQueueConnection(), defaultJobOptions },
    )
  }
  return whatsappConversationLifecycleQueue as Queue<
    WhatsappConversationLifecycleJobPayload[WhatsappConversationLifecycleJob],
    unknown,
    WhatsappConversationLifecycleJob
  >
}

export function getChangelogQueue(): Queue<
  ChangelogJobPayload[ChangelogJob],
  unknown,
  ChangelogJob
> {
  if (!changelogQueue) {
    changelogQueue = new Queue(QueueName.Changelog, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return changelogQueue as Queue<
    ChangelogJobPayload[ChangelogJob],
    unknown,
    ChangelogJob
  >
}

export function getWhatsappTemplateSyncQueue(): Queue<
  WhatsappTemplateSyncJobPayload[WhatsappTemplateSyncJob],
  unknown,
  WhatsappTemplateSyncJob
> {
  if (!whatsappTemplateSyncQueue) {
    whatsappTemplateSyncQueue = new Queue(QueueName.WhatsappTemplateSync, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappTemplateSyncQueue as Queue<
    WhatsappTemplateSyncJobPayload[WhatsappTemplateSyncJob],
    unknown,
    WhatsappTemplateSyncJob
  >
}

export function getCrmScheduledSendQueue(): Queue<
  CrmScheduledSendJobPayload[CrmScheduledSendJob],
  unknown,
  CrmScheduledSendJob
> {
  if (!crmScheduledSendQueue) {
    crmScheduledSendQueue = new Queue(QueueName.CrmScheduledSend, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmScheduledSendQueue as Queue<
    CrmScheduledSendJobPayload[CrmScheduledSendJob],
    unknown,
    CrmScheduledSendJob
  >
}

export function getCrmWorkflowScheduleQueue(): Queue<
  CrmWorkflowScheduleJobPayload[CrmWorkflowScheduleJob],
  unknown,
  CrmWorkflowScheduleJob
> {
  if (!crmWorkflowScheduleQueue) {
    crmWorkflowScheduleQueue = new Queue(QueueName.CrmWorkflowSchedule, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmWorkflowScheduleQueue as Queue<
    CrmWorkflowScheduleJobPayload[CrmWorkflowScheduleJob],
    unknown,
    CrmWorkflowScheduleJob
  >
}

export function getCrmCompetitorSyncQueue(): Queue<
  CrmCompetitorSyncJobPayload[CrmCompetitorSyncJob],
  unknown,
  CrmCompetitorSyncJob
> {
  if (!crmCompetitorSyncQueue) {
    crmCompetitorSyncQueue = new Queue(QueueName.CrmCompetitorSync, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmCompetitorSyncQueue as Queue<
    CrmCompetitorSyncJobPayload[CrmCompetitorSyncJob],
    unknown,
    CrmCompetitorSyncJob
  >
}

export function getApolloKeywordValidationQueue(): Queue<
  ApolloKeywordValidationJobPayload[ApolloKeywordValidationJob],
  unknown,
  ApolloKeywordValidationJob
> {
  if (!apolloKeywordValidationQueue) {
    apolloKeywordValidationQueue = new Queue(
      QueueName.ApolloKeywordValidation,
      {
        connection: getQueueConnection(),
        defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
      },
    )
  }
  return apolloKeywordValidationQueue as Queue<
    ApolloKeywordValidationJobPayload[ApolloKeywordValidationJob],
    unknown,
    ApolloKeywordValidationJob
  >
}

export function getCrmNotificationsQueue(): Queue<
  CrmNotificationsJobPayload[CrmNotificationsJob],
  unknown,
  CrmNotificationsJob
> {
  if (!crmNotificationsQueue) {
    crmNotificationsQueue = new Queue(QueueName.CrmNotifications, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmNotificationsQueue as Queue<
    CrmNotificationsJobPayload[CrmNotificationsJob],
    unknown,
    CrmNotificationsJob
  >
}

export function getCrmGoogleSyncQueue(): Queue<
  CrmGoogleSyncJobPayload[CrmGoogleSyncJob],
  unknown,
  CrmGoogleSyncJob
> {
  if (!crmGoogleSyncQueue) {
    crmGoogleSyncQueue = new Queue(QueueName.CrmGoogleSync, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmGoogleSyncQueue as Queue<
    CrmGoogleSyncJobPayload[CrmGoogleSyncJob],
    unknown,
    CrmGoogleSyncJob
  >
}

/**
 * `attempts: 1` on purpose: a batch that already spent Apollo credits must
 * never be retried by BullMQ. The processor re-enqueues itself on a 429.
 */
export function getCrmApolloImportQueue(): Queue<
  CrmApolloImportJobPayload[CrmApolloImportJob],
  unknown,
  CrmApolloImportJob
> {
  if (!crmApolloImportQueue) {
    crmApolloImportQueue = new Queue(QueueName.CrmApolloImport, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return crmApolloImportQueue as Queue<
    CrmApolloImportJobPayload[CrmApolloImportJob],
    unknown,
    CrmApolloImportJob
  >
}

/**
 * `attempts: 1` on purpose: the runner records its own progress and is
 * resumable by starting a new run; a blind BullMQ retry would restart a
 * half-walked base.
 */
export function getCrmCnpjEnrichmentQueue(): Queue<
  CrmCnpjEnrichmentJobPayload[CrmCnpjEnrichmentJob],
  unknown,
  CrmCnpjEnrichmentJob
> {
  if (!crmCnpjEnrichmentQueue) {
    crmCnpjEnrichmentQueue = new Queue(QueueName.CrmCnpjEnrichment, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return crmCnpjEnrichmentQueue as Queue<
    CrmCnpjEnrichmentJobPayload[CrmCnpjEnrichmentJob],
    unknown,
    CrmCnpjEnrichmentJob
  >
}

export function getIntegrationStatusScanQueue(): Queue<
  IntegrationStatusScanJobPayload[IntegrationStatusScanJob],
  unknown,
  IntegrationStatusScanJob
> {
  if (!integrationStatusScanQueue) {
    integrationStatusScanQueue = new Queue(QueueName.IntegrationStatusScan, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return integrationStatusScanQueue as Queue<
    IntegrationStatusScanJobPayload[IntegrationStatusScanJob],
    unknown,
    IntegrationStatusScanJob
  >
}

export function getCrmProposalExpiryQueue(): Queue<
  CrmProposalExpiryJobPayload[CrmProposalExpiryJob],
  unknown,
  CrmProposalExpiryJob
> {
  if (!crmProposalExpiryQueue) {
    crmProposalExpiryQueue = new Queue(QueueName.CrmProposalExpiry, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmProposalExpiryQueue as Queue<
    CrmProposalExpiryJobPayload[CrmProposalExpiryJob],
    unknown,
    CrmProposalExpiryJob
  >
}

export function getCrmSocialPostsTickQueue(): Queue<
  CrmSocialPostsTickJobPayload[CrmSocialPostsTickJob],
  unknown,
  CrmSocialPostsTickJob
> {
  if (!crmSocialPostsTickQueue) {
    crmSocialPostsTickQueue = new Queue(QueueName.CrmSocialPostsTick, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmSocialPostsTickQueue as Queue<
    CrmSocialPostsTickJobPayload[CrmSocialPostsTickJob],
    unknown,
    CrmSocialPostsTickJob
  >
}

export function getCrmSocialPublishQueue(): Queue<
  CrmSocialPublishJobPayload[CrmSocialPublishJob],
  unknown,
  CrmSocialPublishJob
> {
  if (!crmSocialPublishQueue) {
    crmSocialPublishQueue = new Queue(QueueName.CrmSocialPublish, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmSocialPublishQueue as Queue<
    CrmSocialPublishJobPayload[CrmSocialPublishJob],
    unknown,
    CrmSocialPublishJob
  >
}

export function getDatabaseBackupQueue(): Queue<
  DatabaseBackupJobPayload[DatabaseBackupJob],
  unknown,
  DatabaseBackupJob
> {
  if (!databaseBackupQueue) {
    databaseBackupQueue = new Queue(QueueName.DatabaseBackup, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return databaseBackupQueue as Queue<
    DatabaseBackupJobPayload[DatabaseBackupJob],
    unknown,
    DatabaseBackupJob
  >
}

/**
 * Sem retry: a coleta é um tick — se um probe falhar, o próximo tick (1–5 min)
 * já coleta de novo, e repetir só empilharia checks atrasados. Guarda poucos
 * jobs concluídos porque o core roda a cada minuto.
 */
const statusCollectJobOptions = {
  removeOnComplete: { age: 60 * 60, count: 100 },
  removeOnFail: { age: 60 * 60 * 24 * 7 },
  attempts: 1,
} as const

export function getStatusCollectQueue(): Queue<
  StatusCollectJobPayload[StatusCollectJob],
  unknown,
  StatusCollectJob
> {
  if (!statusCollectQueue) {
    statusCollectQueue = new Queue(QueueName.StatusCollect, {
      connection: getQueueConnection(),
      defaultJobOptions: statusCollectJobOptions,
    })
  }
  return statusCollectQueue as Queue<
    StatusCollectJobPayload[StatusCollectJob],
    unknown,
    StatusCollectJob
  >
}

/**
 * Sem retry: o rollup é um tick idempotente — o próximo (15 min) regrava os
 * mesmos dias.
 */
const usageRollupJobOptions = {
  removeOnComplete: { age: 60 * 60 * 24, count: 100 },
  removeOnFail: { age: 60 * 60 * 24 * 7 },
  attempts: 1,
} as const

export function getUsageRollupQueue(): Queue<
  UsageRollupJobPayload[UsageRollupJob],
  unknown,
  UsageRollupJob
> {
  if (!usageRollupQueue) {
    usageRollupQueue = new Queue(QueueName.UsageRollup, {
      connection: getQueueConnection(),
      defaultJobOptions: usageRollupJobOptions,
    })
  }
  return usageRollupQueue as Queue<
    UsageRollupJobPayload[UsageRollupJob],
    unknown,
    UsageRollupJob
  >
}

export function getServicedeskSlaQueue(): Queue<
  ServicedeskSlaJobPayload[ServicedeskSlaJob],
  unknown,
  ServicedeskSlaJob
> {
  if (!servicedeskSlaQueue) {
    servicedeskSlaQueue = new Queue(QueueName.ServicedeskSla, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return servicedeskSlaQueue as Queue<
    ServicedeskSlaJobPayload[ServicedeskSlaJob],
    unknown,
    ServicedeskSlaJob
  >
}

/**
 * IA do ServiceDesk. Duas tentativas: falha de provedor já vira desfecho
 * (`failed`/`skipped`) no service; só erro de banco volta a tentar.
 */
export function getServicedeskAiQueue(): Queue<
  ServicedeskAiJobPayload[ServicedeskAiJob],
  unknown,
  ServicedeskAiJob
> {
  if (!servicedeskAiQueue) {
    servicedeskAiQueue = new Queue(QueueName.ServicedeskAi, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 2 },
    })
  }
  return servicedeskAiQueue as Queue<
    ServicedeskAiJobPayload[ServicedeskAiJob],
    unknown,
    ServicedeskAiJob
  >
}

/**
 * Canal de e-mail do ServiceDesk. Uma tentativa só: a leitura volta no
 * minuto seguinte e repetir o IMAP na hora costuma bater no mesmo erro.
 */
export function getServicedeskMailQueue(): Queue<
  ServicedeskMailJobPayload[ServicedeskMailJob],
  unknown,
  ServicedeskMailJob
> {
  if (!servicedeskMailQueue) {
    servicedeskMailQueue = new Queue(QueueName.ServicedeskMail, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return servicedeskMailQueue as Queue<
    ServicedeskMailJobPayload[ServicedeskMailJob],
    unknown,
    ServicedeskMailJob
  >
}

/**
 * Resumo diário: sem retry. O tick é horário e só dispara na hora local
 * combinada do workspace — repetir um job que já enviou resumos mandaria
 * e-mail duplicado.
 */
export function getServicedeskDigestQueue(): Queue<
  ServicedeskDigestJobPayload[ServicedeskDigestJob],
  unknown,
  ServicedeskDigestJob
> {
  if (!servicedeskDigestQueue) {
    servicedeskDigestQueue = new Queue(QueueName.ServicedeskDigest, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: { age: 60 * 60 * 24 * 7, count: 100 },
        removeOnFail: { age: 60 * 60 * 24 * 7 },
        attempts: 1,
      },
    })
  }
  return servicedeskDigestQueue as Queue<
    ServicedeskDigestJobPayload[ServicedeskDigestJob],
    unknown,
    ServicedeskDigestJob
  >
}

/**
 * Chamados recorrentes do ServiceDesk. Uma tentativa só: o tick volta em 5
 * minutos e a trava `(recurringId, scheduledFor)` já garante que reprocessar
 * não duplica chamado.
 */
export function getServicedeskRecurringQueue(): Queue<
  ServicedeskRecurringJobPayload[ServicedeskRecurringJob],
  unknown,
  ServicedeskRecurringJob
> {
  if (!servicedeskRecurringQueue) {
    servicedeskRecurringQueue = new Queue(QueueName.ServicedeskRecurring, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return servicedeskRecurringQueue as Queue<
    ServicedeskRecurringJobPayload[ServicedeskRecurringJob],
    unknown,
    ServicedeskRecurringJob
  >
}

/**
 * Faturamento dos contratos: duas tentativas. O tick é idempotente por
 * `(contractId, periodStart)`, então repetir não duplica período nem valor.
 */
export function getServicedeskBillingQueue(): Queue<
  ServicedeskBillingJobPayload[ServicedeskBillingJob],
  unknown,
  ServicedeskBillingJob
> {
  if (!servicedeskBillingQueue) {
    servicedeskBillingQueue = new Queue(QueueName.ServicedeskBilling, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 2 },
    })
  }
  return servicedeskBillingQueue as Queue<
    ServicedeskBillingJobPayload[ServicedeskBillingJob],
    unknown,
    ServicedeskBillingJob
  >
}

/**
 * Relatórios agendados: três tentativas. Gerar PDF e subir no MinIO pode
 * falhar por rede, e a trava `(reportId, periodStart)` evita mandar o mesmo
 * relatório duas vezes se a tentativa anterior já tinha enviado.
 */
export function getServicedeskReportsQueue(): Queue<
  ServicedeskReportsJobPayload[ServicedeskReportsJob],
  unknown,
  ServicedeskReportsJob
> {
  if (!servicedeskReportsQueue) {
    servicedeskReportsQueue = new Queue(QueueName.ServicedeskReports, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return servicedeskReportsQueue as Queue<
    ServicedeskReportsJobPayload[ServicedeskReportsJob],
    unknown,
    ServicedeskReportsJob
  >
}

/**
 * Varredura SNMP: uma tentativa só. O alvo guarda a próxima execução, então
 * uma falha só atrasa a varredura até o próximo `scan-due`.
 */
export function getServicedeskInventoryQueue(): Queue<
  ServicedeskInventoryJobPayload[ServicedeskInventoryJob],
  unknown,
  ServicedeskInventoryJob
> {
  if (!servicedeskInventoryQueue) {
    servicedeskInventoryQueue = new Queue(QueueName.ServicedeskInventory, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return servicedeskInventoryQueue as Queue<
    ServicedeskInventoryJobPayload[ServicedeskInventoryJob],
    unknown,
    ServicedeskInventoryJob
  >
}

/**
 * Análise preditiva: uma tentativa só. É recálculo periódico — se falhar, o
 * próximo tick (10 min) refaz tudo do zero.
 */
export function getServicedeskRiskQueue(): Queue<
  ServicedeskRiskJobPayload[ServicedeskRiskJob],
  unknown,
  ServicedeskRiskJob
> {
  if (!servicedeskRiskQueue) {
    servicedeskRiskQueue = new Queue(QueueName.ServicedeskRisk, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return servicedeskRiskQueue as Queue<
    ServicedeskRiskJobPayload[ServicedeskRiskJob],
    unknown,
    ServicedeskRiskJob
  >
}

/**
 * Saída para Slack/GitHub: mantém as três tentativas com backoff do padrão,
 * que é justamente o caso de uso (instabilidade momentânea do provedor).
 */
export function getServicedeskIntegrationsQueue(): Queue<
  ServicedeskIntegrationsJobPayload[ServicedeskIntegrationsJob],
  unknown,
  ServicedeskIntegrationsJob
> {
  if (!servicedeskIntegrationsQueue) {
    servicedeskIntegrationsQueue = new Queue(
      QueueName.ServicedeskIntegrations,
      { connection: getQueueConnection(), defaultJobOptions },
    )
  }
  return servicedeskIntegrationsQueue as Queue<
    ServicedeskIntegrationsJobPayload[ServicedeskIntegrationsJob],
    unknown,
    ServicedeskIntegrationsJob
  >
}

/**
 * Task due-date notices: a single attempt. The stamps make the tick
 * idempotent and the next one (15 min) picks up whatever was left.
 */
export function getServicedeskTaskRemindersQueue(): Queue<
  ServicedeskTaskRemindersJobPayload[ServicedeskTaskRemindersJob],
  unknown,
  ServicedeskTaskRemindersJob
> {
  if (!servicedeskTaskRemindersQueue) {
    servicedeskTaskRemindersQueue = new Queue(
      QueueName.ServicedeskTaskReminders,
      {
        connection: getQueueConnection(),
        defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
      },
    )
  }
  return servicedeskTaskRemindersQueue as Queue<
    ServicedeskTaskRemindersJobPayload[ServicedeskTaskRemindersJob],
    unknown,
    ServicedeskTaskRemindersJob
  >
}

export async function closeQueues(): Promise<void> {
  await Promise.all([
    dataRetentionQueue?.close(),
    accountLifecycleQueue?.close(),
    dataExportQueue?.close(),
    trialLifecycleQueue?.close(),
    whatsappMediaQueue?.close(),
    whatsappAiReplyQueue?.close(),
    whatsappButtonActionsQueue?.close(),
    whatsappSentimentQueue?.close(),
    whatsappBroadcastQueue?.close(),
    whatsappTemplateSyncQueue?.close(),
    whatsappConversationLifecycleQueue?.close(),
    crmScheduledSendQueue?.close(),
    crmWorkflowScheduleQueue?.close(),
    crmCompetitorSyncQueue?.close(),
    apolloKeywordValidationQueue?.close(),
    integrationStatusScanQueue?.close(),
    crmGoogleSyncQueue?.close(),
    crmNotificationsQueue?.close(),
    crmApolloImportQueue?.close(),
    crmCnpjEnrichmentQueue?.close(),
    crmProposalExpiryQueue?.close(),
    crmLeadInactivityQueue?.close(),
    crmSocialPostsTickQueue?.close(),
    crmSocialPublishQueue?.close(),
    changelogQueue?.close(),
    databaseBackupQueue?.close(),
    statusCollectQueue?.close(),
    usageRollupQueue?.close(),
    servicedeskSlaQueue?.close(),
    servicedeskAiQueue?.close(),
    servicedeskMailQueue?.close(),
    servicedeskDigestQueue?.close(),
    servicedeskRecurringQueue?.close(),
    servicedeskBillingQueue?.close(),
    servicedeskReportsQueue?.close(),
    servicedeskRiskQueue?.close(),
    servicedeskInventoryQueue?.close(),
    servicedeskIntegrationsQueue?.close(),
    crmTaskRemindersQueue?.close(),
    crmWorkflowTriggersQueue?.close(),
    crmCadencesQueue?.close(),
    whatsappAutomationsQueue?.close(),
    crmHealthQueue?.close(),
    crmGoalsQueue?.close(),
    crmDealsQueue?.close(),
    crmDuplicatesQueue?.close(),
    servicedeskTaskRemindersQueue?.close(),
    steelAgentsQueue?.close(),
    searchReindexQueue?.close(),
    aiUsageWeeklyEmailQueue?.close(),
    workspaceExportQueue?.close(),
    workspaceIntegrationsQueue?.close(),
    webhooksDeliveryQueue?.close(),
    aiIndexQueue?.close(),
    aiEvalQueue?.close(),
    aiProactiveQueue?.close(),
    whatsappArchiveQueue?.close(),
    sendingDomainsQueue?.close(),
    documentsPdfQueue?.close(),
    siteReferenceCaptureQueue?.close(),
    documentsAiQueue?.close(),
  ])
  dataRetentionQueue = null
  accountLifecycleQueue = null
  dataExportQueue = null
  trialLifecycleQueue = null
  whatsappMediaQueue = null
  whatsappAiReplyQueue = null
  whatsappButtonActionsQueue = null
  whatsappSentimentQueue = null
  whatsappBroadcastQueue = null
  whatsappTemplateSyncQueue = null
  whatsappConversationLifecycleQueue = null
  crmScheduledSendQueue = null
  crmCompetitorSyncQueue = null
  apolloKeywordValidationQueue = null
  integrationStatusScanQueue = null
  crmGoogleSyncQueue = null
  crmNotificationsQueue = null
  crmApolloImportQueue = null
  crmCnpjEnrichmentQueue = null
  crmProposalExpiryQueue = null
  crmLeadInactivityQueue = null
  crmTaskRemindersQueue = null
  crmWorkflowTriggersQueue = null
  crmCadencesQueue = null
  whatsappAutomationsQueue = null
  crmHealthQueue = null
  crmGoalsQueue = null
  crmDealsQueue = null
  crmDuplicatesQueue = null
  crmSocialPostsTickQueue = null
  crmSocialPublishQueue = null
  changelogQueue = null
  databaseBackupQueue = null
  statusCollectQueue = null
  usageRollupQueue = null
  servicedeskSlaQueue = null
  servicedeskAiQueue = null
  servicedeskMailQueue = null
  servicedeskDigestQueue = null
  servicedeskRecurringQueue = null
  servicedeskBillingQueue = null
  servicedeskReportsQueue = null
  servicedeskRiskQueue = null
  servicedeskInventoryQueue = null
  servicedeskIntegrationsQueue = null
  servicedeskTaskRemindersQueue = null
  steelAgentsQueue = null
  searchReindexQueue = null
  aiUsageWeeklyEmailQueue = null
  workspaceExportQueue = null
  workspaceIntegrationsQueue = null
  webhooksDeliveryQueue = null
  aiIndexQueue = null
  aiEvalQueue = null
  aiProactiveQueue = null
  whatsappArchiveQueue = null
  sendingDomainsQueue = null
  documentsPdfQueue = null
  siteReferenceCaptureQueue = null
  documentsAiQueue = null
}

/** Daily duplicate scan (crm-ops C7). */
export function getCrmDuplicatesQueue(): Queue<
  CrmDuplicatesJobPayload[CrmDuplicatesJob],
  unknown,
  CrmDuplicatesJob
> {
  if (!crmDuplicatesQueue) {
    crmDuplicatesQueue = new Queue(QueueName.CrmDuplicates, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmDuplicatesQueue as Queue<
    CrmDuplicatesJobPayload[CrmDuplicatesJob],
    unknown,
    CrmDuplicatesJob
  >
}

/** CRM goals: alert evaluation and period close. */
export function getCrmGoalsQueue(): Queue<
  CrmGoalsJobPayload[CrmGoalsJob],
  unknown,
  CrmGoalsJob
> {
  if (!crmGoalsQueue) {
    crmGoalsQueue = new Queue(QueueName.CrmGoals, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmGoalsQueue as Queue<
    CrmGoalsJobPayload[CrmGoalsJob],
    unknown,
    CrmGoalsJob
  >
}

/** CRM health scores recompute (nov-health-scores). */
export function getCrmHealthQueue(): Queue<
  CrmHealthJobPayload[CrmHealthJob],
  unknown,
  CrmHealthJob
> {
  if (!crmHealthQueue) {
    crmHealthQueue = new Queue(QueueName.CrmHealth, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmHealthQueue as Queue<
    CrmHealthJobPayload[CrmHealthJob],
    unknown,
    CrmHealthJob
  >
}

/** CRM contract renewals scan (nov: crm-deals). */
export function getCrmDealsQueue(): Queue<
  CrmDealsJobPayload[CrmDealsJob],
  unknown,
  CrmDealsJob
> {
  if (!crmDealsQueue) {
    crmDealsQueue = new Queue(QueueName.CrmDeals, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmDealsQueue as Queue<
    CrmDealsJobPayload[CrmDealsJob],
    unknown,
    CrmDealsJob
  >
}

/** Appointment confirmations and reminders. */
export function getWhatsappAutomationsQueue(): Queue<
  WhatsappAutomationsJobPayload[WhatsappAutomationsJob],
  unknown,
  WhatsappAutomationsJob
> {
  if (!whatsappAutomationsQueue) {
    whatsappAutomationsQueue = new Queue(QueueName.WhatsappAutomations, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappAutomationsQueue as Queue<
    WhatsappAutomationsJobPayload[WhatsappAutomationsJob],
    unknown,
    WhatsappAutomationsJob
  >
}

/** Sales cadences tick (c1-sales-cadences). */
export function getCrmCadencesQueue(): Queue<
  CrmCadencesJobPayload[CrmCadencesJob],
  unknown,
  CrmCadencesJob
> {
  if (!crmCadencesQueue) {
    crmCadencesQueue = new Queue(QueueName.CrmCadences, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmCadencesQueue as Queue<
    CrmCadencesJobPayload[CrmCadencesJob],
    unknown,
    CrmCadencesJob
  >
}

export function getCrmTaskRemindersQueue(): Queue<
  CrmTaskRemindersJobPayload[CrmTaskRemindersJob],
  unknown,
  CrmTaskRemindersJob
> {
  if (!crmTaskRemindersQueue) {
    crmTaskRemindersQueue = new Queue(QueueName.CrmTaskReminders, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmTaskRemindersQueue as Queue<
    CrmTaskRemindersJobPayload[CrmTaskRemindersJob],
    unknown,
    CrmTaskRemindersJob
  >
}

/** CRM workflow system triggers: the no-response and contract scans. */
export function getCrmWorkflowTriggersQueue(): Queue<
  CrmWorkflowTriggersJobPayload[CrmWorkflowTriggersJob],
  unknown,
  CrmWorkflowTriggersJob
> {
  if (!crmWorkflowTriggersQueue) {
    crmWorkflowTriggersQueue = new Queue(QueueName.CrmWorkflowTriggers, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmWorkflowTriggersQueue as Queue<
    CrmWorkflowTriggersJobPayload[CrmWorkflowTriggersJob],
    unknown,
    CrmWorkflowTriggersJob
  >
}

/** Steel Agents: single attempt (a retry could repeat automatic writes). */
export function getSteelAgentsQueue(): Queue<
  SteelAgentsJobPayload[SteelAgentsJob],
  unknown,
  SteelAgentsJob
> {
  if (!steelAgentsQueue) {
    steelAgentsQueue = new Queue(QueueName.SteelAgents, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return steelAgentsQueue as Queue<
    SteelAgentsJobPayload[SteelAgentsJob],
    unknown,
    SteelAgentsJob
  >
}

/** Inbox housekeeping ticks (idempotent: deduped notices). */
export function getNotificationsQueue(): Queue<
  NotificationsJobPayload[NotificationsJob],
  unknown,
  NotificationsJob
> {
  if (!notificationsQueue) {
    notificationsQueue = new Queue(QueueName.Notifications, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return notificationsQueue as Queue<
    NotificationsJobPayload[NotificationsJob],
    unknown,
    NotificationsJob
  >
}

/** Global search reindex (nightly rebuild + on-demand per workspace). */
export function getSearchReindexQueue(): Queue<
  SearchReindexJobPayload[SearchReindexJob],
  unknown,
  SearchReindexJob
> {
  if (!searchReindexQueue) {
    searchReindexQueue = new Queue(QueueName.SearchReindex, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return searchReindexQueue as Queue<
    SearchReindexJobPayload[SearchReindexJob],
    unknown,
    SearchReindexJob
  >
}

/** Weekly Steel AI usage e-mail (tick + one job per workspace). */
export function getAiUsageWeeklyEmailQueue(): Queue<
  AiUsageWeeklyEmailJobPayload[AiUsageWeeklyEmailJob],
  unknown,
  AiUsageWeeklyEmailJob
> {
  if (!aiUsageWeeklyEmailQueue) {
    aiUsageWeeklyEmailQueue = new Queue(QueueName.AiUsageWeeklyEmail, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return aiUsageWeeklyEmailQueue as Queue<
    AiUsageWeeklyEmailJobPayload[AiUsageWeeklyEmailJob],
    unknown,
    AiUsageWeeklyEmailJob
  >
}

/** Ajustes › Exportações (run one export + daily prune of expired files). */
export function getWorkspaceExportQueue(): Queue<
  WorkspaceExportJobPayload[WorkspaceExportJob],
  unknown,
  WorkspaceExportJob
> {
  if (!workspaceExportQueue) {
    workspaceExportQueue = new Queue(QueueName.WorkspaceExport, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return workspaceExportQueue as Queue<
    WorkspaceExportJobPayload[WorkspaceExportJob],
    unknown,
    WorkspaceExportJob
  >
}

/** Workspace-level integrations (Slack notifications, waiting tick). */
export function getWorkspaceIntegrationsQueue(): Queue<
  WorkspaceIntegrationsJobPayload[WorkspaceIntegrationsJob],
  unknown,
  WorkspaceIntegrationsJob
> {
  if (!workspaceIntegrationsQueue) {
    workspaceIntegrationsQueue = new Queue(QueueName.WorkspaceIntegrations, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return workspaceIntegrationsQueue as Queue<
    WorkspaceIntegrationsJobPayload[WorkspaceIntegrationsJob],
    unknown,
    WorkspaceIntegrationsJob
  >
}

export function getCrmCampaignsQueue(): Queue<
  CrmCampaignsJobPayload[CrmCampaignsJob],
  unknown,
  CrmCampaignsJob
> {
  if (!crmCampaignsQueue) {
    crmCampaignsQueue = new Queue(QueueName.CrmCampaigns, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmCampaignsQueue as Queue<
    CrmCampaignsJobPayload[CrmCampaignsJob],
    unknown,
    CrmCampaignsJob
  >
}

export function getCrmWorkflowDelayQueue(): Queue<
  CrmWorkflowDelayJobPayload[CrmWorkflowDelayJob],
  unknown,
  CrmWorkflowDelayJob
> {
  if (!crmWorkflowDelayQueue) {
    crmWorkflowDelayQueue = new Queue(QueueName.CrmWorkflowDelay, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmWorkflowDelayQueue as Queue<
    CrmWorkflowDelayJobPayload[CrmWorkflowDelayJob],
    unknown,
    CrmWorkflowDelayJob
  >
}

export function getSitePostsQueue(): Queue<
  SitePostsJobPayload[SitePostsJob],
  unknown,
  SitePostsJob
> {
  if (!sitePostsQueue) {
    sitePostsQueue = new Queue(QueueName.SitePosts, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return sitePostsQueue as Queue<
    SitePostsJobPayload[SitePostsJob],
    unknown,
    SitePostsJob
  >
}

/**
 * Outbound webhooks (ADR 0036): 6 attempts, exponential backoff from 1 min
 * (1, 2, 4, 8 and 16 min between them). Deliveries keep their own log row,
 * so finished jobs are not kept around.
 */
export const WEBHOOK_DELIVERY_ATTEMPTS = 6
export const WEBHOOK_DELIVERY_BACKOFF_MS = 60_000

export function getWebhooksDeliveryQueue(): Queue<
  WebhooksDeliveryJobPayload[WebhooksDeliveryJob],
  unknown,
  WebhooksDeliveryJob
> {
  if (!webhooksDeliveryQueue) {
    webhooksDeliveryQueue = new Queue(QueueName.WebhooksDelivery, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        ...defaultJobOptions,
        attempts: WEBHOOK_DELIVERY_ATTEMPTS,
        backoff: { type: 'exponential', delay: WEBHOOK_DELIVERY_BACKOFF_MS },
      },
    })
  }
  return webhooksDeliveryQueue as Queue<
    WebhooksDeliveryJobPayload[WebhooksDeliveryJob],
    unknown,
    WebhooksDeliveryJob
  >
}

/** Steel AI eval runs: single attempt (a retry would pay the calls again). */
export function getAiEvalQueue(): Queue<
  AiEvalJobPayload[AiEvalJob],
  unknown,
  AiEvalJob
> {
  if (!aiEvalQueue) {
    aiEvalQueue = new Queue(QueueName.AiEval, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return aiEvalQueue as Queue<AiEvalJobPayload[AiEvalJob], unknown, AiEvalJob>
}

// Typed as a full record so a new queue without an entry fails the build.
const QUEUE_GETTERS: Record<QueueName, () => unknown> = {
  [QueueName.DataRetention]: getDataRetentionQueue,
  [QueueName.AccountLifecycle]: getAccountLifecycleQueue,
  [QueueName.DataExport]: getDataExportQueue,
  [QueueName.TrialLifecycle]: getTrialLifecycleQueue,
  [QueueName.WhatsappMedia]: getWhatsappMediaQueue,
  [QueueName.WhatsappAiReply]: getWhatsappAiReplyQueue,
  [QueueName.WhatsappSentiment]: getWhatsappSentimentQueue,
  [QueueName.WhatsappTranscription]: getWhatsappTranscriptionQueue,
  [QueueName.WhatsappBroadcast]: getWhatsappBroadcastQueue,
  [QueueName.WhatsappTemplateSync]: getWhatsappTemplateSyncQueue,
  [QueueName.WhatsappConversationLifecycle]:
    getWhatsappConversationLifecycleQueue,
  [QueueName.CrmScheduledSend]: getCrmScheduledSendQueue,
  [QueueName.CrmWorkflowSchedule]: getCrmWorkflowScheduleQueue,
  [QueueName.CrmCompetitorSync]: getCrmCompetitorSyncQueue,
  [QueueName.ApolloKeywordValidation]: getApolloKeywordValidationQueue,
  [QueueName.IntegrationStatusScan]: getIntegrationStatusScanQueue,
  [QueueName.CrmGoogleSync]: getCrmGoogleSyncQueue,
  [QueueName.CrmNotifications]: getCrmNotificationsQueue,
  [QueueName.CrmApolloImport]: getCrmApolloImportQueue,
  [QueueName.CrmCnpjEnrichment]: getCrmCnpjEnrichmentQueue,
  [QueueName.CrmSocialPostsTick]: getCrmSocialPostsTickQueue,
  [QueueName.CrmSocialPublish]: getCrmSocialPublishQueue,
  [QueueName.CrmProposalExpiry]: getCrmProposalExpiryQueue,
  [QueueName.Changelog]: getChangelogQueue,
  [QueueName.DatabaseBackup]: getDatabaseBackupQueue,
  [QueueName.StatusCollect]: getStatusCollectQueue,
  [QueueName.UsageRollup]: getUsageRollupQueue,
  [QueueName.ServicedeskSla]: getServicedeskSlaQueue,
  [QueueName.ServicedeskAi]: getServicedeskAiQueue,
  [QueueName.ServicedeskMail]: getServicedeskMailQueue,
  [QueueName.ServicedeskDigest]: getServicedeskDigestQueue,
  [QueueName.ServicedeskRecurring]: getServicedeskRecurringQueue,
  [QueueName.ServicedeskBilling]: getServicedeskBillingQueue,
  [QueueName.ServicedeskReports]: getServicedeskReportsQueue,
  [QueueName.ServicedeskRisk]: getServicedeskRiskQueue,
  [QueueName.ServicedeskInventory]: getServicedeskInventoryQueue,
  [QueueName.ServicedeskIntegrations]: getServicedeskIntegrationsQueue,
  [QueueName.CrmTaskReminders]: getCrmTaskRemindersQueue,
  [QueueName.CrmWorkflowTriggers]: getCrmWorkflowTriggersQueue,
  [QueueName.CrmCadences]: getCrmCadencesQueue,
  [QueueName.WhatsappAutomations]: getWhatsappAutomationsQueue,
  [QueueName.CrmHealth]: getCrmHealthQueue,
  [QueueName.CrmGoals]: getCrmGoalsQueue,
  [QueueName.CrmDeals]: getCrmDealsQueue,
  [QueueName.CrmDuplicates]: getCrmDuplicatesQueue,
  [QueueName.ServicedeskTaskReminders]: getServicedeskTaskRemindersQueue,
  [QueueName.SteelAgents]: getSteelAgentsQueue,
  [QueueName.Notifications]: getNotificationsQueue,
  [QueueName.SearchReindex]: getSearchReindexQueue,
  [QueueName.AiUsageWeeklyEmail]: getAiUsageWeeklyEmailQueue,
  [QueueName.WorkspaceExport]: getWorkspaceExportQueue,
  [QueueName.WorkspaceIntegrations]: getWorkspaceIntegrationsQueue,
  [QueueName.CrmCampaigns]: getCrmCampaignsQueue,
  [QueueName.CrmWorkflowDelay]: getCrmWorkflowDelayQueue,
  [QueueName.WhatsappButtonActions]: getWhatsappButtonActionsQueue,
  [QueueName.SatisfactionSurvey]: getSatisfactionSurveyQueue,
  [QueueName.QaReview]: getQaReviewQueue,
  [QueueName.SitePosts]: getSitePostsQueue,
  [QueueName.WebhooksDelivery]: getWebhooksDeliveryQueue,
  [QueueName.AiIndex]: getAiIndexQueue,
  [QueueName.AiEval]: getAiEvalQueue,
  [QueueName.PhoneCallAi]: getPhoneCallAiQueue,
  [QueueName.AiProactive]: getAiProactiveQueue,
  [QueueName.WhatsappArchive]: getWhatsappArchiveQueue,
  [QueueName.SendingDomains]: getSendingDomainsQueue,
  [QueueName.WhatsappMetaSpend]: getWhatsappMetaSpendQueue,
  [QueueName.CrmNewsletter]: getCrmNewsletterQueue,
  [QueueName.CrmNewsletterAutomation]: getCrmNewsletterAutomationQueue,
  [QueueName.WhatsappChatbot]: getWhatsappChatbotQueue,
  [QueueName.DocumentsPdf]: getDocumentsPdfQueue,
  [QueueName.DocumentsAi]: getDocumentsAiQueue,
  [QueueName.DocumentsExpiry]: getDocumentsExpiryQueue,
  [QueueName.CrmLeadInactivity]: getCrmLeadInactivityQueue,
  [QueueName.DocumentsAnalytics]: getDocumentsAnalyticsQueue,
  [QueueName.DocumentsLegacyImport]: getDocumentsLegacyImportQueue,
  [QueueName.SiteReferenceCapture]: getSiteReferenceCaptureQueue,
}

/** Resolves a queue singleton by name, for code that is generic over queues. */
export function getQueueByName(name: QueueName): Queue {
  return QUEUE_GETTERS[name]() as Queue
}

/**
 * Steel AI knowledge index (ADR 0037). Finished jobs are removed at once:
 * the debounce (`deduplication`) must never find an old completed job.
 */
export function getAiIndexQueue(): Queue<
  AiIndexJobPayload[AiIndexJob],
  unknown,
  AiIndexJob
> {
  if (!aiIndexQueue) {
    aiIndexQueue = new Queue(QueueName.AiIndex, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        ...defaultJobOptions,
        removeOnComplete: true,
        removeOnFail: { age: 60 * 60 * 24 * 7, count: 1000 },
      },
    })
  }
  return aiIndexQueue as Queue<
    AiIndexJobPayload[AiIndexJob],
    unknown,
    AiIndexJob
  >
}

/** PABX call recordings: transcription + summary (ADR 0043). */
export function getPhoneCallAiQueue(): Queue<
  PhoneCallAiJobPayload[PhoneCallAiJob],
  unknown,
  PhoneCallAiJob
> {
  if (!phoneCallAiQueue) {
    phoneCallAiQueue = new Queue(QueueName.PhoneCallAi, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return phoneCallAiQueue as Queue<
    PhoneCallAiJobPayload[PhoneCallAiJob],
    unknown,
    PhoneCallAiJob
  >
}

/** Proactive AI ticks (ADR 0040). One attempt: the next tick redoes it. */
export function getAiProactiveQueue(): Queue<
  AiProactiveJobPayload[AiProactiveJob],
  unknown,
  AiProactiveJob
> {
  if (!aiProactiveQueue) {
    aiProactiveQueue = new Queue(QueueName.AiProactive, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: { age: 60 * 60 * 24 * 7, count: 200 },
        removeOnFail: { age: 60 * 60 * 24 * 7 },
        attempts: 1,
      },
    })
  }
  return aiProactiveQueue as Queue<
    AiProactiveJobPayload[AiProactiveJob],
    unknown,
    AiProactiveJob
  >
}

/** WhatsApp archive for banks (ADR 0052). Attempts like the backups (3). */
export function getWhatsappArchiveQueue(): Queue<
  WhatsappArchiveJobPayload[WhatsappArchiveJob],
  unknown,
  WhatsappArchiveJob
> {
  if (!whatsappArchiveQueue) {
    whatsappArchiveQueue = new Queue(QueueName.WhatsappArchive, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappArchiveQueue as Queue<
    WhatsappArchiveJobPayload[WhatsappArchiveJob],
    unknown,
    WhatsappArchiveJob
  >
}

/** Sending domains (ADR 0054). One attempt: the next tick redoes it. */
export function getSendingDomainsQueue(): Queue<
  SendingDomainsJobPayload[SendingDomainsJob],
  unknown,
  SendingDomainsJob
> {
  if (!sendingDomainsQueue) {
    sendingDomainsQueue = new Queue(QueueName.SendingDomains, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: { age: 60 * 60 * 24 * 7, count: 200 },
        removeOnFail: { age: 60 * 60 * 24 * 7 },
        attempts: 1,
      },
    })
  }
  return sendingDomainsQueue as Queue<
    SendingDomainsJobPayload[SendingDomainsJob],
    unknown,
    SendingDomainsJob
  >
}

let whatsappMetaSpendQueue: Queue | null = null

/**
 * zap-spend-cap (ADR 0064): the 15-minute Meta spend refresh. One attempt:
 * the next tick redoes it.
 */
export function getWhatsappMetaSpendQueue(): Queue<
  WhatsappMetaSpendJobPayload[WhatsappMetaSpendJob],
  unknown,
  WhatsappMetaSpendJob
> {
  if (!whatsappMetaSpendQueue) {
    whatsappMetaSpendQueue = new Queue(QueueName.WhatsappMetaSpend, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        removeOnComplete: { age: 60 * 60 * 24 * 7, count: 200 },
        removeOnFail: { age: 60 * 60 * 24 * 7 },
        attempts: 1,
      },
    })
  }
  return whatsappMetaSpendQueue as Queue<
    WhatsappMetaSpendJobPayload[WhatsappMetaSpendJob],
    unknown,
    WhatsappMetaSpendJob
  >
}

let crmNewsletterQueue: Queue | null = null

/** CRM newsletter issues (ADR 0054): tick + batch dispatch. */
export function getCrmNewsletterQueue(): Queue<
  CrmNewsletterJobPayload[CrmNewsletterJob],
  unknown,
  CrmNewsletterJob
> {
  if (!crmNewsletterQueue) {
    crmNewsletterQueue = new Queue(QueueName.CrmNewsletter, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmNewsletterQueue as Queue<
    CrmNewsletterJobPayload[CrmNewsletterJob],
    unknown,
    CrmNewsletterJob
  >
}

let crmNewsletterAutomationQueue: Queue | null = null

/** Newsletter welcome series + re-engagement (newsletter2, nl2-automation). */
export function getCrmNewsletterAutomationQueue(): Queue<
  CrmNewsletterAutomationJobPayload[CrmNewsletterAutomationJob],
  unknown,
  CrmNewsletterAutomationJob
> {
  if (!crmNewsletterAutomationQueue) {
    crmNewsletterAutomationQueue = new Queue(
      QueueName.CrmNewsletterAutomation,
      { connection: getQueueConnection(), defaultJobOptions },
    )
  }
  return crmNewsletterAutomationQueue as Queue<
    CrmNewsletterAutomationJobPayload[CrmNewsletterAutomationJob],
    unknown,
    CrmNewsletterAutomationJob
  >
}

let whatsappChatbotQueue: Queue | null = null

/** Chatbot flow steps (Z2). */
export function getWhatsappChatbotQueue(): Queue<
  WhatsappChatbotJobPayload[WhatsappChatbotJob],
  unknown,
  WhatsappChatbotJob
> {
  if (!whatsappChatbotQueue) {
    whatsappChatbotQueue = new Queue(QueueName.WhatsappChatbot, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return whatsappChatbotQueue as Queue<
    WhatsappChatbotJobPayload[WhatsappChatbotJob],
    unknown,
    WhatsappChatbotJob
  >
}

/**
 * documents-pdf (ADR 0063). One attempt: a failed render is marked FAILED and
 * the user asks again; a blind retry would only relaunch Chromium.
 */
export function getDocumentsPdfQueue(): Queue<
  DocumentsPdfJobPayload[DocumentsPdfJob],
  unknown,
  DocumentsPdfJob
> {
  if (!documentsPdfQueue) {
    documentsPdfQueue = new Queue(QueueName.DocumentsPdf, {
      connection: getQueueConnection(),
      defaultJobOptions: { ...defaultJobOptions, attempts: 1 },
    })
  }
  return documentsPdfQueue as Queue<
    DocumentsPdfJobPayload[DocumentsPdfJob],
    unknown,
    DocumentsPdfJob
  >
}

/** AI import of CRM > Documentos (ADR 0063): one job per import. */
export function getDocumentsAiQueue(): Queue<
  DocumentsAiJobPayload[DocumentsAiJob],
  unknown,
  DocumentsAiJob
> {
  if (!documentsAiQueue) {
    documentsAiQueue = new Queue(QueueName.DocumentsAi, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return documentsAiQueue as Queue<
    DocumentsAiJobPayload[DocumentsAiJob],
    unknown,
    DocumentsAiJob
  >
}

let crmLeadInactivityQueue: Queue | null = null

export function getCrmLeadInactivityQueue(): Queue<
  CrmLeadInactivityJobPayload[CrmLeadInactivityJob],
  unknown,
  CrmLeadInactivityJob
> {
  if (!crmLeadInactivityQueue) {
    crmLeadInactivityQueue = new Queue(QueueName.CrmLeadInactivity, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return crmLeadInactivityQueue as Queue<
    CrmLeadInactivityJobPayload[CrmLeadInactivityJob],
    unknown,
    CrmLeadInactivityJob
  >
}

let documentsExpiryQueue: Queue | null = null

/** documents backend (ADR 0063): daily expiry of sent documents. */
export function getDocumentsExpiryQueue(): Queue<
  DocumentsExpiryJobPayload[DocumentsExpiryJob],
  unknown,
  DocumentsExpiryJob
> {
  if (!documentsExpiryQueue) {
    documentsExpiryQueue = new Queue(QueueName.DocumentsExpiry, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return documentsExpiryQueue as Queue<
    DocumentsExpiryJobPayload[DocumentsExpiryJob],
    unknown,
    DocumentsExpiryJob
  >
}

let documentsAnalyticsQueue: Queue | null = null

/**
 * Reading analytics flush of the documents (ADR 0063). One attempt and no
 * backoff: the next minute retries anyway, and the batch waits in Redis.
 */
export function getDocumentsAnalyticsQueue(): Queue<
  DocumentsAnalyticsJobPayload[DocumentsAnalyticsJob],
  unknown,
  DocumentsAnalyticsJob
> {
  if (!documentsAnalyticsQueue) {
    documentsAnalyticsQueue = new Queue(QueueName.DocumentsAnalytics, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        ...defaultJobOptions,
        attempts: 1,
        removeOnComplete: { age: 60 * 60, count: 100 },
      },
    })
  }
  return documentsAnalyticsQueue as Queue<
    DocumentsAnalyticsJobPayload[DocumentsAnalyticsJob],
    unknown,
    DocumentsAnalyticsJob
  >
}

let documentsLegacyImportQueue: Queue | null = null

/** Legacy proposals → documents (ADR 0063): boot run + one job per workspace. */
export function getDocumentsLegacyImportQueue(): Queue<
  DocumentsLegacyImportJobPayload[DocumentsLegacyImportJob],
  unknown,
  DocumentsLegacyImportJob
> {
  if (!documentsLegacyImportQueue) {
    documentsLegacyImportQueue = new Queue(QueueName.DocumentsLegacyImport, {
      connection: getQueueConnection(),
      defaultJobOptions,
    })
  }
  return documentsLegacyImportQueue as Queue<
    DocumentsLegacyImportJobPayload[DocumentsLegacyImportJob],
    unknown,
    DocumentsLegacyImportJob
  >
}

/**
 * site-reference-capture: one attempt, the caller (the site generation)
 * decides what to do with a failed link; a blind retry would relaunch Chromium.
 */
export function getSiteReferenceCaptureQueue(): Queue<
  SiteReferenceCaptureJobPayload[SiteReferenceCaptureJob],
  unknown,
  SiteReferenceCaptureJob
> {
  if (!siteReferenceCaptureQueue) {
    siteReferenceCaptureQueue = new Queue(QueueName.SiteReferenceCapture, {
      connection: getQueueConnection(),
      defaultJobOptions: {
        ...defaultJobOptions,
        attempts: 1,
        removeOnComplete: { age: 60 * 15, count: 100 },
      },
    })
  }
  return siteReferenceCaptureQueue as Queue<
    SiteReferenceCaptureJobPayload[SiteReferenceCaptureJob],
    unknown,
    SiteReferenceCaptureJob
  >
}
