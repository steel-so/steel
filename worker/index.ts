import { type Job, Worker } from 'bullmq'
import { processTrialLifecycle } from '@/src/lib/queue/processors/trial-lifecycle'
import { logger } from '../lib/axiom/logger'
import {
  AXIOM_TRACES_DATASET,
  AXIOM_TRACES_TOKEN,
  TRACES_SAMPLE_RATE,
} from '../lib/env/server'
import '../src/lib/crm-communication-block/timeline-subscriber'
import { createJobTracing, installJobContext } from '../lib/otel/job-tracing'
import { runWithTimelineContext } from '../src/lib/crm-timeline/context'
import { timelineContextFromJob } from '../src/lib/crm-timeline/request-origin'
import { getQueueConnection } from '../src/lib/queue/connection'
import { scheduleDocumentsPdfJobs } from '../src/lib/queue/documents-pdf'
import { createJobFailureAlarm } from '../src/lib/queue/failure-alarm'
import {
  type JobFailureListener,
  startJobFailureListener,
} from '../src/lib/queue/failure-listener'
import { QueueName } from '../src/lib/queue/jobs'
import { processAccountLifecycle } from '../src/lib/queue/processors/account-lifecycle'
import { processAiEval } from '../src/lib/queue/processors/ai-eval'
import { processAiIndex } from '../src/lib/queue/processors/ai-index'
import { processAiProactive } from '../src/lib/queue/processors/ai-proactive'
import { processAiUsageWeeklyEmail } from '../src/lib/queue/processors/ai-usage-weekly-email'
import { processApolloKeywordValidation } from '../src/lib/queue/processors/apollo-keyword-validation'
import { processChangelog } from '../src/lib/queue/processors/changelog'
import { processCrmApolloImport } from '../src/lib/queue/processors/crm-apollo-import'
import { processCrmCadences } from '../src/lib/queue/processors/crm-cadences'
import { processCrmCampaigns } from '../src/lib/queue/processors/crm-campaigns'
import { processCrmCnpjEnrichment } from '../src/lib/queue/processors/crm-cnpj-enrichment'
import { processCrmCompetitorSync } from '../src/lib/queue/processors/crm-competitor-sync'
import { processCrmDeals } from '../src/lib/queue/processors/crm-deals'
import { processCrmDuplicates } from '../src/lib/queue/processors/crm-duplicates'
import { processCrmGoals } from '../src/lib/queue/processors/crm-goals'
import { processCrmGoogleSync } from '../src/lib/queue/processors/crm-google-sync'
import { processCrmHealth } from '../src/lib/queue/processors/crm-health'
import { processCrmLeadInactivity } from '../src/lib/queue/processors/crm-lead-inactivity'
import { processCrmNewsletter } from '../src/lib/queue/processors/crm-newsletter'
import { processCrmNewsletterAutomation } from '../src/lib/queue/processors/crm-newsletter-automation'
import { processCrmNotifications } from '../src/lib/queue/processors/crm-notifications'
import { processCrmProposalExpiry } from '../src/lib/queue/processors/crm-proposal-expiry'
import { processCrmScheduledSend } from '../src/lib/queue/processors/crm-scheduled-send'
import { processCrmSocialPostsTick } from '../src/lib/queue/processors/crm-social-posts-tick'
import { processCrmSocialPublish } from '../src/lib/queue/processors/crm-social-publish'
import { processCrmTaskReminders } from '../src/lib/queue/processors/crm-task-reminders'
import { processCrmWorkflowDelay } from '../src/lib/queue/processors/crm-workflow-delay'
import { processCrmWorkflowSchedule } from '../src/lib/queue/processors/crm-workflow-schedule'
import { processCrmWorkflowTriggers } from '../src/lib/queue/processors/crm-workflow-triggers'
import { processDataExport } from '../src/lib/queue/processors/data-export'
import { processDataRetention } from '../src/lib/queue/processors/data-retention'
import { processDatabaseBackup } from '../src/lib/queue/processors/database-backup'
import { processDocumentsAi } from '../src/lib/queue/processors/documents-ai'
import { processDocumentsAnalytics } from '../src/lib/queue/processors/documents-analytics'
import { processDocumentsExpiry } from '../src/lib/queue/processors/documents-expiry'
import { processDocumentsLegacyImport } from '../src/lib/queue/processors/documents-legacy-import'
import { processDocumentsPdf } from '../src/lib/queue/processors/documents-pdf'
import { processIntegrationStatusScan } from '../src/lib/queue/processors/integration-status-scan'
import { processNotifications } from '../src/lib/queue/processors/notifications'
import { processPhoneCallAi } from '../src/lib/queue/processors/phone-call-ai'
import { processQaReview } from '../src/lib/queue/processors/qa-review'
import { processSatisfactionSurvey } from '../src/lib/queue/processors/satisfaction-survey'
import { processSearchReindex } from '../src/lib/queue/processors/search-reindex'
import { processSendingDomains } from '../src/lib/queue/processors/sending-domains'
import { processServicedeskAi } from '../src/lib/queue/processors/servicedesk-ai'
import { processServicedeskBilling } from '../src/lib/queue/processors/servicedesk-billing'
import { processServicedeskDigest } from '../src/lib/queue/processors/servicedesk-digest'
import { processServicedeskIntegrations } from '../src/lib/queue/processors/servicedesk-integrations'
import { processServicedeskInventory } from '../src/lib/queue/processors/servicedesk-inventory'
import { processServicedeskMail } from '../src/lib/queue/processors/servicedesk-mail'
import { processServicedeskRecurring } from '../src/lib/queue/processors/servicedesk-recurring'
import { processServicedeskReports } from '../src/lib/queue/processors/servicedesk-reports'
import { processServicedeskRisk } from '../src/lib/queue/processors/servicedesk-risk'
import { processServicedeskSla } from '../src/lib/queue/processors/servicedesk-sla'
import { processServicedeskTaskReminders } from '../src/lib/queue/processors/servicedesk-task-reminders'
import { processSitePosts } from '../src/lib/queue/processors/site-posts'
import { processSiteReferenceCapture } from '../src/lib/queue/processors/site-reference-capture'
import { processStatusCollect } from '../src/lib/queue/processors/status-collect'
import { processSteelAgents } from '../src/lib/queue/processors/steel-agents'
import { processUsageRollup } from '../src/lib/queue/processors/usage-rollup'
import { processWebhooksDelivery } from '../src/lib/queue/processors/webhooks-delivery'
import { processWhatsappAiReply } from '../src/lib/queue/processors/whatsapp-ai-reply'
import { processWhatsappArchive } from '../src/lib/queue/processors/whatsapp-archive'
import { processWhatsappAutomations } from '../src/lib/queue/processors/whatsapp-automations'
import { processWhatsappBroadcast } from '../src/lib/queue/processors/whatsapp-broadcast'
import { processWhatsappButtonActions } from '../src/lib/queue/processors/whatsapp-button-actions'
import { processWhatsappChatbot } from '../src/lib/queue/processors/whatsapp-chatbot'
import { processWhatsappConversationLifecycle } from '../src/lib/queue/processors/whatsapp-conversation-lifecycle'
import { processWhatsappMedia } from '../src/lib/queue/processors/whatsapp-media'
import { processWhatsappMetaSpend } from '../src/lib/queue/processors/whatsapp-meta-spend'
import { processWhatsappSentiment } from '../src/lib/queue/processors/whatsapp-sentiment'
import { processWhatsappTranscription } from '../src/lib/queue/processors/whatsapp-transcription'
import { processWorkspaceExport } from '../src/lib/queue/processors/workspace-export'
import { processWorkspaceIntegrations } from '../src/lib/queue/processors/workspace-integrations'
import '../src/lib/zod-locale'
import {
  enqueueDocumentsLegacyImport,
  scheduleAiIndexJobs,
  scheduleAiProactiveJobs,
  scheduleAiUsageWeeklyEmailJobs,
  scheduleApolloKeywordValidationJobs,
  scheduleCrmCadencesJobs,
  scheduleCrmCampaignsJobs,
  scheduleCrmCompetitorSyncJobs,
  scheduleCrmDealsJobs,
  scheduleCrmDuplicatesJobs,
  scheduleCrmGoalsJobs,
  scheduleCrmGoogleSyncJobs,
  scheduleCrmHealthJobs,
  scheduleCrmLeadInactivityJobs,
  scheduleCrmNewsletterAutomationJobs,
  scheduleCrmNewsletterJobs,
  scheduleCrmNotificationsJobs,
  scheduleCrmScheduledSendJobs,
  scheduleCrmSocialPostsTickJobs,
  scheduleCrmTaskRemindersJobs,
  scheduleCrmWorkflowScheduleJobs,
  scheduleCrmWorkflowTriggersJobs,
  scheduleDatabaseBackupJobs,
  scheduleDataRetentionJobs,
  scheduleDocumentsAnalyticsJobs,
  scheduleDocumentsExpiryJobs,
  scheduleIntegrationStatusScanJobs,
  scheduleNotificationsJobs,
  scheduleSearchReindexJobs,
  scheduleSendingDomainsJobs,
  scheduleServicedeskBillingJobs,
  scheduleServicedeskDigestJobs,
  scheduleServicedeskIntegrationsJobs,
  scheduleServicedeskInventoryJobs,
  scheduleServicedeskMailJobs,
  scheduleServicedeskRecurringJobs,
  scheduleServicedeskReportsJobs,
  scheduleServicedeskRiskJobs,
  scheduleServicedeskSlaJobs,
  scheduleServicedeskTaskRemindersJobs,
  scheduleSitePostsJobs,
  scheduleStatusCollectJobs,
  scheduleSteelAgentsJobs,
  scheduleTrialLifecycleJobs,
  scheduleUsageRollupJobs,
  scheduleWhatsappArchiveJobs,
  scheduleWhatsappAutomationsJobs,
  scheduleWhatsappBroadcastJobs,
  scheduleWhatsappConversationLifecycleJobs,
  scheduleWhatsappMetaSpendJobs,
  scheduleWorkspaceExportJobs,
  scheduleWorkspaceIntegrationsJobs,
  unscheduleCrmProposalExpiryJobs,
} from '../src/lib/queue/scheduler'
import { closeWorkerResources } from '../src/lib/queue/worker-shutdown'
import { startVoiceAgentServer } from './voice-agent-server'

