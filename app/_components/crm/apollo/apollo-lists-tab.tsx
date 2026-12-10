'use client'

import { useState } from 'react'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import { TableToolbar } from '@/app/_components/crm/table/table-toolbar'
import { useTableView } from '@/app/_components/crm/table/use-table-view'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { notify } from '@/lib/notify'
import { isApiErrorCode } from '@/src/hooks/_fetch'
import {
  useCreateCrmApolloImport,
  useCrmApolloListContacts,
  useCrmApolloLists,
} from '@/src/hooks/use-crm-apollo'
import type { CrmApolloContactDTO } from '@/types/crm-apollo'
import { ApolloImportFooter } from './apollo-import-footer'
import {
  ALREADY_IMPORTED_BADGE,
  type ApolloContactMode,
  alreadyImportedSummary,
  alreadyImportedWarning,
} from './apollo-labels'
import { ApolloPager } from './apollo-pager'

const PER_PAGE = 25

/** "Minhas listas da Apollo": contacts already saved there (0 credits). */
export function ApolloListsTab({
  workspaceId,
  defaultMailingListId,
  phoneRevealAvailable,
  onImported,
}: {
  workspaceId: string
  defaultMailingListId: string | null
  phoneRevealAvailable: boolean
  onImported: () => void
}) {
  const lists = useCrmApolloLists(workspaceId, true)
  const [labelId, setLabelId] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  // Picked contacts keep their data: the import carries them (they already
  // include the e-mail, so nothing is enriched).
  const [selected, setSelected] = useState<Map<string, CrmApolloContactDTO>>(
    new Map(),
  )
  const [mailingListId, setMailingListId] = useState<string | null>(
    defaultMailingListId,
  )
  const contacts = useCrmApolloListContacts(
    workspaceId,
    labelId,
    page,
    PER_PAGE,
  )
  const [revealPhones, setRevealPhones] = useState(true)
  const createImport = useCreateCrmApolloImport(workspaceId)
  const view = useTableView(
    contacts.data?.contacts ?? [],
    [
      { key: 'name', label: 'Nome', value: (contact) => contact.name },
      { key: 'title', label: 'Cargo', value: (contact) => contact.title },
      {
        key: 'company',
        label: 'Empresa',
        value: (contact) => contact.organizationName,
      },
      { key: 'email', label: 'E-mail', value: (contact) => contact.email },
    ],
    (contact) =>
      `${contact.name} ${contact.title ?? ''} ${contact.organizationName ?? ''} ${contact.email ?? ''}`,
  )

  if (lists.isLoading) {
    return <p className='text-muted-foreground text-sm'>Carregando listas…</p>
  }
  if (lists.error) {
    return (
      <p role='alert' className='rounded-lg border border-dashed p-4 text-sm'>
        {isApiErrorCode(lists.error, 'CRM_APOLLO_FORBIDDEN')
          ? 'A chave cadastrada não tem permissão para listas. Use uma chave master da Apollo em Ajustes > Integrações.'
          : lists.error.message}
      </p>
    )
  }

  const options = (lists.data ?? []).map((list) => ({
    value: list.id,
    label: `${list.name} (${list.count.toLocaleString('pt-BR')})`,
  }))
  const rows = contacts.data?.contacts ?? []
  const shown = view.view
  const importable = (contact: CrmApolloContactDTO) => !!contact.email
  // The page checkbox never picks people already imported; a manual pick is still allowed (with a warning).
  const pagePickable = (contact: CrmApolloContactDTO) =>
    importable(contact) && !contact.alreadyImported
  const importedOnPage = rows.filter((contact) => contact.alreadyImported)

  function toggle(contact: CrmApolloContactDTO, checked: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      if (checked) next.set(contact.id, contact)
      else next.delete(contact.id)
      return next
    })
  }

  function togglePage(checked: boolean) {
    setSelected((current) => {
      const next = new Map(current)
      for (const contact of shown.filter(importable)) {
        if (contact.alreadyImported) {
          // Leave a manual pick alone when checking; clear it when unchecking.
          if (!checked) next.delete(contact.id)
        } else if (checked) next.set(contact.id, contact)
        else next.delete(contact.id)
      }
      return next
    })
  }

  function startImport(mode: ApolloContactMode) {
    if (!labelId) return
    const label = options.find((option) => option.value === labelId)?.label
    createImport.mutate(
      {
        source: 'LIST',
        labelId,
        labelName: label,
        contacts: [...selected.values()].map((contact) => ({
          id: contact.id,
          personId: contact.personId,
          name: contact.name,
          email: contact.email,
          emailStatus: contact.emailStatus,
          title: contact.title,
          organizationName: contact.organizationName,
          linkedinUrl: contact.linkedinUrl,
          city: contact.city,
        })),
        mailingListId,
        contactMode: mode,
        revealPhones:
          phoneRevealAvailable &&
          (mode === 'PHONE' || (mode === 'ALL' && revealPhones)),
      },
      {
        onSuccess: () => {
          notify.success('Importação iniciada. Acompanhe no histórico.')
          setSelected(new Map())
          onImported()
        },
        onError: (error) => notify.error(error.message),
      },
    )
  }

  if (options.length === 0) {
    return (
      <p className='rounded-lg border border-dashed p-6 text-center text-muted-foreground text-sm'>
        Sua conta da Apollo ainda não tem listas salvas.
      </p>
    )
  }

  const pageSelected =
    shown.filter(pagePickable).length > 0 &&
    shown.filter(pagePickable).every((contact) => selected.has(contact.id))

  return (
    <div className='flex min-w-0 flex-col gap-4'>
      <div className='w-full max-w-md'>
        <Select
          items={options}
          value={labelId}
          onValueChange={(next) => {
            setLabelId(next == null ? null : String(next))
            setPage(1)
            setSelected(new Map())
          }}
        >
          <SelectTrigger
            className='w-full min-w-0'
            aria-label='Lista da Apollo'
          >
            <SelectValue placeholder='Escolha uma lista da Apollo' />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      {labelId && contacts.isLoading ? (
        <p className='text-muted-foreground text-sm'>Carregando contatos…</p>
      ) : null}
      {labelId && contacts.error ? (
        <p role='alert' className='text-destructive text-sm'>
          {contacts.error.message}
        </p>
      ) : null}

      {labelId && contacts.data ? (
        rows.length === 0 ? (
          <p className='rounded-lg border border-dashed p-6 text-center text-muted-foreground text-sm'>
            Esta lista está vazia.
          </p>
        ) : (
          <>
            <ApolloPager
              page={contacts.data.page}
              totalPages={contacts.data.totalPages}
              totalEntries={contacts.data.totalEntries}
              disabled={contacts.isFetching}
              onPage={setPage}
            />
            {importedOnPage.length > 0 ? (
              <p className='text-muted-foreground text-xs'>
                {alreadyImportedSummary(importedOnPage.length)}
              </p>
            ) : null}
            <TableToolbar
              className='px-0 py-0'
              search={view.search}
              onSearch={view.setSearch}
              searchPlaceholder='Buscar contatos da lista'
              sortOptions={view.sortOptions}
              sort={view.sort}
              onSortChange={view.setSort}
            />
            <Table>
              <TableHeader className={TABLE_HEADER_CLASS}>
                <TableRow>
                  <TableHead className='w-10'>
                    <Checkbox
                      aria-label='Selecionar esta página'
                      checked={pageSelected}
                      onCheckedChange={(checked) => togglePage(!!checked)}
                    />
                  </TableHead>
                  <TableHead>Nome</TableHead>
                  <TableHead>Cargo</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>E-mail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((contact) => (
                  <TableRow key={contact.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={`Selecionar ${contact.name}`}
                        disabled={!importable(contact)}
                        checked={selected.has(contact.id)}
                        onCheckedChange={(checked) =>
                          toggle(contact, !!checked)
                        }
                      />
                    </TableCell>
                    <TableCell className='font-medium'>
                      {contact.name}
                      {contact.alreadyImported ? (
                        <Badge variant='secondary' className='ml-2'>
                          {ALREADY_IMPORTED_BADGE}
                        </Badge>
                      ) : null}
                      {contact.alreadyImported && selected.has(contact.id) ? (
                        <p
                          role='alert'
                          className='mt-1 font-normal text-destructive text-xs'
                        >
                          {alreadyImportedWarning(!!mailingListId)}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className='max-w-64 truncate'>
                      {contact.title ?? '—'}
                    </TableCell>
                    <TableCell className='max-w-56 truncate'>
                      {contact.organizationName ?? '—'}
                    </TableCell>
                    <TableCell className='max-w-64 truncate text-muted-foreground'>
                      {contact.email ?? 'Sem e-mail'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )
      ) : null}

      {selected.size > 0 ? (
        <ApolloImportFooter
          workspaceId={workspaceId}
          count={selected.size}
          existingCount={
            [...selected.values()].filter((c) => c.alreadyImported).length
          }
          creditsPerPerson={0}
          revealPhones={revealPhones}
          onRevealPhonesChange={setRevealPhones}
          phoneRevealAvailable={phoneRevealAvailable}
          mailingListId={mailingListId}
          onMailingListChange={setMailingListId}
          pending={createImport.isPending}
          onImport={startImport}
          onClear={() => setSelected(new Map())}
        />
      ) : null}
    </div>
  )
}
