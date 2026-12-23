import { validationError } from '@/src/errors'
import { MODEL_NOTE_MARK } from '@/src/lib/ai/tools/tool-result'
import type { AiToolContext } from '@/src/lib/ai/tools/types'
import { err, type Result } from '@/src/lib/result'
import { CrmCampaignRepository } from '@/src/repositories/crm-campaign.repository'

/**
 * The campaign a user NAMED in the chat (ADR 0078): among the DRAFTs the actor
 * created, matched ignoring case, accents and punctuation. The draft in focus
 * is never a substitute: the name wins.
 */

export type NamedDraft = { id: string; name: string; updatedAt: Date }

function normalizeName(value: string): string {
  const plain = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  return plain.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** The actor's own DRAFTs, newest first (nobody edits another member's). */
async function ownDrafts(ctx: AiToolContext): Promise<NamedDraft[] | null> {
  const all = await CrmCampaignRepository.listByWorkspace(ctx.workspaceId)
  if (!all.ok) return null
  return all.value
    .filter((c) => c.status === 'DRAFT' && c.createdById === ctx.actorId)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
}

/** The own DRAFTs whose name equals the one the user said (null on error). */
export async function draftsNamed(
  ctx: AiToolContext,
  rawName: string,
): Promise<NamedDraft[] | null> {
  const wanted = normalizeName(rawName)
  if (!wanted) return []
  const mine = await ownDrafts(ctx)
  if (!mine) return null
  return mine.filter((c) => normalizeName(c.name) === wanted)
}

/** One short line of user text inside a message for the model. */
function safeName(name: string): string {
  return name
    .replace(/["\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
}

/**
 * Refusal for a name that did not resolve to exactly one draft: the user sees
 * a short sentence, the model is told to ask which one (never to guess).
 */
export async function namedDraftRefusal(
  ctx: AiToolContext,
  rawName: string,
): Promise<Result<never>> {
  const found = await draftsNamed(ctx, rawName)
  const said = safeName(rawName)
  if (found && found.length > 1) {
    return err(
      validationError(
        `Há mais de uma campanha chamada “${said}”.${MODEL_NOTE_MARK}Peça ao usuário para renomear uma delas ou dizer qual quer atualizar. Não escolha uma e não crie outra campanha.`,
      ),
    )
  }
  const mine = (await ownDrafts(ctx)) ?? []
  const names = mine.slice(0, 10).map((c) => `"${safeName(c.name)}"`)
  const options = names.length
    ? ` Rascunhos do usuário: ${names.join(', ')}.`
    : ''
  return err(
    validationError(
      `Não achei um rascunho seu chamado “${said}”.${MODEL_NOTE_MARK}Pergunte ao usuário qual campanha atualizar, sem escolher por semelhança e sem criar outra.${options}`,
    ),
  )
}
