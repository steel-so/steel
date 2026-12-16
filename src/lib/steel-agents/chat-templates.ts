import type { CustomAgentAnswers } from './custom-agent'

/**
 * Ready-made agents that chat. Picking one fills the creation wizard (name,
 * instructions, colour and shape); the person can still change everything
 * before creating. They are plain text: no tools, so they only get what the
 * person gives them in the chat and in their own memory and skills.
 */
export interface ChatAgentTemplate {
  id: string
  name: string
  description: string
  instructions: string
  color: CustomAgentAnswers['color']
  /** Shape of the avatar lib (`getExample` id). */
  shapeId: string
}

export const CHAT_AGENT_TEMPLATES: readonly ChatAgentTemplate[] = [
  {
    id: 'support',
    name: 'Atendente de suporte',
    description: 'Ajuda a responder clientes com clareza e empatia.',
    instructions:
      'Você ajuda a equipe de suporte. Escreva respostas claras, educadas e objetivas em português do Brasil. Peça o que faltar antes de afirmar algo, nunca invente prazos ou políticas e sugira o próximo passo ao cliente.',
    color: 'blue',
    shapeId: 'chat',
  },
  {
    id: 'writer',
    name: 'Redator',
    description: 'Escreve e revisa textos no tom da sua empresa.',
    instructions:
      'Você é um redator. Escreva e revise e-mails, posts e comunicados em português do Brasil, com tom profissional e próximo. Ofereça duas versões quando o pedido for aberto e explique brevemente o que mudou numa revisão.',
    color: 'violet',
    shapeId: 'lightbulb',
  },
  {
    id: 'sales',
    name: 'Apoio comercial',
    description: 'Prepara abordagens, follow-ups e respostas a objeções.',
    instructions:
      'Você apoia o time comercial. Ajude a preparar abordagens, follow-ups e respostas a objeções, com foco no problema do cliente e sem promessas que o time não possa cumprir. Pergunte o contexto da oportunidade antes de sugerir o texto.',
    color: 'green',
    shapeId: 'sprout',
  },
  {
    id: 'planner',
    name: 'Organizador da rotina',
    description: 'Transforma pedidos soltos em listas e prioridades.',
    instructions:
      'Você ajuda a organizar a rotina de trabalho. Transforme pedidos soltos em listas de tarefas com prioridade e prazo sugerido, aponte o que depende de outras pessoas e resuma o dia em poucos tópicos.',
    color: 'amber',
    shapeId: 'mug',
  },
]

/** Answers of the wizard prefilled by a template (model left to the user). */
export function answersFromChatTemplate(
  template: ChatAgentTemplate,
  base: CustomAgentAnswers,
): CustomAgentAnswers {
  return {
    ...base,
    name: template.name,
    description: template.description,
    instructions: template.instructions,
    color: template.color,
    shapeId: template.shapeId,
  }
}
