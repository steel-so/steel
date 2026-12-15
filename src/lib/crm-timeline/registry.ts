import {
  contractSource,
  documentEventSource,
  opportunitySource,
  proposalPresentationSource,
  proposalSource,
  proposalViewSource,
} from './sources/commercial'
import {
  emailOptOutSource,
  mergeUndoSource,
  whatsappBlockSource,
} from './sources/comms'
import {
  emailMessageSource,
  whatsappConversationSource,
} from './sources/conversation'
import { eventTableSource } from './sources/event-table'
import {
  cadenceSource,
  formSubmissionSource,
  leadCaptureSource,
  leadClosingSource,
  leadContactSource,
  leadIntentSignalSource,
  leadScoreSource,
} from './sources/lead'
import { leadStageEventSource } from './sources/lead-stage'
import {
  broadcastSource,
  campaignConversionSource,
  campaignRecipientSource,
  emailCampaignRecipientSource,
  mailingListSource,
  newsletterSource,
} from './sources/marketing'
import type { TimelineSource } from './sources/shared'

/**
 * Every source of the timeline. A new source table is one entry here (and
 * its adapter): the merge, pagination, filters, export and UI need nothing.
 * Wire a table that another branch adds (lead stage events, customers,
 * score signals...) by appending an adapter in `sources/`.
 */
export const TIMELINE_SOURCES: TimelineSource[] = [
  eventTableSource,
  leadCaptureSource,
  formSubmissionSource,
  leadContactSource,
  leadIntentSignalSource,
  leadScoreSource,
  leadClosingSource,
  leadStageEventSource,
  cadenceSource,
  opportunitySource,
  proposalSource,
  proposalViewSource,
  proposalPresentationSource,
  documentEventSource,
  contractSource,
  campaignRecipientSource,
  emailCampaignRecipientSource,
  newsletterSource,
  broadcastSource,
  campaignConversionSource,
  mailingListSource,
  whatsappConversationSource,
  emailMessageSource,
  emailOptOutSource,
  whatsappBlockSource,
  mergeUndoSource,
]
