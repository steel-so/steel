'use client'

import { Delete02Icon, PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { TableNoResultsRow } from '@/app/_components/crm/table/table-no-results'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import { TableToolbar } from '@/app/_components/crm/table/table-toolbar'
import { useTableView } from '@/app/_components/crm/table/use-table-view'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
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
import {
  useCreateCrmSocialConnection,
  useCrmSocialConnections,
  useDeleteCrmSocialConnection,
} from '@/src/hooks/use-crm-social'
import type { CrmSocialPlatformDTO } from '@/types/crm-social'

const PLATFORMS: CrmSocialPlatformDTO[] = [
  'FACEBOOK',
  'INSTAGRAM',
  'TIKTOK',
  'YOUTUBE',
]

/**
 * Tabela de conexões OAuth legadas/manuais. O composer de posts agendados
 * mora em `crm-social-schedule-studio.tsx` (página `/crm/social`, full-page,
 * visual espelhado do CRM antigo) — esta seção é reaproveitada só em
 * Configurações.
 */
export function CrmSocialConnectionsSection({
  workspaceId,
}: {
  workspaceId: string
}) {
  const { data: connections, isLoading } = useCrmSocialConnections(workspaceId)
  const deleteConnection = useDeleteCrmSocialConnection(workspaceId)
  const canCreate = useCan('social', 'CREATE')
  const canDelete = useCan('social', 'DELETE')
  const view = useTableView(
    connections ?? [],
    [
      {
        key: 'platform',
        label: 'Plataforma',
        value: (connection) => connection.platform,
      },
      {
        key: 'account',
        label: 'Conta',
        value: (connection) =>
          connection.accountName ?? connection.externalAccountId,
      },
      {
        key: 'status',
        label: 'Status',
        value: (connection) => connection.status,
      },
    ],
    (connection) =>
      `${connection.platform} ${connection.accountName ?? ''} ${connection.externalAccountId} ${connection.status}`,
  )

  async function handleDelete(connectionId: string) {
    try {
      await deleteConnection.mutateAsync(connectionId)
      notify.success('Conexão removida')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className='flex justify-end'>
        {canCreate ? (
          <CreateCrmSocialConnectionDialog workspaceId={workspaceId} />
        ) : null}
      </div>
      <p className='text-muted-foreground text-xs'>
        Conecte via OAuth em cada studio de plataforma (menu Social) — o
        formulário abaixo é o cadastro manual legado, para contas já autorizadas
        fora do Steel.
      </p>
      <TableToolbar
        className='px-0 py-0'
        search={view.search}
        onSearch={view.setSearch}
        searchPlaceholder='Buscar conexões'
        sortOptions={view.sortOptions}
        sort={view.sort}
        onSortChange={view.setSort}
      />
      <div className='max-h-[26rem] overflow-auto rounded-lg border border-border'>
        <Table containerClassName='overflow-x-visible'>
          <TableHeader className={TABLE_HEADER_CLASS}>
            <TableRow>
              <TableHead>Plataforma</TableHead>
              <TableHead>Conta</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className='w-10' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && connections?.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className='text-center text-muted-foreground'
                >
                  Nenhuma conexão
                </TableCell>
              </TableRow>
            )}
            {view.noResults && (
              <TableNoResultsRow colSpan={4} onClear={view.clearSearch} />
            )}
            {view.view.map((connection) => (
              <TableRow key={connection.id}>
                <TableCell>{connection.platform}</TableCell>
                <TableCell>
                  {connection.accountName ?? connection.externalAccountId}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      connection.status === 'CONNECTED' ? 'default' : 'outline'
                    }
                  >
                    {connection.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  {canDelete ? (
                    <ConfirmAction
                      trigger={
                        <Button
                          variant='ghost'
                          size='icon-xs'
                          aria-label='Remover conexão'
                        >
                          <SteelIcon icon={Delete02Icon} strokeWidth={2} />
                        </Button>
                      }
                      title='Remover esta conexão?'
                      description='O Steel deixa de publicar e de ler dados desta conta. Você pode conectar de novo depois.'
                      confirmLabel='Remover'
                      onConfirm={() => handleDelete(connection.id)}
                    />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function CreateCrmSocialConnectionDialog({
  workspaceId,
}: {
  workspaceId: string
}) {
  const [open, setOpen] = useState(false)
  const [platform, setPlatform] = useState<CrmSocialPlatformDTO>('INSTAGRAM')
  const [externalAccountId, setExternalAccountId] = useState('')
  const [accountName, setAccountName] = useState('')
  const createConnection = useCreateCrmSocialConnection(workspaceId)

  function handleClose() {
    setOpen(false)
    setExternalAccountId('')
    setAccountName('')
    createConnection.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await createConnection.mutateAsync({
        platform,
        externalAccountId,
        accountName: accountName || undefined,
      })
      notify.success('Conexão criada')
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
            Nova conexão
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
          <FieldGroup>
            <Field>
              <Select
                items={PLATFORMS.map((p) => ({ value: p, label: p }))}
                value={platform}
                onValueChange={(value) =>
                  setPlatform(value as CrmSocialPlatformDTO)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {PLATFORMS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <Input
                placeholder='ID da conta externa'
                value={externalAccountId}
                onChange={(e) => setExternalAccountId(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Input
                placeholder='Nome da conta (opcional)'
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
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
              disabled={createConnection.isPending || !externalAccountId}
            >
              {createConnection.isPending ? 'Criando...' : 'Criar conexão'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
