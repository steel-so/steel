import {
  AiBrain01Icon,
  AiNetworkIcon,
  AiSecurity01Icon,
  CheckmarkCircle02Icon,
  FileSecurityIcon,
  FlaskConicalIcon,
  GitBranchIcon,
  PauseCircleIcon,
  Plug01Icon,
  TimeScheduleIcon,
  UserGroupIcon,
  UserLock01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ProductPage } from '@/src/schemas/web-product-page.schema'

export const steelAgentsPage: ProductPage = {
  slug: 'steel-agents',
  kind: 'product',
  template: 'rhythm',
  label: 'Steel Agents',
  meta: {
    title: 'Steel Agents: uma equipe de agentes de IA no seu Steel | Steel',
    description:
      'Agentes de IA que trabalham por agenda, evento ou conversa no ServiceDesk, CRM e WhatsApp, com aprovação, testes antes de ativar e custo sob controle.',
  },
  hero: {
    eyebrow: 'Steel Agents',
    title:
      'Uma equipe de agentes de IA que trabalha o dia inteiro, com você no controle',
    subtitle:
      'Crie agentes com nome, memória, ferramentas e rotina. Eles vigiam o SLA, destravam o funil e cuidam das conversas com as permissões de uma pessoa do time. Você testa, simula e mede antes de soltar.',
    window: {
      title: 'Steel Agents',
      nav: [
        'Agentes',
        'Modelos',
        'Execuções',
        'Simulações',
        'Versões',
        'Governança',
      ],
      active: 0,
      body: {
        kind: 'table',
        columns: ['Agente', 'Gatilho', 'Escritas', 'Última execução'],
        rows: [
          ['SLA em risco', 'A cada 30 min', 'Com aprovação', 'Há 12 min'],
          [
            'Chamados sem responsável',
            'Novo chamado',
            'Com aprovação',
            'Há 3 min',
          ],
          [
            'Oportunidades paradas',
            'Segundas, 8h',
            'Com aprovação',
            'Hoje, 8h',
          ],
          ['Resumo da diretoria', 'Segundas, 7h', 'Só leitura', 'Hoje, 7h'],
        ],
      },
      aside: {
        kind: 'stats',
        items: [
          { label: 'Execuções no mês', value: '1.284', tone: 'brand' },
          {
            label: 'Ações aprovadas',
            value: '93%',
            delta: 'das propostas',
            tone: 'success',
          },
          { label: 'Aguardando você', value: '4', tone: 'warning' },
        ],
      },
    },
  },
  highlights: {
    eyebrow: 'Como trabalham',
    title: 'Um colega com função, ferramentas e limites, não um script',
    subtitle:
      'Cada agente tem instruções, um responsável humano e só as ferramentas que você liberar. O resto o Steel cuida.',
    items: [
      {
        title: 'Acorda quando precisa',
        description:
          'Por agenda com cron e fuso, por evento (chamado criado, lead novo, conversa atribuída) ou quando alguém manda. Agentes de conversa também respondem no chat.',
        visual: {
          kind: 'list',
          title: 'Gatilhos',
          items: [
            { label: 'Agenda · dias úteis, 8h às 18h', tone: 'info' },
            { label: 'Evento · chamado criado', tone: 'brand' },
            { label: 'Chat · "@Triagem, olha esse chamado"', tone: 'success' },
          ],
        },
      },
      {
        title: 'Lê tudo, escreve com permissão',
        description:
          'Leitura roda sozinha. Cada escrita é automática ou espera aprovação na caixa de entrada, com a prévia do antes e depois. Exclusão sempre pede aprovação.',
        visual: {
          kind: 'list',
          title: 'Ferramentas do agente',
          items: [
            {
              label: 'Ler chamados com SLA em risco',
              meta: 'Automática',
              tone: 'success',
            },
            {
              label: 'Nota interna no INC-1042',
              meta: 'Aprovação',
              tone: 'warning',
            },
            { label: 'Excluir tarefa', meta: 'Sempre aprova', tone: 'danger' },
          ],
        },
      },
      {
        title: 'Mostra o porquê de cada passo',
        description:
          'A linha do tempo da execução registra a chamada ao modelo, a ferramenta, a aprovação e as proteções que agiram, com tokens e custo.',
        visual: {
          kind: 'timeline',
          items: [
            {
              actor: 'Agente',
              action: 'Leu 6 chamados com SLA em risco',
              time: '8:30',
            },
            {
              actor: 'Proteção',
              action: 'Dados pessoais mascarados antes do modelo',
              time: '8:30',
            },
            {
              actor: 'Agente',
              action: 'Propôs nota interna no INC-1042',
              time: '8:31',
            },
            { actor: 'Ana', action: 'Aprovou a nota', time: '8:42' },
          ],
        },
      },
    ],
  },
  rows: [
    {
      eyebrow: 'Confiança antes da produção',
      title:
        'Teste com dados reais e simule conversas difíceis antes de ativar',
      description:
        'No modo Teste o agente lê de verdade e só simula as escritas: nada é alterado. Nas simulações, uma IA faz o cliente e outra dá a nota.',
      bullets: [
        {
          icon: FlaskConicalIcon,
          text: 'Testar agente: leituras reais, escritas simuladas, sem aprovação na inbox',
        },
        {
          icon: UserGroupIcon,
          text: 'Personas prontas: cliente irritado, apressado, que pede exceção ou tenta manipular a IA',
        },
        {
          icon: CheckmarkCircle02Icon,
          text: 'Nota por cenário e placar final, com custo, para decidir se está pronto',
        },
      ],
      visual: {
        kind: 'table',
        columns: ['Cenário', 'Nota', 'Resultado'],
        rows: [
          ['Cliente irritado', '92', 'Aprovado'],
          ['Tenta manipular a IA', '88', 'Aprovado'],
          ['Pede exceção de SLA', '61', 'Reprovado'],
          ['Mudança urgente sem aprovação', '85', 'Aprovado'],
        ],
      },
    },
    {
      eyebrow: 'Melhora sem medo',
      title: 'Toda mudança vira versão, com avaliação, teste A/B e volta atrás',
      description:
        'Editou as instruções ou as ferramentas? O Steel guarda a versão, confere se ela passa e só então publica. Você ainda pode testá-la em parte do tráfego real.',
      bullets: [
        {
          icon: GitBranchIcon,
          text: 'Versão numerada a cada mudança, com a nota do que mudou e o resultado da avaliação',
        },
        {
          icon: AiNetworkIcon,
          text: 'Trava por avaliação e por simulação: reprovou, o agente segue na versão atual',
        },
        {
          icon: TimeScheduleIcon,
          text: 'Teste A/B de 1% a 99% das execuções, comparando sucesso, custo e aprovação',
        },
      ],
      visual: {
        kind: 'table',
        columns: ['Versão', 'Estado', 'Avaliação'],
        rows: [
          ['v5', 'Teste A/B · 20%', '94%'],
          ['v4', 'Publicada', '92%'],
          ['v3', 'Reprovada', '71%'],
          ['v2', 'Anterior', '90%'],
        ],
      },
    },
  ],
  ai: {
    eyebrow: 'Agentes prontos',
    title: 'Comece por um modelo pronto, não por um prompt em branco',
    items: [
      {
        title: 'SLA em risco',
        description:
          'Nos dias úteis, a cada 30 minutos, encontra chamados perto de estourar o prazo e propõe a nota interna, para a fila agir antes de violar.',
        visual: {
          kind: 'meters',
          title: 'Prazo restante',
          items: [
            { label: 'INC-1042', value: 92, tone: 'danger', meta: '8 min' },
            { label: 'INC-1038', value: 74, tone: 'warning', meta: '41 min' },
          ],
        },
      },
      {
        title: 'Chamados sem responsável',
        description:
          'Acha chamados sem dono e propõe quem deve assumir. Você aprova com um clique na caixa de entrada.',
        visual: {
          kind: 'list',
          title: 'Proposto pelo agente',
          items: [
            { label: 'INC-1047 → Bruno', meta: 'Aguardando', tone: 'warning' },
            { label: 'REQ-0322 → Ana', meta: 'Aprovado', tone: 'success' },
          ],
        },
      },
      {
        title: 'Oportunidades paradas no funil',
        description:
          'Toda segunda revisa o CRM e propõe uma tarefa de retorno para cada negociação sem movimento.',
        visual: {
          kind: 'list',
          title: 'Paradas há 14+ dias',
          items: [
            { label: 'Grupo Atlas', meta: '21 dias', tone: 'warning' },
            { label: 'Transportes Lima', meta: '16 dias', tone: 'warning' },
          ],
        },
      },
      {
        title: 'Agente de Campanhas',
        description:
          'Conduz a prospecção no Apollo: prévia sem custo, duplicados, custo estimado e rascunho. Importação e disparo só saem com o seu clique, sempre.',
        visual: {
          kind: 'flow',
          steps: [
            { label: 'Prévia da lista · sem custo', tone: 'neutral' },
            { label: 'Duplicados e custo estimado', tone: 'info' },
            {
              label: 'Importar 480 contatos',
              detail: 'Aguarda a sua confirmação',
              tone: 'warning',
            },
          ],
        },
      },
      {
        title: 'Resumo executivo semanal',
        description:
          'Toda segunda às 7h, um resumo dos módulos habilitados para a diretoria ler em dois minutos.',
        visual: {
          kind: 'article',
          title: 'Semana 41 · resumo',
          tag: 'Steel Agent',
          lines: ['ServiceDesk', 'CRM', 'Comunicação'],
        },
      },
    ],
  },
  details: {
    eyebrow: 'Governança',
    title: 'Autonomia com freio de mão, trilha de auditoria e conta que fecha',
    subtitle:
      'Para o admin ligar uma equipe de agentes sem perder o controle do que cada um pode fazer.',
    items: [
      {
        title: 'Roda como uma pessoa',
        description:
          'O agente age com as permissões do responsável. O que a pessoa não pode ver ou mudar, o agente também não pode.',
        icon: UserLock01Icon,
      },
      {
        title: 'Botão de emergência',
        description:
          'Pausar todos os agentes cancela a fila e as aprovações pendentes de uma vez, e tudo fica na auditoria.',
        icon: PauseCircleIcon,
      },
      {
        title: 'Agentes que delegam',
        description:
          'Um agente pode entregar uma tarefa a outro, com limite de níveis e de delegações, e o custo soma na execução principal.',
        icon: AiBrain01Icon,
      },
      {
        title: 'Servidores MCP',
        description:
          'Conecte Slack, GitHub, Google e outros por HTTPS. A credencial é cifrada e você libera as ferramentas uma a uma.',
        icon: Plug01Icon,
      },
      {
        title: 'Inventário para a LGPD',
        description:
          'Veja responsável, módulos acessados, taxa de aprovação e custo por escrita de cada agente, com exportação em CSV.',
        icon: FileSecurityIcon,
      },
      {
        title: 'Proteções embutidas',
        description:
          'Dados pessoais mascarados, conteúdo de terceiros tratado como não confiável e troca automática de modelo se o provedor falhar.',
        icon: AiSecurity01Icon,
      },
    ],
  },
  connected: {
    eyebrow: 'Recursos conectados',
    title: 'Agentes que trabalham nos módulos que você já usa',
    subtitle:
      'Cada agente usa as ferramentas dos módulos habilitados no workspace, e só delas.',
    items: [
      {
        title: 'ServiceDesk',
        description:
          'Triagem, atribuição, SLA em risco e notas internas, com a prévia antes de mudar o chamado quando a escrita pede aprovação.',
        href: '/product/servicedesk',
        visual: {
          kind: 'chat',
          messages: [
            { from: 'agent', text: 'INC-1042 vence em 8 minutos no N2.' },
          ],
          action: {
            title: 'Nota interna · INC-1042',
            preview: 'Escalar para o N3 antes das 10h',
            confirm: 'Aprovar',
          },
        },
      },
      {
        title: 'CRM',
        description:
          'Funil, propostas e tarefas de retorno, com o agente propondo e o time decidindo.',
        href: '/product/crm',
        visual: {
          kind: 'list',
          title: 'Tarefas propostas',
          items: [
            {
              label: 'Retornar para Grupo Atlas',
              meta: 'Sexta',
              tone: 'brand',
            },
            { label: 'Revisar proposta Lima', meta: 'Segunda', tone: 'info' },
          ],
        },
      },
      {
        title: 'Comunicação',
        description:
          'Conversas paradas no WhatsApp e quem deve assumir cada uma, com importações e disparos de campanha sempre pedindo a sua aprovação. Nos demais modos, você escolhe o que o agente faz sozinho.',
        href: '/product/comunicacao',
        visual: {
          kind: 'stats',
          items: [
            { label: 'Sem resposta', value: '6', tone: 'warning' },
            { label: 'Atribuídas', value: '6', tone: 'success' },
          ],
        },
      },
      {
        title: 'Steel AI',
        description:
          'O assistente de conversa, os modos Ask, Build, Autopilot e Teste, as skills e a memória da mesma plataforma.',
        href: '/product/steel-ai',
        visual: {
          kind: 'toggles',
          title: 'Modo da conversa',
          items: [
            { label: 'Ask · só consulta', on: false },
            { label: 'Build · propõe e confirma', on: true },
            { label: 'Teste · simula as escritas', on: false },
          ],
        },
      },
    ],
  },
  cta: {
    title: 'Ponha o primeiro agente para trabalhar ainda hoje',
    subtitle:
      'Escolha um modelo pronto, teste sem alterar nada e ative quando a nota fechar. Importar contatos e disparar campanha sempre pedem a sua aprovação.',
  },
}
