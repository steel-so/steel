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
import { notify } from '@/lib/notify'
import {
  useCreateCrmCalendarEvent,
  useCreateCrmEmailAccount,
  useCreateCrmEmailMessage,
  useCrmCalendarEvents,
  useCrmEmailAccounts,
  useCrmEmailMessages,
  useDeleteCrmCalendarEvent,
  useDeleteCrmEmailAccount,
  useDeleteCrmEmailMessage,
} from '@/src/hooks/use-crm-email-sync'
import type {
  CrmCalendarEventDTO,
  CrmEmailAccountDTO,
  CrmEmailMessageDTO,
  CrmEmailProviderDTO,
  CrmMailDirectionDTO,
} from '@/types/crm-email-sync'

const PROVIDER_LABELS: Record<string, string> = {
  GMAIL: 'Gmail',
  OUTLOOK: 'Outlook',
}

export function CrmEmailSyncPanel({ workspaceId }: { workspaceId: string }) {
  return (
    <div className='flex flex-col gap-6'>
      <div
        role='note'
        className='rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm'
      >
        <p className='font-medium'>
          Esta tela é um registro manual, não uma sincronização.
        </p>
        <p className='mt-1 text-muted-foreground text-xs'>
          O Steel ainda não lê a sua caixa de entrada do Gmail ou do Outlook.
          Aqui você anota e-mails e compromissos importantes à mão, para que a
          equipe veja o histórico no CRM. Nada é enviado nem recebido a partir
          desta tela.
        </p>
      </div>
      <CrmEmailAccountsSection workspaceId={workspaceId} />
      <CrmEmailMessagesSection workspaceId={workspaceId} />
      <CrmCalendarEventsSection workspaceId={workspaceId} />
    </div>
  )
}

const TABLE_FRAME =
  'flex max-h-[28rem] min-h-0 flex-col overflow-hidden rounded-lg border border-border'

const providerLabel = (provider: string) =>
  PROVIDER_LABELS[provider] ?? provider
const directionLabel = (direction: CrmMailDirectionDTO) =>
  direction === 'OUTBOUND' ? 'Enviado' : 'Recebido'

const ACCOUNT_COLUMNS: RecordColumn<CrmEmailAccountDTO>[] = [
  {
    key: 'provider',
    header: 'Provedor',
    cell: (account) => providerLabel(account.provider),
    sortValue: (account) => providerLabel(account.provider),
  },
  {
    key: 'email',
    header: 'E-mail',
    cell: (account) => account.email,
    sortValue: (account) => account.email,
  },
]

const accountSearchText = (account: CrmEmailAccountDTO) =>
  `${providerLabel(account.provider)} ${account.email}`

