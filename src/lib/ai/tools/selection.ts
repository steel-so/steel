import type { AiMessage as AiMessageRow, ModuleKind } from '@prisma/client'
import type { AiToolSpec } from '../types'
import type { AnySteelAiTool } from './types'

/**
 * Which tool specs go to the model on each round. Sending all ~95 Steel AI
 * tools costs ~14k input tokens per provider call, so a round only carries:
 *
 * 1. platform tools (`module: null`) — small and always useful;
 * 2. pinned tools — called in the recent history or activated by the
 *    `steel_find_tools` meta-tool (keeps a follow-up question working);
 * 3. tools of the modules the message is about (keyword detection), ranked
 *    by keyword overlap with the message, while the token budget lasts;
 * 4. `steel_find_tools` whenever some allowed tool was left out, so the
 *    model can ask for it and get it on the next round.
 *
 * Selection never widens access: the input is the list already filtered by
 * mode × module × RBAC (`availableTools`), and callers keep executing any
 * call against that same filtered list. Pure and deterministic — shared by
 * the assistant and Steel Agents.
 */

export const FIND_TOOLS_TOOL_NAME = 'steel_find_tools'
export const FIND_TOOLS_LABEL = 'Procurando ferramentas'

/** Rough tokens of a text: ~4 chars per token (pt-BR prose and JSON). */
export const CHARS_PER_TOKEN = 4

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

/** Budget of the tool specs on one round (core + pinned + module tools). */
export const TOOL_SPECS_TOKEN_BUDGET = 3_000
/** At most this many pinned tools, most recent first. */
export const MAX_PINNED_TOOLS = 12
/** Tools the meta-tool activates per call. */
export const FIND_TOOLS_MAX_RESULTS = 10

/* ------------------------------ spec compaction ----------------------------- */

/**
 * JSON-Schema keywords dropped from what the model sees. Every tool still
 * validates its arguments with Zod (`parse`), so a bound the model breaks
 * comes back as a readable validation error; descriptions, enums, types
 * and `required` stay.
 */
const DROPPED_SCHEMA_KEYS = new Set([
  'additionalProperties',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  '$schema',
])

export function compactSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compactSchema)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    if (DROPPED_SCHEMA_KEYS.has(key)) continue
    // `properties` maps names to schemas: a property may be called e.g.
    // "minimum", so only its value is compacted, never its name.
    out[key] =
      key === 'properties' && child && typeof child === 'object'
        ? Object.fromEntries(
            Object.entries(child).map(([name, schema]) => [
              name,
              compactSchema(schema),
            ]),
          )
        : compactSchema(child)
  }
  return out
}

/** Provider-neutral spec with the compacted JSON Schema. */
export function compactToolSpec(tool: {
  name: string
  description: string
  parameters: Record<string, unknown>
}): AiToolSpec {
  return {
    name: tool.name,
    description: tool.description.replace(/\s+/g, ' ').trim(),
    parameters: compactSchema(tool.parameters) as Record<string, unknown>,
  }
}

function specTokens(tool: AnySteelAiTool | AiToolSpec): number {
  return estimateTokens(JSON.stringify(compactToolSpec(tool)))
}

/* ---------------------------- keyword detection ---------------------------- */

/** Lowercase, no accents, only letters/digits/spaces. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Word prefixes (normalized) that point at a module. Ambiguous words
 * ("cliente", "contato", "tarefa") point at every module that has them.
 */
const MODULE_KEYWORDS: Record<ModuleKind, readonly string[]> = {
  SERVICE_DESK: [
    'chamad',
    'ticket',
    'incident',
    'requisic',
    'mudanc',
    'problema',
    'sla',
    'fila',
    'servicedesk',
    'helpdesk',
    'suporte',
    'catalog',
    'cmdb',
    'ativo',
    'conhecimento',
    'artigo',
    'kb',
    'solicitante',
    'aprovac',
    'cliente',
    'contato',
    'tarefa',
    'nota interna',
    'item de configurac',
  ],
  CRM: [
    'crm',
    'lead',
    'oportunidad',
    'negocio',
    'negociac',
    'funil',
    'pipeline',
    'etapa',
    'proposta',
    'previsao',
    'forecast',
    'receita',
    'venda',
    'empresa',
    'pessoa',
    'concorrent',
    'apollo',
    'prospec',
    'importa',
    'campanha',
    'formulario',
    'dashboard',
    'cliente',
    'contato',
    'tarefa',
    'nota',
    'post',
  ],
  COMMUNICATION: [
    'whatsapp',
    'zap',
    'conversa',
    'mensag',
    'grupo',
    'transmiss',
    'disparo',
    'broadcast',
    'template',
    'modelo de mensag',
    'resposta rapida',
    'mensagem rapida',
    'conexa',
    'contato',
  ],
}

