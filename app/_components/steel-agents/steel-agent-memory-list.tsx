'use client'

import { ArrowRight01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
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
  items: AiMemoryDTO[]
}

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

function MemoryRow({
  memory,
  workspaceId,
}: {
  memory: AiMemoryDTO
  workspaceId: string
}) {
  const update = useUpdateAiMemory(workspaceId)
  const remove = useDeleteAiMemory(workspaceId)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(memory.content)

  async function save() {
    const content = draft.trim()
    if (!content) return
    try {
      await update.mutateAsync({ id: memory.id, content })
      setOpen(false)
    } catch (error) {
      notify.error(errorMessage(error, 'Não foi possível salvar.'))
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
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className='flex w-full min-w-0 items-center gap-2 px-3 py-2.5 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50'
      >
        <span className={cn('min-w-0 flex-1', !open && 'truncate')}>
          {memory.content}
        </span>
        <SteelIcon
          icon={ArrowRight01Icon}
          strokeWidth={2}
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-90',
          )}
        />
      </button>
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
                  draft.trim() === memory.content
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
 * Memories as one card per group. Rows only know the memory, so a later
 * grouping ("Sempre usadas" / "Usadas quando relevantes") just passes more
 * groups.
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
            <h3 className='px-1 font-medium text-muted-foreground text-xs'>
              {group.title}
            </h3>
          ) : null}
          <ul className='divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card'>
            {group.items.map((memory) => (
              <MemoryRow
                key={memory.id}
                memory={memory}
                workspaceId={workspaceId}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