const workers: Worker[] = []
// One alarm shared by every Worker and the QueueEvents backstop, so its
// dedup ledger sees both reports of the same death.
const failureAlarm = createJobFailureAlarm()
let failureListener: JobFailureListener | null = null
// IVR voice attendant (ADR 0046): AudioSocket server, off without a port.
let voiceAgentServer: Awaited<ReturnType<typeof startVoiceAgentServer>> = null

type Processor = (job: Job) => Promise<unknown>

// One trace per job, shipped to Axiom. Without AXIOM_TRACES_TOKEN `wrap`
// returns the processor untouched and nothing is exported.
installJobContext()
const tracing = createJobTracing({
  token: AXIOM_TRACES_TOKEN,
  dataset: AXIOM_TRACES_DATASET,
  sampleRate: TRACES_SAMPLE_RATE,
})

function registerWorker(
  name: QueueName,
  processor: Processor,
  options: { concurrency?: number } = {},
): Worker {
  const traced = tracing.wrap(name, processor)
  // Every write of a job is attributed to an automation named after its queue.
  const inTimelineScope: Processor = (job) =>
    runWithTimelineContext(timelineContextFromJob(name, job.id), () =>
      traced(job),
    )
  const worker = new Worker(name, inTimelineScope, {
    connection: getQueueConnection(),
    ...(options.concurrency ? { concurrency: options.concurrency } : {}),
  })

  worker.on('completed', (job) => {
    // Repeatable ticks (every minute or so) already log their own result
    // when they did work; one more line per run was most of the volume.
    if (job.repeatJobKey) return
    logger.info('queue.job.completed', {
      component: 'Worker',
      queue: name,
      jobName: job.name,
      jobId: job.id,
      durationMs:
        job.finishedOn && job.processedOn
          ? job.finishedOn - job.processedOn
          : undefined,
    })
  })

  // Logs every failed attempt and raises `queue.job.exhausted` (and the
  // #alerts post) once BullMQ gives up on the job. That includes a job that
  // exceeded `maxStalledCount`: BullMQ fails it on its next pickup with an
  // UnrecoverableError, which arrives here as reason `stalled`.
  worker.on('failed', (job, err) => {
    failureAlarm.workerFailed(name, job, err)
  })

  // A stall that BullMQ requeues: a warning, never the alarm.
  worker.on('stalled', (jobId) => {
    failureAlarm.stalled(name, jobId)
  })

  worker.on('error', (err) => {
    logger.error('queue.worker.error', {
      component: 'Worker',
      queue: name,
      message: err.message,
      stack: err.stack,
    })
  })

  return worker
}

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  logger.info('queue.worker.shutdown_start', {
    component: 'Worker',
    signal,
  })

  try {
    // Stop taking new calls; ones in progress end with the process (the
    // dialplan then sends the caller to a person).
    voiceAgentServer?.close()
    await closeWorkerResources({ workers, failureListener, failureAlarm })
    // Flush the spans still buffered for Axiom before the process goes away.
    await tracing.shutdown()
  } catch (err) {
    const e = err as Error
    logger.error('queue.worker.shutdown_error', {
      component: 'Worker',
      message: e.message,
      stack: e.stack,
    })
    await logger.flush()
    process.exit(1)
  }

  process.exit(0)
}

