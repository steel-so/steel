'use client'

import {
  Download01Icon,
  PlusSignIcon,
  Upload01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { TableNoResultsRow } from '@/app/_components/crm/table/table-no-results'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import { TableToolbar } from '@/app/_components/crm/table/table-toolbar'
import { useTableView } from '@/app/_components/crm/table/use-table-view'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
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
import { Textarea } from '@/components/ui/textarea'
import { formatDateBr } from '@/lib/format-br'
import { notify } from '@/lib/notify'
import {
  type CrmCommunicationBlockFilters,
  crmCommunicationBlockExportUrl,
  useCreateCrmCommunicationBlock,
  useCrmCommunicationBlocks,
  useImportCrmCommunicationBlocks,
  useUnblockCrmCommunicationBlock,
} from '@/src/hooks/use-crm-communication-block'
import {
  BLOCK_KIND_LABEL,
  BLOCK_REASON_LABEL,
  BLOCK_SCOPE_LABEL,
  BLOCK_SOURCE_LABEL,
} from '@/src/lib/crm-communication-block/labels'
import type {
  CrmCommunicationBlockDTO,
  CrmCommunicationBlockImportPreviewDTO,
  CrmCommunicationBlockKindDTO,
  CrmCommunicationBlockReasonDTO,
  CrmCommunicationBlockScopeDTO,
  CrmCommunicationBlockSourceDTO,
} from '@/types/crm-communication-block'

const ALL = 'ALL_VALUES'

function itemsOf(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }))
}

