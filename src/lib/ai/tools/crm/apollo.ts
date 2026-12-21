import type { z } from 'zod'
import { APOLLO_SENIORITIES } from '@/src/lib/integrations/apollo'
import { APOLLO_AI_IMPORT_MAX_CONTACTS } from '@/src/lib/integrations/apollo-ai-import'
import { ok } from '@/src/lib/result'
import { AiMessageRepository } from '@/src/repositories/ai-conversation.repository'
import {
  APOLLO_DEDUPE_SAMPLE_DEFAULT,
  APOLLO_DEDUPE_SAMPLE_MAX,
  APOLLO_PREVIEW_SAMPLE_DEFAULT,
  APOLLO_PREVIEW_SAMPLE_MAX,
  ApolloCampaignPreviewSchema,
  ApolloCostEstimateSchema,
  ApolloDuplicateCheckSchema,
  ApolloProposeImportSchema,
} from '@/src/schemas/crm-apollo-campaign.schema'
import { CrmApolloCampaignService } from '@/src/services/crm-apollo-campaign.service'
import type { AnySteelAiTool, SteelAiTool } from '../types'
import { afterFields, zodParser } from './shared'

/**
 * Apollo tools for the campaign-by-conversation flow (ADR 0078). The read
 * tools only use the 0-credit people search with the workspace's own Apollo
 * key; importing (the step that spends credits) is `crm_apollo_propose_import`,
 * a write that only ever waits for a human click (always-confirm list).
 */

/** Filter properties shared by every Apollo campaign tool. */
export const apolloSpecParameters = {
  segment: {
    type: 'string',
    description:
      'Segmento em português (ex.: "clínicas", "saúde"), do catálogo (só palavras-chave ativas).',
  },
  keywords: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Subconjunto das palavras-chave do segmento (as fora do catálogo vão em droppedKeywords).',
  },
  cities: {
    type: 'array',
    items: { type: 'string' },
    description: 'Cidades da empresa (ex.: "Curitiba, Brazil").',
  },
  employeeRanges: {
    type: 'array',
    items: {
      type: 'string',
      enum: [
        '1,10',
        '11,50',
        '51,200',
        '201,500',
        '501,1000',
        '1001,5000',
        '5001,10000',
        '10001,',
      ],
    },
    description: 'Porte da empresa, em faixas de funcionários.',
  },
  titles: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Cargos em português (ex.: "Diretor de TI", "Proprietário"); o sistema consulta a Apollo em inglês e sempre inclui cargos semelhantes. Os de decisão viram senioridade. Para "tomadores de decisão" use TODOS: Proprietário, C-level, VP, Diretor, Fundador, Sócio, Head.',
  },
  onlyWithEmail: {
    type: 'boolean',
    description:
      'true para só pessoas com e-mail verificado ou provável de engajar ("só quem tem e-mail"). Só restringe: repita os MESMOS filtros da busca anterior e some este; o total nunca sobe.',
  },
}

type PreviewDto = {
  totalEntries: number
  funnel: Array<{ label: string; totalEntries: number }>
  applied: {
    segment: { name: string } | null
    keywords: string[]
    cities: string[]
    employeeRanges: string[]
    titles: string[]
    seniorities: string[]
  }
}

/**
 * The summary the model repeats to the user: the filters ACTUALLY applied and
 * the total after each one, taken from this result and not from the history
 * (a removed or added filter must not be described from an older search).
 */
const seniorityLabel = (value: string) =>
  APOLLO_SENIORITIES.find((s) => s.value === value)?.label ?? value

export function previewSummary(preview: PreviewDto): string {
  const { applied } = preview
  const roles = [...applied.titles, ...applied.seniorities.map(seniorityLabel)]
  const parts = [
    applied.segment ? `segmento ${applied.segment.name}` : null,
    applied.keywords.length
      ? `palavras-chave ${applied.keywords.join(', ')}`
      : null,
    applied.cities.length ? `cidades ${applied.cities.join('; ')}` : null,
    applied.employeeRanges.length
      ? `porte ${applied.employeeRanges.join('; ')}`
      : null,
    roles.length ? `cargos ${roles.join(', ')}` : 'sem filtro de cargo',
  ].filter(Boolean)
  const steps = preview.funnel
    .map((step) => `${step.label}: ${step.totalEntries}`)
    .join(' → ')
  const segmentName = applied.segment?.name
  const rule = segmentName
    ? `Sem filtro de cargo, não diga "N dentistas" (nem outra profissão) e não use o termo do usuário como nome do segmento: diga "N pessoas no segmento ${segmentName}".`
    : 'Sem filtro de cargo, não diga "N dentistas" (nem outra profissão): diga "N pessoas" sem inventar um segmento.'
  return `${preview.totalEntries} pessoa(s) no Apollo (0 crédito). Filtros aplicados nesta busca: ${parts.join(' | ')}.${steps ? ` Total por etapa: ${steps}.` : ''} Descreva só estes filtros e este total. ${rule}`
}

