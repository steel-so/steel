'use client'

import { ArrowRight01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useDeleteAiMemory,
  useUpdateAiMemory,
} from '@/src/hooks/use-ai-memory'
import { MEMORY_MAX_CHARS } from '@/src/lib/ai/context/memory-guard'
import type { AiMemoryDTO } from '@/types/ai-memory'

/**
 * A block of the list. `title` is optional so the list can stay flat today
 * and be split into headed groups later without touching the rows.
 */
export interface SteelAgentMemoryGroup {
  id: string
  title?: string
  /** Shows an "n/limit" counter next to the title. */
  limit?: number
  items: AiMemoryDTO[]
}

/** Server cap of "Sempre usadas" memories per agent (the server decides). */
export const ALWAYS_USE_LIMIT = 10

export const ALWAYS_USE_HINT =
  'Entra em toda resposta, fora do limite de tokens. Máximo de 10 por agente.'

export const ALWAYS_USE_FULL_HINT =
  'Limite de 10 memórias sempre usadas atingido. Desative uma para ligar outra.'

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

function MemoryRow({
  memory,
  workspaceId,
  alwaysUseFull,
}: {
  memory: AiMemoryDTO
  workspaceId: string
  alwaysUseFull: boolean
}) {
  const update = useUpdateAiMemory(workspaceId)
  const remove = useDeleteAiMemory(workspaceId)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(memory.content)
  const [draftAlways, setDraftAlways] = useState(memory.alwaysUse)
  const [saveError, setSaveError] = useState<string | null>(null)
  const contentChanged = draft.trim() !== memory.content
  const alwaysChanged = draftAlways !== memory.alwaysUse

  async function save() {
    const content = draft.trim()
    if (!content) return
    setSaveError(null)
    try {
      await update.mutateAsync({
        id: memory.id,
        ...(contentChanged ? { content } : {}),
        ...(alwaysChanged ? { alwaysUse: draftAlways } : {}),
      })
      setOpen(false)
    } catch (error) {
      const message = errorMessage(error, 'Não foi possível salvar.')
      setSaveError(message)
      notify.error(message)
    }
  }

  async function toggleAlwaysUse(next: boolean) {
    setSaveError(null)
    try {
      await update.mutateAsync({ id: memory.id, alwaysUse: next })
    } catch (error) {
      const message = errorMessage(error, 'Não foi possível salvar.')
      setSaveError(message)
      notify.error(message)
    }
  }

  async function destroy() {
    try {
      await remove.mutateAsync(memory.id)
      notify.success('Memória apagada')
    } catch (error) {
      notify.error(errorMessage(error, 'Não foi possível apagar.'))
    }
  }

  return (
    <li>
      <div className='flex items-center'>
        <button
          type='button'
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className='flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50'
        >
          <span className={cn('min-w-0 flex-1', !open && 'truncate')}>
            {memory.content}
          </span>
          {memory.alwaysUse ? (
            <span
              data-testid='always-use-badge'
              className='shrink-0 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary text-xs'
            >
              Sempre usada
            </span>
          ) : null}
          <SteelIcon
            icon={ArrowRight01Icon}
            strokeWidth={2}
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-90',
            )}
          />
        </button>
        {memory.canEdit ? (
          <Switch
            size='sm'
            aria-label={`Sempre usada: ${memory.content}`}
            title={
              alwaysUseFull && !memory.alwaysUse
                ? ALWAYS_USE_FULL_HINT
                : 'Sempre usada'
            }
            className='mr-3'
            checked={memory.alwaysUse}
            disabled={
              update.isPending || (alwaysUseFull && !memory.alwaysUse)
            }
            onCheckedChange={toggleAlwaysUse}
          />
        ) : null}
      </div>
      {!open && saveError ? (
        <p role='alert' className='px-3 pb-2 text-destructive text-xs'>
          {saveError}
        </p>
      ) : null}
      {open ? (
        memory.canEdit ? (
          <form
            className='space-y-2 px-3 pb-3'
            onSubmit={(event) => {
              event.preventDefault()
              save()
            }}
          >
            <Textarea
              aria-label='Editar memória'
              value={draft}
              rows={3}
              maxLength={MEMORY_MAX_CHARS}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className='flex items-start gap-3'>
              <Switch
                id={`always-use-${memory.id}`}
                aria-labelledby={`always-use-label-${memory.id}`}
                checked={draftAlways}
                disabled={alwaysUseFull && !memory.alwaysUse && !draftAlways}
                onCheckedChange={setDraftAlways}
              />
              <div className='space-y-0.5 text-sm'>
                <span
                  id={`always-use-label-${memory.id}`}
                  className='font-medium'
                >
                  Sempre usada
                </span>
                <p className='text-muted-foreground text-xs'>
                  {alwaysUseFull && !memory.alwaysUse
                    ? ALWAYS_USE_FULL_HINT
                    : ALWAYS_USE_HINT}
                </p>
              </div>
            </div>
            {saveError ? (
              <p role='alert' className='text-destructive text-xs'>
                {saveError}
              </p>
            ) : null}
            <div className='flex flex-wrap justify-end gap-2'>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                disabled={remove.isPending}
                onClick={destroy}
              >
                Apagar
              </Button>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => {
                  setDraft(memory.content)
                  setDraftAlways(memory.alwaysUse)
                  setSaveError(null)
                  setOpen(false)
                }}
              >
                Cancelar
              </Button>
              <Button
                type='submit'
                size='sm'
                disabled={
                  update.isPending ||
                  !draft.trim() ||
                  (!contentChanged && !alwaysChanged)
                }
              >
                Salvar
              </Button>
            </div>
          </form>
        ) : (
          <p className='px-3 pb-3 text-muted-foreground text-xs'>
            Só quem criou ou um administrador edita esta memória.
          </p>
        )
      ) : null}
    </li>
  )
}

/**
 * Memories as one card per group. Rows only know the memory; the screen
 * passes the "Sempre usadas" / "Usadas quando relevantes" groups.
 */
export function SteelAgentMemoryList({
  groups,
  workspaceId,
  emptyText,
}: {
  groups: SteelAgentMemoryGroup[]
  workspaceId: string
  emptyText: string
}) {
  const alwaysUseCount = groups
    .flatMap((group) => group.items)
    .filter((memory) => memory.alwaysUse).length
  const alwaysUseFull = alwaysUseCount >= ALWAYS_USE_LIMIT
  const visible = groups.filter((group) => group.items.length > 0)
  if (visible.length === 0) {
    return (
      <p className='rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground text-sm'>
        {emptyText}
      </p>
    )
  }
  return (
    <div className='space-y-4'>
      {visible.map((group) => (
        <section
          key={group.id}
          aria-label={group.title ?? 'Memórias'}
          className='space-y-1.5'
        >
          {group.title ? (
            <h3 className='flex items-center justify-between px-1 font-medium text-muted-foreground text-xs'>
              {group.title}
              {group.limit ? (
                <span className='tabular-nums'>
                  {group.items.length}/{group.limit}
                </span>
              ) : null}
            </h3>
          ) : null}
          <ul className='divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card'>
            {group.items.map((memory) => (
              <MemoryRow
                key={memory.id}
                memory={memory}
                workspaceId={workspaceId}
                alwaysUseFull={alwaysUseFull}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
