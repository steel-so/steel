'use client'

import {
  RecordBlockedBadge,
  useBlockedRows,
} from '@/app/_components/crm/communication-block/blocked-badge'
import {
  ListViewIcon,
  Mail01Icon,
  Menu01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { CrmPeopleTable } from '@/app/_components/crm/crm-people-table'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { useCrmPersonRecord } from '@/src/hooks/use-crm-person-record'
import {
  createCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmPersonDTO } from '@/types/crm-person'
import {
  AsideCallout,
  AsideGroup,
  AsideRow,
  CrmRecordAside,
} from './crm-record-aside'
import {
  CrmRecordDetail,
  CrmRecordSection,
  CrmRecordSplit,
} from './crm-record-detail'
import {
  formatBrl,
  formatRecordDate,
  isRecent,
  shortAgo,
  whatsappHref,
} from './crm-record-format'
import {
  CrmRecordList,
  RecordFilter,
  type RecordListItem,
  RecordViewToggle,
  writeViewParam,
} from './crm-record-list'
import { useSelectedRecord } from './use-selected-record'

const VIEWS = [
  { value: 'list', label: 'Lista', icon: ListViewIcon },
  { value: 'table', label: 'Tabela', icon: Menu01Icon },
]

export function CrmPersonWorkspace({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const [view, setView] = useState('list')
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'table') {
      setView('table')
    }
  }, [])

  const changeView = (next: string) => {
    setView(next)
    writeViewParam(next, 'list')
  }

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex shrink-0 items-center justify-end border-b px-4 py-2'>
        <RecordViewToggle views={VIEWS} value={view} onChange={changeView} />
      </div>
      <div className='min-h-0 flex-1'>
        {view === 'table' ? (
          <CrmPeopleTable workspaceId={workspaceId} slug={slug} />
        ) : (
          <CrmPersonSplit workspaceId={workspaceId} slug={slug} />
        )}
      </div>
    </div>
  )
}

function CrmPersonSplit({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const {
    items: people,
    isLoading,
    error,
    refetch,
  } = useCrmResourceList<CrmPersonDTO>(workspaceId, 'people')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, [
    'companies',
    'users',
  ])
  const [selectedId, select] = useSelectedRecord()
  const [search, setSearch] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)

  const companyOf = (person: CrmPersonDTO) =>
    person.companyId ? lookups.maps.companies[person.companyId] : undefined

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return people.filter((person) => {
      if (companyId && person.companyId !== companyId) return false
      if (!term) return true
      const company = person.companyId
        ? lookups.maps.companies[person.companyId]
        : ''
      return [
        person.name,
        person.jobTitle,
        company,
        ...person.emails,
        ...person.phones,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [people, search, companyId, lookups.maps.companies])

  const blocked = useBlockedRows(
    workspaceId,
    visible.map((person) => ({
      key: person.id,
      email: person.emails[0],
      phone: person.phones[0],
    })),
  )

  const items: RecordListItem[] = useMemo(
    () =>
      visible.map((person) => ({
        id: person.id,
        name: person.name,
        subtitle:
          [person.jobTitle, companyOf(person)].filter(Boolean).join(' · ') ||
          person.emails[0],
        avatarUrl: person.avatar,
        ago: shortAgo(person.updatedAt),
        fresh: isRecent(person.createdAt),
        chips: [
          ...(person.city ? [{ label: person.city }] : []),
          ...(person.emails.length > 0
            ? [{ label: 'E-mail', tone: 'blue' as const }]
            : []),
          ...(person.phones.length > 0
            ? [{ label: 'Telefone', tone: 'emerald' as const }]
            : []),
          ...(blocked[person.id]
            ? [{ label: 'Bloqueado', tone: 'rose' as const }]
            : []),
        ],
      })),
    [visible, lookups.maps.companies, blocked],
  )

  const activeId = selectedId ?? visible[0]?.id ?? null
  const selected = people.find((person) => person.id === activeId) ?? null

  return (
    <>
      <CreatePersonDialog
        workspaceId={workspaceId}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false)
          refetch()
          select(id)
        }}
      />
      <CrmRecordSplit
        hasSelection={!!selectedId && !!selected}
        list={
          <CrmRecordList
            title='Contatos'
            total={visible.length}
            items={items}
            selectedId={activeId}
            onSelect={select}
            search={search}
            onSearch={setSearch}
            searchPlaceholder='Buscar contatos…'
            isLoading={isLoading}
            emptyLabel={
              error
                ? `Não foi possível carregar os contatos. ${error}`
                : people.length === 0
                  ? 'Você ainda não tem contatos.'
                  : 'Nenhum contato encontrado.'
            }
            onNew={() => setCreateOpen(true)}
            newLabel='Novo contato'
            activeFilters={companyId ? 1 : 0}
            filters={
              <RecordFilter
                label='Empresa'
                value={companyId}
                onChange={setCompanyId}
                options={lookups.options.companies}
              />
            }
            headerExtra={
              <CrmImportButton
                workspaceId={workspaceId}
                entity='people'
                onImported={refetch}
              />
            }
          />
        }
        detail={
          selected ? (
            <PersonDetail
              key={selected.id}
              workspaceId={workspaceId}
              slug={slug}
              person={selected}
              company={companyOf(selected)}
              userMap={lookups.maps.users}
              onBack={() => select(null)}
            />
          ) : (
            <div className='flex h-full items-center justify-center p-8 text-center text-muted-foreground text-sm'>
              Selecione um contato para ver os detalhes.
            </div>
          )
        }
        aside={
          selected ? (
            <PersonAside
              workspaceId={workspaceId}
              person={selected}
              company={companyOf(selected)}
            />
          ) : null
        }
      />
    </>
  )
}