const MODULE_ORDER: ModuleKind[] = ['SERVICE_DESK', 'CRM', 'COMMUNICATION']

/** Verb prefixes that signal a change request (write tools first). */
const WRITE_INTENT = [
  'cria',
  'crie',
  'abra',
  'abri',
  'atualiz',
  'alter',
  'mude',
  'mudar',
  'mova',
  'mover',
  'atribu',
  'exclu',
  'apag',
  'remov',
  'cancel',
  'envi',
  'mand',
  'respond',
  'fech',
  'reabr',
  'conclu',
  'vincul',
  'adicion',
  'registr',
  'marqu',
  'marcar',
  'edit',
  'troqu',
  'trocar',
  'encerr',
  'desativ',
  'descart',
  'pec',
  'pedir',
]

/** Change verbs that count only as a whole word ("mudança" is not one). */
const WRITE_INTENT_WORDS = new Set(['muda'])

const DELETE_INTENT = /\b(exclu\w*|delet\w*|apag\w*|remov\w*|remova|elimin\w*|descart\w*)\b/

/** Whether the text plainly asks to delete something (deleting tools need it). */
export function wantsDelete(text: string): boolean {
  return DELETE_INTENT.test(normalizeText(text))
}

function hasKeyword(normalized: string, keyword: string): boolean {
  return ` ${normalized}`.includes(` ${keyword}`)
}

/** Modules the text mentions, in the platform order. */
export function detectModules(text: string): ModuleKind[] {
  const normalized = normalizeText(text)
  if (!normalized) return []
  return MODULE_ORDER.filter((module) =>
    MODULE_KEYWORDS[module].some((keyword) => hasKeyword(normalized, keyword)),
  )
}

/** "Leads novos", "lista de leads", "nova busca" or a mention of Apollo. */
const NEW_LEADS_INTENT =
  /\bapollo\b|prospec|\bnovos? (leads?|contatos?|pessoas|busca)\b|\bnova busca\b|\blista de leads\b|\b(buscar|busque|trazer|traga|achar|encontrar|puxar|puxe|gerar|gere) (uns |umas |alguns |algumas |os |as |uma )?(lista de )?(leads?|contatos|pessoas)\b|\btraz (uns |umas |alguns |algumas |uma )?(\d+ )?(lista de )?(leads?|contatos|pessoas)\b|\bnovas? listas? (de|do|da|dos|das) (?!clientes\b|tarefas\b|chamados\b|tickets\b|campanhas\b|mensagens\b|atendimentos\b|oportunidades\b|propostas\b|notas\b|usuarios\b)\w+ em \w+|\bcontatos (de|do|da|dos|das) (?!clientes\b)\w+ em \w+|\blistas? (do|de|da) (segmento|setor|ramo|nicho)\b|\bme (traga|monte|faca|passe|de|gere|arrume) (uma )?(nova )?lista (de|do|da) (leads?|segmento|setor|ramo|nicho)\b/

/** "Importa os 50 primeiros", "importa esses": acts on the last search. */
const IMPORT_FOLLOW_UP = /\bimport\w*\b/
// A negated import ('só a prévia, sem importar', 'não importe') is no follow-up.
const NOT_APOLLO_IMPORT =
  /\b(csv|planilha|arquivo|excel|xlsx)\b|\bsem importar\b|\bnao import\w*\b/

export function wantsApolloImport(text: string): boolean {
  const normalized = normalizeText(text)
  return (
    IMPORT_FOLLOW_UP.test(normalized) && !NOT_APOLLO_IMPORT.test(normalized)
  )
}

/**
 * "Quantos dentistas existem em Curitiba? só a prévia, sem importar": a count
 * of people outside the CRM, which is the Apollo preview (0 credit).
 */
const PEOPLE_COUNT_PREVIEW =
  /\bquant[oa]s (?!(leads?|clientes|contatos|chamados|tickets|tarefas|oportunidades|propostas|listas|usuarios|membros)\b)\w+ (existem|ha|tem) em \w+|\bso a previa\b|\bsem importar\b/

/** Explicit Apollo wording: it wins even over "campanha" in the text. */
const APOLLO_EXPLICIT =
  /\bapollo\b|\b(buscar|busque|puxe|puxar|traga|trazer|achar|encontrar|gerar)\b.*\b(leads?|pessoas|contatos)\b|\btraz (uns |umas |alguns |algumas |uma )?(\d+ )?(lista de )?(leads?|contatos|pessoas)\b/

