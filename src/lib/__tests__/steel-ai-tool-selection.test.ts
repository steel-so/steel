import { describe, expect, it } from 'vitest'
import { createFakeAiMessage } from '@/src/__tests__/factories/steel-ai.factory'
import { ok } from '@/src/lib/result'
import { campaignDraftSection } from '../ai/campaign/draft-prompt'
import { buildSteelAiSystemPrompt } from '../ai/steel-ai-prompt'
import { STEEL_AI_TOOLS } from '../ai/tools'
import { agentSaveSkillTool } from '../ai/tools/agent-self'
import { CHOICE_AI_TOOLS } from '../ai/tools/ask-choice'
import {
  type AiToolAccess,
  availableTools,
  toolMeta,
  toToolSpecs,
} from '../ai/tools/registry'
import {
  compactSchema,
  compactToolSpec,
  deniesLaunch,
  detectModules,
  estimateTokens,
  FIND_TOOLS_MAX_RESULTS,
  FIND_TOOLS_TOOL_NAME,
  findTools,
  findToolsSpec,
  hasLaunchIntent,
  hasWriteIntent,
  keywordStems,
  MAX_PINNED_TOOLS,
  normalizeText,
  pinnedToolsFromHistory,
  scoreTool,
  selectionSpecs,
  selectSteelAiTools,
  TOOL_SPECS_TOKEN_BUDGET,
  wantsApolloImport,
  wantsDraftLaunch,
  wantsExplicitApollo,
  wantsLeadCreate,
  wantsLeadEdit,
  wantsListBuild,
  wantsMailingLists,
  wantsNewCampaign,
  wantsNewLeads,
} from '../ai/tools/selection'
import type { AnySteelAiTool } from '../ai/tools/types'

function tool(overrides: Partial<AnySteelAiTool>): AnySteelAiTool {
  return {
    name: 'x_tool',
    label: 'Ferramenta',
    module: null,
    kind: 'READ',
    description: 'Descrição.',
    parameters: { type: 'object', properties: {} },
    parse: (args) => ok(args),
    execute: async () => ok({ data: null, summary: 'ok' }),
    ...overrides,
  }
}

const platform = tool({ name: 'ws_overview', label: 'Consultando o workspace' })
const sdSearch = tool({
  name: 'sd_search_tickets',
  label: 'Consultando chamados',
  module: 'SERVICE_DESK',
  description: 'Busca chamados por status, fila e SLA.',
})
const sdSla = tool({
  name: 'sd_sla_at_risk',
  label: 'Consultando SLA em risco',
  module: 'SERVICE_DESK',
  description: 'Chamados com SLA perto de estourar.',
})
const sdCreate = tool({
  name: 'sd_create_ticket',
  label: 'Abrindo chamado',
  module: 'SERVICE_DESK',
  kind: 'CREATE',
  description: 'Abre um chamado.',
})
const crmLeads = tool({
  name: 'crm_list_leads',
  label: 'Consultando leads',
  module: 'CRM',
  description: 'Lista leads do funil.',
})
const crmLost = tool({
  name: 'crm_close_lead_lost',
  label: 'Fechando lead como perdido',
  module: 'CRM',
  kind: 'ACTION',
  description: 'Fecha o lead como perdido, com motivo.',
})
const zapConversations = tool({
  name: 'zap_conversations_list',
  label: 'Consultando conversas do WhatsApp',
  module: 'COMMUNICATION',
  description: 'Lista conversas.',
})

const ALL = [
  platform,
  sdSearch,
  sdSla,
  sdCreate,
  crmLeads,
  crmLost,
  zapConversations,
]
const names = (tools: readonly AnySteelAiTool[]) => tools.map((t) => t.name)

describe('text helpers', () => {
  it('should normalize accents, case and punctuation', () => {
    expect(normalizeText('  Transmissões, AÇÃO!  ')).toBe('transmissoes acao')
  })

  it('should detect modules by word prefixes, ambiguous words in several', () => {
    expect(detectModules('Quais chamados estão abertos?')).toEqual([
      'SERVICE_DESK',
    ])
    expect(detectModules('Mostre os leads do funil')).toEqual(['CRM'])
    expect(detectModules('mensagens do WhatsApp')).toEqual(['COMMUNICATION'])
    expect(detectModules('meus contatos')).toEqual([
      'SERVICE_DESK',
      'CRM',
      'COMMUNICATION',
    ])
    expect(detectModules('oi, tudo bem?')).toEqual([])
    expect(detectModules('')).toEqual([])
    // Prefix of a word, not a substring in the middle of one.
    expect(detectModules('a fileira')).toEqual([])
  })

  it('should detect Apollo prospecting and import requests as CRM', () => {
    expect(detectModules('Prospecte clínicas em Curitiba')).toContain('CRM')
    expect(detectModules('Importe os contatos do Apollo')).toContain('CRM')
    expect(detectModules('Salve o rascunho da campanha')).toContain('CRM')
    expect(detectModules('Inicie o disparo da campanha')).toContain('CRM')
  })

  it('should spot a change request', () => {
    expect(hasWriteIntent('Crie uma tarefa')).toBe(true)
    expect(hasWriteIntent('feche o lead como perdido')).toBe(true)
    expect(hasWriteIntent('quantos leads tenho?')).toBe(false)
    expect(hasWriteIntent('chamados críticos')).toBe(false)
  })

  it('should keep 5-char stems of meaningful words only', () => {
    expect(keywordStems('Quais são os chamados da fila?')).toEqual([
      'chama',
      'fila',
    ])
  })

  it('should score name/label hits above description hits', () => {
    const stems = keywordStems('SLA em risco')
    expect(scoreTool(sdSla, stems)).toBeGreaterThan(scoreTool(sdSearch, stems))
    expect(scoreTool(sdSearch, stems)).toBe(1)
    expect(scoreTool(crmLeads, [])).toBe(0)
  })

  it('should estimate ~4 chars per token', () => {
    expect(estimateTokens('')).toBe(0)
    expect(estimateTokens('abcde')).toBe(2)
  })
})

describe('compactSchema() / compactToolSpec()', () => {
  it('should drop bounds and additionalProperties but keep the contract', () => {
    const schema = {
      type: 'object',
      additionalProperties: false,
      required: ['title'],
      properties: {
        title: { type: 'string', maxLength: 200, minLength: 1 },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'd' },
        tags: { type: 'array', items: { type: 'string' }, maxItems: 5 },
        minimum: { type: 'number' },
        kind: { type: 'string', enum: ['a', 'b'] },
      },
    }
    expect(compactSchema(schema)).toEqual({
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string' },
        limit: { type: 'integer', description: 'd' },
        tags: { type: 'array', items: { type: 'string' } },
        minimum: { type: 'number' },
        kind: { type: 'string', enum: ['a', 'b'] },
      },
    })
  })

  it('should collapse whitespace in descriptions', () => {
    expect(
      compactToolSpec({
        name: 'a',
        description: '  linha um\n   linha dois ',
        parameters: { type: 'object' },
      }).description,
    ).toBe('linha um linha dois')
  })

  it('should make toToolSpecs compact too', () => {
    expect(
      toToolSpecs([
        tool({ parameters: { type: 'object', additionalProperties: false } }),
      ])[0].parameters,
    ).toEqual({ type: 'object' })
  })
})

