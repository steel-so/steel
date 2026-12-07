'use client'

import { Add01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { StickyCard } from '@/app/_components/user/sticky/user-sticky'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useCreateCrmStickyNote,
  useCrmStickyNotes,
  useDeleteCrmStickyNote,
  useUpdateCrmStickyNote,
} from '@/src/hooks/use-crm-sticky-note'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmStickyNoteDTO } from '@/types/crm-sticky-note'

function CrmSticky({
  workspaceId,
  note,
  author,
}: {
  workspaceId: string
  note: CrmStickyNoteDTO
  author?: string
}) {
  const update = useUpdateCrmStickyNote(workspaceId, note.id)
  const remove = useDeleteCrmStickyNote(workspaceId)

  return (
    <StickyCard
      sticky={note}
      caption={author ? `Por ${author}` : undefined}
      onSave={(change) => update.mutate(change, { onError: notify.error })}
      onDelete={() => remove.mutate(note.id, { onError: notify.error })}
    />
  )
}

/** Sticky notes shared by everyone in the workspace's CRM. */
export function CrmStickyBoard({ workspaceId }: { workspaceId: string }) {
  const notes = useCrmStickyNotes(workspaceId)
  const create = useCreateCrmStickyNote(workspaceId)
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])

  return (
    <div className='mx-auto w-full max-w-6xl space-y-6 p-6'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='space-y-1'>
          <h1 className='font-heading font-semibold text-2xl tracking-tight'>
            Notas adesivas
          </h1>
          <p className='text-muted-foreground text-sm'>
            Recados rápidos visíveis para todo mundo que usa o CRM.
          </p>
        </div>
        <Button
          disabled={create.isPending}
          onClick={() =>
            create.mutate('YELLOW', {
              onSuccess: () => notify.success('Nota criada'),
              onError: notify.error,
            })
          }
        >
          <SteelIcon icon={Add01Icon} strokeWidth={2} />
          Nova nota
        </Button>
      </div>

      {notes.isPending ? (
        <div className='flex flex-wrap gap-3'>
          {['a', 'b', 'c'].map((key) => (
            <Skeleton key={key} className='h-80 w-full rounded-sm sm:w-67.5' />
          ))}
        </div>
      ) : notes.isError ? (
        <p className='text-muted-foreground text-sm'>
          Não foi possível carregar as notas.
        </p>
      ) : notes.data.length === 0 ? (
        <p className='rounded-xl border border-border/70 border-dashed px-4 py-14 text-center text-muted-foreground text-sm'>
          Nenhuma nota ainda. Crie a primeira.
        </p>
      ) : (
        <div className='flex flex-wrap items-start gap-3'>
          {notes.data.map((note) => (
            <CrmSticky
              key={note.id}
              workspaceId={workspaceId}
              note={note}
              author={lookups.maps.users[note.createdById]}
            />
          ))}
        </div>
      )}
    </div>
  )
}