export function wantsExplicitApollo(text: string): boolean {
  const normalized = normalizeText(text)
  return (
    APOLLO_EXPLICIT.test(normalized) || PEOPLE_COUNT_PREVIEW.test(normalized)
  )
}

/** The user's own base: "do CRM", "da minha base", "meus leads". */
const CRM_SCOPE = /\bcrm\b|\bminha base\b|\bmeus leads\b|\bja tenho\b|\bja cadastrad/

/**
 * The user's own records as the object (never a destination such as "para
 * minha base"): wins over a search verb ("busque meus leads").
 */
const OWN_BASE = /\bmeus leads\b|\bja tenho\b|\bja cadastrad/

/** Prospecting verbs: "no CRM" is then only where the result goes. */
const ACQUIRE_INTENT =
  /\bapollo\b|prospec|\b(buscar|busque|puxar|puxe|trazer|traga|achar|encontrar|gerar|gere)\b.*\bleads?\b|\btraz (uns |umas |alguns |algumas |uma )?(\d+ )?(lista de )?leads?\b|\bcontatos (de|do|da|dos|das) (?!clientes\b)\w+ em \w+|\bnovas? listas? (de|do|da|dos|das) (?!clientes\b|tarefas\b|chamados\b|tickets\b|campanhas\b|mensagens\b|atendimentos\b|oportunidades\b|propostas\b|notas\b|usuarios\b)\w+ em \w+|\bnovos? leads?\b/

/**
 * "Criar/cadastrar um lead com nome e telefone", "novo lead: Maria, telefone
 * ...": one manual lead, never a prospecting search.
 */
const MANUAL_LEAD_CREATE =
  /\b(criar|crie|cadastr\w+|adicion\w+|inclu\w+) ((um|uma|o|este|novo) )*lead\b|\bnovo lead\b.*(\d{8}|\btelefone\b|\bemail\b|\be mail\b|\borigem\b|\bnome\b)/
const NOT_MANUAL_CREATE =
  /\bapollo\b|prospec|\blista\b|campanha|\bnovos leads\b|\bleads? (de|do|da|dos|das) \w+ em \w+/

export function wantsLeadCreate(text: string): boolean {
  const normalized = normalizeText(text)
  return (
    MANUAL_LEAD_CREATE.test(normalized) &&
    !NOT_MANUAL_CREATE.test(normalized) &&
    !wantsLeadEdit(text)
  )
}

export function wantsNewLeads(text: string): boolean {
  const normalized = normalizeText(text)
  if (wantsLeadCreate(text)) return false
  if (/\bapollo\b/.test(normalized) === false && OWN_BASE.test(normalized)) {
    return false
  }
  if (PEOPLE_COUNT_PREVIEW.test(normalized)) return true
  if (CRM_SCOPE.test(normalized) && !ACQUIRE_INTENT.test(normalized)) {
    return false
  }
  return NEW_LEADS_INTENT.test(normalized)
}

/** "Criar/montar/nova campanha" (not launching an existing one). */
const NEW_CAMPAIGN_INTENT =
  /\b(criar|crie|cria|montar|monte|monta|preparar|prepare|prepara|fazer|faca|nova|novo|quero|preciso)\b.*\bcampanha\b|\bcampanha\b.*\b(nova|novo)\b/
const LAUNCH_VERBS =
  'disparar|dispare|dispara|disparem|dispararem|disparo|lancar|lance|' +
  'iniciar|inicie|enviar|envie'
// "Mandar/executar/rodar/publicar/ativar" launch only when aimed at a
// campaign ("pode executar a campanha"), so "manda o resumo" is no launch.
// "Agendar/programar" schedule the launch of a campaign (the model sends the
// date to the draft); with a bare noun ("agende uma reunião") they are not.
const SCHEDULE_VERBS = 'agendar|agende|agendem|programar|programe|programem'
const CAMPAIGN_VERBS = `mandar|manda|mande|executar|executa|execute|rodar|roda|rode|publicar|publica|publique|ativar|ativa|ative|${SCHEDULE_VERBS}`
const LAUNCH_INTENT = new RegExp(
  `\\b(${LAUNCH_VERBS})\\b|\\b(${CAMPAIGN_VERBS})\\b( \\w+){0,2} (campanhas?|rascunhos?|disparos?)\\b|\\bpode (mandar|executar|rodar|publicar|ativar|ir)\\b` +
    // "faz o envio da qa-e2e-camp": the noun form, by name or by campaign.
    '|\\b(faz|faca|fazer|pedir|pedindo|quero|preciso|vamos|pode fazer)' +
    ' (o )?envio\\b' +
    // "agenda a campanha": the present tense needs an article, so "minha
    // agenda de campanhas" (an appointment book) stays out.
    '|\\b(agenda|programa) (a|o|essa|esse|esta|este|minha|nossa|uma|um)( \\w+)? (campanhas?|rascunhos?|disparos?)\\b',
)