describe('selectSteelAiTools()', () => {
  it('should always keep platform tools and offer the finder for the rest', () => {
    const selection = selectSteelAiTools({ available: ALL, message: 'Oi' })
    expect(names(selection.tools)).toEqual(['ws_overview'])
    expect(selection.modules).toEqual([])
    expect(selection.offerFinder).toBe(true)
    expect(names(selectionSpecs(selection) as never)).toEqual([
      'ws_overview',
      FIND_TOOLS_TOOL_NAME,
    ])
  })

  it('should add the tools of the detected module, reads first', () => {
    const selection = selectSteelAiTools({
      available: ALL,
      message: 'Quais chamados estão abertos?',
    })
    expect(names(selection.tools)).toEqual([
      'ws_overview',
      'sd_search_tickets',
      'sd_sla_at_risk',
      'sd_create_ticket',
    ])
    expect(selection.modules).toEqual(['SERVICE_DESK'])
  })

  it('should rank write tools first on a change request and respect the budget', () => {
    const budget =
      estimateTokens(JSON.stringify(findToolsSpec())) +
      estimateTokens(JSON.stringify(compactToolSpec(platform))) +
      estimateTokens(JSON.stringify(compactToolSpec(crmLost)))
    const selection = selectSteelAiTools({
      available: ALL,
      message: 'Feche o lead da Acme como perdido',
      budgetTokens: budget,
    })
    expect(names(selection.tools)).toEqual([
      'ws_overview',
      'crm_close_lead_lost',
    ])
    expect(selection.offerFinder).toBe(true)
  })

  it('should not offer the finder when everything fits', () => {
    const selection = selectSteelAiTools({
      available: [platform, crmLeads],
      message: 'leads',
    })
    expect(selection.offerFinder).toBe(false)
    expect(names(selectionSpecs(selection) as never)).toEqual([
      'ws_overview',
      'crm_list_leads',
    ])
  })

  it('should keep pinned tools (only allowed ones) and use their modules', () => {
    const selection = selectSteelAiTools({
      available: ALL,
      message: 'e os de ontem?',
      pinned: [
        'crm_list_leads',
        'removed_tool',
        'crm_list_leads',
        'ws_overview',
      ],
    })
    expect(names(selection.tools)).toEqual([
      'ws_overview',
      'crm_list_leads',
      'crm_close_lead_lost',
    ])
    expect(selection.modules).toEqual(['CRM'])
  })

  it('should cap the pinned tools', () => {
    const many = Array.from({ length: MAX_PINNED_TOOLS + 3 }, (_, i) =>
      tool({ name: `crm_t${i}`, module: 'CRM' }),
    )
    const selection = selectSteelAiTools({
      available: many,
      message: 'oi',
      pinned: names(many),
      budgetTokens: 0,
    })
    expect(selection.tools).toHaveLength(MAX_PINNED_TOOLS)
  })

  it('should fall back to the previous user message for the module', () => {
    const selection = selectSteelAiTools({
      available: ALL,
      message: 'e agora?',
      previousMessages: ['Mostre as conversas do WhatsApp', 'antes'],
    })
    expect(selection.modules).toEqual(['COMMUNICATION'])
    expect(names(selection.tools)).toContain('zap_conversations_list')
  })

  it('should ignore modules the caller has no tools for', () => {
    const selection = selectSteelAiTools({
      available: [platform, crmLeads],
      message: 'chamados do WhatsApp',
    })
    expect(selection.modules).toEqual([])
  })
})

describe('findTools()', () => {
  it('should list allowed tools of a module, ranked by the query', () => {
    const found = findTools(ALL, { module: 'CRM', query: 'perdido' })
    expect(found.names).toEqual(['crm_close_lead_lost'])
    expect(found.data.tools[0]).toEqual({
      name: 'crm_close_lead_lost',
      kind: 'ACTION',
      module: 'CRM',
      summary: 'Fecha o lead como perdido, com motivo.',
    })
    expect(found.summary).toBe('1 ferramenta(s) encontrada(s)')
  })

  it('should infer the module from the query and ignore a bogus module', () => {
    expect(findTools(ALL, { module: 'NOPE', query: 'whatsapp' }).names).toEqual(
      ['zap_conversations_list'],
    )
    expect(findTools(ALL, { query: 42 }).names).toEqual([
      'sd_search_tickets',
      'sd_sla_at_risk',
      'sd_create_ticket',
      'crm_list_leads',
      'crm_close_lead_lost',
      'zap_conversations_list',
    ])
  })

  it('should cap the results, cut long descriptions and say when nothing matched', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      tool({
        name: `sd_t${i}`,
        module: 'SERVICE_DESK',
        description: `${'x'.repeat(200)} fim`,
      }),
    )
    const found = findTools(many, { module: 'SERVICE_DESK' })
    expect(found.names).toHaveLength(FIND_TOOLS_MAX_RESULTS)
    expect(found.data.tools[0].summary).toHaveLength(158)
    expect(findTools(ALL, { query: 'xyzzy' })).toMatchObject({
      names: [],
      summary: 'Nenhuma ferramenta encontrada',
    })
  })

  it('should never offer a tool outside the allowed list', () => {
    expect(
      findTools([platform, crmLeads], { module: 'SERVICE_DESK' }).names,
    ).toEqual([])
  })
})

describe('pinnedToolsFromHistory()', () => {
  it('should collect called and activated tools, most recent first', () => {
    const rows = [
      createFakeAiMessage({
        role: 'ASSISTANT',
        toolCalls: [{ id: 'a', name: 'sd_search_tickets', arguments: {} }],
      }),
      createFakeAiMessage({
        role: 'TOOL',
        toolName: FIND_TOOLS_TOOL_NAME,
        content: JSON.stringify({
          status: 'done',
          data: { tools: [{ name: 'crm_list_leads' }, { name: 7 }] },
        }),
      }),
      createFakeAiMessage({
        role: 'ASSISTANT',
        toolCalls: [
          { id: 'b', name: FIND_TOOLS_TOOL_NAME, arguments: {} },
          { id: 'c', name: 'sd_search_tickets', arguments: {} },
          null,
        ] as never,
      }),
      createFakeAiMessage({
        role: 'TOOL',
        toolName: FIND_TOOLS_TOOL_NAME,
        content: '{trunc',
      }),
      createFakeAiMessage({
        role: 'TOOL',
        toolName: FIND_TOOLS_TOOL_NAME,
        content: '{}',
      }),
      createFakeAiMessage({ role: 'ASSISTANT', toolCalls: null }),
      createFakeAiMessage({ role: 'USER' }),
    ]
    expect(pinnedToolsFromHistory(rows)).toEqual([
      'sd_search_tickets',
      'crm_list_leads',
    ])
  })
})

