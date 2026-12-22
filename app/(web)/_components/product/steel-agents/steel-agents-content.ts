import {
  AiBrain01Icon,
  AiSecurity01Icon,
  CheckmarkCircle02Icon,
  FileSecurityIcon,
  FlaskConicalIcon,
  GitBranchIcon,
  PauseCircleIcon,
  Plug01Icon,
  Shield01Icon,
  ShieldUserIcon,
  TimeScheduleIcon,
  UserLock01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ProductVisual } from '@/src/schemas/web-product-page.schema'

/** Modules an agent works in (the "Funciona em" chips and the filter). */
export const AGENT_MODULES = [
  'ServiceDesk',
  'CRM',
  'Comunicação',
  'Steel AI',
] as const
export type AgentModule = (typeof AGENT_MODULES)[number]

export const HERO_BAND = {
  label: 'Trabalha em',
  modules: AGENT_MODULES,
} as const

export const AGENT_STEPS = {
  eyebrow: 'Monte um agente',
  title: 'Monte um agente pronto para o trabalho real em quatro passos',
  items: [
    {
      tab: 'Defina a função',
      title: 'Dê um nome e uma responsabilidade',
      description:
        'Escolha o nome, o que ele deve cuidar e o resultado esperado. O agente tem um responsável humano e age com as permissões dessa pessoa.',
      file: 'passo-1-funcao.webp',
      alt: 'Ficha do agente com nome, responsabilidade e resultado esperado.',
    },
    {
      tab: 'Dê um playbook',
      title: 'Instruções, ferramentas e modelo',
      description:
        'Escreva como ele trabalha e libere só as ferramentas que ele precisa. Cada escrita é automática ou espera a sua aprovação.',
      file: 'passo-2-playbook.webp',
      alt: 'Playbook do agente com instruções, lista de ferramentas e modelo de IA.',
    },
    {
      tab: 'Escolha quando começa',
      title: 'Atribuição, menção, evento ou rotina',
      description:
        'Ele acorda quando um chamado é atribuído, quando alguém o menciona, quando um evento acontece (chamado criado, SLA em risco, oportunidade parada) ou em uma rotina agendada.',
      file: 'passo-3-gatilho.webp',
      alt: 'Escolha do gatilho do agente: atribuição, menção, evento ou rotina, com os eventos que podem chamá-lo.',
    },
    {
      tab: 'Conecte o contexto',
      title: 'Módulos e permissões de uma pessoa do time',
      description:
        'O agente usa as ferramentas dos módulos habilitados no workspace, e só delas. O que a pessoa responsável não pode ver, ele também não vê.',
      file: 'passo-4-contexto.webp',
      alt: 'Módulos conectados ao agente e as permissões da pessoa responsável.',
    },
  ],
} as const

export const READY_AGENTS = {
  eyebrow: 'Agentes prontos',
  title: 'Sua equipe de agentes, o dia inteiro',
  subtitle:
    'Comece por um modelo pronto, não por um prompt em branco. Filtre pelo módulo em que você quer ajuda.',
  items: [
    {
      name: 'SLA em risco',
      file: 'agente-sla-em-risco.webp',
      alt: 'Agente SLA em risco sugerindo reatribuir um chamado com prazo perto do fim, aguardando aprovação.',
      modules: ['ServiceDesk'],
      skills: [
        'Encontra chamados perto de estourar o prazo',
        'Propõe a nota interna antes da violação',
      ],
    },
    {
      name: 'Chamados sem responsável',
      file: 'agente-sem-responsavel.webp',
      alt: 'Agente Chamados sem responsável distribuindo a fila entre os times.',
      modules: ['ServiceDesk', 'Comunicação'],
      skills: [
        'Acha chamados sem dono',
        'Propõe quem deve assumir, com aprovação em um clique',
      ],
    },
    {
      name: 'Oportunidades paradas',
      file: 'agente-oportunidades.webp',
      alt: 'Agente Oportunidades paradas apontando negócios sem andamento e sugerindo follow-up.',
      modules: ['CRM'],
      skills: [
        'Revisa o funil e acha negociações sem movimento',
        'Propõe uma tarefa de retorno para cada uma',
      ],
    },
    {
      name: 'Agente de Campanhas',
      file: 'agente-campanhas.webp',
      alt: 'Agente de Campanhas: prévia sem custo, duplicados conferidos e importação aguardando confirmação.',
      modules: ['CRM', 'Comunicação'],
      skills: [
        'Prévia da lista sem custo, com duplicados e custo estimado',
        'Importar contatos e disparar campanha só com o seu clique, sempre',
      ],
    },
    {
      name: 'Resumo executivo',
      file: 'agente-resumo-executivo.webp',
      alt: 'Agente Resumo executivo montando o resumo semanal dos módulos habilitados.',
      modules: ['Steel AI', 'Comunicação'],
      skills: [
        'Resume os módulos habilitados em dois minutos de leitura',
        'Roda na rotina que você escolher',
      ],
    },
  ],
} as const

