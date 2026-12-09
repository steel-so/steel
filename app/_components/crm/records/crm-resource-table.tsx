'use client'

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  type CreateExtraField,
  CreateRecordDialog,
} from '@/app/_components/crm/table/create-record-dialog'
import type { GridColumn, WithId } from '@/app/_components/crm/table/grid'
import { RecordPanel } from '@/app/_components/crm/table/record-panel'
import type { TableToolbarAnchors } from '@/app/_components/crm/table/table-toolbar'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  createCrmResource,
  updateCrmResource,
} from '@/src/hooks/use-crm-resource-list'
import type { Lookups } from '@/src/hooks/use-crm-workspace-lookups'
import { CRM_ROUTE_RESOURCE } from '@/src/lib/permissions'
import { gridRecordColumns, gridRowMatches } from './crm-grid-columns'
import type { RecordNoun } from './crm-record-delete-dialog'
import {
  CrmRecordTable,
  type RecordColumn,
  type RecordRowAction,
} from './crm-record-table'
import { useSelectedRecord } from './use-selected-record'

function RenameDialog({
  open,
  onOpenChange,
  noun,
  initialName,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  noun: RecordNoun
  initialName: string
  onSubmit: (name: string) => Promise<boolean>
}) {
  const [name, setName] = useState(initialName)
  const [saving, setSaving] = useState(false)
  const trimmed = name.trim()

  const submit = async () => {
    if (!trimmed || saving) return
    setSaving(true)
    const done = await onSubmit(trimmed)
    setSaving(false)
    if (done) onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>Renomear {noun.singular}</DialogTitle>
        </DialogHeader>
        <Input
          aria-label={`Nome do ${noun.singular}`}
          value={name}
          maxLength={200}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit()
          }}
        />
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!trimmed || saving} onClick={() => void submit()}>
            {saving ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What `alternateView` gets: the rows after search and filters, and the row edit/open hooks. */
export type ResourceTableView<T> = {
  rows: T[]
  /** Optimistic PATCH of `fields`, gated by `beforePatch`; refetches on failure or cancel. */
  patch: (id: string, fields: Record<string, unknown>) => void
  /** Opens the record panel (no-op without `panel`). */
  open: (id: string) => void
  select: (id: string | null) => void
  replace: (row: T) => void
}

/**
 * The standard CRM list: `CrmRecordTable` driven by the declarative
 * `GridColumn`s of a resource, with search, create dialog, bulk and row delete
 * and, per screen, either the right-hand record panel (`panel`) or navigation
 * (`onOpen`). Server data stays with the caller (`items`, `refetch`).
 */
export function CrmResourceTable<T extends WithId>({
  workspaceId,
  slug,
  resource,
  title,
  noun,
  columns,
  listKeys,
  lookups,
  items,
  isLoading,
  error,
  retrying,
  refetch,
  searchPlaceholder,
  emptyLabel,
  newLabel,
  onCreated,
  panel,
  onOpen,
  renameField,
  rowLabel: labelOf,
  rowActions,
  filters,
  activeFilters,
  onClearFilters,
  chips,
  options,
  primary,
  alternateView,
  rowFilter,
  tourAnchors,
  createExtra,
  beforePatch,
}: {
  workspaceId: string
  slug: string
  /** CRM route segment, e.g. `hook-vault`. */
  resource: string
  /** Plural heading of the list, e.g. `Hooks`. */
  title: string
  noun: RecordNoun
  /** Every field: the table, the create dialog and the record panel. */
  columns: GridColumn[]
  /** Keys of the columns the table shows, in order; defaults to all. Search still reads every column. */
  listKeys?: string[]
  lookups: Lookups
  items: T[]
  isLoading: boolean
  error?: string | null
  retrying?: boolean
  refetch: () => void
  searchPlaceholder: string
  emptyLabel: string
  /** Label of the "Novo" button, which opens the create dialog; omit for none. */
  newLabel?: string
  /** Runs after a record was created; without a panel the list just shows it. */
  onCreated?: (created: T) => void
  /** Row click opens the record panel; `renderExtra` adds content under its fields. */
  panel?: { renderExtra?: (row: T) => ReactNode }
  /** Row click hands the row over, e.g. to navigate to its page; with a `panel`, returning `false` opens the panel instead. */
  // biome-ignore lint/suspicious/noConfusingVoidType: handlers return nothing, or `false` to defer to the panel
  onOpen?: (row: T) => void | false
  /** Field (e.g. `title`) renamed from a "Renomear" row action. */
  renameField?: string
  /** Accessible name of a row; defaults to the primary column's text. */
  rowLabel?: (row: T) => string
  rowActions?: (row: T) => RecordRowAction<T>[]
  filters?: ReactNode
  activeFilters?: number
  onClearFilters?: () => void
  chips?: ReactNode
  options?: ReactNode
  /** Replaces the "Novo" button for flows with their own trigger. */
  primary?: ReactNode
  /** Replaces the table (kanban, cards); a function receives the filtered rows and the `patch`/`open`/`select`/`replace` hooks. */
  alternateView?: ReactNode | ((view: ResourceTableView<T>) => ReactNode)
  /** Extra row filter kept inside the table, so local edits survive toggling it. */
  rowFilter?: (row: T) => boolean
  tourAnchors?: TableToolbarAnchors
  /** Extra widget of the create dialog, sent in the POST under `createExtra.key`. */
  createExtra?: CreateExtraField
  /**
   * Gate for every edit of an existing row (panel save, `alternateView` patch):
   * may ask for more data and resolve to the fields to send, or `null` to cancel.
   */
  beforePatch?: (
    id: string,
    fields: Record<string, unknown>,
  ) => Promise<Record<string, unknown> | null>
}) {
  const [rows, setRows] = useState(items)
  useEffect(() => setRows(items), [items])
  const [search, setSearch] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [createOpen, setCreateOpen] = useState(false)
  const [renaming, setRenaming] = useState<T | null>(null)
  const [selectedId, select] = useSelectedRecord()
  const canDelete = useCan(CRM_ROUTE_RESOURCE[resource] ?? resource, 'DELETE')

  useEffect(() => {
    if (!newLabel) return
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      setCreateOpen(true)
    }
  }, [newLabel])

  const tableColumns = useMemo<RecordColumn<T>[]>(
    () =>
      gridRecordColumns<T>(
        listKeys
          ? listKeys.flatMap((key) =>
              columns.filter((column) => column.key === key),
            )
          : columns,
        lookups,
      ),
    [columns, listKeys, lookups],
  )
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return rows.filter(
      (row) =>
        (!rowFilter || rowFilter(row)) &&
        (!term || gridRowMatches(columns, lookups, row, term)),
    )
  }, [rows, search, columns, lookups, rowFilter])

  const primaryColumn = columns.find((column) => column.primary) ?? columns[0]
  const rowLabel = (row: T) => {
    const custom = labelOf?.(row)
    if (custom) return custom
    const value = (row as Record<string, unknown>)[primaryColumn.key]
    return typeof value === 'string' && value ? value : row.id
  }

  const create = async (payload: Record<string, unknown>) => {
    const result = await createCrmResource<T>(workspaceId, resource, payload)
    if (!result.ok || !result.data) {
      notify.error(
        result.message ?? 'Não foi possível criar o registro. Tente de novo.',
      )
      return false
    }
    const created = result.data
    setRows((current) => [created, ...current])
    if (onCreated) onCreated(created)
    else if (panel) select(created.id)
    return true
  }

  const rename = async (name: string) => {
    if (!renaming || !renameField) return false
    const result = await updateCrmResource<T>(
      workspaceId,
      resource,
      renaming.id,
      { [renameField]: name },
    )
    if (!result.ok || !result.data) {
      notify.error(result.message ?? 'Não foi possível renomear.')
      return false
    }
    const updated = result.data
    setRows((current) =>
      current.map((row) => (row.id === updated.id ? updated : row)),
    )
    return true
  }

  const patchRow = useCallback(
    (id: string, fields: Record<string, unknown>) => {
      const apply = (resolved: Record<string, unknown>) => {
        setRows((current) =>
          current.map((row) => (row.id === id ? { ...row, ...resolved } : row)),
        )
        void updateCrmResource<T>(workspaceId, resource, id, resolved).then(
          (result) => {
            if (result.ok) return
            notify.error(result.message ?? 'Não foi possível salvar.')
            refetch()
          },
        )
      }
      if (!beforePatch) return apply(fields)
      void beforePatch(id, fields).then((resolved) => {
        if (resolved) apply(resolved)
        else setRows((current) => [...current])
      })
    },
    [workspaceId, resource, beforePatch, refetch],
  )

  const menuActions = (row: T): RecordRowAction<T>[] => [
    ...(renameField
      ? [
          {
            key: 'rename',
            label: 'Renomear',
            onSelect: (target: T) => setRenaming(target),
          },
        ]
      : []),
    ...(rowActions?.(row) ?? []),
  ]
  const hasMenu = Boolean(renameField ?? rowActions)

  const replaceRow = (updated: T) =>
    setRows((current) =>
      current.map((row) => (row.id === updated.id ? updated : row)),
    )

  const selected = panel ? rows.find((row) => row.id === selectedId) : undefined
  const clearFilters = () => {
    setSearch('')
    onClearFilters?.()
  }

  return (
    <>
      <CrmRecordTable
        title={title}
        total={visible.length}
        rows={visible}
        columns={tableColumns}
        selectedId={panel ? selectedId : undefined}
        onSelect={panel ? select : undefined}
        onOpen={
          onOpen && panel
            ? (row) => {
                if (onOpen(row) === false) select(row.id)
              }
            : onOpen
        }
        rowLabel={rowLabel}
        rowActions={hasMenu ? menuActions : undefined}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={searchPlaceholder}
        filters={filters}
        activeFilters={activeFilters}
        chips={chips}
        onClearFilters={clearFilters}
        onNew={newLabel ? () => setCreateOpen(true) : undefined}
        newLabel={newLabel}
        primary={primary}
        options={options}
        alternateView={
          typeof alternateView === 'function'
            ? alternateView({
                rows: visible,
                patch: patchRow,
                open: (id) => {
                  if (panel) select(id)
                },
                select,
                replace: replaceRow,
              })
            : alternateView
        }
        isLoading={isLoading}
        emptyLabel={emptyLabel}
        error={error}
        retrying={retrying}
        onRetry={refetch}
        checked={checked}
        onCheckedChange={setChecked}
        tourAnchors={tourAnchors}
        bulkDelete={{
          workspaceId,
          resource,
          noun,
          rowDelete: true,
          onDeleted: refetch,
        }}
      />
      {newLabel ? (
        <CreateRecordDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          title={noun.singular}
          columns={columns}
          lookups={lookups}
          workspaceId={workspaceId}
          slug={slug}
          onCreate={create}
          extra={createExtra}
        />
      ) : null}
      {selected && panel ? (
        <RecordPanel
          key={selected.id}
          open
          onOpenChange={(open) => {
            if (!open) select(null)
          }}
          record={selected}
          columns={columns}
          workspaceId={workspaceId}
          slug={slug}
          resource={resource}
          title={noun.singular}
          lookups={lookups}
          renderExtra={panel.renderExtra}
          canDelete={canDelete}
          beforeSave={
            beforePatch
              ? (fields) => beforePatch(selected.id, fields)
              : undefined
          }
          onSaved={(updated) =>
            setRows((current) =>
              current.map((row) => (row.id === updated.id ? updated : row)),
            )
          }
          onDeleted={(id) => {
            setRows((current) => current.filter((row) => row.id !== id))
            select(null)
          }}
        />
      ) : null}
      {renaming && renameField ? (
        <RenameDialog
          key={renaming.id}
          open
          onOpenChange={(open) => {
            if (!open) setRenaming(null)
          }}
          noun={noun}
          initialName={rowLabel(renaming)}
          onSubmit={rename}
        />
      ) : null}
    </>
  )
}
