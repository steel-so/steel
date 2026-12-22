import { z } from 'zod'
import { type AppError, validationError } from '@/src/errors/app-error'
import { err, ok, type Result } from '@/src/lib/result'
import { CrmLeadService } from '@/src/services/crm-lead.service'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import type { CrmLeadDTO } from '@/types/crm-lead'
import type { SteelAiTool } from '../types'
import { afterFields, normalize, zodParser } from './shared'

/**
 * Build a mailing list from the agent: create it and add leads that already
 * exist in the CRM. Nothing here sends anything (the launch is a separate
 * card), and new leads still come only from the Apollo import card.
 */

/** Max leads added per call. */
export const MAX_LEADS_PER_CALL = 50

const CONFLICT = 'CRM_MAILING_LIST_MEMBER_CONFLICT'

/* --------------------------------- create --------------------------------- */

const CreateMailingListArgs = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullish(),
})

/** Refuses a name equal to a non-archived list (accent-insensitive). */
async function findSameName(
  ctx: { actorId: string; workspaceId: string },
  name: string,
): Promise<Result<null>> {
  const lists = await CrmMailingListService.list(
    ctx.actorId,
    ctx.workspaceId,
    { archived: 'exclude' },
  )
  if (!lists.ok) return lists
  const wanted = normalize(name)
  const same = lists.value.find((list) => normalize(list.name) === wanted)
  if (!same) return ok(null)
  return err(
    validationError(
      `Já existe uma lista chamada “${same.name}” (id ${same.id}). Use essa lista ou peça outro nome ao usuário.`,
    ),
  )
}

export const crmCreateMailingListTool: SteelAiTool<
  z.output<typeof CreateMailingListArgs>
> = {
  name: 'crm_create_mailing_list',
  label: 'Criando lista',
  module: 'CRM',
  kind: 'CREATE',
  annotations: { destructiveHint: false },
  description:
    'SEMPRE use esta ferramenta para criar uma lista de mailing ("crie a lista X", "cria uma lista chamada X", "montar uma lista"): não busque leads, não consulte listas e não crie skill antes. Cria a lista VAZIA e não envia nada. Depois use crm_add_leads_to_list para pôr leads que já estão no CRM; leads novos só pela importação da Apollo. Recusa nome igual ao de uma lista existente.',
  parameters: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Nome da lista.' },
      description: { type: 'string', description: 'Opcional.' },
    },
    required: ['name'],
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'CREATE' },
  parse: zodParser(CreateMailingListArgs),
  async preview(ctx, args) {
    const same = await findSameName(ctx, args.name)
    if (!same.ok) return same
    return ok({
      title: `Criar a lista “${args.name}”`,
      summary: 'A lista nasce vazia. Criar a lista não envia nada.',
      fields: afterFields([
        ['Nome', args.name],
        ['Descrição', args.description],
      ]),
      target: { type: 'crm_mailing_list', label: args.name },
    })
  },
  async execute(ctx, args) {
    const same = await findSameName(ctx, args.name)
    if (!same.ok) return same
    const created = await CrmMailingListService.create(
      ctx.actorId,
      ctx.workspaceId,
      { name: args.name, description: args.description ?? undefined },
    )
    if (!created.ok) return created
    return ok({
      data: { id: created.value.id, name: created.value.name },
      summary: `Lista “${created.value.name}” criada (vazia)`,
      target: {
        type: 'crm_mailing_list',
        id: created.value.id,
        label: created.value.name,
      },
    })
  },
}

/* ------------------------------ add existing ------------------------------ */

