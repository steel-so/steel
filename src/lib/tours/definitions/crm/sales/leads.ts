import type { TourDefinition } from '../../../types'

export const crmLeadsTour: TourDefinition = {
  key: 'crm.leads',
  version: 2,
  module: 'crm',
  title: 'Leads e menu do CRM',
  description: 'Acompanhe cada lead por etapa, até virar uma oportunidade.',
  route: '/crm/leads',
  docsHref: '/docs/crm/leads',
  steps: [
    {
      title: 'Seus leads em uma tabela',
      body: 'Lead é uma pessoa ou empresa que demonstrou interesse. Aqui você vê todos em uma tabela, com a etapa de cada um, e acompanha cada lead até o fechamento.',
    },
    {
      target: 'crm-home-leads',
      title: 'Menu do CRM',
      body: 'Neste menu ficam Leads, Oportunidades, Empresas, Pessoas e Pipelines, além de tarefas, documentos, Marketing, Social, Painéis e Relatórios.',
      placement: 'right',
    },
    {
      target: 'leads-board',
      title: 'Tabela de leads',
      body: 'Cada linha é um lead, com a etapa do funil, de "Lead recebido" a "Fechado/Encerrado". Clique em uma linha para abrir o lead e ver o que falta para ele avançar.',
      placement: 'top',
    },
    {
      target: 'leads-search',
      title: 'Buscar leads',
      body: 'Digite um nome, empresa ou e-mail para achar um lead rapidamente. A busca filtra a tabela enquanto você escreve.',
      placement: 'bottom',
    },
    {
      target: 'leads-filter',
      title: 'Filtrar',
      body: 'Em "Filtrar" você refina por estágio, temperatura, origem, empresa ou vendedor, e atende primeiro os leads mais quentes.',
      placement: 'bottom',
    },
    {
      target: 'leads-apollo',
      title: 'Trazer leads prontos',
      body: 'Use "Importar da Apollo" para buscar contatos por filtros, ou "Importar CSV" para subir uma planilha sua. Os contatos importados passam a aparecer na tabela.',
      placement: 'bottom',
    },
    {
      target: 'leads-new',
      title: 'Cadastrar um lead',
      body: 'Clique em "Novo lead" para registrar à mão quem acabou de falar com você. Leads de formulários e páginas do site também chegam aqui sozinhos.',
      placement: 'bottom',
    },
  ],
}