describe('meta-tool label', () => {
  it('should describe steel_find_tools in the transcript', () => {
    expect(toolMeta(FIND_TOOLS_TOOL_NAME)).toEqual({
      label: 'Procurando ferramentas',
      module: null,
    })
  })
})

/* ----------------------- token budget on the real registry ----------------------- */

const FULL_ACCESS: AiToolAccess = {
  modules: ['SERVICE_DESK', 'CRM', 'COMMUNICATION'],
  isPrivileged: true,
  permissions: null,
  agentModeEnabled: true,
  aiEnabled: true,
  agentsEnabled: true,
  autopilotEnabled: false,
}

/** What every call sent before this change: all tools, raw schemas. */
function legacyToolTokens(tools: readonly AnySteelAiTool[]): number {
  return estimateTokens(
    JSON.stringify(
      tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    ),
  )
}

function firstTurnTokens(message: string): number {
  const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)
  const specs = selectionSpecs(selectSteelAiTools({ available, message }))
  const system = buildSteelAiSystemPrompt({
    userName: 'Ana Souza',
    workspaceName: 'Acme Telecom',
    now: new Date('2026-10-06T12:00:00Z'),
    timezone: 'America/Sao_Paulo',
    modules: FULL_ACCESS.modules,
    mode: 'AGENT',
  })
  return (
    estimateTokens(system) +
    estimateTokens(JSON.stringify(specs)) +
    estimateTokens(message)
  )
}

describe('token budget (real Steel AI registry)', () => {
  const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)

  it('should have sent ~14k tokens of tool specs per call before', () => {
    expect(legacyToolTokens(available)).toBeGreaterThan(13_000)
  })

  it.each([
    'Oi, tudo bem?',
    'Quais chamados estão com SLA em risco hoje?',
    'Abra um chamado de incidente: a impressora do 3º andar parou',
    'Crie uma tarefa no CRM para ligar para a Acme amanhã',
    'Quantos leads entraram esta semana e quais oportunidades estão paradas?',
    'Resuma as últimas conversas do WhatsApp sem resposta',
    'Mostre meus contatos e clientes',
  ])('should keep a first turn under ~5k input tokens: %s', (message) => {
    expect(firstTurnTokens(message)).toBeLessThanOrEqual(5_000)
  })

  it.each([
    [
      'Quais chamados estão com SLA em risco hoje?',
      ['sd_sla_at_risk', 'sd_search_tickets'],
    ],
    ['Abra um chamado de incidente: a impressora parou', ['sd_create_ticket']],
    ['Feche o lead da Acme como perdido', ['crm_close_lead_lost']],
    ['Envie uma mensagem no WhatsApp para o João', ['zap_message_send_text']],
  ])('should pick the tools the request needs: %s', (message, expected) => {
    const picked = names(selectSteelAiTools({ available, message }).tools)
    for (const name of expected) expect(picked).toContain(name)
  })

  it('should keep the on-demand Wiki tools out of unrelated rounds', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'Quais chamados estão com SLA em risco hoje?',
      }).tools,
    )
    expect(picked).not.toContain('wiki_pages_list')
    expect(picked).toContain('sd_search_tickets')
  })

  it('should offer the Wiki tools when the request mentions the Wiki', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'Procure na Wiki a página de onboarding',
      }).tools,
    )
    expect(picked).toContain('wiki_pages_list')
  })

  it('should let steel_find_tools surface the on-demand Wiki tools', () => {
    expect(findTools(available, { query: 'wiki' }).names).toContain(
      'wiki_pages_list',
    )
    expect(
      findTools(available, { module: 'CRM', query: 'wiki' }).names,
    ).not.toContain('wiki_pages_list')
  })

  it('should keep the tool specs of any selection within the budget', () => {
    const selection = selectSteelAiTools({
      available,
      message: 'chamados leads conversas whatsapp crm servicedesk',
    })
    const specsTokens = estimateTokens(
      JSON.stringify(selectionSpecs(selection)),
    )
    expect(specsTokens).toBeLessThanOrEqual(TOOL_SPECS_TOKEN_BUDGET)
    expect(selection.tools.length).toBeLessThan(available.length)
  })

  it('should find every allowed tool by module through the meta-tool', () => {
    const reachable = new Set<string>()
    for (const module of FULL_ACCESS.modules) {
      // No query: the first page of the module; queries reach the rest.
      for (const name of findTools(available, { module }).names) {
        reachable.add(name)
      }
      for (const t of available.filter((x) => x.module === module)) {
        for (const name of findTools(available, { module, query: t.label })
          .names) {
          reachable.add(name)
        }
      }
    }
    const moduleTools = available.filter((t) => t.module)
    expect(moduleTools.every((t) => reachable.has(t.name))).toBe(true)
  })
})

describe('new leads go to Apollo, not to the CRM list', () => {
  it('should recognise requests for new leads or Apollo', () => {
    expect(
      wantsNewLeads(
        'lista de leads da área de saúde de Santos-SP, só cargos de decisão',
      ),
    ).toBe(true)
    expect(wantsNewLeads('pensei em trazer leads do apollo')).toBe(true)
    expect(wantsNewLeads('fazer nova busca no Apollo')).toBe(true)
    expect(wantsNewLeads('prospecte clínicas em Curitiba')).toBe(true)
    expect(wantsNewLeads('quais leads estão em negociação?')).toBe(false)
    expect(wantsNewLeads('oi')).toBe(false)
  })

  it('should offer the Apollo preview before crm_list_leads', () => {
    const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)
    const { tools } = selectSteelAiTools({
      available,
      message:
        'lista de leads da área de saúde de Santos-SP, só cargos de decisão',
    })
    const names = tools.map((t) => t.name)
    expect(names).toContain('crm_apollo_preview_campaign')
    expect(names).toContain('crm_apollo_propose_import')
    const apollo = names.indexOf('crm_apollo_preview_campaign')
    const list = names.indexOf('crm_list_leads')
    expect(list === -1 || apollo < list).toBe(true)
  })

  it('should tell the prompt to prefer the Apollo preview for new leads', () => {
    const prompt = buildSteelAiSystemPrompt({
      userName: 'Ana',
      workspaceName: 'Acme',
      now: new Date('2026-10-06T12:00:00Z'),
      timezone: 'America/Sao_Paulo',
      modules: ['CRM'],
      mode: 'AGENT',
    })
    expect(prompt).toContain('Leads NOVOS')
    expect(prompt).toContain('nunca responda com crm_list_leads')
  })
})