/** "sem enviar nada", "não dispare": a negated launch is not a launch. */
const NEGATED_LAUNCH = new RegExp(
  `\\b(sem|nao|nunca|nem)\\b( \\w+){0,2} (${LAUNCH_VERBS}|${CAMPAIGN_VERBS})\\b`,
  'g',
)

export function hasLaunchIntent(text: string): boolean {
  return LAUNCH_INTENT.test(normalizeText(text).replace(NEGATED_LAUNCH, ' '))
}

/**
 * "não dispare ainda": the user refused the launch in this very message. The
 * launch tool stays out even when a draft is in focus.
 */
export function deniesLaunch(text: string): boolean {
  const normalized = normalizeText(text)
  const refused =
    new RegExp(NEGATED_LAUNCH.source).test(normalized) ||
    /^(espera|espere|aguarda|aguarde|calma|segura)\b/.test(normalized)
  return refused && !hasLaunchIntent(text)
}

/** The text talks about a campaign or its draft ("rascunho criado"). */
const CAMPAIGN_WORDS = /\b(campanhas?|rascunhos?|disparos?)\b/

/** Things that are scheduled that are not a campaign launch. */
const NOT_CAMPAIGN_SCHEDULE =
  /\b(reunia\w*|demo\w*|call|ligac\w*|visita|compromisso|tarefa|lembrete|evento|atendimento|consulta|agenda)\b/

/** The text asks to SCHEDULE (not only to launch): the draft needs a date. */
const SCHEDULE_ASK = new RegExp(`\\b(${SCHEDULE_VERBS}|agenda|programa)\\b`)

function asksSchedule(text: string): boolean {
  return SCHEDULE_ASK.test(normalizeText(text).replace(NEGATED_LAUNCH, ' '))
}

/**
 * "Agende para amanhã às 9h" with no noun, said about a campaign in focus,
 * in the previous message or pinned: still a launch (scheduled). Without a
 * campaign around it, or about a meeting/appointment, it is not.
 */
export function wantsCampaignSchedule(
  text: string,
  previous?: string,
  pinned: readonly string[] = [],
  campaignFocus = false,
): boolean {
  const normalized = normalizeText(text)
  const asked = new RegExp(`\\b(${SCHEDULE_VERBS})\\b`).test(
    normalized.replace(NEGATED_LAUNCH, ' '),
  )
  if (!asked || NOT_CAMPAIGN_SCHEDULE.test(normalized)) return false
  return (
    campaignFocus ||
    CAMPAIGN_WORDS.test(normalized) ||
    (previous !== undefined && CAMPAIGN_WORDS.test(normalizeText(previous))) ||
    pinned.some((name) => name.startsWith('crm_campaign_'))
  )
}

/**
 * "Show, rascunho criado, podemos enviar agora?": a launch ask about a
 * campaign draft. It offers `crm_campaign_propose_launch` (which only
 * proposes; the human confirms on screen) even without a CRM keyword.
 */
export function wantsDraftLaunch(
  text: string,
  previous?: string,
  pinned: readonly string[] = [],
  campaignFocus = false,
): boolean {
  if (
    !hasLaunchIntent(text) &&
    !wantsCampaignSchedule(text, previous, pinned, campaignFocus)
  ) {
    return false
  }
  return (
    campaignFocus ||
    CAMPAIGN_WORDS.test(normalizeText(text)) ||
    (previous !== undefined && CAMPAIGN_WORDS.test(normalizeText(previous))) ||
    pinned.some((name) => name.startsWith('crm_campaign_'))
  )
}

export function wantsNewCampaign(text: string): boolean {
  const normalized = normalizeText(text)
  return NEW_CAMPAIGN_INTENT.test(normalized) && !hasLaunchIntent(text)
}

/** "Minhas listas", "listas de mailing", "quais listas eu tenho". */
const MAILING_LISTS_ASK =
  /\b(minhas|meus) listas?\b|\blistas? de mailing\b|\bmeus mailings\b|\b(quais|liste|mostra|mostre|mostrar) (sao )?(as |todas as |minhas )?listas( (eu|que eu) tenho)?$/

/**
 * Asking for the user's own mailing lists: `crm_list_mailing_lists`, never
 * the workspace search nor the campaign card. A new list, a campaign or a
 * lead search keeps its own routing.
 */
