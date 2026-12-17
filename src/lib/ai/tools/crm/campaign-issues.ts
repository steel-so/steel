import { appError } from '@/src/errors/app-error'
import type { CrmCampaignIssueDTO } from '@/types/crm-campaign'

/** Where each wizard step lives (the fix is always done by a human in the UI). */
const STEP_LABEL: Record<CrmCampaignIssueDTO['step'], string> = {
  destination: 'etapa Destino',
  content: 'etapa Conteúdo (remetente, assunto, visual)',
  audience: 'etapa Público (listas e base legal)',
}

const WHERE = 'CRM > E-mail > Campanhas > abrir o rascunho'

/** One line per open issue, each with the wizard step that fixes it. */
export function describeCampaignIssues(
  issues: ReadonlyArray<CrmCampaignIssueDTO>,
): string {
  const lines = issues.map((issue) => {
    const where = issue.fix
      ? 'Ajustes > Domínios de e-mail'
      : STEP_LABEL[issue.step]
    return `- ${issue.message} (${where})`
  })
  return `${lines.join('\n')}\nComplete na tela: ${WHERE}. O remetente e a base legal só se definem lá; o assistente não os preenche.`
}

/** Launch refusal that lists every pending item and where to fix it. */
export function incompleteCampaignError(
  issues: ReadonlyArray<CrmCampaignIssueDTO>,
) {
  return appError(
    'CRM_CAMPAIGN_INCOMPLETE',
    `O rascunho tem pendências e o disparo não pode ser proposto:\n${describeCampaignIssues(issues)}`,
    { issues },
  )
}