function PersonDetail({
  workspaceId,
  slug,
  person,
  company,
  userMap,
  onBack,
}: {
  workspaceId: string
  slug: string
  person: CrmPersonDTO
  company?: string
  userMap: Record<string, string>
  onBack: () => void
}) {
  const { notes } = useCrmPersonRecord(workspaceId, person.id)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const noteList = notes.data ?? []

  async function addNote(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body) return
    setSaving(true)
    const result = await createCrmResource(workspaceId, 'notes', {
      title: body.split('\n')[0]?.slice(0, 80),
      body,
      personId: person.id,
    })
    setSaving(false)
    if (!result.ok) {
      notify.error(result.message ?? 'Não foi possível salvar a nota.')
      return
    }
    setDraft('')
    void notes.refetch()
  }

  return (
    <CrmRecordDetail
      name={person.name}
      subtitle={[person.jobTitle, company].filter(Boolean).join(' · ')}
      avatarUrl={person.avatar}
      badge={
        <RecordBlockedBadge
          workspaceId={workspaceId}
          email={person.emails[0]}
          phone={person.phones[0]}
        />
      }
      actions={[
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          href: person.phones[0] ? `tel:${person.phones[0]}` : undefined,
        },
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          href: whatsappHref(person.phones[0]),
        },
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: person.emails[0] ? `mailto:${person.emails[0]}` : undefined,
        },
      ]}
      fullHref={`/${slug}/crm/people/${person.id}`}
      copyPath={`/${slug}/crm/people?selected=${person.id}`}
      onBack={onBack}
      aside={
        <PersonAside
          workspaceId={workspaceId}
          person={person}
          company={company}
        />
      }
    >
      <CrmRecordSection title='Nova nota'>
        <form onSubmit={addNote} className='flex flex-col gap-2'>
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder='Registre uma conversa, combinado ou lembrete…'
            rows={3}
          />
          <div className='flex justify-end'>
            <Button
              type='submit'
              size='sm'
              disabled={saving || draft.trim() === ''}
            >
              Salvar nota
            </Button>
          </div>
        </form>
        {noteList.length > 0 ? (
          <ul className='divide-y rounded-lg border'>
            {noteList.map((note) => (
              <li key={note.id} className='space-y-0.5 px-3 py-2'>
                <div className='flex items-center justify-between gap-3'>
                  <span className='truncate font-medium text-sm'>
                    {note.title ?? 'Sem título'}
                  </span>
                  <span className='shrink-0 text-muted-foreground text-xs'>
                    {shortAgo(note.createdAt)}
                  </span>
                </div>
                {note.body ? (
                  <p className='line-clamp-3 text-muted-foreground text-xs'>
                    {note.body}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CrmRecordSection>
      <CrmRecordTimeline
        workspaceId={workspaceId}
        personId={person.id}
        userMap={userMap}
      />
    </CrmRecordDetail>
  )
}

function PersonAside({
  workspaceId,
  person,
  company,
}: {
  workspaceId: string
  person: CrmPersonDTO
  company?: string
}) {
  const { opportunities, tasks, notes, emails } = useCrmPersonRecord(
    workspaceId,
    person.id,
  )
  const opps = opportunities.data ?? []
  const pending = (tasks.data ?? []).filter((task) => task.status !== 'DONE')
  const nextTask = [...pending].sort(
    (a, b) =>
      new Date(a.dueDate ?? '9999-12-31').getTime() -
      new Date(b.dueDate ?? '9999-12-31').getTime(),
  )[0]
  const pipeline = opps.reduce((sum, item) => sum + (item.amount ?? 0), 0)

  return (
    <CrmRecordAside title='Informações'>
      <AsideGroup label='Campos'>
        <AsideRow label='Empresa'>{company}</AsideRow>
        <AsideRow label='Cargo'>{person.jobTitle}</AsideRow>
        <AsideRow label='Cidade'>{person.city}</AsideRow>
        <AsideRow label='LinkedIn'>{person.linkedin}</AsideRow>
        <AsideRow label='E-mails'>{person.emails.join(', ')}</AsideRow>
        <AsideRow label='Telefones'>{person.phones.join(', ')}</AsideRow>
        <AsideRow label='Criado em'>
          {formatRecordDate(person.createdAt)}
        </AsideRow>
      </AsideGroup>

      <AsideGroup label='Itens ligados'>
        <AsideRow label='Oportunidades'>
          {opps.length > 0
            ? `${opps.length} · ${formatBrl(pipeline)}`
            : opps.length}
        </AsideRow>
        <AsideRow label='Tarefas pendentes'>{pending.length}</AsideRow>
        <AsideRow label='Notas'>{notes.data?.length ?? 0}</AsideRow>
        <AsideRow label='E-mails'>{emails.data?.length ?? 0}</AsideRow>
      </AsideGroup>

      <AsideCallout title='Próxima ação'>
        {nextTask
          ? `${nextTask.title}${
              nextTask.dueDate
                ? ` — vence em ${formatRecordDate(nextTask.dueDate)}`
                : ''
            }.`
          : 'Nenhuma tarefa pendente. Registre uma nota ou agende o próximo passo com este contato.'}
      </AsideCallout>
    </CrmRecordAside>
  )
}

function CreatePersonDialog({
  workspaceId,
  open,
  onClose,
  onCreated,
}: {
  workspaceId: string
  open: boolean
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    const result = await createCrmResource<CrmPersonDTO>(
      workspaceId,
      'people',
      {
        name: name.trim(),
        emails: email.trim() ? [email.trim()] : [],
        phones: phone.trim() ? [phone.trim()] : [],
      },
    )
    setSaving(false)
    if (!result.ok || !result.data) {
      notify.error(result.message ?? 'Não foi possível criar o contato.')
      return
    }
    setName('')
    setEmail('')
    setPhone('')
    onCreated(result.data.id)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>Novo contato</DialogTitle>
        <form onSubmit={submit} className='mt-2 flex flex-col gap-3'>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder='Nome'
            aria-label='Nome'
            required
          />
          <Input
            type='email'
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder='E-mail'
            aria-label='E-mail'
          />
          <Input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder='Telefone'
            aria-label='Telefone'
          />
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='ghost' onClick={onClose}>
              Cancelar
            </Button>
            <Button type='submit' disabled={saving || !name.trim()}>
              Criar contato
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
