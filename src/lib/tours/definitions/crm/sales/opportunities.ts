import type { TourDefinition } from '../../../types'

export const crmOpportunitiesTour: TourDefinition = {
  key: 'crm.opportunities',
  version: 1,
  module: 'crm',
  title: 'Oportunidades',
  description: 'Negócios em andamento, com valor, etapa e chance de fechar.',
  route: '/crm/opportunities',
  docsHref: '/docs/crm/oportunidades-e-funis',
  steps: [
    {
      title: 'Seus negócios em andamento',
      body: 'Cada oportunidade tem valor, etapa do funil, % de fechamento e data prevista. É aqui que você acompanha o que está perto de virar venda.',
    },
    {
      target: 'crm-table-search',
      title: 'Buscar oportunidades',
      body: 'Digite parte do nome para achar uma oportunidade.',
      placement: 'bottom',
    },
    {
      target: 'crm-table-filter',
      title: 'Filtrar',
      body: 'Filtre por produto, motivo da perda ou funil. Um filtro ativo aparece como número no botão.',
      placement: 'bottom',
    },
    {
      target: 'crm-table-sort',
      title: 'Ordenar',
      body: 'Ordene por valor, etapa, % de fechamento ou data de fechamento.',
      placement: 'bottom',
    },
    {
      target: 'crm-table-views',
      title: 'Tabela ou kanban',
      body: 'Troque para o kanban para ver as oportunidades em colunas por etapa. Arraste um card para outra coluna para mudar a etapa do negócio.',
      placement: 'bottom',
    },
    {
      target: 'crm-table-new',
      title: 'Nova oportunidade',
      body: 'Cadastre um negócio informando nome, valor, funil e etapa. Você também pode vincular empresa, ponto de contato e responsável.',
      placement: 'bottom',
    },
    {
      title: 'Abra uma oportunidade',
      body: 'Clique em uma linha para ver a ficha: itens com quantidade, preço e desconto que somam o valor, proposta, documentos, saúde do negócio e linha do tempo.',
    },
  ],
}