describe('creating one lead by hand', () => {
  it.each([
    'criar lead qa-lead-382b com telefone 11944443333, origem Cadastro manual',
    'crie um lead com nome qa-lead-382, telefone 11955554444',
    'novo lead: Maria QA 382, telefone 11955554444',
  ])('offers crm_create_lead and no Apollo for "%s"', (message) => {
    expect(wantsLeadCreate(message)).toBe(true)
    expect(wantsNewLeads(message)).toBe(false)
  })

  it.each([
    'prospecte clínicas em Curitiba',
    'quero novos leads de saúde no apollo',
    'criar uma lista de leads do segmento saúde',
    'criar campanha para os leads',
    'novo lead de clínicas em Curitiba',
    'inclua o telefone 11999990000 no lead qa-lead-382',
    'atualiza o lead X: crie telefone novo',
  ])('does not read "%s" as a manual create', (message) => {
    expect(wantsLeadCreate(message)).toBe(false)
  })

  it('still lets "novo lead de clínicas" prospect', () => {
    expect(wantsNewLeads('novo lead de clínicas em Curitiba')).toBe(true)
  })

  describe('with the real registry', () => {
    const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)
    const pick = (message: string) =>
      names(selectSteelAiTools({ available, message }).tools)

    it('selects crm_create_lead for a manual create with a phone', () => {
      const picked = pick('criar lead qa-lead-382b com telefone 11944443333')
      expect(picked).toContain('crm_create_lead')
      expect(picked).not.toContain('crm_apollo_propose_import')
    })

    it('does not select crm_create_lead to prospect clinics', () => {
      const picked = pick('prospecte clínicas em Curitiba')
      expect(picked).not.toContain('crm_create_lead')
      expect(picked).toContain('crm_apollo_preview_campaign')
    })

    it.each([
      'criar um lead de clínicas em Curitiba',
      'novo lead de clínicas em Curitiba',
    ])('reads "%s" as a segment search, not a manual create', (message) => {
      expect(wantsLeadCreate(message)).toBe(false)
    })
  })
})

describe('counting CRM leads uses the CRM list tool', () => {
  const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)
  const namesFor = (message: string) =>
    selectSteelAiTools({ available, message }).tools.map((tool) => tool.name)

  it('should select crm_list_leads and no Apollo tool for a count', () => {
    for (const message of [
      'quantos leads eu tenho',
      'liste os leads',
      'quero que leia todos os leads e me fale o nome e a empresa',
    ]) {
      const names = namesFor(message)
      expect(names).toContain('crm_list_leads')
      expect(names.some((name) => name.startsWith('crm_apollo_'))).toBe(false)
    }
  })

  it('should tell the model to count with crm_list_leads', () => {
    const prompt = buildSteelAiSystemPrompt({
      userName: 'Ana Souza',
      workspaceName: 'Acme Telecom',
      now: new Date('2026-10-06T12:00:00Z'),
      timezone: 'America/Sao_Paulo',
      modules: FULL_ACCESS.modules,
      mode: 'AGENT',
    })
    expect(prompt).toContain('chame crm_list_leads SEM filtros')
  })
})