export const TRIGGERS: {
  eyebrow: string
  title: string
  items: { title: string; description: string; visual: ProductVisual }[]
} = {
  eyebrow: 'Gatilhos',
  title: 'Aparecem quando o trabalho aparece',
  items: [
    {
      title: 'Atribua a um agente',
      description:
        'Atribua o chamado ou a conversa a um agente como faria com uma pessoa do time.',
      visual: {
        kind: 'list',
        title: 'Atribuído a',
        items: [
          { label: 'INC-1047 · Agente SLA em risco', tone: 'brand' },
          { label: 'INC-1051 · Bruno', tone: 'neutral' },
        ],
      },
    },
    {
      title: 'Mencione no chamado ou na conversa',
      description:
        'Escreva @ e o nome do agente. Ele responde no chat, com a prévia antes de mudar qualquer coisa.',
      visual: {
        kind: 'chat',
        messages: [
          { from: 'user', text: '@Triagem, olha esse chamado' },
          { from: 'agent', text: 'Li o histórico. Proponho escalar ao N2.' },
        ],
      },
    },
    {
      title: 'Dispare por evento',
      description:
        'Chamado criado, SLA em risco ou oportunidade parada chamam o agente na hora.',
      visual: {
        kind: 'toggles',
        title: 'Quando acontecer',
        items: [
          { label: 'Chamado criado', on: true },
          { label: 'SLA em risco', on: true },
          { label: 'Oportunidade parada', on: false },
        ],
      },
    },
    {
      title: 'Agende uma rotina',
      description:
        'Defina dias, horário e fuso. O agente roda sozinho, e as escritas seguem a regra de aprovação.',
      visual: {
        kind: 'list',
        title: 'Rotina',
        items: [
          {
            label: 'Dias úteis, 8h às 18h',
            meta: 'Fuso de São Paulo',
            tone: 'info',
          },
          { label: 'A cada 30 minutos', tone: 'neutral' },
        ],
      },
    },
    {
      title: 'Conecte os módulos',
      description:
        'ServiceDesk, CRM, Comunicação e Steel AI: o agente usa as ferramentas dos módulos que você habilitou.',
      visual: {
        kind: 'flow',
        steps: [
          { label: 'ServiceDesk', tone: 'info' },
          { label: 'CRM', tone: 'brand' },
          { label: 'Comunicação', tone: 'success' },
        ],
      },
    },
  ],
}

export const TEST_BEFORE = {
  eyebrow: 'Teste antes de soltar',
  title: 'Teste com dados reais e simule conversas difíceis antes de ativar',
  description:
    'No modo Teste o agente lê de verdade e só simula as escritas: nada é alterado. Toda mudança vira uma versão, avaliada antes de publicar.',
  bullets: [
    {
      icon: FlaskConicalIcon,
      text: 'Simule com dados reais: leituras reais, escritas simuladas',
    },
    {
      icon: GitBranchIcon,
      text: 'Compare versões, com teste A/B de 1% a 99% das execuções',
    },
    {
      icon: CheckmarkCircle02Icon,
      text: 'Reprovou na avaliação? O agente segue na versão atual',
    },
  ],
  images: [
    {
      file: 'confianca-teste.webp',
      mobile: {
        file: 'confianca-teste-mobile.webp',
        width: 456,
        height: 320,
      },
      alt: 'Simulação do agente antes de publicar: três cenários passam, um reprova e a publicação fica bloqueada.',
    },
    {
      file: 'confianca-versoes.webp',
      mobile: {
        file: 'confianca-versoes-mobile.webp',
        width: 468,
        height: 320,
      },
      alt: 'Versões do agente com teste A/B de 20%, versão publicada, versão reprovada e botão para voltar à versão anterior.',
    },
  ],
} as const