export const crmApolloPreviewCampaignTool: SteelAiTool<
  z.output<typeof ApolloCampaignPreviewSchema>
> = {
  name: 'crm_apollo_preview_campaign',
  label: 'Prévia de prospecção Apollo',
  module: 'CRM',
  kind: 'READ',
  description:
    'Prévia de uma prospecção no Apollo SEM gastar crédito: monta a busca a partir de um segmento do catálogo e filtros de cidade, porte e cargo, e devolve o total de pessoas e uma pequena amostra (nome com sobrenome ocultado, cargo, empresa e se há e-mail/telefone; nunca os contatos). Use antes de propor importar ou criar campanha; para custo e duplicados use crm_apollo_estimate_cost e crm_apollo_check_duplicates. Se segmentNotFound vier true, o segmento não está no catálogo ativo e só os outros filtros valem.',
  annotations: { idempotentHint: true },
  parameters: {
    type: 'object',
    properties: {
      ...apolloSpecParameters,
      sampleSize: {
        type: 'integer',
        minimum: 1,
        maximum: APOLLO_PREVIEW_SAMPLE_MAX,
        description: `Tamanho da amostra (padrão ${APOLLO_PREVIEW_SAMPLE_DEFAULT}, máximo ${APOLLO_PREVIEW_SAMPLE_MAX}).`,
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'leads', action: 'CREATE' },
  parse: zodParser(ApolloCampaignPreviewSchema),
  async execute(ctx, args) {
    const preview = await CrmApolloCampaignService.preview(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!preview.ok) return preview
    return ok({
      data: preview.value,
      summary: previewSummary(preview.value),
    })
  },
}

const keysDescription = (what: string) =>
  `${what} que o usuário já tem, para ver quantos já são leads do workspace; só contagens voltam.`

export const crmApolloCheckDuplicatesTool: SteelAiTool<
  z.output<typeof ApolloDuplicateCheckSchema>
> = {
  name: 'crm_apollo_check_duplicates',
  label: 'Checando duplicados no CRM',
  module: 'CRM',
  kind: 'READ',
  description:
    'Conta quantos contatos já existem como lead do workspace e quantos são novos, sem expor dados pessoais. Com filtros (segmento, cidade, porte, cargo) confere uma amostra da busca só pelo id da pessoa na Apollo (detecta quem já foi importado do Apollo, não leads de outra origem) e estima os novos no total; com emails, phones e domains confere esses valores contra os leads ativos; provedores genéricos (gmail.com, hotmail.com etc.) são ignorados no domínio e listados em ignoredGenericDomains/notice — avise o usuário. Não gasta crédito. Use antes de propor importar. Só afirme duplicados, "sem duplicados" ou domínios ignorados após chamar esta ferramenta no turno.',
  annotations: { idempotentHint: true },
  parameters: {
    type: 'object',
    properties: {
      ...apolloSpecParameters,
      sampleSize: {
        type: 'integer',
        minimum: 1,
        maximum: APOLLO_DEDUPE_SAMPLE_MAX,
        description: `Pessoas da busca conferidas (padrão ${APOLLO_DEDUPE_SAMPLE_DEFAULT}, máximo ${APOLLO_DEDUPE_SAMPLE_MAX}).`,
      },
      emails: {
        type: 'array',
        items: { type: 'string' },
        description: keysDescription('E-mails'),
      },
      phones: {
        type: 'array',
        items: { type: 'string' },
        description: keysDescription('Telefones'),
      },
      domains: {
        type: 'array',
        items: { type: 'string' },
        description: keysDescription('Domínios de empresas (site)'),
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'leads', action: 'CREATE' },
  parse: zodParser(ApolloDuplicateCheckSchema),
  async execute(ctx, args) {
    const checked = await CrmApolloCampaignService.checkDuplicates(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!checked.ok) return checked
    const { sample } = checked.value
    return ok({
      data: checked.value,
      summary: sample
        ? `${sample.new} novo(s) e ${sample.alreadyImported} já existente(s) na amostra`
        : 'Duplicados conferidos',
    })
  },
}

export const crmApolloEstimateCostTool: SteelAiTool<
  z.output<typeof ApolloCostEstimateSchema>
> = {
  name: 'crm_apollo_estimate_cost',
  label: 'Estimando custo em créditos Apollo',
  module: 'CRM',
  kind: 'READ',
  description:
    'Estima os créditos Apollo de uma importação desta busca e informa o saldo atual. É sempre uma ESTIMATIVA, nunca valor exato: diga "estimativa" e mostre o TETO máximo (campo message/credits.max = novos × 9 créditos, contando 1 por pessoa + 8 por celular), e também o teto sem celular (credits.maxWithoutPhones = novos × 1), que vale quando o usuário não pede celular; o esperado é só referência. Já importados do Apollo não custam; leads de outra origem (manual, CSV) podem custar de novo. Saldo desconhecido (known=false): diga isso e peça para conferir no painel da Apollo. Não gasta crédito. SEMPRE mostre a estimativa (teto) e o saldo antes de propor importar.',
  annotations: { idempotentHint: true },
  parameters: {
    type: 'object',
    properties: {
      ...apolloSpecParameters,
      quantity: {
        type: 'integer',
        minimum: 1,
        description:
          'Quantas pessoas importar (padrão: todas do resultado, até o limite de 1000 por importação).',
      },
      revealPhones: {
        type: 'boolean',
        description:
          'Revelar também celulares (+8 créditos cada). Padrão false.',
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'leads', action: 'CREATE' },
  parse: zodParser(ApolloCostEstimateSchema),
  async execute(ctx, args) {
    const estimate = await CrmApolloCampaignService.estimateCost(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!estimate.ok) return estimate
    const { credits, balance } = estimate.value
    return ok({
      data: estimate.value,
      summary: `Estimativa: teto de ${credits.max} crédito(s) (esperado ~${credits.expected}); saldo ${
        balance.known ? balance.credits : 'desconhecido'
      }`,
    })
  },
}

/** Honest scope of the dedupe, shown in the preview and the confirmation. */
const DEDUPE_NOTE =
  'Pessoas já importadas do Apollo são puladas. Leads que você já tem por outra origem (cadastro manual, CSV) podem ser cobrados de novo, e a deduplicação por e-mail só acontece depois do enriquecimento.'

/** Tools whose arguments carry the search spec the user is looking at. */
const APOLLO_SPEC_TOOLS = [
  'crm_apollo_preview_campaign',
  'crm_apollo_check_duplicates',
  'crm_apollo_estimate_cost',
  'crm_apollo_propose_import',
] as const

const APOLLO_SPEC_FIELDS = [
  'segment',
  'keywords',
  'cities',
  'employeeRanges',
  'titles',
  'onlyWithEmail',
] as const

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false
  return !(Array.isArray(value) && value.length === 0)
}

/**
 * Fills the import call with the spec of the last Apollo search of the chat.
 * A call that names its own segment, keywords or titles is a new search and is
 * kept as is; otherwise the previous filters apply and only the fields the
 * call set explicitly override them.
 */
export function inheritApolloSpec(
  last: Record<string, unknown> | null,
  args: Record<string, unknown>,
): Record<string, unknown> {
  if (!last) return args
  if (
    hasValue(args.segment) ||
    hasValue(args.keywords) ||
    hasValue(args.titles)
  ) {
    return args
  }
  const merged: Record<string, unknown> = { ...args }
  for (const field of APOLLO_SPEC_FIELDS) {
    if (!hasValue(merged[field]) && hasValue(last[field])) {
      merged[field] = last[field]
    }
  }
  return merged
}

export const crmApolloProposeImportTool: SteelAiTool<
  z.output<typeof ApolloProposeImportSchema>
> = {
  name: 'crm_apollo_propose_import',
  label: 'Propondo importação do Apollo',
  module: 'CRM',
  kind: 'CREATE',
  annotations: { destructiveHint: false },
  description:
    'PROPÕE importar do Apollo as pessoas novas de uma busca para uma lista nova. Quando o usuário pedir para importar, CHAME esta ferramenta no mesmo turno: nunca descreva a proposta só em texto nem diga que não tem acesso sem tentar; se faltar quantity ou listName, pergunte antes. Não importa nada: cria uma pendência com prévia que o usuário confirma com um clique (é aqui que gasta créditos), SEMPRE, mesmo no Autopilot. Informe quantity e listName: os filtros são HERDADOS da última busca da conversa (não pergunte o segmento de novo; só envie filtros se for outra busca); máximo 200 contatos e 1000 créditos de teto, acima disso é recusada. Rode antes preview, check_duplicates e estimate_cost e mostre a ESTIMATIVA (teto) e o saldo (ou desconhecido). Leads de outra origem (manual, CSV) podem ser cobrados de novo. Celular (revealPhones) custa +8 créditos por pessoa; só se o usuário pedir.',
  parameters: {
    type: 'object',
    properties: {
      ...apolloSpecParameters,
      quantity: {
        type: 'integer',
        minimum: 1,
        maximum: APOLLO_AI_IMPORT_MAX_CONTACTS,
        description: `Quantas pessoas importar (obrigatório, máximo ${APOLLO_AI_IMPORT_MAX_CONTACTS}).`,
      },
      revealPhones: {
        type: 'boolean',
        description:
          'Revelar também celulares (+8 créditos cada). Padrão false.',
      },
      listName: {
        type: 'string',
        description:
          'Nome da lista que receberá os contatos (ex.: "Clínicas Curitiba 12/2026").',
      },
    },
    required: ['quantity', 'listName'],
    additionalProperties: false,
  },
  permission: { resource: 'leads', action: 'CREATE' },
  parse: zodParser(ApolloProposeImportSchema),
  async inheritArgs(ctx, args) {
    // Only the Steel AI chat: other origins reuse the field for other ids.
    if (ctx.source !== 'assistant' || !ctx.conversationId) return args
    const last = await AiMessageRepository.lastToolCallArguments(
      {
        conversationId: ctx.conversationId,
        workspaceId: ctx.workspaceId,
        userId: ctx.actorId,
      },
      APOLLO_SPEC_TOOLS,
    )
    return inheritApolloSpec(last.ok ? last.value : null, args)
  },
  async preview(ctx, args) {
    const plan = await CrmApolloCampaignService.planImport(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!plan.ok) return plan
    const { applied, credits, ceilingCredits, estimatedNew } = plan.value
    // The ceiling follows revealPhones: new x 1 without phones, new x 9 with.
    const ceilingText = plan.value.revealPhones
      ? `teto de ${ceilingCredits} (${estimatedNew} novos × 9, com celular); celulares serão revelados`
      : `teto de ${ceilingCredits} (${estimatedNew} novos × 1, sem celular)`
    return ok({
      title: `Importar ${plan.value.quantity} contato(s) do Apollo para a lista “${args.listName}”`,
      summary: `Estimativa de créditos (não é valor exato): ${ceilingText}. ${DEDUPE_NOTE} Confirmar gasta créditos Apollo.`,
      fields: afterFields([
        ['Lista', args.listName],
        ['Quantidade', plan.value.quantity],
        ['Novos (estimativa)', plan.value.estimatedNew],
        ['Segmento', applied.segment?.name],
        ['Palavras-chave', applied.keywords],
        ['Cidades', applied.cities],
        ['Porte', applied.employeeRanges],
        ['Cargos', applied.titles],
        ['Senioridade', applied.seniorities.map(seniorityLabel)],
        ['Revelar celulares', plan.value.revealPhones ? 'Sim' : 'Não'],
        ['Créditos (teto)', ceilingCredits],
        ['Créditos (esperado)', credits.expected],
        ['Saldo Apollo', 'Desconhecido: confira no painel da Apollo'],
      ]),
      target: { type: 'crm_mailing_list', label: args.listName },
    })
  },
  async execute(ctx, args) {
    const imported = await CrmApolloCampaignService.runImport(
      ctx.actorId,
      ctx.workspaceId,
      args,
    )
    if (!imported.ok) return imported
    return ok({
      data: imported.value,
      summary: `Importação iniciada: ${imported.value.requested} contato(s) para a lista “${imported.value.listName}”. Teto de ${imported.value.ceilingCredits} créditos (estimativa). ${DEDUPE_NOTE}`,
      target: {
        type: 'crm_mailing_list',
        id: imported.value.mailingListId,
        label: imported.value.listName,
      },
    })
  },
}

export const CRM_APOLLO_TOOLS: AnySteelAiTool[] = [
  crmApolloPreviewCampaignTool,
  crmApolloCheckDuplicatesTool,
  crmApolloEstimateCostTool,
  crmApolloProposeImportTool,
]