const AddLeadsArgs = z
  .object({
    listId: z.string().trim().min(1).nullish(),
    listName: z.string().trim().min(1).nullish(),
    leadIds: z
      .array(z.string().trim().min(1))
      .min(1)
      .max(MAX_LEADS_PER_CALL)
      .nullish(),
    leads: z
      .array(z.string().trim().min(1).max(200))
      .min(1)
      .max(MAX_LEADS_PER_CALL)
      .nullish(),
  })
  .refine((args) => args.listId || args.listName, {
    message: 'Informe listId ou listName',
    path: ['listId'],
  })
  .refine(
    (args) => (args.leadIds?.length ?? 0) + (args.leads?.length ?? 0) > 0,
    { message: 'Informe leadIds ou leads', path: ['leads'] },
  )
  .refine(
    (args) =>
      (args.leadIds?.length ?? 0) + (args.leads?.length ?? 0) <=
      MAX_LEADS_PER_CALL,
    {
      message: `No máximo ${MAX_LEADS_PER_CALL} leads por chamada`,
      path: ['leads'],
    },
  )

type ListRef = { id: string; name: string }

/** The list by id, or by exact (accent-insensitive) name when unique. */
async function resolveList(
  ctx: { actorId: string; workspaceId: string },
  args: z.output<typeof AddLeadsArgs>,
): Promise<Result<ListRef>> {
  const lists = await CrmMailingListService.list(
    ctx.actorId,
    ctx.workspaceId,
    { archived: 'exclude' },
  )
  if (!lists.ok) return lists
  if (args.listId) {
    const byId = lists.value.find((list) => list.id === args.listId)
    if (byId) return ok({ id: byId.id, name: byId.name })
    return err(
      validationError(
        'Não achei essa lista neste workspace. Use o id devolvido por crm_create_mailing_list ou crm_list_mailing_lists, ou passe listName.',
      ),
    )
  }
  const wanted = normalize(args.listName ?? '')
  const named = lists.value.filter((list) => normalize(list.name) === wanted)
  if (named.length === 1 && named[0]) {
    return ok({ id: named[0].id, name: named[0].name })
  }
  return err(
    validationError(
      named.length > 1
        ? 'Mais de uma lista tem esse nome: pergunte qual e use o id (crm_list_mailing_lists).'
        : 'Nenhuma lista com esse nome: confira com crm_list_mailing_lists ou crie a lista antes.',
    ),
  )
}

function digitsOf(value: string): string {
  return value.replace(/\D/g, '')
}

/** Same phone when the last 10 digits match (ignores country code, mask). */
function samePhone(a: string, b: string): boolean {
  const x = digitsOf(a)
  const y = digitsOf(b)
  if (x.length < 8 || y.length < 8) return false
  const size = Math.min(10, x.length, y.length)
  return x.slice(-size) === y.slice(-size)
}

type LeadRefMatch = 'found' | 'none' | 'many'

function matchLead(
  ref: string,
  all: readonly CrmLeadDTO[],
): { kind: LeadRefMatch; id?: string; name?: string } {
  const text = ref.trim()
  let hits: CrmLeadDTO[]
  if (text.includes('@')) {
    const mail = text.toLowerCase()
    hits = all.filter((l) => l.emails.some((e) => e.toLowerCase() === mail))
  } else if (digitsOf(text).length >= 8) {
    hits = all.filter((l) => l.phones.some((p) => samePhone(p, text)))
  } else {
    // Only the whole name: a part of a name (or of a word) never picks a lead.
    const wanted = normalize(text)
    hits = all.filter((l) => normalize(l.name) === wanted)
  }
  const first = hits[0]
  if (hits.length === 1 && first) {
    return { kind: 'found', id: first.id, name: first.name }
  }
  return { kind: hits.length === 0 ? 'none' : 'many' }
}

type ResolvedRefs = {
  found: { id: string; name: string }[]
  none: number
  many: number
}

/**
 * Phones, e-mails or whole names of leads already in the CRM → the leads.
 * Read only (the preview uses it too). Debt: `list` loads every lead of the
 * workspace (no take); a lookup by phone/e-mail/name in the repository would
 * be lighter in a big CRM.
 */