export const CONTROL = {
  eyebrow: 'Controle e visibilidade',
  title: 'Autonomia com freio de mão, trilha de auditoria e conta que fecha',
  subtitle:
    'Para o admin ligar uma equipe de agentes sem perder o controle do que cada um pode fazer.',
  items: [
    {
      title: 'Alcance',
      description:
        'O agente usa só as ferramentas dos módulos habilitados e dos servidores MCP que você liberar, uma a uma.',
      icon: Plug01Icon,
      file: 'gov-servidores-mcp.webp',
      alt: 'Servidores conectados, um só leitura e outro com leitura e escrita.',
    },
    {
      title: 'Identidade',
      description:
        'Roda como uma pessoa: o que ela não pode ver ou mudar, o agente também não pode.',
      icon: UserLock01Icon,
      file: 'gov-roda-como-pessoa.webp',
      alt: 'A conta da Ana e o agente ligados por um cadeado: o agente tem o mesmo acesso dela.',
    },
    {
      title: 'Aprovação',
      description:
        'Cada escrita é automática ou espera a sua aprovação. Importar contatos, disparar campanha e excluir sempre pedem aprovação.',
      icon: AiSecurity01Icon,
      file: 'gov-protecoes.webp',
      alt: 'Escudo com proteções embutidas: limite diário, horário permitido e confirmação quando importa.',
    },
    {
      title: 'Auditoria',
      description:
        'Cada execução fica registrada, com o custo. O inventário para a LGPD mostra responsável, módulos e taxa de aprovação, com exportação em CSV.',
      icon: FileSecurityIcon,
      file: 'gov-inventario-lgpd.webp',
      alt: 'Inventário de dados pessoais por módulo e agente, com botão Exportar.',
    },
  ],
  extras: [
    {
      title: 'Botão de emergência',
      description:
        'Pausar todos os agentes cancela a fila e as aprovações pendentes de uma vez.',
      icon: PauseCircleIcon,
      file: 'gov-botao-emergencia.webp',
      alt: 'Botão vermelho para pausar todos os agentes na hora.',
    },
    {
      title: 'Agentes que delegam',
      description:
        'Um agente pode entregar uma tarefa a outro, com limite de níveis, e o custo soma na execução principal.',
      icon: AiBrain01Icon,
      file: 'gov-agentes-delegam.webp',
      alt: 'Um coordenador delegando tarefas a outros agentes, com tudo registrado.',
    },
  ],
} as const

export const CONNECTED_MODULES = {
  eyebrow: 'Recursos conectados',
  title: 'Conectado aos módulos que você já usa',
  items: [
    {
      title: 'ServiceDesk',
      description:
        'Triagem, atribuição, SLA em risco e notas internas, sempre com a prévia antes de mudar o chamado.',
      href: '/product/servicedesk',
      file: 'recursos-servicedesk.webp',
      mobile: { file: 'recursos-servicedesk-mobile.webp' },
      alt: 'Lista de chamados com o agente SLA em risco sugerindo atribuir ao Time N2.',
    },
    {
      title: 'CRM',
      description:
        'Funil, propostas e tarefas de retorno, com o agente propondo e o time decidindo.',
      href: '/product/crm',
      file: 'recursos-crm.webp',
      mobile: { file: 'recursos-crm-mobile.webp' },
      alt: 'Funil de vendas com negócios parados e o agente sugerindo follow-up.',
    },
    {
      title: 'Comunicação',
      description:
        'Conversas paradas no WhatsApp e quem deve assumir cada uma. A mensagem ao cliente aparece como rascunho para você conferir no modo Build.',
      href: '/product/comunicacao',
      file: 'recursos-comunicacao.webp',
      mobile: { file: 'recursos-comunicacao-mobile.webp' },
      alt: 'Rascunho de mensagem aguardando confirmação, com botões Enviar e Editar.',
    },
    {
      title: 'Steel AI',
      description:
        'O assistente de conversa, os modos Ask, Build, Autopilot e Teste, as skills e a memória da mesma plataforma.',
      href: '/product/steel-ai',
      file: 'recursos-steel-ai.webp',
      mobile: { file: 'recursos-steel-ai-mobile.webp' },
      alt: 'Chat do Steel AI com modos Ask, Build, Autopilot e Teste, respondendo uma pergunta e pedindo confirmação.',
    },
  ],
} as const

export const SECURITY_BAND = {
  title: 'Seus dados, com segurança e transparência',
  icons: [ShieldUserIcon, Shield01Icon, TimeScheduleIcon],
} as const

export const FAQ = {
  eyebrow: 'Perguntas frequentes',
  title: 'O que você precisa saber antes de ligar o primeiro agente',
  items: [
    {
      question: 'O agente age sozinho?',
      answer:
        'Leituras rodam sozinhas. Cada escrita é automática ou espera a sua aprovação, conforme você configurar. Importar contatos, disparar campanha e excluir sempre pedem aprovação.',
    },
    {
      question: 'Posso testar antes de ativar?',
      answer:
        'Sim. No modo Teste o agente lê dados reais e só simula as escritas, sem alterar nada. Também há simulações de conversas difíceis, com nota por cenário, e toda mudança vira uma versão avaliada antes de publicar.',
    },
    {
      question: 'Quem vê o que o agente fez?',
      answer:
        'Cada execução fica registrada na linha do tempo, com a chamada ao modelo, a ferramenta usada, a aprovação, as proteções que agiram, os tokens e o custo. O inventário para a LGPD pode ser exportado em CSV.',
    },
    {
      question: 'Quais permissões o agente tem?',
      answer:
        'As do responsável humano. O que essa pessoa não pode ver ou mudar, o agente também não pode, e ele usa só as ferramentas dos módulos habilitados.',
    },
    {
      question: 'Como o custo é controlado?',
      answer:
        'Cada execução mostra os tokens e o custo, e o custo de agentes que delegam soma na execução principal. Para valores e planos, fale com vendas.',
    },
  ],
} as const
