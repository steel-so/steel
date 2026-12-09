import type { TourDefinition } from '../../../types'

export const crmDashboardBuilderTour: TourDefinition = {
  key: 'crm.dashboards.builder',
  version: 2,
  module: 'crm',
  title: 'Montar um painel',
  description: 'Adicione widgets, ajuste o layout e organize em telas.',
  route: '/crm/dashboards/:id',
  openFrom: '/crm/dashboards',
  docsHref: '/docs/crm/paineis-e-relatorios',
  steps: [
    {
      title: 'Monte o seu painel',
      body: 'Cada bloco do painel é um widget. Você escolhe o que mostrar, onde ele fica e quão grande ele é.',
    },
    {
      target: 'crm-dashboard-add',
      title: 'Adicionar widget',
      body: 'Em "Adicionar widget" você escolhe o tipo (gráfico, tabela, texto ou página incorporada), a fonte dos dados, como leads ou oportunidades, e o período.',
      placement: 'bottom',
    },
    {
      target: 'crm-dashboard-layout',
      title: 'Editar layout',
      body: 'Clique em "Editar layout" para arrastar e redimensionar os widgets. Nesse modo também aparecem os botões de editar e remover cada um. Clique em "Concluir" ao terminar.',
      placement: 'bottom',
    },
    {
      target: 'crm-dashboard-screens',
      title: 'Telas do painel',
      body: 'Divida o painel em várias telas para não encher uma só. A engrenagem permite renomear ou remover a tela.',
      placement: 'bottom',
    },
  ],
}
