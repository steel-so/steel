'use client'

import { Cancel01Icon, Tick02Icon } from '@hugeicons-pro/core-stroke-rounded'
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useCrmMembers } from '@/src/hooks/use-crm-members'
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import type { CrmLeadDTO } from '@/types/crm-lead'
import { patchLead } from './lead-classification'

const FACT_TEXT = 'h-5 w-full truncate text-left font-medium text-sm'
const FACT_BUTTON = cn(
  FACT_TEXT,
  '-mx-1 rounded-sm px-1 outline-none transition-colors hover:bg-muted/50',
  'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60',
)
const UF_PATTERN = /^[A-Z]{2}$/

type FactProps = {
  workspaceId: string
  lead: Pick<CrmLeadDTO, 'id' | 'ownerId' | 'source' | 'city' | 'state'>
  onChanged: () => void
}

function ReadOnlyFact({ children }: { children: ReactNode }) {
  return <p className={FACT_TEXT}>{children || '—'}</p>
}

function FactMenu({
  label,
  shown,
  pending,
  children,
}: {
  label: string
  shown: string
  pending: boolean
  children: ReactNode
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        disabled={pending}
        className={FACT_BUTTON}
      >
        {shown || '—'}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='max-h-72 overflow-y-auto'>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Responsible seller of the lead; "Sem responsável" unassigns it. */
export function LeadOwnerFact({
  workspaceId,
  lead,
  ownerName,
  onChanged,
}: FactProps & { ownerName?: string | null }) {
  const canEdit = useCan('leads', 'EDIT')
  const { data: members = [] } = useCrmMembers(workspaceId)
  const [ownerId, setOwnerId] = useState(lead.ownerId)
  const [pending, setPending] = useState(false)

  useEffect(() => setOwnerId(lead.ownerId), [lead.ownerId])

  const name =
    members.find((member) => member.id === ownerId)?.name ??
    (ownerId === lead.ownerId ? ownerName : null) ??
    ''

  if (!canEdit) return <ReadOnlyFact>{name}</ReadOnlyFact>

  const save = async (next: string | null) => {
    if (next === ownerId) return
    setPending(true)
    const done = await patchLead(
      workspaceId,
      lead.id,
      { ownerId: next },
      onChanged,
    )
    if (done) setOwnerId(next)
    setPending(false)
  }

  return (
    <FactMenu
      label='Alterar vendedor responsável'
      shown={name}
      pending={pending}
    >
      <DropdownMenuItem
        disabled={ownerId === null}
        onClick={() => void save(null)}
      >
        Sem responsável
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {members.map((member) => (
        <DropdownMenuItem
          key={member.id}
          disabled={member.id === ownerId}
          onClick={() => void save(member.id)}
        >
          {member.name}
        </DropdownMenuItem>
      ))}
    </FactMenu>
  )
}

/**
 * Origin of the lead, limited to the canonical origins. The service locks it
 * once filled (CRM_LEAD_ORIGIN_LOCKED), so it is only editable while empty.
 */
export function LeadSourceFact({ workspaceId, lead, onChanged }: FactProps) {
  const canEdit = useCan('leads', 'EDIT')
  const [source, setSource] = useState(lead.source ?? '')
  const [pending, setPending] = useState(false)

  useEffect(() => setSource(lead.source ?? ''), [lead.source])

  if (!canEdit || source) return <ReadOnlyFact>{source}</ReadOnlyFact>

  const save = async (next: string) => {
    setPending(true)
    const done = await patchLead(
      workspaceId,
      lead.id,
      { source: next },
      onChanged,
    )
    if (done) setSource(next)
    setPending(false)
  }

  return (
    <FactMenu label='Definir origem' shown={source} pending={pending}>
      {LEAD_ORIGINS.map((origin) => (
        <DropdownMenuItem key={origin} onClick={() => void save(origin)}>
          {origin}
        </DropdownMenuItem>
      ))}
    </FactMenu>
  )
}

/** City and state (UF) of the lead, edited together and saved in one PATCH. */
export function LeadLocationFact({ workspaceId, lead, onChanged }: FactProps) {
  const canEdit = useCan('leads', 'EDIT')
  const [saved, setSaved] = useState({
    city: lead.city ?? '',
    state: lead.state ?? '',
  })
  const [editing, setEditing] = useState(false)
  const [city, setCity] = useState(saved.city)
  const [state, setState] = useState(saved.state)
  const [pending, setPending] = useState(false)
  const skipBlurSave = useRef(false)

  useEffect(
    () => setSaved({ city: lead.city ?? '', state: lead.state ?? '' }),
    [lead.city, lead.state],
  )

  const label = [saved.city, saved.state].filter(Boolean).join(' / ')
  if (!canEdit) return <ReadOnlyFact>{label}</ReadOnlyFact>

  const cancel = () => {
    skipBlurSave.current = true
    setEditing(false)
  }

  const save = async () => {
    if (pending) return
    const nextCity = city.trim()
    const nextState = state.trim().toUpperCase()
    if (nextState && !UF_PATTERN.test(nextState)) {
      notify.error('UF inválida: use 2 letras, como SP.')
      return
    }
    if (nextCity === saved.city && nextState === saved.state) {
      cancel()
      return
    }
    setPending(true)
    const done = await patchLead(
      workspaceId,
      lead.id,
      { city: nextCity, state: nextState },
      onChanged,
    )
    setPending(false)
    if (!done) return
    setSaved({ city: nextCity, state: nextState })
    cancel()
  }

  if (!editing) {
    return (
      <button
        type='button'
        aria-label='Editar cidade e UF'
        className={FACT_BUTTON}
        onClick={() => {
          skipBlurSave.current = false
          setCity(saved.city)
          setState(saved.state)
          setEditing(true)
        }}
      >
        {label || '—'}
      </button>
    )
  }

  const invalidState =
    state.trim() !== '' && !UF_PATTERN.test(state.trim().toUpperCase())
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void save()
    }
    if (event.key === 'Escape') {
      event.stopPropagation()
      cancel()
    }
  }

  return (
    <div
      className='-mx-1 flex h-5 items-center gap-1'
      onBlur={(event) => {
        if (skipBlurSave.current) return
        if (!event.currentTarget.contains(event.relatedTarget)) void save()
      }}
    >
      <Input
        autoFocus
        aria-label='Cidade'
        placeholder='Cidade'
        maxLength={100}
        disabled={pending}
        className='h-5 min-w-0 flex-1 px-1 py-0 text-sm'
        value={city}
        onChange={(event) => setCity(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <Input
        aria-label='UF'
        placeholder='UF'
        maxLength={2}
        disabled={pending}
        aria-invalid={invalidState}
        className='h-5 w-9 shrink-0 px-1 py-0 text-center text-sm uppercase'
        value={state}
        onChange={(event) => setState(event.target.value.toUpperCase())}
        onKeyDown={onKeyDown}
      />
      <Button
        type='button'
        size='icon-xs'
        variant='ghost'
        aria-label='Salvar cidade e UF'
        disabled={pending}
        className='size-5'
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void save()}
      >
        <SteelIcon icon={Tick02Icon} strokeWidth={2} />
      </Button>
      <Button
        type='button'
        size='icon-xs'
        variant='ghost'
        aria-label='Cancelar edição'
        disabled={pending}
        className='size-5'
        onMouseDown={(event) => event.preventDefault()}
        onClick={cancel}
      >
        <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
      </Button>
    </div>
  )
}

/** Marketing campaign that brought the lead; free text, empty clears it. */
export function LeadCampaignFact({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: Pick<CrmLeadDTO, 'id' | 'campaign'>
  onChanged: () => void
}) {
  const canEdit = useCan('leads', 'EDIT')
  const [saved, setSaved] = useState(lead.campaign ?? '')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(saved)
  const [pending, setPending] = useState(false)
  const skipBlurSave = useRef(false)

  useEffect(() => setSaved(lead.campaign ?? ''), [lead.campaign])

  if (!canEdit) return <ReadOnlyFact>{saved}</ReadOnlyFact>

  const cancel = () => {
    skipBlurSave.current = true
    setEditing(false)
  }

  const save = async () => {
    if (pending) return
    const next = draft.trim()
    if (next === saved) {
      cancel()
      return
    }
    setPending(true)
    const done = await patchLead(
      workspaceId,
      lead.id,
      { campaign: next },
      onChanged,
    )
    setPending(false)
    if (!done) return
    setSaved(next)
    cancel()
  }

  if (!editing) {
    return (
      <button
        type='button'
        aria-label='Editar campanha'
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

  return (
    <Input
      autoFocus
      aria-label='Campanha'
      placeholder='Ex.: black-friday-2026'
      maxLength={150}
      disabled={pending}
      className='-mx-1 h-5 px-1 py-0 text-sm'
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (!skipBlurSave.current) void save()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          void save()
        }
        if (event.key === 'Escape') {
          event.stopPropagation()
          cancel()
        }
      }}
    />
  )
}
