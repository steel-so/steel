import { describe, expect, it } from 'vitest'
import { CHOICE_AI_TOOLS } from '@/src/lib/ai/tools/ask-choice'
import {
  CAMPAIGN_WIZARD_TOOL_NAME,
  crmCampaignOpenWizardTool,
} from '@/src/lib/ai/tools/crm/campaign-wizard'
import { STEEL_AI_TOOLS } from '@/src/lib/ai/tools'
import {
  type AiToolAccess,
  availableTools,
  validateToolRegistry,
} from '@/src/lib/ai/tools/registry'
import { ctx, expectErr, expectOk } from './ai-tools-crm.fixtures'

const ACCESS: AiToolAccess = {
  modules: [],
  isPrivileged: true,
  permissions: null,
  agentModeEnabled: false,
  aiEnabled: true,
  agentsEnabled: true,
  autopilotEnabled: false,
}

describe('crm_campaign_open_wizard', () => {
  it('should be a read-only, on-demand, chat-only tool', () => {
    expect(crmCampaignOpenWizardTool).toMatchObject({
      name: CAMPAIGN_WIZARD_TOOL_NAME,
      kind: 'READ',
      onDemand: true,
      module: null,
    })
    expect(validateToolRegistry(CHOICE_AI_TOOLS)).toEqual([])
    expect(STEEL_AI_TOOLS).not.toContain(crmCampaignOpenWizardTool)
    expect(crmCampaignOpenWizardTool.description).toContain('campanha')
  })

  it('should need the CRM e-mail CREATE permission', () => {
    const names = (access: AiToolAccess) =>
      availableTools(access, 'EXPLORE', CHOICE_AI_TOOLS).map((t) => t.name)
    expect(names(ACCESS)).toContain(CAMPAIGN_WIZARD_TOOL_NAME)
    expect(names({ ...ACCESS, isPrivileged: false })).toEqual([
      'ask_user_choice',
    ])
  })

  it('should return only the draft to resume and ask the model to stop', async () => {
    const parsed = expectOk(crmCampaignOpenWizardTool.parse({ campaignId: 'c1' }))
    const out = expectOk(await crmCampaignOpenWizardTool.execute(ctx, parsed))
    expect(out.data).toEqual({ wizard: true, campaignId: 'c1' })
    expect(out.note).toContain('Pare agora')
    expect(out.note).toContain('crm_campaign_propose_launch')
    const fresh = expectOk(crmCampaignOpenWizardTool.parse({}))
    const none = expectOk(await crmCampaignOpenWizardTool.execute(ctx, fresh))
    expect(none.data).toEqual({ wizard: true, campaignId: null })
  })

  it('should reject unknown arguments shape', () => {
    expectErr(crmCampaignOpenWizardTool.parse({ campaignId: 5 }), 'VALIDATION_ERROR')
  })
})
