'use client'

import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { updateCrmResource } from '@/src/hooks/use-crm-resource-list'
import type { CrmPersonDTO } from '@/types/crm-person'

const FACT_TEXT = 'h-5 w-full truncate text-left font-medium text-sm'
const FACT_BUTTON = cn(
  FACT_TEXT,
  '-mx-1 rounded-sm px-1 outline-none transition-colors hover:bg-muted/50',
  'focus-visible:ring-2 focus-visible:ring-ring/50',
)

/** City of the contact, edited inline and saved on Enter or blur. */
export function PersonCityFact({
  workspaceId,
  person,
  onChanged,
}: {
  workspaceId: string
  person: Pick<CrmPersonDTO, 'id' | 'city'>
  onChanged: () => void
}) {
  const canEdit = useCan('people', 'EDIT')
  const [saved, setSaved] = useState(person.city ?? '')
  const [draft, setDraft] = useState(saved)
  const [editing, setEditing] = useState(false)
  const [pending, setPending] = useState(false)
  const skipBlurSave = useRef(false)

  useEffect(() => setSaved(person.city ?? ''), [person.city])

  if (!canEdit) return <p className={FACT_TEXT}>{saved || '—'}</p>

  const close = () => {
    skipBlurSave.current = true
    setEditing(false)
  }

  const save = async () => {
    if (pending) return
    const next = draft.trim()
    if (next === saved) {
      close()
      return
    }
    setPending(true)
    const result = await updateCrmResource(workspaceId, 'people', person.id, {
      city: next,
    })
    setPending(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar a cidade.')
      return
    }
    setSaved(next)
    close()
    onChanged()
  }

  if (!editing) {
    return (
      <button
        type='button'
        aria-label='Editar cidade'
        className={FACT_BUTTON}
        onClick={() => {
          skipBlurSave.current = false
          setDraft(saved)
          setEditing(true)
        }}
      >
        {saved || '—'}
      </button>
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void save()
    }
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
    }
  }

  return (
    <Input
      autoFocus
      aria-label='Cidade'
      placeholder='Cidade'
      maxLength={100}
      disabled={pending}
      className='-mx-1 h-5 w-full px-1 py-0 text-sm'
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => {
        if (!skipBlurSave.current) void save()
      }}
    />
  )
}
