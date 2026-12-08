import type { CrmWorkflowNodeType } from '@/src/schemas/crm-workflow.schema'

/**
 * Catalog of the automation actions (node types): the pt-BR label, a one-line
 * description and the palette group of each one. Shared by the editor, the run
 * log and the server-side validation, so a message always names a step the way
 * the editor does.
 */

export interface WorkflowActionMeta {
  label: string
  description: string
  group:
    | 'Registros'
    | 'Controle'
    | 'Comunicação'
    | 'Lead'
    | 'Comercial'
    | 'Humano'
    | 'ServiceDesk'
}

export const WORKFLOW_ACTION_CATALOG: Record<
  CrmWorkflowNodeType,
  WorkflowActionMeta
> = {
  'create-record': {
    label: 'Criar registro',
    description: 'Cria um registro do CRM',
    group: 'Registros',
  },
  'update-record': {
    label: 'Atualizar registro',
    description: 'Atualiza um registro existente',
    group: 'Registros',
  },
  'delete-record': {
    label: 'Excluir registro',
    description: 'Marca como excluído',
    group: 'Registros',
  },
  'search-records': {
    label: 'Buscar registros',
    description: 'Lista registros que batem com filtros',
    group: 'Registros',
  },
  'create-or-update-record': {
    label: 'Criar ou atualizar registro',
    description: 'Cria ou atualiza pelo campo de busca',
    group: 'Registros',
  },
  iterator: {
    label: 'Repetir para cada item',
    description: 'Repete as etapas seguintes para cada item de uma lista',
    group: 'Controle',
  },
  filter: {
    label: 'Filtro',
    description: 'Interrompe o ramo se a condição falhar',
    group: 'Controle',
  },
  'if-else': {
    label: 'Se / senão',
    description: 'Divide o fluxo em sim e não',
    group: 'Controle',
  },
  delay: {
    label: 'Aguardar período',
    description:
      'Pausa por minutos, horas ou dias e continua sozinha, mesmo depois de uma reinicialização',
    group: 'Controle',
  },
  'end-automation': {
    label: 'Encerrar a automação',
    description: 'Termina a execução com um resultado que aparece no histórico',
    group: 'Controle',
  },
  'send-email': {
    label: 'Enviar e-mail',
    description: 'Envia pelo e-mail do Steel, respeitando a lista de bloqueio',
    group: 'Comunicação',
  },
  'draft-email': {
    label: 'Rascunho de e-mail',
    description: 'Retorna o rascunho resolvido',
    group: 'Comunicação',
  },
  'send-whatsapp-template': {
    label: 'Enviar WhatsApp',
    description:
      'Envia um modelo aprovado ou texto, respeitando bloqueios e quem não quer receber',
    group: 'Comunicação',
  },
  'add-to-list': {
    label: 'Adicionar à lista',
    description: 'Coloca o contato em uma lista de e-mail',
    group: 'Comunicação',
  },
  'remove-from-list': {
    label: 'Remover da lista',
    description: 'Tira o contato de uma lista de e-mail',
    group: 'Comunicação',
  },
  'change-score': {
    label: 'Alterar pontuação',
    description: 'Soma, subtrai ou define a pontuação do lead',
    group: 'Lead',
  },
  'change-classification': {
    label: 'Alterar classificação',
    description: 'Define se o lead é frio, morno, quente ou qualificado',
    group: 'Lead',
  },
  'change-stage': {
    label: 'Alterar etapa comercial',
    description:
      'Avança o lead no funil, dentro dos limites que o gestor definiu',
    group: 'Lead',
  },
  'start-ai-attendance': {
    label: 'Iniciar atendimento por IA',
    description: 'Liga a resposta automática da IA na conversa do lead',
    group: 'Lead',
  },
  'handoff-to-human': {
    label: 'Encaminhar para atendimento humano',
    description: 'Passa a conversa para uma pessoa ou equipe e desliga a IA',
    group: 'Lead',
  },
  'create-opportunity': {
    label: 'Criar oportunidade comercial',
    description: 'Abre uma oportunidade e define o responsável pelas regras',
    group: 'Comercial',
  },
  'create-task': {
    label: 'Criar tarefa',
    description: 'Cria uma tarefa ou um follow-up com prazo',
    group: 'Comercial',
  },
  notify: {
    label: 'Notificar',
    description: 'Avisa uma pessoa, o responsável ou uma equipe',
    group: 'Humano',
  },
  form: {
    label: 'Formulário',
    description: 'Pausa até alguém responder',
    group: 'Humano',
  },
  'create-ticket': {
    label: 'Criar chamado',
    description: 'Abre um chamado no ServiceDesk',
    group: 'ServiceDesk',
  },
}

/** Actions that reach a person outside the team: they honor blocks and opt-outs. */
export const WORKFLOW_SEND_ACTIONS = [
  'send-email',
  'send-whatsapp-template',
] as const satisfies readonly CrmWorkflowNodeType[]

/** Steps that only steer the flow: they never count as the run's effect. */
export const WORKFLOW_CONTROL_NODES = [
  'filter',
  'if-else',
  'iterator',
  'delay',
  'form',
  'search-records',
  'draft-email',
] as const satisfies readonly CrmWorkflowNodeType[]

export function workflowActionLabel(type: string): string {
  return WORKFLOW_ACTION_CATALOG[type as CrmWorkflowNodeType]?.label ?? type
}