describe('new campaign goes through the guided card only', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const namesFor = (message: string, previousMessages?: string[]) =>
    selectSteelAiTools({ available, message, previousMessages }).tools.map(
      (tool) => tool.name,
    )

  it('should detect creating a campaign but not launching one', () => {
    expect(wantsNewCampaign('quero criar uma nova campanha')).toBe(true)
    expect(wantsNewCampaign('nova campanha de e-mail')).toBe(true)
    expect(wantsNewCampaign('dispare a campanha de natal')).toBe(false)
    expect(wantsNewCampaign('oi')).toBe(false)
  })

  it('should open the wizard for "cria campanha de boas-vindas só rascunho"', () => {
    const message = 'cria campanha de boas-vindas só rascunho'
    expect(wantsNewCampaign(message)).toBe(true)
    expect(wantsNewCampaign('monta uma campanha de natal')).toBe(true)
    const prepare =
      'prepara a campanha de boas-vindas mas não envie nada, sem disparar'
    expect(wantsNewCampaign(prepare)).toBe(true)
    expect(namesFor(prepare)).toContain('crm_campaign_open_wizard')
    expect(namesFor(prepare)).not.toContain('crm_apollo_preview_campaign')
    expect(namesFor(message)).toContain('crm_campaign_open_wizard')
    expect(namesFor(message)).not.toContain('crm_campaign_propose_launch')
  })

  it('should offer the wizard and hide save_draft and propose_launch', () => {
    const names = namesFor('quero criar uma nova campanha')
    expect(names).toContain('crm_campaign_open_wizard')
    expect(names).not.toContain('crm_campaign_save_draft')
    expect(names).not.toContain('crm_campaign_propose_launch')
  })

  it('should open Apollo, not the wizard, for "uma nova lista" without campanha', () => {
    const message =
      'quero uma nova lista do segmento de saúde e da cidade Santos, Brazil'
    expect(wantsNewLeads(message)).toBe(true)
    expect(wantsNewCampaign(message)).toBe(false)
    const names = namesFor(message)
    expect(names).toContain('crm_apollo_preview_campaign')
    expect(names).not.toContain('crm_campaign_open_wizard')
    expect(firstTurnTokens(message)).toBeLessThan(5_000)
  })

  it('should do the same in a custom agent chat (allowlist, wizard allowed)', () => {
    const message =
      'quero uma nova lista do segmento de saúde e da cidade Santos, Brazil'
    const allowed = new Set([
      'crm_apollo_preview_campaign',
      'crm_apollo_propose_import',
      'crm_campaign_open_wizard',
      'crm_list_leads',
    ])
    const agentTools = available.filter((tool) => allowed.has(tool.name))
    const names = selectSteelAiTools({
      available: agentTools,
      message,
    }).tools.map((tool) => tool.name)
    expect(names).toContain('crm_apollo_preview_campaign')
    expect(names).not.toContain('crm_campaign_open_wizard')
  })

  it('should recognise other ways to ask for a list of a segment', () => {
    expect(wantsNewLeads('me traga uma lista de leads de dentistas')).toBe(true)
    expect(wantsNewLeads('me monte uma lista do segmento de saúde')).toBe(true)
    expect(wantsNewLeads('quais listas eu tenho?')).toBe(false)
  })

  it('should keep CRM list requests on the CRM path', () => {
    for (const message of [
      'crie uma nova lista de clientes',
      'mostre a lista de clientes em Curitiba',
    ]) {
      expect(wantsNewLeads(message)).toBe(false)
      const names = namesFor(message)
      expect(names).not.toContain('crm_apollo_preview_campaign')
      expect(names).not.toContain('crm_apollo_propose_import')
    }
  })

  it('should run the preview first when the list is mixed with campanha and Apollo', () => {
    const phrases = [
      'vamos montar a lista da campanha busque no apollo segmente saúde e cidade de Santos, Brazil',
      'quero uma nova lista do segmento de saúde e da cidade Santos, Brazil',
    ]
    const allowed = new Set([
      'crm_apollo_preview_campaign',
      'crm_apollo_propose_import',
      'crm_campaign_open_wizard',
      'crm_campaign_save_draft',
    ])
    for (const message of phrases) {
      for (const pool of [
        available,
        available.filter((tool) => allowed.has(tool.name)),
      ]) {
        const names = selectSteelAiTools({ available: pool, message }).tools.map(
          (tool) => tool.name,
        )
        expect(names).toContain('crm_apollo_preview_campaign')
        expect(names).not.toContain('crm_campaign_open_wizard')
      }
    }
  })

  it('should keep the first turn under budget for the mixed phrase', () => {
    expect(
      firstTurnTokens(
        'vamos montar a lista da campanha busque no apollo segmente saúde e cidade de Santos, Brazil',
      ),
    ).toBeLessThan(5_000)
  })

  it('should still open the wizard for campaigns that mention a CRM list', () => {
    for (const message of [
      'crie uma campanha para a lista de clientes em Curitiba',
      'quero criar uma nova campanha com uma nova lista',
    ]) {
      expect(wantsNewLeads(message)).toBe(false)
      expect(namesFor(message)).toContain('crm_campaign_open_wizard')
    }
  })

  it('should let "criar campanha" beat a segment list, but not explicit Apollo', () => {
    expect(
      namesFor('quero criar uma campanha com a lista do segmento de saúde'),
    ).toContain('crm_campaign_open_wizard')
    expect(
      namesFor('crie uma campanha e busque no apollo leads de saúde'),
    ).not.toContain('crm_campaign_open_wizard')
  })

  it('should keep "lista de leads do CRM" on the CRM path', () => {
    for (const message of [
      'mostre a lista de leads do CRM',
      'quero ver a lista de leads da minha base',
      'mostre a lista de leads que já tenho',
      'busque meus leads',
    ]) {
      expect(wantsNewLeads(message)).toBe(false)
      expect(namesFor(message)).not.toContain('crm_apollo_preview_campaign')
    }
  })

  it('should keep "leads novos" reads on the CRM path', () => {
    for (const message of [
      'quais leads novos eu tenho?',
      'mostre os leads novos do CRM',
    ]) {
      expect(wantsNewLeads(message)).toBe(false)
      expect(namesFor(message)).not.toContain('crm_apollo_preview_campaign')
    }
  })

  it('should keep Apollo when the CRM is only the destination', () => {
    for (const message of [
      'traga novos leads para minha base',
      'prospecte clínicas em Curitiba e salve na minha base',
      'prospecte clínicas em Curitiba e salve no CRM',
      'traga leads novos para o CRM',
    ]) {
      expect(wantsNewLeads(message)).toBe(true)
      expect(namesFor(message)).toContain('crm_apollo_preview_campaign')
    }
  })

  it('should follow the object-vs-destination table for the CRM marker', () => {
    const apollo = [
      'traga novos leads para minha base',
      'prospecte clínicas em Curitiba e salve na minha base',
      'traga leads novos para o CRM',
      'prospecte clínicas em Curitiba e salve no CRM',
      'me traga uma lista de leads de dentistas',
      'mostre a lista de leads do CRM no apollo',
    ]
    const crm = [
      'busque meus leads',
      'mostre a lista de leads do CRM',
      'quais leads novos eu tenho?',
      'mostre os leads novos do CRM',
      'leads que já tenho em Curitiba',
    ]
    for (const message of apollo) {
      expect(namesFor(message), message).toContain('crm_apollo_preview_campaign')
    }
    for (const message of crm) {
      expect(namesFor(message), message).not.toContain(
        'crm_apollo_preview_campaign',
      )
    }
  })

  it('should open the wizard for a prospecting campaign request', () => {
    const message = 'quero criar uma campanha de prospecção de saúde em Santos'
    expect(wantsExplicitApollo(message)).toBe(false)
    expect(namesFor(message)).toContain('crm_campaign_open_wizard')
  })

  it('should open the wizard for a plain campaign request', () => {
    const names = namesFor('quero criar uma nova campanha de saúde')
    expect(names).toContain('crm_campaign_open_wizard')
  })

  it('should tell the prompt to preview first without asking questions', () => {
    const prompt = buildSteelAiSystemPrompt({
      userName: 'Ana',
      workspaceName: 'Acme',
      now: new Date('2026-10-06T12:00:00Z'),
      timezone: 'America/Sao_Paulo',
      modules: ['CRM'],
      mode: 'AGENT',
    })
    expect(prompt).toContain('sem perguntar cargos nem celular antes')
    expect(prompt).toContain('Nunca abra o card guiado e pergunte na mesma resposta')
  })

  it('should offer the wizard again on a follow-up without keywords', () => {
    const names = namesFor('quero outra', ['criar uma nova campanha'])
    expect(names).toContain('crm_campaign_open_wizard')
    expect(names).not.toContain('crm_campaign_propose_launch')
  })

  it.each([
    'salva o rascunho da campanha de natal',
    'me mostra as campanhas que eu tenho',
    'quero ver a campanha de boas-vindas, sem enviar nada',
  ])('should not offer propose_launch without a launch ask: %s', (text) => {
    expect(namesFor(text)).not.toContain('crm_campaign_propose_launch')
  })

  it.each([
    'dispara a campanha',
    'pode mandar a campanha',
    'dispara a campanha Novidades do Steel Q3',
  ])('should offer propose_launch and no workspace search for: %s', (text) => {
    const names = namesFor(text)
    expect(names).toContain('crm_campaign_propose_launch')
    expect(names).not.toContain('ws_search')
  })

  it('should keep the workspace search when nothing is launched', () => {
    expect(namesFor('busca a campanha de natal')).toContain('ws_search')
  })

  it('should keep propose_launch when the user asks to launch', () => {
    const names = namesFor('dispare a campanha de natal')
    expect(names).toContain('crm_campaign_propose_launch')
  })

  it.each([
    'Show, rascunho criado, podemos enviar agora?',
    'podemos enviar agora?',
  ])('should offer propose_launch for a draft launch ask: %s', (text) => {
    const names = namesFor(text, ['criar uma campanha de teste'])
    expect(names).toContain('crm_campaign_propose_launch')
  })

  it('should offer propose_launch for a bare draft ask without history', () => {
    const names = namesFor('rascunho criado, pode enviar?')
    expect(names).toContain('crm_campaign_propose_launch')
  })

  it.each([
    'altera o telefone do lead João Silva',
    'muda a empresa do lead João Silva',
    'atualiza o lead João Silva: empresa vira Acme',
  ])(
    'should offer find and update to edit a lead: %s',
    (message) => {
      expect(wantsLeadEdit(message)).toBe(true)
      expect(hasWriteIntent(message)).toBe(true)
      const names = namesFor(message)
      expect(names).toContain('crm_list_leads')
      expect(names).toContain('crm_update_lead')
    },
  )

  it('should read "muda" as a change verb only as a whole word', () => {
    expect(hasWriteIntent('muda a empresa do lead X')).toBe(true)
    expect(hasWriteIntent('quais as mudanças no pipeline?')).toBe(false)
    expect(hasWriteIntent('estou mudando de etapa')).toBe(false)
  })

  it('should not treat other lead requests as edits', () => {
    for (const message of [
      'exclua o lead João Silva',
      'crie um lead novo',
      'quantos leads eu tenho',
    ]) {
      expect(wantsLeadEdit(message)).toBe(false)
    }
  })
})

