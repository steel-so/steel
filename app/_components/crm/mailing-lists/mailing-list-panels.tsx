'use client'

import {
  Archive01Icon,
  ArchiveRestoreIcon,
  Cancel01Icon,
  Copy01Icon,
  Delete02Icon,
  Download04Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { CrmField } from '@/app/_components/crm/crm-field'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import {
  useCreateCrmMailingList,
  useCrmEmailOptOuts,
  useCrmMailingListFacets,
  useDeleteCrmMailingList,
  useDuplicateCrmMailingList,
  useImportCrmMailingListMembers,
  useRemoveCrmMailingListMember,
  useUpdateCrmMailingList,
  useUpdateCrmMailingListMember,
} from '@/src/hooks/use-crm-email-marketing'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import type {
  CrmMailingListDTO,
  CrmMailingListMemberDTO,
} from '@/types/crm-email-marketing'
import {
  AddMembersCard,
  MAILING_LIST_ADD_BATCH_SIZE,
  type NewMember,
} from './mailing-list-add-members'
import {
  MEMBER_STATUS_DOTS,
  MEMBER_STATUS_LABELS,
  MEMBER_STATUSES,
  type MemberStatus,
} from './mailing-list-labels'
import {
  activeFilterCount,
  EMPTY_FILTERS,
  filtersToQuery,
  type MemberFilters,
  MemberFiltersBar,
} from './member-filters'
import { MemberRow } from './member-row'
import { RatingPicker } from './rating-control'

export function PanelHeader({
  onClose,
  title,
  badge,
  actions,
}: {
  onClose: () => void
  title: React.ReactNode
  badge?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className='flex shrink-0 items-center gap-2 border-b p-3'>
      <Button
        variant='ghost'
        size='icon-sm'
        onClick={onClose}
        aria-label='Fechar'
      >
        <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
      </Button>
      <SheetTitle className='min-w-0 flex-1 truncate'>{title}</SheetTitle>
      {badge}
      {actions}
    </div>
  )
}

export function CreateListPanel({
  workspaceId,
  onClose,
  onSaved,
}: {
  workspaceId: string
  onClose: () => void
  onSaved: (list: CrmMailingListDTO) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const createList = useCreateCrmMailingList(workspaceId)

  async function onSubmit() {
    if (!name.trim()) {
      notify.error('Informe o nome da lista')
      return
    }
    try {
      const created = await createList.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        rating: rating ?? undefined,
      })
      notify.success('Lista criada')
      onSaved(created)
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <>
      <PanelHeader onClose={onClose} title='Nova lista' />
      <div className='min-h-0 flex-1 overflow-y-auto p-4'>
        <div className='flex flex-col gap-4'>
          <p className='text-muted-foreground text-sm'>
            Uma lista agrupa contatos para você enviar campanhas. Crie a lista e
            adicione os contatos em seguida: leads do CRM, e-mails colados ou um
            arquivo CSV.
          </p>
          <CrmField
            label='Nome da lista'
            required
            hint='Um nome que você reconheça na hora de escolher para quem enviar.'
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='Ex: Clientes VIP'
              autoFocus
            />
          </CrmField>
          <CrmField
            label='Descrição'
            hint='Explique para que serve a lista, para a equipe entender.'
          >
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder='Ex: Clientes que compraram mais de 3 vezes no último ano'
              rows={3}
            />
          </CrmField>
          <CrmField
            label='Nota'
            hint='De 0 a 10: o quanto esta lista vale para o time. Opcional.'
          >
            <RatingPicker value={rating} onChange={setRating} />
          </CrmField>
        </div>
      </div>
      <div className='flex shrink-0 items-center justify-end gap-2 border-t p-3'>
        <Button
          variant='ghost'
          onClick={onClose}
          disabled={createList.isPending}
        >
          Cancelar
        </Button>
        <Button onClick={onSubmit} disabled={createList.isPending}>
          {createList.isPending ? 'Criando…' : 'Criar lista'}
        </Button>
      </div>
    </>
  )
}

function StatTile({
  label,
  value,
  dot,
  active,
  onClick,
}: {
  label: string
  value: number
  dot?: string
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
      )}
    >
      <span className='flex items-center gap-1.5 text-muted-foreground text-xs'>
        {dot ? <span className={cn('size-1.5 rounded-full', dot)} /> : null}
        {label}
      </span>
      <span className='font-semibold text-lg tabular-nums'>{value}</span>
    </button>
  )
}

