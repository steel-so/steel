import type { ReportColumn, ReportFormat } from '../types'

export const SALES_REPORT_ID = 'sales-performance'
export const SALES_REPORT_TITLE = 'Desempenho comercial'
export const SALES_REPORT_DESCRIPTION =
  'Tempos de resposta e de ciclo, conversão por etapa, receita, metas e ranking por vendedor e por equipe.'

export interface KpiDefinition {
  label: string
  format: ReportFormat
  hint: string
}

const REPLY_NOTE =
  'Silêncios acima de 7 dias não entram (são outra conversa). A média vem acompanhada da mediana.'

/** One entry per KPI: the label and the definition shown on the card and in the docs. */
export const SALES_KPI_DEFINITIONS = {
  leadResponseTime: {
    label: 'Tempo de resposta do lead',
    format: 'duration',
    hint: `Quanto o lead leva para responder uma mensagem nossa. Para cada sequência de mensagens do time no WhatsApp ou e-mail, conta do envio da primeira até a próxima mensagem do lead. Mensagens do período, de leads que passam pelos filtros. ${REPLY_NOTE}`,
  },
  userFirstResponse: {
    label: 'Primeira resposta do usuário',
    format: 'duration',
    hint: 'Quanto o time leva para responder a primeira mensagem de uma conversa do WhatsApp: da primeira mensagem do contato (firstInboundAt) à primeira resposta de um atendente (firstResponseAt). Conversas iniciadas no período.',
  },
  userResponseTime: {
    label: 'Resposta média do usuário',
    format: 'duration',
    hint: `Tempo entre uma mensagem do lead e a resposta humana seguinte (respostas de bot não contam), em todas as trocas do período. Cada resposta é creditada a quem a escreveu. ${REPLY_NOTE}`,
  },
  captureToFirstContact: {
    label: 'Captação até o primeiro contato',
    format: 'duration',
    hint: 'Do cadastro do lead (captação) até a primeira tentativa de contato registrada. Leads captados no período que já tiveram contato; os demais ficam fora.',
  },
  captureToProposal: {
    label: 'Captação até o envio da proposta',
    format: 'duration',
    hint: 'Do cadastro do lead até o primeiro envio de proposta (documento ou proposta enviada; na falta, a entrada na etapa Proposta enviada). Leads captados no período que chegaram à proposta.',
  },
  captureToClose: {
    label: 'Captação até o fechamento',
    format: 'duration',
    hint: 'Do cadastro do lead até o fechamento, ganho ou perdido. Leads fechados dentro do período, qualquer que seja a data de captação.',
  },
  salesCycle: {
    label: 'Ciclo de venda',
    format: 'duration',
    hint: 'Do cadastro do lead até a venda realizada. Só leads ganhos dentro do período; a média é acompanhada da mediana.',
  },
  leadsCaptured: {
    label: 'Leads captados',
    format: 'int',
    hint: 'Leads cadastrados no período que passam pelos filtros. É a base da conversão por etapa.',
  },
  conversionRate: {
    label: 'Conversão geral',
    format: 'percent',
    hint: 'Leads captados no período que chegaram a Venda realizada, divididos pelos leads captados. Etapas lidas do histórico do funil; sem histórico, vale a etapa atual.',
  },
  salesCount: {
    label: 'Vendas realizadas',
    format: 'int',
    hint: 'Leads ganhos (fechamento no período) mais oportunidades ganhas (data de ganho no período) que não vieram de um lead já contado.',
  },
  totalRevenue: {
    label: 'Receita total',
    format: 'currency',
    hint: 'Soma do valor fechado dos leads ganhos e do valor das oportunidades ganhas no período.',
  },
  averageTicket: {
    label: 'Ticket médio',
    format: 'currency',
    hint: 'Receita total dividida pelo número de vendas realizadas no período. Sem vendas, sem dados.',
  },
  newMrr: {
    label: 'Novo MRR do período',
    format: 'currency',
    hint: 'Receita recorrente mensal das vendas do período: itens e fechamentos mensais valem o valor cheio; anuais, 1/12; avulsos não entram.',
  },
  mrr: {
    label: 'MRR da carteira',
    format: 'currency',
    hint: 'Receita recorrente mensal dos contratos ativos de clientes (foto de hoje, sem relação com o período): mensais valem o valor cheio, anuais 1/12. Respeita os filtros de produto, responsável e status do cliente.',
  },
  arr: {
    label: 'ARR da carteira',
    format: 'currency',
    hint: 'MRR da carteira multiplicado por 12.',
  },
  goalAttainment: {
    label: 'Cumprimento de metas',
    format: 'percent',
    hint: 'Média do atingimento (realizado / alvo) das metas ativas das pessoas e equipes em vista, cada meta medida no período dela que contém o fim do filtro. Pode passar de 100%.',
  },
} as const satisfies Record<string, KpiDefinition>

export type SalesKpiKey = keyof typeof SALES_KPI_DEFINITIONS

export const MEDIAN_SUFFIX = 'Median'

export const DURATION_KPI_KEYS = [
  'leadResponseTime',
  'userFirstResponse',
  'userResponseTime',
  'captureToFirstContact',
  'captureToProposal',
  'captureToClose',
  'salesCycle',
] as const satisfies readonly SalesKpiKey[]

export const USER_COLUMNS: ReportColumn[] = [
  { key: 'rank', label: '#', format: 'int' },
  { key: 'name', label: 'Vendedor', format: 'text' },
  { key: 'leadsWorked', label: 'Leads trabalhados', format: 'int' },
  { key: 'contacts', label: 'Contatos', format: 'int' },
  { key: 'meetings', label: 'Reuniões', format: 'int' },
  { key: 'proposals', label: 'Propostas', format: 'int' },
  { key: 'sales', label: 'Vendas', format: 'int' },
  { key: 'revenue', label: 'Receita', format: 'currency' },
  { key: 'ticket', label: 'Ticket médio', format: 'currency' },
  { key: 'responseTime', label: 'Resposta média', format: 'duration' },
  { key: 'goalAttainment', label: 'Metas', format: 'percent' },
]

export const TEAM_COLUMNS: ReportColumn[] = USER_COLUMNS.map((column) =>
  column.key === 'name' ? { ...column, label: 'Equipe' } : column,
)

export const FUNNEL_COLUMNS: ReportColumn[] = [
  { key: 'label', label: 'Etapa', format: 'text' },
  { key: 'reached', label: 'Leads que chegaram', format: 'int' },
  { key: 'reachedPct', label: '% do total', format: 'percent' },
  { key: 'conversion', label: 'Conversão para a próxima', format: 'percent' },
  { key: 'dropOff', label: 'Saíram do funil', format: 'int' },
  { key: 'dropOffPct', label: '% de perda', format: 'percent' },
  { key: 'lostHere', label: 'Perdidos nesta etapa', format: 'int' },
]
