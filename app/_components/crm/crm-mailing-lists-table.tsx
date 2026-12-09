'use client'

import { PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import {
  CreateListPanel,
  ListDetailPanel,
} from '@/app/_components/crm/mailing-lists/mailing-list-panels'
import { RatingBadge } from '@/app/_components/crm/mailing-lists/rating-control'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmMailingListDTO } from '@/types/crm-email-marketing'

type Scope = 'active' | 'archived' | 'all'

const COLUMNS: GridColumn[] = [
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    primary: true,
    readonly: true,
    placeholder: '—',
  },
  {
    key: 'rating',
    header: 'Nota',
    kind: 'custom',
    readonly: true,
    renderCell: (row) => (
      <RatingBadge rating={(row.rating as number | null) ?? null} />
    ),
  },
  { key: 'memberCount', header: 'Contatos', kind: 'number', readonly: true },
  {
    key: 'archivedAt',
    header: 'Situação',
    kind: 'custom',
    readonly: true,
    renderCell: (row) =>
      row.archivedAt ? (
        <Badge variant='outline'>Arquivada</Badge>
      ) : (
        <Badge variant='secondary'>Ativa</Badge>
      ),
  },
  {
    key: 'description',
    header: 'Descrição',
    kind: 'text',
    readonly: true,
    placeholder: '—',
  },
  { key: 'createdAt', header: 'Criada em', kind: 'readonly-date' },
]

export function CrmMailingListsTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmMailingListDTO>(
      workspaceId,
      'mailing-lists?archived=include',
    )
  const { lookups } = useCrmWorkspaceLookups(workspaceId, [])
  const [scope, setScope] = useState<Scope>('active')
  const [viewing, setViewing] = useState<string | 'new' | null>(null)

  const counts = useMemo(() => {
    const archived = items.filter((l) => Boolean(l.archivedAt)).length
    return { active: items.length - archived, archived, all: items.length }
  }, [items])

  const visible = useMemo(
    () =>
      items.filter((l) =>
        scope === 'all'
          ? true
          : Boolean(l.archivedAt) === (scope === 'archived'),
      ),
    [items, scope],
  )

  const viewed = items.find((l) => l.id === viewing)

  return (
    <>
      <CrmResourceTable
        workspaceId={workspaceId}
        slug={slug}
        resource='mailing-lists'
        title='Listas'
        noun={{ singular: 'lista', plural: 'listas' }}
        columns={COLUMNS}
        lookups={lookups}
        items={visible}
        isLoading={isLoading}
        error={error}
        retrying={isRetrying}
        refetch={refetch}
        searchPlaceholder='Buscar listas…'
        emptyLabel='Você ainda não tem listas.'
        options={
          <Tabs value={scope} onValueChange={(v) => v && setScope(v as Scope)}>
            <TabsList>
              <TabsTrigger value='active'>Ativas ({counts.active})</TabsTrigger>
              <TabsTrigger value='archived'>
                Arquivadas ({counts.archived})
              </TabsTrigger>
              <TabsTrigger value='all'>Todas ({counts.all})</TabsTrigger>
            </TabsList>
          </Tabs>
        }
        primary={
          <Button
            size='sm'
            onClick={() => setViewing('new')}
            data-tour='mailing-lists-new'
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Nova lista
          </Button>
        }
        onOpen={(list) => setViewing(list.id)}
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />

      <Sheet
        open={viewing !== null}
        onOpenChange={(open) => (open ? null : setViewing(null))}
      >
        <SheetContent
          side='right'
          showCloseButton={false}
          className='flex w-[620px] max-w-[620px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[620px] data-[side=right]:sm:max-w-[620px]'
        >
          {viewing === null ? null : viewing === 'new' ? (
            <CreateListPanel
              workspaceId={workspaceId}
              onClose={() => setViewing(null)}
              onSaved={(created) => {
                refetch()
                setViewing(created.id)
              }}
            />
          ) : (
            <ListDetailPanel
              key={viewing}
              workspaceId={workspaceId}
              list={viewed}
              onClose={() => setViewing(null)}
              onChanged={refetch}
              onOpenList={(id) => {
                refetch()
                setViewing(id)
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}