describe('importing after an Apollo search', () => {
  const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)

  it.each(['importa os 50 primeiros', 'importa esses', 'Importe 30'])(
    'reads "%s" as an import follow-up',
    (message) => {
      expect(wantsApolloImport(message)).toBe(true)
    },
  )

  it('does not read a file import as an Apollo import', () => {
    expect(wantsApolloImport('importar leads de uma planilha csv')).toBe(false)
  })

  it('does not read a negated import as an Apollo import', () => {
    expect(wantsApolloImport('só a prévia, sem importar')).toBe(false)
    expect(wantsApolloImport('não importe ainda')).toBe(false)
  })

  it('offers the import proposal when an Apollo tool was used before', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'importa os 50 primeiros',
        pinned: ['crm_apollo_preview_campaign'],
      }).tools,
    )
    expect(picked).toContain('crm_apollo_propose_import')
  })

  it('offers the import proposal when the last message was a search', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'importa esses',
        previousMessages: ['busque leads de clínicas em Campinas'],
      }).tools,
    )
    expect(picked).toContain('crm_apollo_propose_import')
  })

  it('offers the import after the QA search "donos de clínicas em Santos"', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'importa os 20 primeiros',
        previousMessages: ['busque donos de clínicas em Santos'],
        pinned: ['crm_apollo_preview_campaign'],
      }).tools,
    )
    expect(picked).toContain('crm_apollo_propose_import')
  })

  it('offers the import for "importa os 20 primeiros" after a preview', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'importa os 20 primeiros',
        previousMessages: ['quantos dentistas existem em Curitiba?'],
        pinned: ['crm_apollo_preview_campaign'],
      }).tools,
    )
    expect(picked).toContain('crm_apollo_propose_import')
  })

  it('keeps the import proposal out of a CRM request with no search', () => {
    const message = 'mostra meus leads do CRM'
    const picked = names(selectSteelAiTools({ available, message }).tools)
    expect(picked).not.toContain('crm_apollo_propose_import')
  })

  it('does not add the import proposal without a previous search', () => {
    const picked = names(
      selectSteelAiTools({ available, message: 'importa esses' }).tools,
    )
    expect(picked).not.toContain('crm_apollo_propose_import')
  })
})

describe('asking for the own mailing lists', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const pick = (message: string) =>
    names(selectSteelAiTools({ available, message }).tools)

  it.each([
    'minhas listas',
    'quais são minhas listas de mailing?',
    'mostra minhas listas',
  ])('offers the list tool, not the search nor the card, for "%s"', (text) => {
    expect(wantsMailingLists(text)).toBe(true)
    const picked = pick(text)
    expect(picked).toContain('crm_list_mailing_lists')
    expect(picked).not.toContain('ws_search')
    expect(picked).not.toContain('crm_campaign_open_wizard')
  })

  it.each([
    'quero criar uma campanha com minhas listas',
    'nova lista de dentistas em Campinas',
    'traz os leads de hoje',
    'me traz leads de clínica em Santos',
    'busca no mailing o telefone da Ana',
    'mostra listas de leads de Santos',
  ])('does not take "%s" as a lists question', (text) => {
    expect(wantsMailingLists(text)).toBe(false)
  })

  it('keeps the workspace search for a name lookup', () => {
    expect(pick('busca no mailing o telefone da Ana')).toContain('ws_search')
  })
})

describe('a draft-only campaign request', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const message =
    'quero criar uma campanha de boas-vindas para novos clientes de telecom em Santos, só rascunho, sem enviar nada'

  it.each(['sem enviar nada', 'não dispare ainda', 'nunca envie sem eu ver'])(
    'does not read "%s" as a launch',
    (text) => {
      expect(hasLaunchIntent(text)).toBe(false)
    },
  )

  it.each(['dispare a campanha de natal', 'envie agora e não espere'])(
    'still reads "%s" as a launch',
    (text) => {
      expect(hasLaunchIntent(text)).toBe(true)
    },
  )

  it.each([
    'pode mandar a campanha',
    'pode executar a campanha',
    'executa a campanha Novidades do Steel Q3',
    'manda a campanha agora',
    'publica o rascunho',
    'dispara a campanha',
    'faz o envio da qa-e2e-camp',
    'quero o envio da campanha qa-e2e-camp',
    'vamos fazer o envio da campanha',
    'pode fazer o envio',
  ])('reads "%s" as a launch', (text) => {
    expect(hasLaunchIntent(text)).toBe(true)
  })

  it.each([
    'sem mandar a campanha ainda',
    'não executa a campanha',
    'não pode mandar a campanha',
    'manda o resumo',
    'manda o resumo da campanha para o time',
    'quais campanhas ativas eu tenho',
    'qual o custo do envio de e-mail',
    'qual o envio da campanha de natal',
    'mostra o envio da campanha X',
    'resultado do envio da campanha',
  ])('does not read "%s" as a launch', (text) => {
    expect(hasLaunchIntent(text)).toBe(false)
  })

  it.each([
    'pode mandar a campanha',
    'pode executar a campanha',
    'executa a campanha Novidades do Steel Q3',
    'dispara a campanha',
    'disparem a campanha',
  ])(
    'offers the launch proposal and not the card for "%s" after creating',
    (text) => {
      const picked = names(
        selectSteelAiTools({
          available,
          message: text,
          previousMessages: ['agora vamos criar uma campanha'],
        }).tools,
      )
      expect(picked).toContain('crm_campaign_propose_launch')
      expect(picked).not.toContain('crm_campaign_open_wizard')
    },
  )

  it.each(['sem mandar a campanha ainda', 'não executa a campanha'])(
    'does not offer the launch proposal for "%s"',
    (text) => {
      const picked = names(
        selectSteelAiTools({
          available,
          message: text,
          previousMessages: ['agora vamos criar uma campanha'],
        }).tools,
      )
      expect(picked).not.toContain('crm_campaign_propose_launch')
    },
  )

  it.each([
    'pode mandar a campanha',
    'dispara a campanha',
    'pode executar a campanha',
    'executa a campanha Novidades do Steel Q3',
  ])('never offers a deleting tool for "%s"', (text) => {
    const picked = selectSteelAiTools({
      available,
      message: text,
      previousMessages: ['agora vamos criar uma campanha'],
    }).tools
    expect(picked.filter((tool) => tool.kind === 'DELETE')).toEqual([])
    expect(names(picked)).not.toContain('crm_list_pipelines')
    expect(names(picked)).toContain('crm_campaign_propose_launch')
  })

  it.each(['crm_delete_person', 'crm_list_pipelines'])(
    'does not keep the pinned %s on "pode mandar a campanha"',
    (pinnedName) => {
      const picked = names(
        selectSteelAiTools({
          available,
          message: 'pode mandar a campanha',
          previousMessages: ['agora vamos criar uma campanha'],
          pinned: [pinnedName, 'crm_campaign_propose_launch'],
        }).tools,
      )
      expect(picked).not.toContain(pinnedName)
      expect(picked).toContain('crm_campaign_propose_launch')
      expect(picked).not.toContain('crm_campaign_open_wizard')
    },
  )

  it('keeps a pinned delete tool when the user asks to delete', () => {
    const picked = names(
      selectSteelAiTools({
        available,
        message: 'exclua o contato João Silva do CRM',
        pinned: ['crm_delete_person'],
      }).tools,
    )
    expect(picked).toContain('crm_delete_person')
  })

  it('still offers the delete tool when the user asks to delete', () => {
    const picked = names(
      selectSteelAiTools({ available, message: 'exclua o contato João Silva do CRM' })
        .tools,
    )
    expect(picked).toContain('crm_delete_person')
  })

  it('does not offer the launch proposal for "pode ir" without a campaign', () => {
    const picked = names(
      selectSteelAiTools({ available, message: 'pode ir' }).tools,
    )
    expect(picked).not.toContain('crm_campaign_propose_launch')
  })

  it('does not offer the launch proposal for "manda o resumo"', () => {
    const picked = names(
      selectSteelAiTools({ available, message: 'manda o resumo' }).tools,
    )
    expect(picked).not.toContain('crm_campaign_propose_launch')
  })

  it('opens the guided card and keeps the launch tools out', () => {
    expect(wantsNewCampaign(message)).toBe(true)
    const picked = names(selectSteelAiTools({ available, message }).tools)
    expect(picked).toContain('crm_campaign_open_wizard')
    expect(picked).not.toContain('crm_campaign_propose_launch')
    expect(picked).not.toContain('crm_campaign_save_draft')
  })
})