function LabelSelect({
  ariaLabel,
  items,
  value,
  onChange,
  className,
}: {
  ariaLabel: string
  items: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => onChange(String(next))}
    >
      <SelectTrigger aria-label={ariaLabel} className={className ?? 'w-full'}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

function statusOf(block: CrmCommunicationBlockDTO): string {
  if (block.removedAt) return 'Removido'
  if (block.expiresAt) {
    return `Até ${formatDateBr(block.expiresAt)}`
  }
  return 'Ativo'
}

/**
 * CRM > Configurações > Lista de bloqueio. OWNER/ADMIN add, import and
 * unblock; the other members only read.
 */
export function CommunicationBlockPanel({
  workspaceId,
}: {
  workspaceId: string
}) {
  const isPrivileged = useIsPrivileged()
  const [filters, setFilters] = useState<CrmCommunicationBlockFilters>({
    page: 1,
  })
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [unblocking, setUnblocking] = useState<CrmCommunicationBlockDTO | null>(
    null,
  )
  const { data, isLoading } = useCrmCommunicationBlocks(workspaceId, filters)

  const items = data?.items ?? []
  const page = data?.page ?? 1
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  const view = useTableView(
    items,
    [
      { key: 'kind', label: 'Tipo', value: (b) => BLOCK_KIND_LABEL[b.kind] },
      { key: 'value', label: 'Valor', value: (b) => b.value },
      {
        key: 'channel',
        label: 'Canal',
        value: (b) => BLOCK_SCOPE_LABEL[b.channelScope],
      },
      {
        key: 'reason',
        label: 'Motivo',
        value: (b) => BLOCK_REASON_LABEL[b.reason],
      },
      {
        key: 'source',
        label: 'Origem',
        value: (b) => BLOCK_SOURCE_LABEL[b.source],
      },
      { key: 'status', label: 'Situação', value: (b) => statusOf(b) },
    ],
    () => '',
  )
  const activeFilters = [
    filters.kind,
    filters.reason,
    filters.source,
    filters.includeRemoved,
  ].filter(Boolean).length

  const isFiltered = activeFilters > 0 || Boolean(filters.search)

  function setFilter(patch: CrmCommunicationBlockFilters) {
    setFilters((current) => ({ ...current, ...patch, page: 1 }))
  }

  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='max-w-xl text-muted-foreground text-xs'>
          Contatos, números e domínios que a empresa não quer contatar. Nada é
          enviado a eles por campanhas, newsletters, cadências, automações ou
          mensagens manuais; os dados e as conversas recebidas continuam
          guardados.
        </p>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            variant='outline'
            size='xs'
            render={
              <a
                href={crmCommunicationBlockExportUrl(workspaceId)}
                download='lista-de-bloqueio.csv'
              />
            }
          >
            <SteelIcon icon={Download01Icon} strokeWidth={2} />
            Exportar
          </Button>
          {isPrivileged ? (
            <>
              <Button
                variant='outline'
                size='xs'
                onClick={() => setImportOpen(true)}
              >
                <SteelIcon icon={Upload01Icon} strokeWidth={2} />
                Importar CSV
              </Button>
              <Button size='xs' onClick={() => setAddOpen(true)}>
                <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
                Bloquear contato
              </Button>
            </>
          ) : (
            <p className='text-muted-foreground text-xs'>
              Só administradores podem alterar a lista.
            </p>
          )}
        </div>
      </div>

      <TableToolbar
        className='px-0 py-0'
        search={filters.search ?? ''}
        onSearch={(value) => setFilter({ search: value || undefined })}
        searchPlaceholder='Buscar e-mail, telefone ou domínio'
        activeFilters={activeFilters}
        onClearFilters={() =>
          setFilters((current) => ({
            page: 1,
            search: current.search,
          }))
        }
        filters={
          <>
            <LabelSelect
              ariaLabel='Filtrar por tipo'
              items={[
                { value: ALL, label: 'Todos os tipos' },
                ...itemsOf(BLOCK_KIND_LABEL),
              ]}
              value={filters.kind ?? ALL}
              onChange={(value) =>
                setFilter({
                  kind:
                    value === ALL
                      ? undefined
                      : (value as CrmCommunicationBlockKindDTO),
                })
              }
            />
            <LabelSelect
              ariaLabel='Filtrar por motivo'
              items={[
                { value: ALL, label: 'Todos os motivos' },
                ...itemsOf(BLOCK_REASON_LABEL),
              ]}
              value={filters.reason ?? ALL}
              onChange={(value) =>
                setFilter({
                  reason:
                    value === ALL
                      ? undefined
                      : (value as CrmCommunicationBlockReasonDTO),
                })
              }
            />
            <LabelSelect
              ariaLabel='Filtrar por origem'
              items={[
                { value: ALL, label: 'Todas as origens' },
                ...itemsOf(BLOCK_SOURCE_LABEL),
              ]}
              value={filters.source ?? ALL}
              onChange={(value) =>
                setFilter({
                  source:
                    value === ALL
                      ? undefined
                      : (value as CrmCommunicationBlockSourceDTO),
                })
              }
            />
            <div className='flex items-center gap-2 text-sm'>
              <Checkbox
                aria-label='Mostrar removidos'
                checked={filters.includeRemoved ?? false}
                onCheckedChange={(checked) =>
                  setFilter({ includeRemoved: checked === true })
                }
              />
              <span>Mostrar removidos</span>
            </div>
          </>
        }
        sortOptions={view.sortOptions}
        sort={view.sort}
        onSortChange={view.setSort}
      />

      <div className='min-h-0 flex-1 overflow-y-auto'>
        <Table containerClassName='overflow-x-visible'>
          <TableHeader className={TABLE_HEADER_CLASS}>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Canal</TableHead>
              <TableHead>Motivo</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className='w-28' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && items.length === 0 && isFiltered && (
              <TableNoResultsRow
                colSpan={7}
                onClear={() => setFilters({ page: 1 })}
              />
            )}
            {!isLoading && items.length === 0 && !isFiltered && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className='text-center text-muted-foreground'
                >
                  Nenhum contato na lista de bloqueio
                </TableCell>
              </TableRow>
            )}
            {view.view.map((block) => (
              <TableRow key={block.id} data-testid='block-row'>
                <TableCell>{BLOCK_KIND_LABEL[block.kind]}</TableCell>
                <TableCell className='font-mono text-xs'>
                  {block.value}
                  {block.note ? (
                    <span className='block font-sans text-muted-foreground'>
                      {block.note}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>{BLOCK_SCOPE_LABEL[block.channelScope]}</TableCell>
                <TableCell>
                  <Badge variant='outline'>
                    {BLOCK_REASON_LABEL[block.reason]}
                  </Badge>
                </TableCell>
                <TableCell>{BLOCK_SOURCE_LABEL[block.source]}</TableCell>
                <TableCell>
                  {statusOf(block)}
                  {block.removedReason ? (
                    <span className='block text-muted-foreground text-xs'>
                      {block.removedReason}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>
                  {isPrivileged && !block.removedAt && (
                    <Button
                      variant='ghost'
                      size='xs'
                      aria-label={`Desbloquear ${block.value}`}
                      onClick={() => setUnblocking(block)}
                    >
                      Desbloquear
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data && data.total > data.pageSize ? (
        <div className='flex items-center justify-end gap-2 text-xs'>
          <Button
            variant='outline'
            size='xs'
            disabled={page <= 1}
            onClick={() => setFilters((c) => ({ ...c, page: page - 1 }))}
          >
            Anterior
          </Button>
          <span>
            {page} de {lastPage}
          </span>
          <Button
            variant='outline'
            size='xs'
            disabled={page >= lastPage}
            onClick={() => setFilters((c) => ({ ...c, page: page + 1 }))}
          >
            Próxima
          </Button>
        </div>
      ) : null}

      <AddBlockDialog
        workspaceId={workspaceId}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
      <ImportBlocksDialog
        workspaceId={workspaceId}
        open={importOpen}
        onOpenChange={setImportOpen}
      />
      <UnblockDialog
        workspaceId={workspaceId}
        block={unblocking}
        onClose={() => setUnblocking(null)}
      />
    </div>
  )
}

function AddBlockDialog({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const create = useCreateCrmCommunicationBlock(workspaceId)
  const [kind, setKind] = useState<CrmCommunicationBlockKindDTO>('EMAIL')
  const [value, setValue] = useState('')
  const [scope, setScope] = useState<CrmCommunicationBlockScopeDTO>('ALL')
  const [reason, setReason] = useState<CrmCommunicationBlockReasonDTO>('MANUAL')
  const [note, setNote] = useState('')

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await create.mutateAsync({
        kind,
        value,
        channelScope: scope,
        reason,
        note: note || undefined,
      })
      notify.success('Contato adicionado à lista de bloqueio')
      setValue('')
      setNote('')
      onOpenChange(false)
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-3 p-4'>
          <DialogHeader>
            <DialogTitle>Bloquear contato</DialogTitle>
            <DialogDescription>
              Nenhuma mensagem será enviada a este alvo. Nada é apagado.
            </DialogDescription>
          </DialogHeader>
          <LabelSelect
            ariaLabel='Tipo do bloqueio'
            items={itemsOf(BLOCK_KIND_LABEL)}
            value={kind}
            onChange={(next) => {
              setKind(next as CrmCommunicationBlockKindDTO)
              setScope('ALL')
            }}
          />
          <Input
            aria-label='Valor a bloquear'
            placeholder={
              kind === 'EMAIL'
                ? 'nome@empresa.com'
                : kind === 'PHONE'
                  ? '+55 11 99999-0000'
                  : 'empresa.com'
            }
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
          <LabelSelect
            ariaLabel='Canal bloqueado'
            items={[
              { value: 'ALL', label: BLOCK_SCOPE_LABEL.ALL },
              kind === 'PHONE'
                ? { value: 'WHATSAPP', label: BLOCK_SCOPE_LABEL.WHATSAPP }
                : { value: 'EMAIL', label: BLOCK_SCOPE_LABEL.EMAIL },
            ]}
            value={scope}
            onChange={(next) => setScope(next as CrmCommunicationBlockScopeDTO)}
          />
          <LabelSelect
            ariaLabel='Motivo do bloqueio'
            items={itemsOf(BLOCK_REASON_LABEL)}
            value={reason}
            onChange={(next) =>
              setReason(next as CrmCommunicationBlockReasonDTO)
            }
          />
          <Textarea
            aria-label='Observação'
            placeholder='Observação (opcional)'
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type='submit' size='sm' disabled={create.isPending}>
              Bloquear
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function UnblockDialog({
  workspaceId,
  block,
  onClose,
}: {
  workspaceId: string
  block: CrmCommunicationBlockDTO | null
  onClose: () => void
}) {
  const unblock = useUnblockCrmCommunicationBlock(workspaceId)
  const [reason, setReason] = useState('')

  async function handleConfirm() {
    if (!block) return
    try {
      await unblock.mutateAsync({ id: block.id, reason })
      notify.success('Contato desbloqueado')
      setReason('')
      onClose()
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Dialog open={block !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className='w-full sm:max-w-md'>
        <div className='flex flex-col gap-3 p-4'>
          <DialogHeader>
            <DialogTitle>Desbloquear {block?.value}?</DialogTitle>
            <DialogDescription>
              O contato volta a receber campanhas e mensagens. O bloqueio fica
              no histórico com o motivo abaixo.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label='Motivo do desbloqueio'
            placeholder='Por que está desbloqueando?'
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter>
            <Button variant='outline' size='sm' onClick={onClose}>
              Cancelar
            </Button>
            <Button
              size='sm'
              disabled={reason.trim().length < 3 || unblock.isPending}
              onClick={handleConfirm}
            >
              Confirmar desbloqueio
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ImportBlocksDialog({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const importer = useImportCrmCommunicationBlocks(workspaceId)
  const [csv, setCsv] = useState('')
  const [preview, setPreview] =
    useState<CrmCommunicationBlockImportPreviewDTO | null>(null)

  function readFile(file: File | undefined) {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setCsv(String(reader.result ?? ''))
      setPreview(null)
    }
    reader.readAsText(file)
  }

  async function handlePreview() {
    try {
      setPreview(await importer.mutateAsync({ csv, dryRun: true }))
    } catch (error) {
      notify.error(error)
    }
  }

  async function handleImport() {
    try {
      const result = await importer.mutateAsync({ csv, dryRun: false })
      notify.success(`${result.created ?? 0} contato(s) bloqueado(s)`)
      setCsv('')
      setPreview(null)
      onOpenChange(false)
    } catch (error) {
      notify.error(error)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='w-full sm:max-w-lg'>
        <div className='flex flex-col gap-3 p-4'>
          <DialogHeader>
            <DialogTitle>Importar lista de bloqueio</DialogTitle>
            <DialogDescription>
              Uma linha por contato. Colunas aceitas: valor, tipo, canal,
              motivo, observacao. Sem cabeçalho, a primeira coluna é o valor.
            </DialogDescription>
          </DialogHeader>
          <input
            type='file'
            accept='.csv,text/csv'
            aria-label='Arquivo CSV'
            onChange={(event) => readFile(event.target.files?.[0])}
          />
          <Textarea
            aria-label='Conteúdo do CSV'
            placeholder={'valor,motivo\nfulano@empresa.com,COMPLAINT'}
            className='min-h-32 font-mono text-xs'
            value={csv}
            onChange={(event) => {
              setCsv(event.target.value)
              setPreview(null)
            }}
          />
          {preview ? (
            <ul
              className='rounded-md bg-muted p-3 text-xs'
              data-testid='import-preview'
            >
              <li>{preview.valid} novo(s) para bloquear</li>
              <li>{preview.invalid} linha(s) inválida(s)</li>
              <li>{preview.duplicatesInFile} repetida(s) no arquivo</li>
              <li>{preview.alreadyBlocked} já bloqueado(s)</li>
              {preview.invalidRows.slice(0, 5).map((row) => (
                <li key={row.line} className='text-destructive'>
                  Linha {row.line}: {row.error}
                </li>
              ))}
            </ul>
          ) : null}
          <DialogFooter>
            <Button
              variant='outline'
              size='sm'
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={!csv.trim() || importer.isPending}
              onClick={handlePreview}
            >
              Pré-visualizar
            </Button>
            <Button
              size='sm'
              disabled={!preview || preview.valid === 0 || importer.isPending}
              onClick={handleImport}
            >
              Importar
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
