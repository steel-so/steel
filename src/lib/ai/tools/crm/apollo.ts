import type { z } from 'zod'
import { ok } from '@/src/lib/result'
import {
  APOLLO_PREVIEW_SAMPLE_DEFAULT,
  APOLLO_PREVIEW_SAMPLE_MAX,
  APOLLO_DEDUPE_SAMPLE_DEFAULT,
  APOLLO_DEDUPE_SAMPLE_MAX,
  ApolloCampaignPreviewSchema,
  ApolloDuplicateCheckSchema,
} from '@/src/schemas/crm-apollo-campaign.schema'
import { CrmApolloCampaignService } from '@/src/services/crm-apollo-campaign.service'
import type { AnySteelAiTool, SteelAiTool } from '../types'
import { zodParser } from './shared'

/**
 * Read-only Apollo tools for the campaign-by-conversation flow (ADR 0078).
 * They only use the 0-credit people search with the workspace's own Apollo
 * key; importing (the step that spends credits) is a confirmed action.
 */

/** Filter properties shared by every Apollo campaign tool. */
export const apolloSpecParameters = {
  segment: {
    type: 'string',
    description:
      'Segmento em português (ex.: "clínicas", "saúde"), resolvido no catálogo global; só palavras-chave ATIVAS do catálogo são usadas.',
  },
  keywords: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Opcional: subconjunto das palavras-chave do segmento. Termos fora do catálogo ativo são descartados e listados em droppedKeywords.',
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
    description: 'Cargos das pessoas (ex.: "Diretor", "Proprietário").',
  },
}

export const crmApolloPreviewCampaignTool: SteelAiTool<
  z.output<typeof ApolloCampaignPreviewSchema>
> = {
  name: 'crm_apollo_preview_campaign',
  label: 'Prévia de prospecção Apollo',
  module: 'CRM',
  kind: 'READ',
  description:
    'Prévia de uma prospecção no Apollo SEM gastar crédito: monta a busca a partir de um segmento do catálogo (só palavras-chave ativas) e filtros de cidade, porte e cargo, e devolve o total de pessoas e uma pequena amostra (nome com sobrenome ocultado, cargo, empresa e se há e-mail/telefone; nunca os contatos). Usa a conexão Apollo do próprio workspace. Use antes de propor importar ou criar campanha; para custo e duplicados use crm_apollo_estimate_cost e crm_apollo_check_duplicates.',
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
      summary: `${preview.value.totalEntries} pessoa(s) no Apollo (0 crédito)`,
    })
  },
}

const keysDescription = (what: string) =>
  `${what} que o usuário já tem, para ver quantos já existem como lead no workspace. Só contagens voltam.`

export const crmApolloCheckDuplicatesTool: SteelAiTool<
  z.output<typeof ApolloDuplicateCheckSchema>
> = {
  name: 'crm_apollo_check_duplicates',
  label: 'Checando duplicados no CRM',
  module: 'CRM',
  kind: 'READ',
  description:
    'Conta quantos contatos já existem como lead do workspace e quantos são novos, sem expor dados pessoais. Com filtros (segmento, cidade, porte, cargo) confere uma amostra da busca Apollo por id da pessoa e estima os novos no total; com emails, phones e domains confere esses valores (e-mail, telefone e domínio da empresa) contra os leads ativos. Não gasta crédito. Use antes de propor importar.',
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

export const CRM_APOLLO_TOOLS: AnySteelAiTool[] = [
  crmApolloPreviewCampaignTool,
  crmApolloCheckDuplicatesTool,
]