async function main(): Promise<void> {
  workers.push(registerWorker(QueueName.DataRetention, processDataRetention))
  workers.push(
    registerWorker(QueueName.AccountLifecycle, processAccountLifecycle),
  )
  workers.push(registerWorker(QueueName.DataExport, processDataExport))
  workers.push(registerWorker(QueueName.TrialLifecycle, processTrialLifecycle))
  workers.push(registerWorker(QueueName.WhatsappMedia, processWhatsappMedia))
  workers.push(
    registerWorker(QueueName.WhatsappAiReply, processWhatsappAiReply),
  )
  workers.push(
    registerWorker(QueueName.WhatsappSentiment, processWhatsappSentiment),
  )
  workers.push(
    registerWorker(
      QueueName.WhatsappTranscription,
      processWhatsappTranscription,
      { concurrency: 3 },
    ),
  )
  workers.push(
    registerWorker(QueueName.WhatsappBroadcast, processWhatsappBroadcast),
  )
  workers.push(
    registerWorker(
      QueueName.WhatsappConversationLifecycle,
      processWhatsappConversationLifecycle,
    ),
  )
  workers.push(
    registerWorker(QueueName.CrmScheduledSend, processCrmScheduledSend),
  )
  workers.push(registerWorker(QueueName.CrmCampaigns, processCrmCampaigns))
  workers.push(registerWorker(QueueName.SitePosts, processSitePosts))
  workers.push(
    registerWorker(QueueName.CrmWorkflowDelay, processCrmWorkflowDelay),
  )
  workers.push(
    registerWorker(
      QueueName.WhatsappButtonActions,
      processWhatsappButtonActions,
    ),
  )
  workers.push(
    registerWorker(QueueName.SatisfactionSurvey, processSatisfactionSurvey),
  )
  workers.push(registerWorker(QueueName.QaReview, processQaReview))
  // AI import: minutes of waiting on the provider each, so a few at once.
  workers.push(
    registerWorker(QueueName.DocumentsAi, processDocumentsAi, {
      concurrency: 3,
    }),
  )
  workers.push(
    registerWorker(QueueName.CrmWorkflowSchedule, processCrmWorkflowSchedule),
  )
  workers.push(
    registerWorker(QueueName.CrmCompetitorSync, processCrmCompetitorSync),
  )
  workers.push(
    registerWorker(
      QueueName.ApolloKeywordValidation,
      processApolloKeywordValidation,
    ),
  )
  workers.push(registerWorker(QueueName.CrmGoogleSync, processCrmGoogleSync))
  workers.push(
    registerWorker(
      QueueName.IntegrationStatusScan,
      processIntegrationStatusScan,
    ),
    registerWorker(QueueName.CrmNotifications, processCrmNotifications),
  )
  workers.push(
    registerWorker(QueueName.CrmApolloImport, processCrmApolloImport),
    registerWorker(QueueName.CrmCnpjEnrichment, processCrmCnpjEnrichment),
  )
  workers.push(
    registerWorker(QueueName.CrmProposalExpiry, processCrmProposalExpiry),
  )
  workers.push(
    registerWorker(QueueName.CrmSocialPostsTick, processCrmSocialPostsTick),
  )
  workers.push(
    registerWorker(QueueName.CrmSocialPublish, processCrmSocialPublish),
  )
  workers.push(registerWorker(QueueName.Changelog, processChangelog))
  workers.push(registerWorker(QueueName.DatabaseBackup, processDatabaseBackup))
  workers.push(registerWorker(QueueName.StatusCollect, processStatusCollect))
  workers.push(registerWorker(QueueName.UsageRollup, processUsageRollup))
  workers.push(registerWorker(QueueName.ServicedeskSla, processServicedeskSla))
  workers.push(registerWorker(QueueName.ServicedeskAi, processServicedeskAi))
  workers.push(
    registerWorker(QueueName.ServicedeskMail, processServicedeskMail),
    registerWorker(QueueName.ServicedeskDigest, processServicedeskDigest),
    registerWorker(QueueName.ServicedeskRecurring, processServicedeskRecurring),
    registerWorker(QueueName.ServicedeskBilling, processServicedeskBilling),
    registerWorker(QueueName.ServicedeskReports, processServicedeskReports),
    registerWorker(QueueName.ServicedeskRisk, processServicedeskRisk),
    registerWorker(QueueName.ServicedeskInventory, processServicedeskInventory),
    registerWorker(
      QueueName.ServicedeskIntegrations,
      processServicedeskIntegrations,
    ),
    registerWorker(
      QueueName.ServicedeskTaskReminders,
      processServicedeskTaskReminders,
    ),
  )
  workers.push(
    registerWorker(QueueName.CrmTaskReminders, processCrmTaskReminders),
  )
  workers.push(
    registerWorker(QueueName.CrmWorkflowTriggers, processCrmWorkflowTriggers),
  )
  workers.push(registerWorker(QueueName.CrmCadences, processCrmCadences))
  workers.push(
    registerWorker(QueueName.WhatsappAutomations, processWhatsappAutomations),
  )
  workers.push(registerWorker(QueueName.CrmHealth, processCrmHealth))
  workers.push(registerWorker(QueueName.CrmGoals, processCrmGoals))
  workers.push(registerWorker(QueueName.CrmDeals, processCrmDeals))
  workers.push(registerWorker(QueueName.CrmDuplicates, processCrmDuplicates))
  workers.push(registerWorker(QueueName.SteelAgents, processSteelAgents))
  workers.push(registerWorker(QueueName.Notifications, processNotifications))
  workers.push(registerWorker(QueueName.SearchReindex, processSearchReindex))
  workers.push(registerWorker(QueueName.AiIndex, processAiIndex))
  workers.push(registerWorker(QueueName.PhoneCallAi, processPhoneCallAi))
  workers.push(registerWorker(QueueName.AiProactive, processAiProactive))
  workers.push(
    registerWorker(QueueName.AiUsageWeeklyEmail, processAiUsageWeeklyEmail),
  )
  workers.push(
    registerWorker(QueueName.WorkspaceExport, processWorkspaceExport),
    registerWorker(
      QueueName.WorkspaceIntegrations,
      processWorkspaceIntegrations,
    ),
  )
  workers.push(
    // Customer endpoints answer slowly (10 s timeout): deliver in parallel.
    registerWorker(QueueName.WebhooksDelivery, processWebhooksDelivery, {
      concurrency: 10,
    }),
  )
  workers.push(registerWorker(QueueName.AiEval, processAiEval))
  workers.push(
    registerWorker(QueueName.WhatsappArchive, processWhatsappArchive),
  )
  workers.push(registerWorker(QueueName.SendingDomains, processSendingDomains))
  // zap-spend-cap (ADR 0064): Meta spend of capped numbers.
  workers.push(
    registerWorker(QueueName.WhatsappMetaSpend, processWhatsappMetaSpend),
  )
  workers.push(registerWorker(QueueName.CrmNewsletter, processCrmNewsletter))
  workers.push(
    registerWorker(
      QueueName.CrmNewsletterAutomation,
      processCrmNewsletterAutomation,
    ),
  )
  // Concurrency 1 (default): a session's steps never run in parallel.
  workers.push(
    registerWorker(QueueName.WhatsappChatbot, processWhatsappChatbot),
  )
  // documents-pdf: one Chromium at a time keeps the small server's RAM in
  // check (each render launches and closes its own browser).
  workers.push(
    registerWorker(QueueName.DocumentsPdf, processDocumentsPdf, {
      concurrency: 1,
    }),
  )
  // site-reference-capture: also one Chromium at a time (45 s budget per job).
  workers.push(
    registerWorker(
      QueueName.SiteReferenceCapture,
      processSiteReferenceCapture,
      {
        concurrency: 1,
      },
    ),
  )
  workers.push(
    registerWorker(QueueName.DocumentsExpiry, processDocumentsExpiry),
    registerWorker(QueueName.CrmLeadInactivity, processCrmLeadInactivity),
    registerWorker(QueueName.DocumentsAnalytics, processDocumentsAnalytics),
  )
  // Concurrency 1 (default): one workspace migrates at a time.
  workers.push(
    registerWorker(
      QueueName.DocumentsLegacyImport,
      processDocumentsLegacyImport,
    ),
  )

  failureListener = startJobFailureListener(
    workers.map((w) => w.name as QueueName),
    { alarm: failureAlarm, connection: getQueueConnection() },
  )

  await scheduleDataRetentionJobs()
  await scheduleTrialLifecycleJobs()
  await scheduleCrmScheduledSendJobs()
  await scheduleCrmWorkflowScheduleJobs()
  await scheduleCrmCompetitorSyncJobs()
  await scheduleApolloKeywordValidationJobs()
  await scheduleCrmGoogleSyncJobs()
  await scheduleIntegrationStatusScanJobs()
  await scheduleCrmNotificationsJobs()
  await unscheduleCrmProposalExpiryJobs()
  await scheduleCrmSocialPostsTickJobs()
  await scheduleWhatsappBroadcastJobs()
  await scheduleWhatsappConversationLifecycleJobs()
  await scheduleDatabaseBackupJobs()
  await scheduleStatusCollectJobs()
  await scheduleUsageRollupJobs()
  await scheduleServicedeskSlaJobs()
  await scheduleServicedeskMailJobs()
  await scheduleServicedeskDigestJobs()
  await scheduleServicedeskRecurringJobs()
  await scheduleServicedeskBillingJobs()
  await scheduleServicedeskReportsJobs()
  await scheduleServicedeskRiskJobs()
  await scheduleServicedeskInventoryJobs()
  await scheduleServicedeskIntegrationsJobs()
  await scheduleCrmTaskRemindersJobs()
  await scheduleCrmWorkflowTriggersJobs()
  await scheduleCrmCadencesJobs()
  await scheduleWhatsappAutomationsJobs()
  await scheduleCrmHealthJobs()
  await scheduleCrmGoalsJobs()
  await scheduleCrmDealsJobs()
  await scheduleCrmDuplicatesJobs()
  await scheduleServicedeskTaskRemindersJobs()
  await scheduleSteelAgentsJobs()
  await scheduleNotificationsJobs()
  await scheduleSearchReindexJobs()
  await scheduleAiIndexJobs()
  await scheduleAiProactiveJobs()
  await scheduleAiUsageWeeklyEmailJobs()
  await scheduleWorkspaceExportJobs()
  await scheduleWorkspaceIntegrationsJobs()
  await scheduleCrmCampaignsJobs()
  await scheduleSitePostsJobs()
  await scheduleWhatsappArchiveJobs()
  await scheduleSendingDomainsJobs()
  await scheduleWhatsappMetaSpendJobs()
  await scheduleCrmNewsletterJobs()
  await scheduleCrmNewsletterAutomationJobs()
  await scheduleDocumentsPdfJobs()
  await scheduleDocumentsExpiryJobs()
  await scheduleCrmLeadInactivityJobs()
  await scheduleDocumentsAnalyticsJobs()
  await enqueueDocumentsLegacyImport()
  voiceAgentServer = await startVoiceAgentServer()

  logger.info('queue.worker.started', {
    component: 'Worker',
    queues: workers.map((w) => w.name),
  })

  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

main().catch(async (err) => {
  const e = err as Error
  logger.error('queue.worker.bootstrap_error', {
    component: 'Worker',
    message: e.message,
    stack: e.stack,
  })
  await logger.flush()
  process.exit(1)
})