function CrmEmailAccountsSection({ workspaceId }: { workspaceId: string }) {
  const accountsQuery = useCrmEmailAccounts(workspaceId)
  const { data: accounts, isLoading, refetch } = accountsQuery
  const tableState = queryTableState(accountsQuery)
  const items = useMemo(() => accounts ?? [], [accounts])
  const { search, setSearch, filtered } = useRecordSearch(
    items,
    accountSearchText,
  )
  const deleteAccount = useDeleteCrmEmailAccount(workspaceId)
  const canDelete = useCan('email', 'DELETE')
  const [removing, setRemoving] = useState<CrmEmailAccountDTO | null>(null)

  async function handleDelete(accountId: string) {
    try {
      await deleteAccount.mutateAsync(accountId)
      notify.success('Conta removida')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <p className='text-muted-foreground text-xs'>
        Registrar uma conta não conecta a caixa de entrada: serve só para
        agrupar os e-mails e eventos que você lançar manualmente.
      </p>
      <div className={TABLE_FRAME}>
        <CrmRecordTable
          title='Contas de e-mail'
          total={items.length}
          rows={filtered}
          columns={ACCOUNT_COLUMNS}
          rowLabel={(account) => account.email}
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
          searchPlaceholder='Buscar contas'
          primary={<CreateAccountDialog workspaceId={workspaceId} />}
          isLoading={isLoading}
          emptyLabel='Nenhuma conta registrada'
          error={tableState.error}
          retrying={tableState.retrying}
          onRetry={() => void refetch()}
          tourAnchors={CRM_TABLE_TOUR_ANCHORS}
        />
      </div>
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title='Remover esta conta?'
        description='A conta deixa de ser listada aqui. Não é possível desfazer.'
        confirmLabel='Remover'
        onConfirm={() => (removing ? handleDelete(removing.id) : undefined)}
      />
    </div>
  )
}

function CreateAccountDialog({ workspaceId }: { workspaceId: string }) {
  const canCreate = useCan('email', 'CREATE')
  const [open, setOpen] = useState(false)
  const [provider, setProvider] = useState<CrmEmailProviderDTO>('GMAIL')
  const [email, setEmail] = useState('')
  const createAccount = useCreateCrmEmailAccount(workspaceId)

  function handleClose() {
    setOpen(false)
    setEmail('')
    createAccount.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await createAccount.mutateAsync({ provider, email })
      notify.success('Conta registrada')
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
          <Button
            variant='default'
            disabled={!canCreate}
            title={
              canCreate
                ? undefined
                : 'Você não tem permissão para adicionar registros de e-mail'
            }
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Nova conta
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
          <FieldGroup>
            <Field>
              <Select
                items={[
                  { value: 'GMAIL', label: 'Gmail' },
                  { value: 'OUTLOOK', label: 'Outlook' },
                ]}
                value={provider}
                onValueChange={(value) =>
                  setProvider(value as CrmEmailProviderDTO)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value='GMAIL'>Gmail</SelectItem>
                    <SelectItem value='OUTLOOK'>Outlook</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <Input
                placeholder='E-mail'
                type='email'
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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
              disabled={createAccount.isPending || !email}
            >
              {createAccount.isPending ? 'Criando...' : 'Registrar'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const MESSAGE_COLUMNS: RecordColumn<CrmEmailMessageDTO>[] = [
  {
    key: 'direction',
    header: 'Direção',
    cell: (message) => (
      <Badge variant={message.direction === 'OUTBOUND' ? 'default' : 'outline'}>
        {directionLabel(message.direction)}
      </Badge>
    ),
    sortValue: (message) => directionLabel(message.direction),
  },
  {
    key: 'from',
    header: 'De',
    cell: (message) => message.fromEmail,
    sortValue: (message) => message.fromEmail,
  },
  {
    key: 'to',
    header: 'Para',
    cell: (message) => message.toEmails.join(', ') || '-',
    sortValue: (message) => message.toEmails.join(', '),
  },
]

const messageSearchText = (message: CrmEmailMessageDTO) =>
  `${message.fromEmail} ${message.toEmails.join(' ')} ${directionLabel(message.direction)}`

function CrmEmailMessagesSection({ workspaceId }: { workspaceId: string }) {
  const messagesQuery = useCrmEmailMessages(workspaceId)
  const { data: messages, isLoading, refetch } = messagesQuery
  const tableState = queryTableState(messagesQuery)
  const items = useMemo(() => messages ?? [], [messages])
  const { search, setSearch, filtered } = useRecordSearch(
    items,
    messageSearchText,
  )
  const deleteMessage = useDeleteCrmEmailMessage(workspaceId)
  const canDelete = useCan('email', 'DELETE')
  const [removing, setRemoving] = useState<CrmEmailMessageDTO | null>(null)

  async function handleDelete(messageId: string) {
    try {
      await deleteMessage.mutateAsync(messageId)
      notify.success('Registro removido')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className={TABLE_FRAME}>
        <CrmRecordTable
          title='E-mails registrados'
          total={items.length}
          rows={filtered}
          columns={MESSAGE_COLUMNS}
          rowLabel={(message) => message.fromEmail}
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
          searchPlaceholder='Buscar e-mails'
          primary={<CreateMessageDialog workspaceId={workspaceId} />}
          isLoading={isLoading}
          emptyLabel='Nenhum e-mail registrado'
          error={tableState.error}
          retrying={tableState.retrying}
          onRetry={() => void refetch()}
          tourAnchors={CRM_TABLE_TOUR_ANCHORS}
        />
      </div>
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title='Remover este e-mail?'
        description='O registro do e-mail sai do CRM. Não é possível desfazer.'
        confirmLabel='Remover'
        onConfirm={() => (removing ? handleDelete(removing.id) : undefined)}
      />
    </div>
  )
}

function CreateMessageDialog({ workspaceId }: { workspaceId: string }) {
  const canCreate = useCan('email', 'CREATE')
  const [open, setOpen] = useState(false)
  const [direction, setDirection] = useState<CrmMailDirectionDTO>('OUTBOUND')
  const [fromEmail, setFromEmail] = useState('')
  const [toEmail, setToEmail] = useState('')
  const createMessage = useCreateCrmEmailMessage(workspaceId)

  function handleClose() {
    setOpen(false)
    setFromEmail('')
    setToEmail('')
    createMessage.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await createMessage.mutateAsync({
        direction,
        fromEmail,
        toEmails: toEmail ? [toEmail] : [],
        sentAt: new Date().toISOString(),
      })
      notify.success('E-mail registrado')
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
          <Button
            variant='default'
            disabled={!canCreate}
            title={
              canCreate
                ? undefined
                : 'Você não tem permissão para adicionar registros de e-mail'
            }
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Registrar e-mail
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
          <FieldGroup>
            <Field>
              <Select
                items={[
                  { value: 'OUTBOUND', label: 'Enviado' },
                  { value: 'INBOUND', label: 'Recebido' },
                ]}
                value={direction}
                onValueChange={(value) =>
                  setDirection(value as CrmMailDirectionDTO)
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value='OUTBOUND'>Enviado</SelectItem>
                    <SelectItem value='INBOUND'>Recebido</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <Input
                placeholder='De'
                type='email'
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Input
                placeholder='Para'
                type='email'
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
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
              disabled={createMessage.isPending || !fromEmail}
            >
              {createMessage.isPending ? 'Salvando...' : 'Registrar'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const EVENT_COLUMNS: RecordColumn<CrmCalendarEventDTO>[] = [
  {
    key: 'title',
    header: 'Título',
    cell: (event) => (
      <>
        {event.title}
        {event.kind === 'DEMO' ? (
          <span className='ml-2 rounded-full bg-blue-500/15 px-2 py-0.5 text-blue-600 text-xs'>
            {event.status === 'CANCELED'
              ? 'Demonstração cancelada'
              : event.status === 'DONE'
                ? 'Demonstração concluída'
                : 'Demonstração'}
          </span>
        ) : null}
      </>
    ),
    sortValue: (event) => event.title,
  },
  {
    key: 'startsAt',
    header: 'Início',
    cell: (event) => new Date(event.startsAt).toLocaleString(),
    sortValue: (event) => new Date(event.startsAt),
  },
  {
    key: 'endsAt',
    header: 'Fim',
    cell: (event) => new Date(event.endsAt).toLocaleString(),
    sortValue: (event) => new Date(event.endsAt),
  },
]

const eventSearchText = (event: CrmCalendarEventDTO) => event.title

function CrmCalendarEventsSection({ workspaceId }: { workspaceId: string }) {
  const eventsQuery = useCrmCalendarEvents(workspaceId)
  const { data: events, isLoading, refetch } = eventsQuery
  const tableState = queryTableState(eventsQuery)
  const items = useMemo(() => events ?? [], [events])
  const { search, setSearch, filtered } = useRecordSearch(
    items,
    eventSearchText,
  )
  const deleteEvent = useDeleteCrmCalendarEvent(workspaceId)
  const canDelete = useCan('email', 'DELETE')
  const [removing, setRemoving] = useState<CrmCalendarEventDTO | null>(null)

  async function handleDelete(eventId: string) {
    try {
      await deleteEvent.mutateAsync(eventId)
      notify.success('Evento removido')
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <div className={TABLE_FRAME}>
        <CrmRecordTable
          title='Agenda'
          total={items.length}
          rows={filtered}
          columns={EVENT_COLUMNS}
          rowLabel={(event) => event.title}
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
          searchPlaceholder='Buscar eventos'
          primary={<CreateEventDialog workspaceId={workspaceId} />}
          isLoading={isLoading}
          emptyLabel='Nenhum evento'
          error={tableState.error}
          retrying={tableState.retrying}
          onRetry={() => void refetch()}
          tourAnchors={CRM_TABLE_TOUR_ANCHORS}
        />
      </div>
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title='Remover este evento?'
        description='O evento sai do calendário do CRM. Não é possível desfazer.'
        confirmLabel='Remover'
        onConfirm={() => (removing ? handleDelete(removing.id) : undefined)}
      />
    </div>
  )
}

function CreateEventDialog({ workspaceId }: { workspaceId: string }) {
  const canCreate = useCan('email', 'CREATE')
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const createEvent = useCreateCrmCalendarEvent(workspaceId)

  function handleClose() {
    setOpen(false)
    setTitle('')
    setStartsAt('')
    setEndsAt('')
    createEvent.reset()
  }

  async function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await createEvent.mutateAsync({
        title,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
      })
      notify.success('Evento criado')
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
          <Button
            variant='default'
            disabled={!canCreate}
            title={
              canCreate
                ? undefined
                : 'Você não tem permissão para adicionar registros de e-mail'
            }
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Novo evento
          </Button>
        }
      />
      <DialogContent className='w-full sm:max-w-md'>
        <form onSubmit={handleSubmit} className='flex flex-col gap-4 p-4'>
          <FieldGroup>
            <Field>
              <Input
                placeholder='Título'
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Input
                type='datetime-local'
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </Field>
            <Field>
              <Input
                type='datetime-local'
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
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
              disabled={createEvent.isPending || !title || !startsAt || !endsAt}
            >
              {createEvent.isPending ? 'Criando...' : 'Criar evento'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