export function ListDetailPanel({
  workspaceId,
  list,
  onClose,
  onChanged,
  onOpenList,
}: {
  workspaceId: string
  list: CrmMailingListDTO | undefined
  onClose: () => void
  onChanged: () => void
  onOpenList: (id: string) => void
}) {
  const id = list?.id ?? ''
  const [filters, setFilters] = useState<MemberFilters>(EMPTY_FILTERS)
  const [editing, setEditing] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftDescription, setDraftDescription] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const query = filtersToQuery(filters)
  const {
    items: members,
    isLoading,
    refetch,
  } = useCrmResourceList<CrmMailingListMemberDTO>(
    workspaceId,
    id ? `mailing-lists/${id}/members${query}` : '',
  )
  const facets = useCrmMailingListFacets(workspaceId, id)
  const { isOptedOut } = useCrmEmailOptOuts(workspaceId)

  const importMembers = useImportCrmMailingListMembers(workspaceId, id)
  const updateMember = useUpdateCrmMailingListMember(workspaceId, id)
  const removeMember = useRemoveCrmMailingListMember(workspaceId, id)
  const updateList = useUpdateCrmMailingList(workspaceId)
  const duplicateList = useDuplicateCrmMailingList(workspaceId)
  const deleteList = useDeleteCrmMailingList(workspaceId)

  const counts = facets.data?.counts
  const total = counts ? counts.ACTIVE + counts.INACTIVE + counts.BLOCKED : 0
  const filtering = activeFilterCount(filters) > 0
  const archived = list?.archivedAt != null

  function reload() {
    refetch()
    facets.refetch()
    onChanged()
  }

  async function run(action: () => Promise<unknown>, success?: string) {
    try {
      await action()
      if (success) notify.success(success)
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  function startEditing() {
    setDraftName(list?.name ?? '')
    setDraftDescription(list?.description ?? '')
    setEditing(true)
  }

  async function saveEdit() {
    if (!draftName.trim()) {
      notify.error('Informe o nome da lista')
      return
    }
    await run(
      () =>
        updateList.mutateAsync({
          listId: id,
          name: draftName.trim(),
          description: draftDescription.trim(),
        }),
      'Lista atualizada',
    )
    setEditing(false)
  }

  async function handleDuplicate(includeMembers: boolean) {
    try {
      const copy = await duplicateList.mutateAsync({
        listId: id,
        includeMembers,
      })
      notify.success(`Lista duplicada como "${copy.name}"`)
      onChanged()
      onOpenList(copy.id)
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleStatusChange(memberId: string, status: MemberStatus) {
    try {
      await updateMember.mutateAsync({ memberId, status })
      reload()
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleRemoveMember(memberId: string) {
    try {
      await removeMember.mutateAsync(memberId)
      reload()
    } catch (err) {
      notify.error(err)
    }
  }

  /** Uma chamada por lote de {@link MAILING_LIST_ADD_BATCH_SIZE}, não uma por contato. */
  async function addMembers(toAdd: NewMember[]): Promise<string[]> {
    let added = 0
    let skipped = 0
    let invalid = 0
    const failed: string[] = []
    let firstError: unknown
    for (let i = 0; i < toAdd.length; i += MAILING_LIST_ADD_BATCH_SIZE) {
      const batch = toAdd.slice(i, i + MAILING_LIST_ADD_BATCH_SIZE)
      try {
        const result = await importMembers.mutateAsync(batch)
        added += result.added
        skipped += result.skipped
        invalid += result.invalid
      } catch (err) {
        for (const member of batch)
          failed.push(member.email ?? member.phone ?? '')
        firstError ??= err
      }
    }
    reload()
    if (added > 0) {
      notify.success(
        added === 1 ? '1 contato adicionado' : `${added} contatos adicionados`,
      )
    }
    if (skipped + invalid > 0 && failed.length === 0) {
      notify.warning(
        `${skipped + invalid} contato(s) não entraram: já estavam na lista ou não são válidos`,
      )
    }
    if (failed.length > 0) {
      notify.error(
        firstError,
        `${failed.length} contato(s) não puderam ser adicionados: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}`,
      )
    }
    return failed
  }

  function handleExport() {
    window.location.href = `/api/workspaces/${workspaceId}/crm/mailing-lists/${id}/export${query}`
  }

  if (!list) {
    return (
      <>
        <PanelHeader onClose={onClose} title='Lista' />
        <div className='p-6 text-center text-muted-foreground text-sm'>
          Lista não encontrada. Ela pode ter sido removida.
        </div>
      </>
    )
  }

  return (
    <>
      <PanelHeader
        onClose={onClose}
        title={list.name}
        badge={
          archived ? (
            <Badge variant='outline' className='shrink-0'>
              Arquivada
            </Badge>
          ) : null
        }
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label='Ações da lista'
              className='flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <SteelIcon icon={MoreHorizontalIcon} className='size-4' />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-56'>
              <DropdownMenuItem onClick={startEditing}>
                <SteelIcon icon={PencilEdit02Icon} />
                Editar nome e descrição
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDuplicate(true)}>
                <SteelIcon icon={Copy01Icon} />
                Duplicar com contatos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDuplicate(false)}>
                <SteelIcon icon={Copy01Icon} />
                Duplicar sem contatos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExport}>
                <SteelIcon icon={Download04Icon} />
                Exportar contatos (CSV)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  run(
                    () =>
                      updateList.mutateAsync({
                        listId: id,
                        archived: !archived,
                      }),
                    archived ? 'Lista restaurada' : 'Lista arquivada',
                  )
                }
              >
                <SteelIcon
                  icon={archived ? ArchiveRestoreIcon : Archive01Icon}
                />
                {archived ? 'Restaurar lista' : 'Arquivar lista'}
              </DropdownMenuItem>
              <DropdownMenuItem
                variant='destructive'
                onClick={() => setConfirmDelete(true)}
              >
                <SteelIcon icon={Delete02Icon} />
                Remover lista
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      <ConfirmAction
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Remover a lista "${list.name}"?`}
        description={
          list.memberCount > 0
            ? `Os ${list.memberCount} contatos da lista deixam de fazer parte dela. Os leads e pessoas continuam no CRM. Para guardar sem apagar, use "Arquivar lista". Não dá para desfazer.`
            : 'A lista está vazia. Não dá para desfazer.'
        }
        confirmLabel='Remover lista'
        pending={deleteList.isPending}
        onConfirm={() =>
          run(async () => {
            await deleteList.mutateAsync(id)
            onClose()
          }, 'Lista removida')
        }
      />

      <div className='min-h-0 flex-1 overflow-y-auto p-4'>
        <div className='flex flex-col gap-5'>
          {editing ? (
            <section className='flex flex-col gap-3 rounded-xl border border-border bg-card p-3'>
              <CrmField label='Nome da lista' required>
                <Input
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                />
              </CrmField>
              <CrmField label='Descrição'>
                <Textarea
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  rows={3}
                />
              </CrmField>
              <div className='flex justify-end gap-2'>
                <Button
                  variant='ghost'
                  size='sm'
                  onClick={() => setEditing(false)}
                >
                  Cancelar
                </Button>
                <Button
                  size='sm'
                  onClick={saveEdit}
                  disabled={updateList.isPending}
                >
                  {updateList.isPending ? 'Salvando…' : 'Salvar'}
                </Button>
              </div>
            </section>
          ) : list.description ? (
            <p className='text-muted-foreground text-sm'>{list.description}</p>
          ) : null}

          <section className='flex flex-col gap-2'>
            <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
              <StatTile
                label='Contatos'
                value={total}
                active={filters.status === ''}
                onClick={() => setFilters({ ...filters, status: '' })}
              />
              {MEMBER_STATUSES.map((status) => (
                <StatTile
                  key={status}
                  label={`${MEMBER_STATUS_LABELS[status]}s`.replace(
                    'Ativos',
                    'Ativos',
                  )}
                  value={counts?.[status] ?? 0}
                  dot={MEMBER_STATUS_DOTS[status]}
                  active={filters.status === status}
                  onClick={() =>
                    setFilters({
                      ...filters,
                      status: filters.status === status ? '' : status,
                    })
                  }
                />
              ))}
            </div>
          </section>

          <section className='flex flex-col gap-2 rounded-xl border border-border bg-card p-3'>
            <div className='flex items-baseline justify-between gap-2'>
              <h3 className='font-semibold text-sm'>Nota da lista</h3>
              <span className='text-muted-foreground text-xs'>
                {list.rating === null ? 'Sem nota' : `${list.rating} de 10`}
              </span>
            </div>
            <RatingPicker
              value={list.rating}
              disabled={updateList.isPending}
              onChange={(next) =>
                run(() => updateList.mutateAsync({ listId: id, rating: next }))
              }
            />
          </section>

          <AddMembersCard
            workspaceId={workspaceId}
            listId={id}
            members={members}
            isAdding={importMembers.isPending}
            onAdd={addMembers}
            onImported={reload}
          />

          <section className='flex flex-col gap-2.5'>
            <div className='flex items-center justify-between gap-2'>
              <h3 className='font-semibold text-sm'>
                Contatos
                <span className='ml-1.5 font-normal text-muted-foreground'>
                  {filtering ? `${members.length} de ${total}` : members.length}
                </span>
              </h3>
              <Button
                variant='ghost'
                size='sm'
                className='h-7 text-xs'
                onClick={handleExport}
                disabled={members.length === 0}
              >
                <SteelIcon icon={Download04Icon} strokeWidth={2} />
                Exportar{filtering ? ' filtrados' : ''}
              </Button>
            </div>

            <MemberFiltersBar
              filters={filters}
              onChange={setFilters}
              facets={facets.data}
            />

            {isLoading ? (
              <div className='rounded-lg border border-border p-6 text-center text-muted-foreground text-xs'>
                Carregando contatos…
              </div>
            ) : members.length === 0 ? (
              <div className='rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground text-xs'>
                {filtering
                  ? 'Nenhum contato com esses filtros.'
                  : 'Esta lista ainda não tem contatos. Use as abas acima para adicionar.'}
              </div>
            ) : (
              <ul className='max-h-[28rem] divide-y divide-border overflow-auto rounded-lg border border-border'>
                {members.map((m) => (
                  <MemberRow
                    key={m.id}
                    member={m}
                    optedOut={isOptedOut(m.email ?? undefined, m.personId)}
                    statusPending={updateMember.isPending}
                    onStatusChange={(status) =>
                      handleStatusChange(m.id, status)
                    }
                    onRemove={() => handleRemoveMember(m.id)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <div className='flex shrink-0 items-center justify-end border-t p-3'>
        <Button variant='ghost' onClick={onClose}>
          Fechar
        </Button>
      </div>
    </>
  )
}
