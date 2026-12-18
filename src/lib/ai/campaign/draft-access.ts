import {
  type AiToolAccess,
  hasToolAccess,
} from '@/src/lib/ai/tools/registry'
import { crmCampaignSaveDraftTool } from '@/src/lib/ai/tools/crm/campaign-draft'

/**
 * Who may see the draft in the prompt: the same people who may save it
 * (CRM module + the tool's e-mail permission), so the prompt never hands a
 * member data the tools would refuse.
 */
export function canReadCampaignDraft(access: AiToolAccess): boolean {
  return hasToolAccess(crmCampaignSaveDraftTool, access)
}
