'use client'

import { Copy01Icon, PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import {
  CRM_TABLE_TOUR_ANCHORS,
  CrmRecordTable,
  type RecordColumn,
} from '@/app/_components/crm/records/crm-record-table'
import { useRecordSearch } from '@/app/_components/crm/records/use-record-search'
import { queryTableState } from '@/app/_components/crm/table/query-table-state'
import { useIsPrivileged } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Field, FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { notify } from '@/lib/notify'
import {
  useCreateCrmIntegrationKey,
  useCrmIntegrationKeys,
  useRevokeCrmIntegrationKey,
} from '@/src/hooks/use-crm-integration-key'
import type { CrmIntegrationKeyDTO } from '@/types/crm-integration-key'

const keySearchText = (key: CrmIntegrationKeyDTO) => `${key.name} ${key.prefix}`

const KEY_STATUS = (key: CrmIntegrationKeyDTO) =>
  key.revokedAt ? 'Revogada' : 'Ativa'

const KEY_COLUMNS: RecordColumn<CrmIntegrationKeyDTO>[] = [
  {
    key: 'name',
    header: 'Nome',
    cell: (key) => key.name,
    sortValue: (key) => key.name,
  },
  {
    key: 'prefix',
    header: 'Início da chave',
    className: 'font-mono text-xs',
    cell: (key) => `${key.prefix}…`,
    sortValue: (key) => key.prefix,
  },
  {
    key: 'status',
    header: 'Status',
    cell: KEY_STATUS,
    sortValue: KEY_STATUS,
  },
]

export function CrmIntegrationKeysPanel({
  workspaceId,
}: {
  workspaceId: string
}) {
  const keysQuery = useCrmIntegrationKeys(workspaceId)
  const { data: keys, isLoading, refetch } = keysQuery
  const tableState = queryTableState(keysQuery)
  const revokeKey = useRevokeCrmIntegrationKey(workspaceId)
  const isPrivileged = useIsPrivileged()
  const [revoking, setRevoking] = useState<CrmIntegrationKeyDTO | null>(null)
  const items = useMemo(() => keys ?? [], [keys])
  const { search, setSearch, filtered } = useRecordSearch(items, keySearchText)

  async function handleRevoke(keyId: string) {
    try {
      await revokeKey.mutateAsync(keyId)
      notify.success('Chave revogada')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <p className='max-w-xl text-muted-foreground text-xs'>
        Chaves de integração permitem que outros sistemas (como Zapier, Make ou
        o seu site) enviem leads e dados para o CRM sem usar a sua senha. Crie
        uma chave por sistema, para poder revogar só a que não for mais usada.
        {isPrivileged
          ? ''
          : ' Só administradores podem criar ou revogar chaves.'}
      </p>
      <div className='min-h-0 flex-1 overflow-hidden rounded-lg border'>
        <CrmRecordTable
          title='Chaves de API'
          total={items.length}
          rows={filtered}
          columns={KEY_COLUMNS}
          rowLabel={(key) => key.name}
          rowActions={(key) =>
            !key.revokedAt && isPrivileged
              ? [
                  {
                    key: 'revoke',
                    label: 'Revogar chave',
                    destructive: true,
                    onSelect: setRevoking,
                  },
                ]
              : []
          }
          search={search}
          onSearch={setSearch}
          searchPlaceholder='Buscar chaves'
          primary={
            isPrivileged ? (
              <CreateCrmIntegrationKeyDialog workspaceId={workspaceId} />
            ) : null
          }
          isLoading={isLoading}
          emptyLabel='Nenhuma chave criada'
          error={tableState.error}
          retrying={tableState.retrying}
          onRetry={() => void refetch()}
          tourAnchors={CRM_TABLE_TOUR_ANCHORS}
        />
      </div>
      <ConfirmAction
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null)
        }}
        title={`Revogar a chave "${revoking?.name ?? ''}"?`}
        description='Qualquer sistema que use esta chave deixa de funcionar imediatamente. Não dá para desfazer.'
        confirmLabel='Revogar chave'
        pending={revokeKey.isPending}
        onConfirm={() => (revoking ? handleRevoke(revoking.id) : undefined)}
      />
    </div>
  )
}

function CreateCrmIntegrationKeyDialog({
  workspaceId,
}: {
  workspaceId: string
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [plaintextKey, setPlaintextKey] = useState<string | null>(null)
  const createKey = useCreateCrmIntegrationKey(workspaceId)

  async function handleCopy() {
    if (!plaintextKey) return
    try {
      await navigator.clipboard.writeText(plaintextKey)
      notify.success('Chave copiada')
    } catch {
      notify.error(
        'Não foi possível copiar. Selecione a chave e copie manualmente.',
      )
    }
  }

  function handleClose() {
    setOpen(false)
    setName('')
    setPlaintextKey(null)
    createKey.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      const created = await createKey.mutateAsync(name)
      setPlaintextKey(created.plaintextKey)
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setOpen(true)
          return
        }
        // While the key is on screen, a stray click outside must not lose it.
        if (plaintextKey) return
        handleClose()
      }}
    >
      <DialogTrigger
        render={
          <Button variant='default'>
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Nova chave
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        {plaintextKey ? (
          <div className='flex flex-col gap-4 p-4'>
            <p className='text-sm text-muted-foreground'>
              Copie esta chave agora — ela não será mostrada novamente.
            </p>
            <code className='break-all rounded-md bg-muted p-3 text-xs'>
              {plaintextKey}
            </code>
            <div className='flex justify-end gap-2'>
              <Button
                size='sm'
                variant='outline'
                type='button'
                onClick={handleCopy}
              >
                <SteelIcon icon={Copy01Icon} strokeWidth={2} />
                Copiar
              </Button>
              <Button size='sm' onClick={handleClose}>
                Concluir
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
            <FieldGroup>
              <Field>
                <Input
                  aria-label='Nome da chave'
                  placeholder='Nome (ex.: Zapier)'
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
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
                disabled={createKey.isPending || !name}
              >
                {createKey.isPending ? 'Criando...' : 'Criar chave'}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