async function resolveLeadRefs(
  ctx: { actorId: string; workspaceId: string },
  refs: readonly string[],
): Promise<Result<ResolvedRefs>> {
  const all = await CrmLeadService.list(ctx.actorId, ctx.workspaceId, {})
  if (!all.ok) return all
  const found: ResolvedRefs['found'] = []
  let none = 0
  let many = 0
  for (const ref of refs) {
    const hit = matchLead(ref, all.value)
    if (hit.kind === 'found' && hit.id) {
      found.push({ id: hit.id, name: hit.name ?? '' })
    } else if (hit.kind === 'many') many++
    else none++
  }
  return ok({ found, none, many })
}

function summaryOf(counts: {
  added: number
  already: number
  noContact: number
  missing: number
  failed: number
  emailOnly: number
  phoneOnly: number
}): string {
  const parts = [
    `${counts.added} adicionado(s)`,
    `${counts.already} já estava(m) na lista`,
    `${counts.noContact} sem e-mail nem telefone (não entram)`,
  ]
  if (counts.missing > 0) {
    parts.push(`${counts.missing} id(s) que não são leads deste workspace`)
  }
  if (counts.failed > 0) parts.push(`${counts.failed} com falha`)
  const channels: string[] = []
  if (counts.emailOnly > 0) {
    channels.push(`${counts.emailOnly} só com e-mail (não recebem WhatsApp)`)
  }
  if (counts.phoneOnly > 0) {
    channels.push(`${counts.phoneOnly} só com telefone (não recebem e-mail)`)
  }
  const warn = channels.length ? ` Atenção: ${channels.join('; ')}.` : ''
  return `${parts.join(', ')}.${warn}`
}

function noLeadFound(): AppError {
  return validationError(
    'Nenhum lead do CRM com esse telefone, e-mail ou nome completo (ou mais de um com o mesmo nome). Confira com o usuário; leads novos só pela importação da Apollo.',
  )
}

function refsNote(refs: { none: number; many: number }): string {
  const parts: string[] = []
  if (refs.none > 0) parts.push(`${refs.none} não encontrado(s) no CRM`)
  if (refs.many > 0) parts.push(`${refs.many} ambíguo(s) (mais de um lead)`)
  return parts.length ? ` Atenção: ${parts.join('; ')}.` : ''
}

export const crmAddLeadsToListTool: SteelAiTool<
  z.output<typeof AddLeadsArgs>
