'use client'

import {
  Calendar01Icon,
  Mail01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type FormEvent, useMemo, useState } from 'react'
import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import {
  BlockedBadge,
  useBlockedRows,
} from '@/app/_components/crm/communication-block/blocked-badge'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import { useCrmPersonRecord } from '@/src/hooks/use-crm-person-record'
import {
  createCrmResource,
  deleteCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import { noteExcerpt } from '@/src/lib/crm-note-excerpt'
import type { CrmPersonDTO } from '@/types/crm-person'
import { formatRecordDate } from './crm-record-format'
import { RecordAvatar, RecordFilter } from './crm-record-list'
import { RecordNoteComposer, RecordTaskButton } from './crm-record-quick-add'
import { CrmRecordSheet } from './crm-record-sheet'
import {
  CrmRecordTable,
  type RecordColumn,
  RecordContactCell,
  RecordNameCell,
} from './crm-record-table'
import { PersonCityFact } from './person-fact-editors'
import { useSelectedRecord } from './use-selected-record'

export function CrmPersonWorkspace({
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
    isRetrying,
  } = useCrmResourceList<CrmPersonDTO>(workspaceId, 'people')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, [
    'companies',
    'users',
  ])
  const [selectedId, select] = useSelectedRecord()
  const [search, setSearch] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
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

  const columns: RecordColumn<CrmPersonDTO>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Nome',
        className: 'min-w-48',
        sortValue: (person) => person.name,
        cell: (person) => (
          <div className='flex items-center gap-2'>
            <RecordNameCell name={person.name} avatarUrl={person.avatar} />
            <BlockedBadge check={blocked[person.id]} />
          </div>
        ),
      },
      {
        key: 'phone',
        header: 'Telefone',
        sortValue: (person) => person.phones[0],
        cell: (person) => (
          <RecordContactCell
            primary={person.phones[0]}
            secondary={person.phones[1]}
          />
        ),
      },
      {
        key: 'email',
        header: 'E-mail',
        sortValue: (person) => person.emails[0],
        cell: (person) => (
          <RecordContactCell
            primary={person.emails[0]}
            secondary={person.emails[1]}
          />
        ),
      },
      {
        key: 'company',
        header: 'Empresa',
        sortValue: (person) => companyOf(person),
        cell: (person) => companyOf(person) ?? '—',
      },
      {
        key: 'jobTitle',
        header: 'Cargo',
        sortValue: (p) => p.jobTitle,
        cell: (p) => p.jobTitle ?? '—',
      },
      {
        key: 'city',
        header: 'Cidade',
        sortValue: (p) => p.city,
        cell: (p) => p.city ?? '—',
      },
      {
        key: 'owner',
        header: 'Responsável',
        sortValue: (person) => lookups.maps.users[person.createdById],
        cell: (person) => {
          const name = lookups.maps.users[person.createdById]
          return name ? (
            <div className='flex items-center gap-2'>
              <RecordAvatar name={name} className='size-6 text-[10px]' />
              <span className='truncate'>{name}</span>
            </div>
          ) : (
            <span className='text-muted-foreground'>—</span>
          )
        },
      },
      {
        key: 'createdAt',
        header: 'Criado em',
        sortValue: (person) => person.createdAt,
        cell: (person) => formatRecordDate(person.createdAt) ?? '—',
      },
    ],
    [lookups.maps.companies, lookups.maps.users, blocked],
  )

  const selected = people.find((person) => person.id === selectedId) ?? null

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
      <CrmRecordTable
        title='Contatos'
        total={visible.length}
        rows={visible}
        columns={columns}
        selectedId={selectedId}
        onSelect={select}
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar contatos…'
        isLoading={isLoading}
        emptyLabel={
          people.length === 0
            ? 'Você ainda não tem contatos.'
            : 'Nenhum contato encontrado.'
        }
        error={error}
        retrying={isRetrying}
        onRetry={refetch}
        onNew={() => setCreateOpen(true)}
        newLabel='Novo contato'
        checked={checked}
        onCheckedChange={setChecked}
        bulkDelete={{
          workspaceId,
          resource: 'people',
          noun: { singular: 'contato', plural: 'contatos' },
          onDeleted: refetch,
        }}
        onClearFilters={() => {
          setSearch('')
          setCompanyId('')
        }}
        activeFilters={companyId ? 1 : 0}
        filters={
          <RecordFilter
            label='Empresa'
            value={companyId}
            onChange={setCompanyId}
            options={lookups.options.companies}
          />
        }
        options={
          <CrmImportButton
            workspaceId={workspaceId}
            entity='people'
            onImported={refetch}
          />
        }
      />
      {selected ? (
        <PersonSheet
          key={selected.id}
          workspaceId={workspaceId}
          slug={slug}
          person={selected}
          company={companyOf(selected)}
          creatorName={lookups.maps.users[selected.createdById]}
          onChanged={refetch}
          onClose={() => select(null)}
        />
      ) : null}
    </>
  )
}

