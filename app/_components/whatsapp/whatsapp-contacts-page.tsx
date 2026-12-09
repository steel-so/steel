'use client'

import { RefreshIcon } from '@hugeicons-pro/core-stroke-rounded'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { type FormEvent, useEffect, useState } from 'react'
import { CustomerLinkPanel } from '@/app/_components/customer-link/customer-link-panel'
import {
  contactRecordPhone,
  contactRecordTitle,
} from '@/app/_components/whatsapp/whatsapp-contact-label'
import {
  useCan,
  useIsPrivileged,
} from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhoneInput } from '@/components/ui/phone-input'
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
import { notify } from '@/lib/notify'
import { useDebouncedValue } from '@/src/hooks/use-global-search'
import {
  useCreateWhatsAppContact,
  useDeleteWhatsAppContact,
  useSetWhatsAppContactBroadcastOptOut,
  useSyncWhatsAppContactAvatar,
  useSyncWhatsAppPhonebook,
  useUpdateWhatsAppContact,
  useWhatsAppContactFields,
  useWhatsAppContacts,
  type WhatsAppCheckFilter,
} from '@/src/hooks/use-whatsapp-contacts'
import { formatCustomFieldValue } from '@/src/lib/custom-field-value'
import type {
  WhatsAppContactDTO,
  WhatsAppContactFieldDTO,
} from '@/types/whatsapp-contact'
import {
  type ContactFieldFormValues,
  ContactFieldInputs,
  contactFieldsToForm,
  contactFieldsToPayload,
} from './contact-field-inputs'
import { WhatsappNumberBadge } from './number-validation/whatsapp-number-badge'
import { WhatsappNumberValidationDialog } from './number-validation/whatsapp-number-validation-dialog'
import { TableQueryStateRow } from './query-error-state'
import { WhatsAppContactImportDialog } from './whatsapp-contact-import-dialog'
import { ZapPageTitle } from './zap-page-title'

type CheckFilterValue = 'ALL' | WhatsAppCheckFilter

const CHECK_FILTER_ITEMS: { value: CheckFilterValue; label: string }[] = [
  { value: 'ALL', label: 'Todos os números' },
  { value: 'yes', label: 'Tem WhatsApp' },
  { value: 'no', label: 'Sem WhatsApp' },
  { value: 'unknown', label: 'Não verificados' },
]

interface ContactFormState {
  waId: string
  name: string
  avatarUrl: string
  description: string
}

const EMPTY_FORM: ContactFormState = {
  waId: '',
  name: '',
  avatarUrl: '',
  description: '',
}

function ContactFormFields({
  form,
  onChange,
  lockWaId,
  fields,
  customValues,
  onCustomChange,
}: {
  form: ContactFormState
  onChange: (form: ContactFormState) => void
  lockWaId?: boolean
  fields: WhatsAppContactFieldDTO[]
  customValues: ContactFieldFormValues
  onCustomChange: (values: ContactFieldFormValues) => void
}) {
  return (
    <div className='space-y-3'>
      <div className='space-y-1.5'>
        <Label htmlFor='contactWaId'>Número (DDD + número)</Label>
        <PhoneInput
          id='contactWaId'
          required
          disabled={lockWaId}
          value={form.waId}
          onValueChange={(waId) => onChange({ ...form, waId })}
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor='contactName'>Nome</Label>
        <Input
          id='contactName'
          value={form.name}
          onChange={(event) => onChange({ ...form, name: event.target.value })}
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor='contactAvatarUrl'>Foto (URL)</Label>
        <Input
          id='contactAvatarUrl'
          placeholder='https://...'
          value={form.avatarUrl}
          onChange={(event) =>
            onChange({ ...form, avatarUrl: event.target.value })
          }
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor='contactDescription'>Descrição / recado</Label>
        <Textarea
          id='contactDescription'
          rows={3}
          placeholder='Notas sobre este contato...'
          value={form.description}
          onChange={(event) =>
            onChange({ ...form, description: event.target.value })
          }
        />
      </div>
      <ContactFieldInputs
        fields={fields}
        values={customValues}
        onChange={onCustomChange}
      />
    </div>
  )
}

function CreateContactDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM)
  const [customValues, setCustomValues] = useState<ContactFieldFormValues>({})
  const fields = useWhatsAppContactFields(workspaceId).data ?? []
  const createContact = useCreateWhatsAppContact(workspaceId)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    createContact.mutate(
      {
        waId: form.waId,
        name: form.name || undefined,
        avatarUrl: form.avatarUrl || undefined,
        description: form.description || undefined,
        ...(fields.length > 0
          ? { customFields: contactFieldsToPayload(fields, customValues) }
          : {}),
      },
      {
        onSuccess: () => {
          notify.success('Contato cadastrado')
          setForm(EMPTY_FORM)
          setCustomValues({})
          setOpen(false)
        },
        onError: (error) => notify.error(error, 'Não foi possível cadastrar'),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size='sm'>Novo contato</Button>} />
      <DialogContent className='max-h-[90vh] max-w-sm overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>Novo contato</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className='space-y-3'>
          <ContactFormFields
            form={form}
            onChange={setForm}
            fields={fields}
            customValues={customValues}
            onCustomChange={setCustomValues}
          />
          <DialogFooter>
            <Button type='submit' disabled={createContact.isPending}>
              {createContact.isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EditContactDialog({
  workspaceId,
  contact,
  open,
  onOpenChange,
}: {
  workspaceId: string
  contact: WhatsAppContactDTO
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [form, setForm] = useState<ContactFormState>({
    waId: contact.waId,
    name: contact.name ?? '',
    avatarUrl: contact.avatarUrl ?? '',
    description: contact.description ?? '',
  })
  const fields = useWhatsAppContactFields(workspaceId).data ?? []
  const [customValues, setCustomValues] = useState<ContactFieldFormValues>({})
  const [customReady, setCustomReady] = useState(false)
  // The definitions arrive after the dialog opens: fill the inputs once.
  useEffect(() => {
    if (customReady || fields.length === 0) return
    setCustomValues(contactFieldsToForm(fields, contact.customFields))
    setCustomReady(true)
  }, [fields, contact.customFields, customReady])
  const updateContact = useUpdateWhatsAppContact(workspaceId, contact.id)
  // Linking to a CRM person edits the CRM side too (ADR 0066).
  const canLinkCrm = useCan('people', 'EDIT')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    // Campos esvaziados vão como null para limpar o valor salvo.
    updateContact.mutate(
      {
        name: form.name.trim() || null,
        avatarUrl: form.avatarUrl.trim() || null,
        description: form.description.trim() || null,
        ...(fields.length > 0
          ? { customFields: contactFieldsToPayload(fields, customValues) }
          : {}),
      },
      {
        onSuccess: () => {
          notify.success('Contato atualizado')
          onOpenChange(false)
        },
        onError: (error) => notify.error(error, 'Não foi possível atualizar'),
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[90vh] max-w-sm overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>Editar contato</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className='space-y-3'>
          <ContactFormFields
            form={form}
            onChange={setForm}
            lockWaId
            fields={fields}
            customValues={customValues}
            onCustomChange={setCustomValues}
          />
          <DialogFooter>
            <Button type='submit' disabled={updateContact.isPending}>
              {updateContact.isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
        {canLinkCrm ? (
          <CustomerLinkPanel
            workspaceId={workspaceId}
            kind='whatsapp-contact'
            id={contact.id}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

const OPT_OUT_SOURCE_LABEL: Record<'KEYWORD' | 'ADMIN' | 'AI', string> = {
  KEYWORD: 'pediu pelo WhatsApp (SAIR/PARAR/STOP/DESCADASTRAR)',
  ADMIN: 'registrado por um administrador',
  AI: 'pediu à IA de uma campanha',
}

function BroadcastOptOutBadge({ contact }: { contact: WhatsAppContactDTO }) {
  if (!contact.broadcastOptedOutAt) {
    return <Badge variant='outline'>Recebe</Badge>
  }
  const when = format(new Date(contact.broadcastOptedOutAt), 'dd/MM/yyyy', {
    locale: ptBR,
  })
  const how = contact.broadcastOptOutSource
    ? OPT_OUT_SOURCE_LABEL[contact.broadcastOptOutSource]
    : ''
  return (
    <Badge
      variant='outline'
      className='border-amber-500/40 bg-amber-500/10 text-amber-700'
      title={`Descadastrado em ${when}${how ? ` — ${how}` : ''}`}
    >
      Descadastrado
    </Badge>
  )
}

/**
 * Descadastrar/reinscrever um contato nas transmissões (LGPD). Reinscrever
 * só é permitido quando o próprio contato pediu explicitamente para voltar a
 * receber — o admin precisa confirmar isso, e o evento é auditado.
 */
function BroadcastOptOutDialog({
  workspaceId,
  contact,
  onClose,
}: {
  workspaceId: string
  contact: WhatsAppContactDTO | null
  onClose: () => void
}) {
  const [contactRequested, setContactRequested] = useState(false)
  const setOptOut = useSetWhatsAppContactBroadcastOptOut(workspaceId)
  const resubscribe = Boolean(contact?.broadcastOptedOutAt)
  const label = contact ? contactRecordTitle(contact) : undefined

  function close() {
    setContactRequested(false)
    onClose()
  }

  return (
    <AlertDialog
      open={contact !== null}
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {resubscribe
              ? 'Reinscrever nas transmissões'
              : 'Descadastrar das transmissões'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {resubscribe
              ? `${label} pediu para não receber transmissões. Só reinscreva se o próprio contato solicitou explicitamente voltar a receber (LGPD). A ação fica registrada na auditoria.`
              : `${label} deixará de receber listas de transmissão. Conversas individuais não são afetadas.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {resubscribe ? (
          <label
            htmlFor='optout-contact-requested'
            className='flex items-start gap-2 text-sm'
          >
            <Checkbox
              id='optout-contact-requested'
              checked={contactRequested}
              onCheckedChange={(checked) =>
                setContactRequested(checked === true)
              }
            />
            <span>O contato pediu explicitamente para voltar a receber</span>
          </label>
        ) : null}
        <p className='text-muted-foreground text-xs'>
          Somente administradores podem alterar esta opção.
        </p>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={setOptOut.isPending}>
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            variant={resubscribe ? 'default' : 'destructive'}
            disabled={setOptOut.isPending || (resubscribe && !contactRequested)}
            onClick={() => {
              if (!contact) return
              setOptOut.mutate(
                {
                  contactId: contact.id,
                  optedOut: !resubscribe,
                  ...(resubscribe ? { contactRequested: true } : {}),
                },
                {
                  onSuccess: () => {
                    notify.success(
                      resubscribe
                        ? 'Contato reinscrito nas transmissões'
                        : 'Contato descadastrado das transmissões',
                    )
                    close()
                  },
                  onError: (error) =>
                    notify.error(error, 'Não foi possível atualizar'),
                },
              )
            }}
          >
            {setOptOut.isPending
              ? 'Salvando...'
              : resubscribe
                ? 'Reinscrever'
                : 'Descadastrar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function WhatsappContactsPage({ workspaceId }: { workspaceId: string }) {
  const [search, setSearch] = useState('')
  // Deep link from the global search (`?q=<waId>`): pre-fills the filter.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q')
    if (q) setSearch(q)
  }, [])
  const [editingContact, setEditingContact] =
    useState<WhatsAppContactDTO | null>(null)
  const [deletingContact, setDeletingContact] =
    useState<WhatsAppContactDTO | null>(null)
  const [optOutContact, setOptOutContact] = useState<WhatsAppContactDTO | null>(
    null,
  )
  const [checkFilter, setCheckFilter] = useState<CheckFilterValue>('ALL')
  const [validateOpen, setValidateOpen] = useState(false)
  const debouncedSearch = useDebouncedValue(search, 300)
  const contacts = useWhatsAppContacts(
    workspaceId,
    debouncedSearch,
    checkFilter === 'ALL' ? undefined : checkFilter,
  )
  const fields = useWhatsAppContactFields(workspaceId).data ?? []
  const deleteContact = useDeleteWhatsAppContact(workspaceId)
  const canDelete = useCan('contacts', 'DELETE')
  const canCreate = useCan('contacts', 'CREATE')
  const canEdit = useCan('contacts', 'EDIT')
  // With a search or filter on, validate what is on screen; otherwise everyone.
  const narrowed = debouncedSearch.trim() !== '' || checkFilter !== 'ALL'
  const [importOpen, setImportOpen] = useState(false)
  // Opt-out de transmissões é só OWNER/ADMIN (assertModulePrivileged).
  const canManageOptOut = useIsPrivileged()
  const syncAvatar = useSyncWhatsAppContactAvatar(workspaceId)
  const syncPhonebook = useSyncWhatsAppPhonebook(workspaceId)

  return (
    <div className='space-y-4'>
      <ZapPageTitle title='Contatos'>
        Quem fala com o workspace pelo WhatsApp: cadastre, importe e valide os
        números.
      </ZapPageTitle>
      <div className='flex flex-wrap items-center gap-3'>
        <Input
          placeholder='Buscar contato'
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className='min-w-40 max-w-xs flex-1'
        />
        <Select
          items={CHECK_FILTER_ITEMS}
          value={checkFilter}
          onValueChange={(value) =>
            setCheckFilter((value as CheckFilterValue | null) ?? 'ALL')
          }
        >
          <SelectTrigger aria-label='Filtrar por WhatsApp' className='w-48'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {CHECK_FILTER_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <div className='flex flex-wrap items-center gap-2 sm:ml-auto'>
          {canEdit ? (
            <Button
              size='sm'
              variant='outline'
              disabled={narrowed && (contacts.data ?? []).length === 0}
              onClick={() => setValidateOpen(true)}
            >
              Validar números
            </Button>
          ) : null}
          {canCreate ? (
            <Button
              size='sm'
              variant='outline'
              disabled={syncPhonebook.isPending}
              onClick={() =>
                syncPhonebook.mutate(undefined, {
                  onSuccess: (result) =>
                    notify.success(
                      `Agenda sincronizada: ${result.created} novos, ${result.updated} atualizados`,
                    ),
                  onError: (error) =>
                    notify.error(
                      error,
                      'Não foi possível sincronizar a agenda',
                    ),
                })
              }
            >
              {syncPhonebook.isPending
                ? 'Sincronizando…'
                : 'Sincronizar agenda'}
            </Button>
          ) : null}
          {canCreate ? (
            <Button
              size='sm'
              variant='outline'
              onClick={() => setImportOpen(true)}
            >
              Importar planilha
            </Button>
          ) : null}
          <CreateContactDialog workspaceId={workspaceId} />
        </div>
        <WhatsAppContactImportDialog
          workspaceId={workspaceId}
          open={importOpen}
          onOpenChange={setImportOpen}
        />
        <WhatsappNumberValidationDialog
          workspaceId={workspaceId}
          open={validateOpen}
          onOpenChange={setValidateOpen}
          source={
            narrowed
              ? {
                  scope: 'CONTACTS',
                  contactIds: (contacts.data ?? []).map(
                    (contact) => contact.id,
                  ),
                }
              : { scope: 'CONTACTS', all: true }
          }
          subject={narrowed ? 'a lista filtrada' : 'todos os contatos'}
        />
      </div>

      <div className='max-h-[calc(100vh-16rem)] w-full max-w-full overflow-auto rounded-lg border border-border'>
        <Table containerClassName='overflow-x-visible'>
          <TableHeader className='sticky top-0 z-10 bg-card/85 backdrop-blur-md'>
            <TableRow>
              <TableHead className='w-10' />
              <TableHead>Nome</TableHead>
              <TableHead>Número</TableHead>
              <TableHead>WhatsApp</TableHead>
              <TableHead>Descrição</TableHead>
              {fields.map((field) => (
                <TableHead key={field.id}>{field.label}</TableHead>
              ))}
              <TableHead>Conversas</TableHead>
              <TableHead>Transmissões</TableHead>
              <TableHead>Cadastrado em</TableHead>
              <TableHead className='w-56' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(contacts.data ?? []).map((contact) => (
              <TableRow key={contact.id}>
                <TableCell>
                  <div className='group relative w-fit'>
                    <Avatar className='size-8'>
                      <AvatarImage src={contact.avatarUrl ?? undefined} />
                      <AvatarFallback className='text-xs'>
                        {contactRecordTitle(contact).slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <button
                      type='button'
                      aria-label='Buscar foto de perfil'
                      disabled={syncAvatar.isPending}
                      className='absolute inset-0 flex items-center justify-center rounded-full bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-100'
                      onClick={() =>
                        syncAvatar.mutate(contact.id, {
                          onSuccess: () => notify.success('Foto atualizada'),
                          onError: (error) =>
                            notify.error(
                              error,
                              'Não foi possível buscar a foto (exige conexão Z-API)',
                            ),
                        })
                      }
                    >
                      <SteelIcon
                        icon={RefreshIcon}
                        size={14}
                        className='text-white'
                      />
                    </button>
                  </div>
                </TableCell>
                <TableCell>
                  <span className='inline-flex items-center gap-1.5'>
                    {contact.name ?? '—'}
                    {contact.blocked ? (
                      <Badge
                        variant='destructive'
                        title='Bloqueado em pelo menos um número do WhatsApp'
                      >
                        Bloqueado
                      </Badge>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>{contactRecordPhone(contact)}</TableCell>
                <TableCell>
                  <WhatsappNumberBadge
                    hasWhatsapp={contact.hasWhatsapp}
                    checkedAt={contact.whatsappCheckedAt}
                  />
                </TableCell>
                <TableCell
                  className='max-w-56 truncate text-muted-foreground'
                  title={contact.description ?? undefined}
                >
                  {contact.description ?? '—'}
                </TableCell>
                {fields.map((field) => (
                  <TableCell key={field.id} className='whitespace-nowrap'>
                    {formatCustomFieldValue(
                      field.type,
                      contact.customFields?.[field.id],
                    ) || '—'}
                  </TableCell>
                ))}
                <TableCell>
                  <Badge variant='secondary'>{contact.conversationCount}</Badge>
                </TableCell>
                <TableCell>
                  <BroadcastOptOutBadge contact={contact} />
                </TableCell>
                <TableCell className='text-muted-foreground text-xs'>
                  {format(new Date(contact.createdAt), 'dd/MM/yyyy', {
                    locale: ptBR,
                  })}
                </TableCell>
                <TableCell>
                  <div className='flex justify-end gap-1.5'>
                    {canManageOptOut && (
                      <Button
                        size='xs'
                        variant='ghost'
                        onClick={() => setOptOutContact(contact)}
                      >
                        {contact.broadcastOptedOutAt
                          ? 'Reinscrever'
                          : 'Descadastrar'}
                      </Button>
                    )}
                    <Button
                      size='xs'
                      variant='outline'
                      onClick={() => setEditingContact(contact)}
                    >
                      Editar
                    </Button>
                    {canDelete ? (
                      <Button
                        size='xs'
                        variant='destructive'
                        onClick={() => setDeletingContact(contact)}
                      >
                        Remover
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            <TableQueryStateRow
              query={contacts}
              colSpan={9 + fields.length}
              fallback='Não foi possível carregar os contatos.'
            />
            {contacts.data?.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={9 + fields.length}
                  className='text-muted-foreground text-sm'
                >
                  {debouncedSearch.trim() || checkFilter !== 'ALL'
                    ? 'Nenhum contato encontrado com esse filtro.'
                    : 'Nenhum contato cadastrado.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {editingContact && (
        <EditContactDialog
          workspaceId={workspaceId}
          contact={editingContact}
          open={Boolean(editingContact)}
          onOpenChange={(open) => {
            if (!open) setEditingContact(null)
          }}
        />
      )}

      <BroadcastOptOutDialog
        workspaceId={workspaceId}
        contact={optOutContact}
        onClose={() => setOptOutContact(null)}
      />

      <AlertDialog
        open={deletingContact !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingContact(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover contato</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingContact ? contactRecordTitle(deletingContact) : ''} será
              removido da lista de contatos. Conversas já existentes não são
              afetadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteContact.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              disabled={deleteContact.isPending}
              onClick={() => {
                if (!deletingContact) return
                deleteContact.mutate(deletingContact.id, {
                  onSuccess: () => {
                    notify.success('Contato removido')
                    setDeletingContact(null)
                  },
                  onError: (error) =>
                    notify.error(error, 'Não foi possível remover'),
                })
              }}
            >
              {deleteContact.isPending ? 'Removendo...' : 'Remover'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