export function wantsMailingLists(text: string): boolean {
  const normalized = normalizeText(text)
  return (
    MAILING_LISTS_ASK.test(normalized) &&
    !wantsNewLeads(text) &&
    !wantsNewCampaign(text)
  )
}

/** "Cria a lista X", "adiciona esses leads na lista": building a list. */
const LIST_BUILD_INTENT =
  /\b(cri\w+|mont\w+|faca|fazer|faz uma?|nova|novo|adicion\w+|coloc\w+|poe|ponha|inclu\w+|inser\w+|bota\w*)\b.*\blistas?\b/

/**
 * Making a mailing list or putting leads of the CRM in one: the two list
 * tools enter. A campaign or a launch keeps its own routing.
 */
export function wantsListBuild(text: string): boolean {
  const normalized = normalizeText(text)
  return (
    LIST_BUILD_INTENT.test(normalized) &&
    !wantsNewCampaign(text) &&
    !wantsNewLeads(text) &&
    !hasLaunchIntent(text)
  )
}

/** Tools that would answer "minhas listas" with the wrong thing. */
const MY_LISTS_BLOCKED = new Set(['ws_search', 'crm_campaign_open_wizard'])

/**
 * Tools that pull a list-building ask off course: the lead search loops
 * ("Consulta repetida"), the people search finds nothing, the campaign card
 * asks "CRM ou Apollo?" instead of making the list, the workspace search says
 * the lists do not work and the personal skill is made INSTEAD of the list.
 * The two list tools do it.
 */
const LIST_BUILD_BLOCKED = new Set([
  'crm_campaign_open_wizard',
  'crm_list_leads',
  'crm_list_people',
  'ws_search',
  'agent_save_skill',
])

/** Tools that would skip the guided campaign card (the card does it all). */
const WIZARD_BYPASS_TOOLS = new Set([
  'crm_campaign_save_draft',
  'crm_campaign_propose_launch',
])

/** "Altera o telefone do lead X", "atualiza o lead X: empresa vira Y". */
const EDIT_LEAD_INTENT =
  /\b(alter\w*|mud\w+|atualiz\w+|edit\w+|troc\w+|troqu\w+|corrij\w+|corrig\w+)\b.*\blead\b/

/** Editing an existing lead: find it, then update it (never delete/create). */
export function wantsLeadEdit(text: string): boolean {
  return EDIT_LEAD_INTENT.test(normalizeText(text))
}

export function hasWriteIntent(text: string): boolean {
  const words = normalizeText(text).split(' ')
  return words.some(
    (word) =>
      WRITE_INTENT_WORDS.has(word) ||
      WRITE_INTENT.some((verb) => word.startsWith(verb)),
  )
}

const STOPWORDS = new Set([
  'que',
  'para',
  'por',
  'com',
  'uma',
  'uns',
  'das',
  'dos',
  'nas',
  'nos',
  'como',
  'qual',
  'quais',
  'quem',
  'quando',
  'onde',
  'meu',
  'minha',
  'meus',
  'minhas',
  'esse',
  'essa',
  'este',
  'esta',
  'isso',
  'isto',
  'mais',
  'menos',
  'todos',
  'todas',
  'hoje',
  'ontem',
  'pode',
  'poderia',
  'favor',
  'voce',
  'sobre',
  'tem',
  'tenho',
  'estao',
  'esta',
  'sao',
])

/** Comparable stems of the meaningful words of a text (5-char prefixes). */
export function keywordStems(text: string): string[] {
  const stems = new Set<string>()
  for (const word of normalizeText(text).split(' ')) {
    if (word.length < 3 || STOPWORDS.has(word)) continue
    stems.add(word.slice(0, 5))
  }
  return [...stems]
}

/**
 * Relevance of a tool for a text: stems found in its name/label weigh 3,
 * in its description 1.
 */
export function scoreTool(tool: AnySteelAiTool, stems: string[]): number {
  if (stems.length === 0) return 0
  const head = keywordStems(`${tool.name.replace(/_/g, ' ')} ${tool.label}`)
  const body = keywordStems(tool.description)
  let score = 0
  for (const stem of stems) {
    if (head.some((s) => s.startsWith(stem) || stem.startsWith(s))) score += 3
    else if (body.includes(stem)) score += 1
  }
  return score
}

/* -------------------------------- selection -------------------------------- */

