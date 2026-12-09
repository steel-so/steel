'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { createCrmResource } from '@/src/hooks/use-crm-resource-list'
import { dateOnlyToIso } from '@/src/lib/date-only'

export type RecordLinkTarget = { leadId: string } | { personId: string }

type QueryKeys = ReadonlyArray<readonly unknown[]>

function useRefreshAfterCreate(queryKeys: QueryKeys) {
  const queryClient = useQueryClient()
  return () => {
    for (const queryKey of queryKeys) {
      queryClient.invalidateQueries({ queryKey })
    }
  }
}

/** "Nova nota" with an inline composer, saved against the lead or contact. */
export function RecordNoteComposer({
  workspaceId,
  target,
  queryKeys,
}: {
  workspaceId: string
  target: RecordLinkTarget
  queryKeys: QueryKeys
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const refresh = useRefreshAfterCreate(queryKeys)

  function close() {
    setOpen(false)
    setTitle('')
    setBody('')
  }

  async function save() {
    setSaving(true)
    const result = await createCrmResource(workspaceId, 'notes', {
      ...target,
      ...(title.trim() ? { title: title.trim() } : {}),
      ...(body.trim() ? { body: body.trim() } : {}),
    })
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message, 'Erro ao salvar a nota')
      return
    }
    notify.success('Nota criada')
    refresh()
    close()
  }

  if (!open) {
    return (
      <Button size='sm' variant='outline' onClick={() => setOpen(true)}>
        Nova nota
      </Button>
    )
  }

  return (
    <div className='grid w-full gap-2 rounded-xl border border-border/70 p-3'>
      <Input
        aria-label='Título da nota'
        placeholder='Título (opcional)'
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <Textarea
        aria-label='Conteúdo da nota'
        placeholder='Escreva a nota…'
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className='flex justify-end gap-2'>
        <Button size='sm' variant='outline' onClick={close}>
          Cancelar
        </Button>
        <Button
          size='sm'
          disabled={saving || (!title.trim() && !body.trim())}
          onClick={save}
        >
          Salvar nota
        </Button>
      </div>
    </div>
  )
}

/** "Nova tarefa" dialog, created already linked to the lead or contact. */
export function RecordTaskButton({
  workspaceId,
  target,
  recordName,
  queryKeys,
}: {
  workspaceId: string
  target: RecordLinkTarget
  recordName: string
  queryKeys: QueryKeys
}) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [saving, setSaving] = useState(false)
  const refresh = useRefreshAfterCreate(queryKeys)

  async function save() {
    setSaving(true)
    const result = await createCrmResource(workspaceId, 'tasks', {
      ...target,
      title: title.trim(),
      kind: 'TASK',
      ...(dueDate ? { dueDate: dateOnlyToIso(dueDate) ?? undefined } : {}),
    })
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message, 'Erro ao criar a tarefa')
      return
    }
    notify.success('Tarefa criada')
    refresh()
    setOpen(false)
    setTitle('')
    setDueDate('')
  }

  return (
    <>
      <Button size='sm' variant='outline' onClick={() => setOpen(true)}>
        Nova tarefa
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova tarefa</DialogTitle>
            <DialogDescription>Vinculada a {recordName}.</DialogDescription>
          </DialogHeader>
          <div className='grid gap-4'>
            <div className='grid gap-1.5'>
              <Label htmlFor='record-task-title'>Título</Label>
              <Input
                id='record-task-title'
                placeholder='Ligar para o cliente'
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='record-task-due'>Prazo (opcional)</Label>
              <Input
                id='record-task-due'
                type='date'
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={!title.trim() || saving} onClick={save}>
              Criar tarefa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
