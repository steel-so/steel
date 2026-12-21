import { z } from 'zod'
import { ok } from '@/src/lib/result'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import type { SteelAiTool } from '../types'
import {
  matchesQuery,
  normalize,
  pageParameters,
  pageSchema,
  paginate,
  zodParser,
} from './shared'

/** Lists the mailing lists ("minhas listas") of the workspace, read only. */

const ListMailingListsArgs = z.object({
  // Blank/null from the model means "no filter", never an invalid call.
  query: z.string().trim().max(200).nullish(),
  includeArchived: z.boolean().nullish(),
  ...pageSchema,
})

const GENERIC_QUERY_WORDS =
  /\b(minhas?|meus?|nossas?|todas?|todos?|as|os|a|o|de|da|do|das|dos|lista|listas|mailing|contatos?)\b/g

/** "listas" or "minhas listas" is the ask, not a name filter: drop those. */
function cleanQuery(query: string | null | undefined): string | undefined {
  if (!query) return undefined
  const rest = normalize(query).replace(GENERIC_QUERY_WORDS, ' ').trim()
  return rest.replace(/\s+/g, ' ') || undefined
}

export const crmListMailingListsTool: SteelAiTool<
  z.output<typeof ListMailingListsArgs>
> = {
  name: 'crm_list_mailing_lists',
  label: 'Consultando listas',
  module: 'CRM',
  kind: 'READ',
  description:
    'Lista as listas de mailing/contatos do workspace ("minhas listas", "quais listas eu tenho"): nome, descrição e quantidade de contatos de cada uma, com o total. Sem filtro obrigatório: chame direto, sem perguntar. Os ids servem para montar campanhas. Não lista leads: para isso use crm_list_leads.',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Opcional: trecho do nome ou da descrição da lista.',
      },
      includeArchived: {
        type: 'boolean',
        description: 'Opcional: true para incluir listas arquivadas.',
      },
      ...pageParameters,
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'VIEW' },
  parse: zodParser(ListMailingListsArgs),
  async execute(ctx, args) {
    const lists = await CrmMailingListService.list(
      ctx.actorId,
      ctx.workspaceId,
      { archived: args.includeArchived ? 'include' : 'exclude' },
    )
    if (!lists.ok) return lists
    const filtered = lists.value.filter((list) =>
      matchesQuery(cleanQuery(args.query), [list.name, list.description]),
    )
    const page = paginate(filtered, args, (list) => ({
      id: list.id,
      name: list.name,
      description: list.description,
      memberCount: list.memberCount,
      archived: list.archivedAt !== null,
      createdAt: list.createdAt,
    }))
    return ok({
      data: page,
      summary: `${page.total} lista(s) encontrada(s)`,
    })
  },
}

export const CRM_MAILING_LIST_TOOLS = [crmListMailingListsTool]