> = {
  name: 'crm_add_leads_to_list',
  label: 'Adicionando leads à lista',
  module: 'CRM',
  kind: 'UPDATE',
  annotations: { idempotentHint: true, destructiveHint: false },
  description: `SEMPRE use esta ferramenta para colocar lead que JÁ está no CRM numa lista de mailing ("adicione o lead X à lista Y"): não busque o lead nem a lista antes. Passe a lista por listId ou listName e os leads em \`leads\` (telefone, e-mail ou nome, resolvidos aqui) ou em \`leadIds\` (até ${MAX_LEADS_PER_CALL}). Não envia nada, não cria leads e não duplica quem já está na lista. Diz quantos entraram, quantos já estavam e quantos não têm e-mail nem telefone; avise o usuário se algum só tem um dos canais. Leads novos: só crm_apollo_propose_import.`,
  parameters: {
    type: 'object',
    properties: {
      listId: { type: 'string', description: 'Id da lista.' },
      listName: {
        type: 'string',
        description: 'Nome exato da lista, se não houver id.',
      },
      leads: {
        type: 'array',
        items: { type: 'string' },
        description: `Telefone, e-mail ou nome de leads do CRM (máximo ${MAX_LEADS_PER_CALL}).`,
      },
      leadIds: {
        type: 'array',
        items: { type: 'string' },
        description: `Ids de leads do CRM, se já tiver (máximo ${MAX_LEADS_PER_CALL}).`,
      },
    },
    additionalProperties: false,
  },
  permission: { resource: 'email', action: 'EDIT' },
  parse: zodParser(AddLeadsArgs),
  async preview(ctx, args) {
    const list = await resolveList(ctx, args)
    if (!list.ok) return list
    // The card shows who really enters: refs are resolved here (read only).
    const refs = args.leads?.length
      ? await resolveLeadRefs(ctx, args.leads)
      : ok<ResolvedRefs>({ found: [], none: 0, many: 0 })
    if (!refs.ok) return refs
    const total = (args.leadIds?.length ?? 0) + refs.value.found.length
    if (total === 0) return err(noLeadFound())
    return ok({
      title: `Adicionar ${total} lead(s) à lista “${list.value.name}”`,
      summary:
        'Só põe leads que já estão no CRM na lista. Não envia nada: o envio da campanha é outro passo, com confirmação própria.',
      fields: afterFields([
        ['Lista', list.value.name],
        ['Leads', total],
        ['Encontrados', refs.value.found.map((l) => l.name).slice(0, 10)],
        ['Não encontrados', refs.value.none || undefined],
        ['Ambíguos (não entram)', refs.value.many || undefined],
      ]),
      target: {
        type: 'crm_mailing_list',
        id: list.value.id,
        label: list.value.name,
      },
    })
  },
  async execute(ctx, args) {
    const list = await resolveList(ctx, args)
    if (!list.ok) return list
    // Only the asked ids are read, each one scoped to the actor's workspace:
    // an id from another workspace is just "not found" and never reaches
    // the list.
    const refs = args.leads?.length
      ? await resolveLeadRefs(ctx, args.leads)
      : ok<ResolvedRefs>({ found: [], none: 0, many: 0 })
    if (!refs.ok) return refs
    const ids = [
      ...new Set([
        ...(args.leadIds ?? []),
        ...refs.value.found.map((l) => l.id),
      ]),
    ]
    if (ids.length === 0) return err(noLeadFound())
    const loaded = await Promise.all(
      ids.map((id) =>
        CrmLeadService.getById(ctx.actorId, ctx.workspaceId, id),
      ),
    )
    const byId = new Map<string, CrmLeadDTO>()
    for (const [index, result] of loaded.entries()) {
      if (result.ok) {
        byId.set(ids[index] as string, result.value)
      } else if (!result.error.code.includes('NOT_FOUND')) {
        return result
      }
    }
    const counts = {
      added: 0,
      already: 0,
      noContact: 0,
      missing: 0,
      failed: 0,
      emailOnly: 0,
      phoneOnly: 0,
    }
    let firstError: AppError | null = null
    for (const leadId of ids) {
      const found = byId.get(leadId)
      if (!found) {
        counts.missing++
        continue
      }
      const email = found.emails[0]
      const phone = found.phones[0]
      if (!email && !phone) {
        counts.noContact++
        continue
      }
      const added = await CrmMailingListService.addMember(
        ctx.actorId,
        ctx.workspaceId,
        list.value.id,
        { leadId, name: found.name, email, phone },
      )
      if (added.ok) {
        counts.added++
        if (!phone) counts.emailOnly++
        else if (!email) counts.phoneOnly++
      } else if (added.error.code === CONFLICT) {
        counts.already++
      } else {
        counts.failed++
        firstError ??= added.error
      }
    }
    // Nothing worked and a real error is the cause (permission, database).
    if (firstError && counts.added + counts.already === 0) {
      return err(firstError)
    }
    return ok({
      data: { listId: list.value.id, ...counts },
      summary: `${summaryOf(counts)}${refsNote(refs.value)}`,
      target: {
        type: 'crm_mailing_list',
        id: list.value.id,
        label: list.value.name,
      },
    })
  },
}

export const CRM_MAILING_LIST_WRITE_TOOLS = [
  crmCreateMailingListTool,
  crmAddLeadsToListTool,
]