describe('routing of acquisition and campaign phrases', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const pick = (message: string) =>
    names(selectSteelAiTools({ available, message }).tools)

  it.each([
    'quero uma nova lista de clínicas em Campinas',
    'me traz uns leads de clínica em Santos',
    'contatos de hospitais em Curitiba só dono ou diretor',
    'traz alguns leads de dentistas em Santos',
  ])('sends "%s" to the Apollo preview, not the wizard or the CRM', (text) => {
    expect(wantsNewLeads(text)).toBe(true)
    const picked = pick(text)
    expect(picked).toContain('crm_apollo_preview_campaign')
    expect(picked).not.toContain('crm_campaign_open_wizard')
  })

  it('opens only the card for a prospecting campaign request', () => {
    const picked = pick(
      'quero criar uma campanha de prospecção de saúde em Santos',
    )
    expect(picked).toContain('crm_campaign_open_wizard')
    expect(picked).not.toContain('crm_apollo_preview_campaign')
    expect(picked).not.toContain('crm_apollo_propose_import')
  })

  it.each([
    'me traz leads de clínica em Santos',
    'traz uns 50 contatos de dentistas em Santos',
    'contatos de dentista em Santos',
    'nova lista de dentistas em Campinas',
  ])('treats "%s" as new acquisition', (text) => {
    expect(wantsNewLeads(text)).toBe(true)
  })

  it.each([
    'crie uma nova lista de clientes em Curitiba',
    'contatos de clientes em Curitiba',
    'me traz meus leads de Curitiba',
    'me traz os leads de hoje',
    'traz todos os leads quentes',
    'traz os leads da lista',
    'crie uma nova lista de tarefas em Campinas',
    'nova lista de chamados em Santos',
    'nova lista de atendimentos em Santos',
  ])('keeps "%s" on the CRM path', (text) => {
    expect(wantsNewLeads(text)).toBe(false)
  })
})

describe('counting people outside the CRM', () => {
  it.each([
    'quantos dentistas existem em Curitiba? só a prévia, sem importar',
    'quantas clínicas tem em Santos',
    'só a prévia dos médicos de Joinville',
  ])('reads "%s" as an Apollo preview ask', (message) => {
    expect(wantsNewLeads(message)).toBe(true)
    expect(wantsExplicitApollo(message)).toBe(true)
  })

  it.each([
    'quantos leads existem em Curitiba',
    'quantos chamados tem em aberto',
    'quantos clientes tem em Santos',
  ])('keeps "%s" as a CRM question', (message) => {
    expect(wantsNewLeads(message)).toBe(false)
  })

  it('offers the Apollo preview for the QA question in a long chat', () => {
    const message =
      'quantos dentistas existem em Curitiba? só a prévia, sem importar'
    const available = availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS)
    const picked = selectSteelAiTools({
      available,
      message,
      pinned: ['crm_list_pipelines', 'ws_members', 'crm_list_mailing_lists'],
    }).tools.map((tool) => tool.name)
    expect(picked).toContain('crm_apollo_preview_campaign')
  })
})

describe('a campaign draft in focus of the chat', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const pick = (message: string, campaignFocus?: boolean) =>
    names(selectSteelAiTools({ available, message, campaignFocus }).tools)

  it('should read "pode ir" as a draft launch only with a draft in focus', () => {
    expect(wantsDraftLaunch('pode ir')).toBe(false)
    expect(wantsDraftLaunch('pode ir', undefined, [], true)).toBe(true)
  })

  it('should offer the launch tool and no workspace search with a draft in focus', () => {
    const picked = pick('pode ir', true)
    expect(picked).toContain('crm_campaign_propose_launch')
    expect(picked).not.toContain('ws_search')
    expect(picked).not.toContain('crm_campaign_open_wizard')
  })

  it('should offer the launch tool on a plain ask while the draft is in focus', () => {
    expect(pick('e agora?', true)).toContain('crm_campaign_propose_launch')
    expect(pick('e agora?')).not.toContain('crm_campaign_propose_launch')
  })

  it.each(['não dispare ainda', 'não envie', 'espera', 'ainda não manda'])(
    'should keep the launch tool out of "%s", with or without focus',
    (text) => {
      for (const focus of [true, false]) {
        expect(wantsDraftLaunch(text, undefined, [], focus)).toBe(false)
        expect(pick(text, focus)).not.toContain('crm_campaign_propose_launch')
      }
    },
  )

  it.each(['pode ir', 'manda', 'dispara', 'envie agora e não espere'])(
    'should still offer the launch tool on "%s" with the draft in focus',
    (text) => {
      expect(pick(text, true)).toContain('crm_campaign_propose_launch')
    },
  )

  it('should keep the first turn under 5000 tokens with the draft in the prompt', () => {
    const message = 'pode ir'
    const specs = selectionSpecs(
      selectSteelAiTools({ available, message, campaignFocus: true }),
    )
    const system = buildSteelAiSystemPrompt({
      userName: 'Ana Souza',
      workspaceName: 'Acme Telecom',
      now: new Date('2026-10-06T12:00:00Z'),
      timezone: 'America/Sao_Paulo',
      modules: FULL_ACCESS.modules,
      mode: 'AGENT',
      sections: [
        campaignDraftSection({
          id: 'camp-1',
          name: 'Novidades do Steel AI',
          firstChannel: 'WHATSAPP',
          whatsappEnabled: true,
          emailEnabled: false,
          audience: { mailingListIds: ['l1'] },
        } as never),
      ],
    })
    const tokens =
      estimateTokens(system) +
      estimateTokens(JSON.stringify(specs)) +
      estimateTokens(message)
    expect(tokens).toBeLessThan(5_000)
  })
})