function PersonSheet({
  workspaceId,
  slug,
  person,
  company,
  creatorName,
  onChanged,
  onClose,
}: {
  workspaceId: string
  slug: string
  person: CrmPersonDTO
  company?: string
  creatorName?: string
  onChanged: () => void
  onClose: () => void
}) {
  const { notes, tasks, emails } = useCrmPersonRecord(workspaceId, person.id)

  const activities = [
    ...(tasks.data ?? []).map((task) => ({
      id: `task-${task.id}`,
      at: task.dueDate ?? task.createdAt,
      icon: Calendar01Icon,
      title: task.title,
      detail: task.status === 'DONE' ? 'Tarefa concluída' : 'Tarefa pendente',
    })),
    ...(emails.data ?? []).map((email) => ({
      id: `email-${email.id}`,
      at: email.sentAt,
      icon: Mail01Icon,
      title: email.subject ?? 'E-mail',
      detail: null,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <CrmRecordSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title='Detalhe do contato'
      fullHref={`/${slug}/crm/people/${person.id}`}
      name={person.name}
      subtitle={person.emails[0] ?? person.phones[0]}
      avatarUrl={person.avatar}
      actions={[
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          element: (
            <WhatsAppButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ personId: person.id }}
              hasPhone={person.phones.length > 0}
              variant='icon'
            />
          ),
        },
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: person.emails[0] ? `mailto:${person.emails[0]}` : undefined,
        },
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          element: (
            <CallButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ personId: person.id }}
              hasPhone={person.phones.length > 0}
              variant='icon'
            />
          ),
        },
      ]}
      facts={[
        { label: 'Criado por', value: creatorName },
        { label: 'Empresa', value: company },
        { label: 'Cargo', value: person.jobTitle },
        {
          label: 'Cidade',
          value: person.city,
          editor: (
            <PersonCityFact
              workspaceId={workspaceId}
              person={person}
              onChanged={onChanged}
            />
          ),
        },
      ]}
      activities={activities}
      notes={(notes.data ?? []).map((note) => ({
        ...note,
        preview: noteExcerpt(note.body),
      }))}
      noteTotal={notes.data?.length ?? 0}
      noteAction={
        <RecordNoteComposer
          workspaceId={workspaceId}
          target={{ personId: person.id }}
          queryKeys={[['crm-person-record-notes', workspaceId, person.id]]}
        />
      }
      deleteAction={{
        noun: { singular: 'contato', plural: 'contatos' },
        run: async () => {
          const result = await deleteCrmResource(
            workspaceId,
            'people',
            person.id,
          )
          if (!result.ok) {
            notify.error(result.message, 'Erro ao excluir o contato')
            return false
          }
          notify.success('Contato excluído')
          onChanged()
          onClose()
          return true
        },
      }}
      activityAction={
        <RecordTaskButton
          workspaceId={workspaceId}
          target={{ personId: person.id }}
          recordName={person.name}
          queryKeys={[['crm-person-record-tasks', workspaceId, person.id]]}
        />
      }
    />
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
