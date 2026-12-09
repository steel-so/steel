'use client'

import { PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import {
  CRM_TABLE_TOUR_ANCHORS,
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import { useRecordSearch } from '@/app/_components/crm/records/use-record-search'
import { queryTableState } from '@/app/_components/crm/table/query-table-state'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Field, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { notify } from '@/lib/notify'
import {
  useCreateCrmCustomField,
  useCrmCustomFields,
  useDeleteCrmCustomField,
} from '@/src/hooks/use-crm-custom-field'
import type {
  CrmCustomFieldDefinitionDTO,
  CrmCustomFieldEntityDTO,
  CrmCustomFieldTypeDTO,
} from '@/types/crm-custom-field'

const ENTITIES: CrmCustomFieldEntityDTO[] = ['COMPANY', 'PERSON', 'OPPORTUNITY']
const TYPES: CrmCustomFieldTypeDTO[] = [
  'TEXT',
  'NUMBER',
  'DATE',
  'BOOLEAN',
  'SELECT',
]

const ENTITY_LABELS: Record<CrmCustomFieldEntityDTO, string> = {
  COMPANY: 'Empresas',
  PERSON: 'Pessoas',
  OPPORTUNITY: 'Oportunidades',
  WHATSAPP_CONTACT: 'Contatos do WhatsApp',
}

const TYPE_LABELS: Record<CrmCustomFieldTypeDTO, string> = {
  TEXT: 'Texto',
  NUMBER: 'Número',
  DATE: 'Data',
  BOOLEAN: 'Sim ou não',
  SELECT: 'Lista de opções',
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  EMAIL: 'E-mail',
  PHONE: 'Telefone',
  URL: 'Link (URL)',
  CEP: 'CEP',
}

const FIELD_COLUMNS: RecordColumn<CrmCustomFieldDefinitionDTO>[] = [
  {
    key: 'key',
    header: 'Chave',
    cell: (field) => field.key,
    sortValue: (field) => field.key,
  },
  {
    key: 'label',
    header: 'Rótulo',
    cell: (field) => field.label,
    sortValue: (field) => field.label,
  },
  {
    key: 'type',
    header: 'Tipo',
    cell: (field) => TYPE_LABELS[field.type],
    sortValue: (field) => TYPE_LABELS[field.type],
  },
]

const fieldSearchText = (field: CrmCustomFieldDefinitionDTO) =>
  `${field.key} ${field.label} ${TYPE_LABELS[field.type]}`

export function CrmCustomFieldsPanel({ workspaceId }: { workspaceId: string }) {
  const [entity, setEntity] = useState<CrmCustomFieldEntityDTO>('COMPANY')
  const fieldsQuery = useCrmCustomFields(workspaceId, entity)
  const { data: fields, isLoading, refetch } = fieldsQuery
  const tableState = queryTableState(fieldsQuery)
  const deleteField = useDeleteCrmCustomField(workspaceId)
  const entityLabel = ENTITY_LABELS[entity].toLowerCase()
  const canCreate = useCan('custom-fields', 'CREATE')
  const canDelete = useCan('custom-fields', 'DELETE')
  const [removing, setRemoving] = useState<CrmCustomFieldDefinitionDTO | null>(
    null,
  )
  const items = useMemo(() => fields ?? [], [fields])
  const { search, setSearch, filtered } = useRecordSearch(
    items,
    fieldSearchText,
  )

  async function handleDelete(definitionId: string) {
    try {
      await deleteField.mutateAsync(definitionId)
      notify.success('Campo removido')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <CrmRecordTable
        title='Campos customizados'
        total={items.length}
        rows={filtered}
        columns={FIELD_COLUMNS}
        rowLabel={(field) => field.label}
        rowActions={() =>
          canDelete
            ? [
                {
                  key: 'remove',
                  label: 'Remover',
                  destructive: true,
                  onSelect: setRemoving,
                },
              ]
            : []
        }
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar campos'
        options={
          <Select
            items={ENTITIES.map((e) => ({
              value: e,
              label: ENTITY_LABELS[e],
            }))}
            value={entity}
            onValueChange={(value) =>
              setEntity(value as CrmCustomFieldEntityDTO)
            }
          >
            <SelectTrigger className='w-48' aria-label='Tipo de registro'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {ENTITIES.map((e) => (
                  <SelectItem key={e} value={e}>
                    {ENTITY_LABELS[e]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        }
        primary={
          canCreate ? (
            <CreateCrmCustomFieldDialog
              workspaceId={workspaceId}
              entity={entity}
            />
          ) : null
        }
        isLoading={isLoading}
        emptyLabel={`Nenhum campo personalizado para ${entityLabel}`}
        error={tableState.error}
        retrying={tableState.retrying}
        onRetry={() => void refetch()}
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title={`Remover o campo "${removing?.label ?? ''}"?`}
        description='Os valores já preenchidos neste campo deixam de aparecer nos registros. Não é possível desfazer.'
        confirmLabel='Remover'
        onConfirm={() => (removing ? handleDelete(removing.id) : undefined)}
      />
    </div>
  )
}

function CreateCrmCustomFieldDialog({
  workspaceId,
  entity,
}: {
  workspaceId: string
  entity: CrmCustomFieldEntityDTO
}) {
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState('')
  const [label, setLabel] = useState('')
  const [type, setType] = useState<CrmCustomFieldTypeDTO>('TEXT')
  const createField = useCreateCrmCustomField(workspaceId)

  function handleClose() {
    setOpen(false)
    setKey('')
    setLabel('')
    setType('TEXT')
    createField.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await createField.mutateAsync({ entity, key, label, type })
      notify.success('Campo criado')
      handleClose()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => (v ? setOpen(true) : handleClose())}
    >
      <DialogTrigger
        render={
          <Button variant='default' size='xs'>
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Novo campo
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
          <DialogHeader>
            <DialogTitle>Novo campo</DialogTitle>
            <DialogDescription>
              Crie um campo extra para guardar um dado que o CRM não tem.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <Input
                placeholder='Chave (letras minúsculas e _, ex.: data_contrato)'
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Input
                placeholder='Rótulo'
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Select
                items={TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
                value={type}
                onValueChange={(value) =>
                  setType(value as CrmCustomFieldTypeDTO)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          <div className='flex justify-end gap-2'>
            <DialogClose
              render={
                <Button
                  variant='outline'
                  size='sm'
                  type='button'
                  onClick={handleClose}
                >
                  Cancelar
                </Button>
              }
            />
            <Button
              size='sm'
              type='submit'
              disabled={createField.isPending || !key || !label}
            >
              {createField.isPending ? 'Criando...' : 'Criar campo'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