export interface ToolSelectionInput {
  /** Tools the caller may use (already filtered by mode, module and RBAC). */
  available: readonly AnySteelAiTool[]
  /** Latest user message (or the agent's instructions). */
  message: string
  /** Earlier user messages of the conversation, most recent first. */
  previousMessages?: readonly string[]
  /** A campaign draft is in focus: a launch ask needs no campaign word. */
  campaignFocus?: boolean
  /** Tool names called or activated recently, most recent first. */
  pinned?: readonly string[]
  budgetTokens?: number
}

export interface ToolSelection {
  tools: AnySteelAiTool[]
  /** Modules whose tools were ranked in. */
  modules: ModuleKind[]
  /** Whether `steel_find_tools` must be offered (some tool left out). */
  offerFinder: boolean
}

function rankForModules(
  available: readonly AnySteelAiTool[],
  modules: ModuleKind[],
  text: string,
  campaignOnly = false,
): AnySteelAiTool[] {
  const stems = keywordStems(text)
  // A tool that deletes enters only when the user asked to delete: a filler
  // slot or a weak word match must never offer it (e.g. "pode mandar").
  const deleting = wantsDelete(text)
  const writeFirst = hasWriteIntent(text)
  // Looking for NEW leads: the Apollo tools beat `crm_list_leads` (which only
  // knows leads already in the CRM), whatever the word "lead" scores.
  const newLeads = wantsNewLeads(text)
  const ranked = available
    .filter((tool) => tool.module && modules.includes(tool.module))
    .filter((tool) => tool.kind !== 'DELETE' || deleting)
    .filter((tool) => !campaignOnly || tool.name.startsWith('crm_campaign_'))
    .map((tool, index) => {
      const isRead = tool.kind === 'READ'
      const kindBonus = writeFirst ? (isRead ? 1 : 2) : isRead ? 2 : 0
      const apollo = newLeads && tool.name.startsWith('crm_apollo_') ? 100 : 0
      return {
        tool,
        index,
        score: scoreTool(tool, stems) * 2 + kindBonus + apollo,
      }
    })
  ranked.sort((a, b) => b.score - a.score || a.index - b.index)
  return ranked.map((entry) => entry.tool)
}

/**
 * Picks the tools for one round. See the module doc for the order; the
 * budget counts the compacted specs (`estimateTokens`).
 */