describe('building a mailing list from leads already in the CRM', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const pick = (message: string) =>
    names(selectSteelAiTools({ available, message }).tools)

  it.each([
    'cria a lista Clientes VIP e adiciona os leads',
    'coloca a Ana na lista Clientes VIP',
    'adiciona esses leads na lista de teste',
  ])('offers the list build tools for "%s"', (text) => {
    expect(wantsListBuild(text)).toBe(true)
    const picked = pick(text)
    expect(picked).toContain('crm_create_mailing_list')
    expect(picked).toContain('crm_add_leads_to_list')
  })

  it.each([
    'crie a lista qa-lista-a',
    'cria uma lista chamada qa-lista-c',
    'adicione o lead de telefone 5513991279910 à lista qa-e2e-1-contato',
  ])('pins the list tools and drops the detours for "%s"', (text) => {
    const picked = pick(text)
    expect(picked).toContain('crm_create_mailing_list')
    expect(picked).toContain('crm_add_leads_to_list')
    expect(picked).not.toContain('crm_list_leads')
    expect(picked).not.toContain('crm_list_people')
    expect(picked).not.toContain('crm_campaign_open_wizard')
    expect(picked).not.toContain('ws_search')
  })

  it('keeps the personal skill tool out of a list ask, not out of others', () => {
    const withSkill = [...available, agentSaveSkillTool]
    const offered = (message: string) =>
      names(selectSteelAiTools({ available: withSkill, message }).tools)
    expect(offered('crie a lista qa-lista-b')).not.toContain('agent_save_skill')
    expect(offered('oi')).toContain('agent_save_skill')
  })

  it.each(['qual a lista qa-lista-a', 'minhas listas', 'oi'])(
    'does not read "%s" as list building',
    (text) => {
      expect(wantsListBuild(text)).toBe(false)
      expect(pick(text)).not.toContain('crm_add_leads_to_list')
    },
  )

  // Decision of the Tech Lead: campaign rounds may still see the list tools
  // ("campanha com minhas listas"); sending stays only on the launch card.
  // So this asserts the list-build INTENT, not the exposure of the tools.
  it.each([
    'minhas listas',
    'quero criar uma campanha com minhas listas',
    'o que faz a lista de clientes',
    'dispara a campanha',
    'oi',
  ])('does not read "%s" as list building', (text) => {
    expect(wantsListBuild(text)).toBe(false)
  })

  it.each(['dispara a campanha', 'oi'])(
    'does not offer the list write tools for "%s"',
    (text) => {
      const picked = pick(text)
      expect(picked).not.toContain('crm_create_mailing_list')
      expect(picked).not.toContain('crm_add_leads_to_list')
    },
  )

  it('keeps the first turn under the token budget', () => {
    expect(
      firstTurnTokens('cria a lista Clientes VIP e adiciona os leads'),
    ).toBeLessThan(5_000)
  })
})

describe('scheduling a campaign launch', () => {
  const available = [
    ...availableTools(FULL_ACCESS, 'AGENT', STEEL_AI_TOOLS),
    ...availableTools(FULL_ACCESS, 'AGENT', CHOICE_AI_TOOLS),
  ]
  const pick = (
    message: string,
    extra: { campaignFocus?: boolean; previousMessages?: string[] } = {},
  ) => names(selectSteelAiTools({ available, message, ...extra }).tools)

  it('keeps the choice card available to ask "agora ou agendar?" on a launch', () => {
    for (const text of ['envia a campanha', 'dispara a campanha Natal']) {
      const offered = pick(text, { campaignFocus: true })
      expect(offered).toContain('crm_campaign_propose_launch')
      expect(offered).toContain('ask_user_choice')
    }
  })

  it.each([
    'agende a campanha para amanhã às 9h',
    'agendar a campanha de natal para sexta 10h',
    'programe o disparo para segunda 14h',
    'quero programar a campanha para o dia 24',
    'agenda a campanha para amanhã 9h',
    'agende o rascunho para as 8h',
  ])('reads "%s" as a launch', (text) => {
    expect(hasLaunchIntent(text)).toBe(true)
    expect(wantsNewCampaign(text)).toBe(false)
  })

  it.each([
    'agende uma reunião para amanhã às 9h',
    'agenda uma demo com o lead para segunda',
    'qual a minha agenda de campanhas',
    'agende uma reunião sobre a campanha de natal',
    'programa a ligação para amanhã',
    'não agende a campanha',
    'sem agendar nada ainda',
  ])('does not read "%s" as a launch', (text) => {
    expect(hasLaunchIntent(text)).toBe(false)
  })

  it.each(['não agende a campanha ainda', 'sem agendar nada ainda'])(
    'denies the launch on "%s"',
    (text) => {
      expect(deniesLaunch(text)).toBe(true)
      expect(pick(text, { campaignFocus: true })).not.toContain(
        'crm_campaign_propose_launch',
      )
    },
  )

  it.each([
    'agende a campanha para amanhã às 9h',
    'programe o disparo para segunda 14h',
  ])('offers the launch and draft tools for "%s"', (text) => {
    const picked = pick(text)
    expect(picked).toContain('crm_campaign_propose_launch')
    expect(picked).toContain('crm_campaign_save_draft')
    expect(picked).not.toContain('crm_campaign_open_wizard')
  })

  it('offers the launch tool on a bare "agende para amanhã 9h" about a campaign', () => {
    const text = 'agende para amanhã às 9h'
    expect(wantsDraftLaunch(text)).toBe(false)
    expect(wantsDraftLaunch(text, undefined, [], true)).toBe(true)
    expect(
      wantsDraftLaunch(text, 'Rascunho da campanha criado. Falta o horário.'),
    ).toBe(true)
    expect(
      pick(text, { previousMessages: ['A campanha está pronta para enviar.'] }),
    ).toContain('crm_campaign_propose_launch')
    expect(pick(text, { campaignFocus: true })).toContain(
      'crm_campaign_propose_launch',
    )
  })

  it.each([
    'agende uma reunião com o cliente',
    'agenda uma ligação para amanhã',
    'agende uma visita para segunda',
  ])('keeps "%s" an appointment, even right after a campaign talk', (text) => {
    const previous = 'Rascunho da campanha criado.'
    expect(wantsDraftLaunch(text, previous)).toBe(false)
    expect(wantsDraftLaunch(text, previous, [], true)).toBe(false)
    expect(pick(text, { previousMessages: [previous] })).not.toContain(
      'crm_campaign_propose_launch',
    )
  })

  it('keeps a bare "agende" with no campaign around it out of the launch', () => {
    expect(wantsDraftLaunch('agende para amanhã às 9h')).toBe(false)
    expect(pick('agende para amanhã às 9h')).not.toContain(
      'crm_campaign_propose_launch',
    )
  })

  it('keeps the first turn under the token budget', () => {
    expect(
      firstTurnTokens('agende a campanha para amanhã às 9h'),
    ).toBeLessThan(5_000)
  })
})