export function selectSteelAiTools(input: ToolSelectionInput): ToolSelection {
  const budget = input.budgetTokens ?? TOOL_SPECS_TOKEN_BUDGET
  // Creating a campaign goes through the guided card only: the draft/launch
  // tools stay out of the round so the model cannot skip the phases.
  const previous = input.previousMessages?.[0]
  // A list / Apollo request runs the 0-credit preview first, even when the
  // text also says "campanha" ("montar a lista da campanha, busque no
  // Apollo"): the campaign card is offered only afterwards.
  // Order: explicit Apollo, then "criar campanha", then a list of a segment.
  const listOnly =
    wantsNewLeads(input.message) &&
    (wantsExplicitApollo(input.message) || !wantsNewCampaign(input.message))
  const guided =
    !listOnly &&
    (wantsNewCampaign(input.message) ||
      (previous !== undefined &&
        wantsNewCampaign(previous) &&
        !hasLaunchIntent(input.message)))
  const myLists = wantsMailingLists(input.message)
  const listBuild = wantsListBuild(input.message)
  const launchDenied = deniesLaunch(input.message)
  const draftLaunch = wantsDraftLaunch(
    input.message,
    previous,
    input.pinned,
    input.campaignFocus,
  )
  // "Criar uma campanha de prospecção de saúde": the guided card, not Apollo.
  const askedCampaign = wantsNewCampaign(input.message) && !listOnly
  // "Importa esses" after an Apollo search: the import proposal is offered
  // so the model does not repeat the preview.
  const importFollowUp =
    wantsApolloImport(input.message) &&
    ((input.pinned ?? []).some((name) => name.startsWith('crm_apollo_')) ||
      (previous !== undefined && wantsNewLeads(previous)))
  // The import proposal needs a search before it: it never enters by the
  // module ranking alone.
  const importAllowed =
    importFollowUp ||
    wantsNewLeads(input.message) ||
    (input.pinned ?? []).includes('crm_apollo_propose_import')
  const available = input.available.filter(
    (tool) =>
      !(guided && WIZARD_BYPASS_TOOLS.has(tool.name)) &&
      !(tool.name === 'crm_apollo_propose_import' && !importAllowed) &&
      // Launching needs an explicit ask to send (this turn or the one before).
      !(
        tool.name === 'crm_campaign_propose_launch' &&
        (launchDenied ||
          (!input.campaignFocus &&
            !draftLaunch &&
            !hasLaunchIntent(input.message) &&
            !(previous !== undefined && hasLaunchIntent(previous))))
      ) &&
      !(listOnly && tool.name === 'crm_campaign_open_wizard') &&
      // A launch ask on a draft never reopens the card (and its stale copies).
      !(draftLaunch && tool.name === 'crm_campaign_open_wizard') &&
      !(myLists && MY_LISTS_BLOCKED.has(tool.name)) &&
      !(listBuild && LIST_BUILD_BLOCKED.has(tool.name)) &&
      // A launch ask never goes through the workspace search: the launch tool
      // finds the draft by itself, a search only makes the model say "none".
      !(draftLaunch && tool.name === 'ws_search') &&
      !(askedCampaign && tool.name.startsWith('crm_apollo_')),
  )
  const byName = new Map(available.map((tool) => [tool.name, tool]))
  const chosen = new Map<string, AnySteelAiTool>()
  let used = specTokens(findToolsSpec())

  const take = (tool: AnySteelAiTool) => {
    if (chosen.has(tool.name)) return
    chosen.set(tool.name, tool)
    used += specTokens(tool)
  }

  for (const tool of available)
    if (!tool.module && !tool.onDemand) take(tool)

  const pinned: AnySteelAiTool[] = []
  // Pinned tools (called this turn, activated by the finder or kept from the
  // chat) follow the same gates as the ranking: nothing that deletes unless the
  // text asks for it, and only campaign tools when the user asks to launch.
  const deleting = wantsDelete(input.message)
  for (const name of input.pinned ?? []) {
    const tool = byName.get(name)
    if (tool?.kind === 'DELETE' && !deleting) continue
    if (
      tool?.module &&
      draftLaunch &&
      !tool.name.startsWith('crm_campaign_')
    ) {
      continue
    }
    if (tool && !pinned.includes(tool)) pinned.push(tool)
    if (pinned.length >= MAX_PINNED_TOOLS) break
  }
  for (const tool of pinned) take(tool)

  // The tool the request is plainly about enters even when the platform tools
  // already used the budget: a few hundred tokens beat answering in text.
  const intended = new Set<string>([
    ...(guided ? ['crm_campaign_open_wizard'] : []),
    ...(wantsNewLeads(input.message)
      ? ['crm_apollo_preview_campaign', 'crm_apollo_propose_import']
      : []),
    ...(importFollowUp ? ['crm_apollo_propose_import'] : []),
    ...(draftLaunch || (input.campaignFocus && !launchDenied)
      ? ['crm_campaign_propose_launch']
      : []),
    // Scheduling stores the date in the draft before the launch is proposed.
    ...(draftLaunch && asksSchedule(input.message)
      ? ['crm_campaign_save_draft']
      : []),
    ...(myLists ? ['crm_list_mailing_lists'] : []),
    ...(listBuild
      ? [
          'crm_create_mailing_list',
          'crm_add_leads_to_list',
        ]
      : []),
    ...(wantsLeadEdit(input.message)
      ? ['crm_list_leads', 'crm_update_lead']
      : []),
    ...(wantsLeadCreate(input.message) ? ['crm_create_lead'] : []),
  ])
  for (const name of intended) {
    const tool = byName.get(name)
    if (tool) take(tool)
  }

  let modules = detectModules(input.message)
  if (modules.length === 0) {
    const fromPinned = MODULE_ORDER.filter((m) =>
      pinned.some((tool) => tool.module === m),
    )
    modules = fromPinned.length > 0 ? fromPinned : detectModules(previous ?? '')
  }
  modules = modules.filter((m) => available.some((tool) => tool.module === m))

  for (const tool of rankForModules(
    available,
    modules,
    input.message,
    draftLaunch,
  )) {
    if (chosen.has(tool.name)) continue
    const cost = specTokens(tool)
    if (used + cost > budget) continue
    take(tool)
  }

  // On-demand platform tools (e.g. the Wiki) enter only when the request
  // mentions them, after the module tools had their share of the budget.
  const stems = keywordStems(input.message)
  const previousStems = previous ? keywordStems(previous) : []
  for (const tool of available) {
    if (tool.module || !tool.onDemand || chosen.has(tool.name)) continue
    const wanted =
      scoreTool(tool, stems) > 0 ||
      (guided && tool.name === 'crm_campaign_open_wizard') ||
      (previousStems.length > 0 && scoreTool(tool, previousStems) > 0)
    if (!wanted) continue
    if (used + specTokens(tool) > budget) continue
    take(tool)
  }

  const tools = available.filter((tool) => chosen.has(tool.name))
  return {
    tools,
    modules,
    offerFinder: tools.length < available.length,
  }
}

/* -------------------------------- meta-tool -------------------------------- */

const MODULE_NAMES: Record<ModuleKind, string> = {
  SERVICE_DESK: 'ServiceDesk',
  CRM: 'CRM',
  COMMUNICATION: 'Comunicação (WhatsApp)',
}

/** Spec of `steel_find_tools` (not a registry tool: it reads the catalog). */
export function findToolsSpec(): AiToolSpec {
  return {
    name: FIND_TOOLS_TOOL_NAME,
    description:
      'Procura ferramentas que ainda não foram oferecidas nesta conversa, por módulo e/ou assunto. Use antes de dizer que não consegue fazer algo; as ferramentas encontradas ficam disponíveis na próxima etapa.',
    parameters: {
      type: 'object',
      properties: {
        module: { type: 'string', enum: [...MODULE_ORDER] },
        query: {
          type: 'string',
          description: 'Assunto ou ação, ex.: "fechar lead", "SLA".',
        },
      },
    },
  }
}

export interface FindToolsResult {
  /** Activated tool names (full specs go out on the next round). */
  names: string[]
  data: {
    tools: { name: string; kind: string; module: string; summary: string }[]
  }
  summary: string
}

function firstSentence(description: string): string {
  const flat = description.replace(/\s+/g, ' ').trim()
  const end = flat.search(/[.!?](\s|$)/)
  const sentence = end > 0 ? flat.slice(0, end + 1) : flat
  return sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence
}

/**
 * Runs `steel_find_tools` over the allowed tools: filter by `module`, rank
 * by `query`, return up to {@link FIND_TOOLS_MAX_RESULTS}. Never offers a
 * tool outside `available`.
 */
export function findTools(
  available: readonly AnySteelAiTool[],
  rawArgs: Record<string, unknown>,
): FindToolsResult {
  const module = MODULE_ORDER.find((m) => m === rawArgs.module)
  const query = typeof rawArgs.query === 'string' ? rawArgs.query : ''
  const queryModules = module ? [module] : detectModules(query)
  const pool = available.filter(
    (tool) =>
      (tool.onDemand && queryModules.length === 0) ||
      (tool.module &&
        (queryModules.length === 0 || queryModules.includes(tool.module))),
  )
  const stems = keywordStems(query)
  const ranked = pool
    .map((tool, index) => ({ tool, index, score: scoreTool(tool, stems) }))
    .filter((entry) => stems.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, FIND_TOOLS_MAX_RESULTS)
    .map((entry) => entry.tool)

  return {
    names: ranked.map((tool) => tool.name),
    data: {
      tools: ranked.map((tool) => ({
        name: tool.name,
        kind: tool.kind,
        module: tool.module ? MODULE_NAMES[tool.module] : 'Plataforma',
        summary: firstSentence(tool.description),
      })),
    },
    summary:
      ranked.length > 0
        ? `${ranked.length} ferramenta(s) encontrada(s)`
        : 'Nenhuma ferramenta encontrada',
  }
}

/* --------------------------------- history --------------------------------- */

function namesFromFinderContent(content: string): string[] {
  try {
    const parsed = JSON.parse(content) as {
      data?: { tools?: { name?: unknown }[] }
    }
    return (parsed.data?.tools ?? [])
      .map((tool) => tool.name)
      .filter((name): name is string => typeof name === 'string')
  } catch {
    // Truncated or foreign content: nothing to pin.
    return []
  }
}

/**
 * Tool names to keep offering, most recent first: tools the assistant
 * called and tools the meta-tool activated in the given (already capped)
 * history rows.
 */
export function pinnedToolsFromHistory(
  rows: readonly AiMessageRow[],
): string[] {
  const names: string[] = []
  const push = (name: string) => {
    if (name !== FIND_TOOLS_TOOL_NAME && !names.includes(name)) names.push(name)
  }
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    if (row.role === 'TOOL' && row.toolName === FIND_TOOLS_TOOL_NAME) {
      for (const name of namesFromFinderContent(row.content)) push(name)
    } else if (row.role === 'ASSISTANT' && Array.isArray(row.toolCalls)) {
      for (const call of row.toolCalls as { name?: unknown }[]) {
        if (call && typeof call.name === 'string') push(call.name)
      }
    }
  }
  return names
}

/** Specs for a round: the selection plus the meta-tool when it is useful. */
export function selectionSpecs(selection: ToolSelection): AiToolSpec[] {
  const specs = selection.tools.map(compactToolSpec)
  if (selection.offerFinder) specs.push(findToolsSpec())
  return specs
}
