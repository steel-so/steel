'use client'

import {
  Delete02Icon,
  Search01Icon,
  SentIcon,
  UserAdd01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { PublishChecklist } from '@/app/_components/canvas/checklist/publish-checklist'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhoneInput } from '@/components/ui/phone-input'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type DocumentRecipientBody,
  type SendDocumentBody,
  useSendDocument,
} from '@/src/hooks/use-documents'
import type { PublishCheckItem } from '@/src/lib/canvas/checklist'
import { SendDocumentSchema } from '@/src/schemas/document.schema'
import type { CrmLeadDTO } from '@/types/crm-lead'
import type { CrmPersonDTO } from '@/types/crm-person'
import type {
  DocumentDeliveryDTO,
  DocumentDTO,
  DocumentRecipientDTO,
  DocumentSendResultDTO,
} from '@/types/document'
import { CopyLinkButton } from './copy-link-button'
import {
  fromDateInputValue,
  RECIPIENT_CHANNEL_LABELS,
  RECIPIENT_ROLE_LABELS,
  toDateInputValue,
} from './documents-tone'
import { OptionSelect } from './option-select'

type Role = DocumentRecipientDTO['role']

interface RecipientRow {
  key: number
  name: string
  email: string
  phone: string
  personId?: string
  role: Role
}

const ROLE_OPTIONS = (['APPROVER', 'VIEWER'] as const).map((value) => ({
  value,
  label: RECIPIENT_ROLE_LABELS[value],
}))

const MAX_MATCHES = 6

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** A CRM person or lead the sender can pick as a recipient. */
type Contact = {
  /** Unique across kinds (`person:<id>` / `lead:<id>`). */
  key: string
  /** Only people link back to the CRM record of the recipient. */
  personId?: string
  kind: 'person' | 'lead'
  name: string
  emails: string[]
  phones: string[]
  company: string | null
}

function contactFromPerson(person: CrmPersonDTO): Contact {
  return {
    key: `person:${person.id}`,
    personId: person.id,
    kind: 'person',
    name: person.name,
    emails: person.emails,
    phones: person.phones,
    company: null,
  }
}

function contactFromLead(lead: CrmLeadDTO): Contact {
  return {
    key: `lead:${lead.id}`,
    kind: 'lead',
    name: lead.name,
    emails: lead.emails ?? [],
    phones: lead.phones ?? [],
    company: lead.company ?? null,
  }
}

function digitsOf(value: string): string {
  return value.replace(/\D/g, '')
}

function matchesContact(contact: Contact, query: string): boolean {
  const needle = normalize(query)
  const digits = digitsOf(query)
  if (normalize(contact.name).includes(needle)) return true
  if (contact.company && normalize(contact.company).includes(needle)) {
    return true
  }
  if (contact.emails.some((email) => normalize(email).includes(needle))) {
    return true
  }
  return (
    digits.length >= 3 &&
    contact.phones.some((phone) => digitsOf(phone).includes(digits))
  )
}

/** Both the e-mail and the phone the contact has (empty stays empty). */
function rowFromContact(contact: Contact, key: number): RecipientRow {
  const email = contact.emails[0] ?? ''
  const phone = contact.phones[0] ?? ''
  return {
    key,
    name: contact.name,
    email,
    phone,
    personId: contact.personId,
    role: 'APPROVER',
  }
}

function toBody(row: RecipientRow): DocumentRecipientBody {
  return {
    name: row.name.trim(),
    email: row.email.trim() || undefined,
    phone: row.phone.trim() || undefined,
    personId: row.personId,
    role: row.role,
  }
}

function PersonPicker({
  workspaceId,
  exclude,
  onPick,
}: {
  workspaceId: string
  exclude: Set<string>
  onPick: (contact: Contact) => void
}) {
  const id = useId()
  const people = useCrmResourceList<CrmPersonDTO>(workspaceId, 'people')
  const leads = useCrmResourceList<CrmLeadDTO>(workspaceId, 'leads')
  const isLoading = people.isLoading || leads.isLoading
  const [query, setQuery] = useState('')
  const contacts = useMemo(
    () => [
      ...people.items.map(contactFromPerson),
      ...leads.items.map(contactFromLead),
    ],
    [people.items, leads.items],
  )
  const matches = useMemo(() => {
    const trimmed = query.trim()
    if (!trimmed) return []
    return contacts
      .filter((contact) => !contact.personId || !exclude.has(contact.personId))
      .filter((contact) => matchesContact(contact, trimmed))
      .slice(0, MAX_MATCHES)
  }, [contacts, query, exclude])

  return (
    <div className='relative'>
      <Label htmlFor={`${id}-q`} className='sr-only'>
        Buscar pessoa ou lead do CRM
      </Label>
      <SteelIcon
        icon={Search01Icon}
        className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground'
      />
      <Input
        id={`${id}-q`}
        type='search'
        value={query}
        autoComplete='off'
        onChange={(event) => setQuery(event.target.value)}
        placeholder={
          isLoading ? 'Carregando contatos…' : 'Buscar pessoa ou lead do CRM…'
        }
        className='pl-8'
      />
      {query.trim() ? (
        <ul
          aria-label='Contatos encontrados'
          className='absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md'
        >
          {matches.length === 0 ? (
            <li className='px-2 py-1.5 text-muted-foreground text-sm'>
              Ninguém encontrado. Adicione manualmente abaixo.
            </li>
          ) : (
            matches.map((contact) => (
              <li key={contact.key}>
                <button
                  type='button'
                  onClick={() => {
                    onPick(contact)
                    setQuery('')
                  }}
                  className='flex w-full min-w-0 flex-col rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none'
                >
                  <span className='truncate font-medium text-sm'>
                    {contact.name}
                    {contact.kind === 'lead' ? ' · Lead' : ''}
                  </span>
                  <span className='truncate text-muted-foreground text-xs'>
                    {contact.emails[0] ?? contact.phones[0] ?? 'Sem contato'}
                    {contact.company ? ` · ${contact.company}` : ''}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  )
}

function RecipientEditor({
  row,
  onChange,
  onRemove,
}: {
  row: RecipientRow
  onChange: (patch: Partial<RecipientRow>) => void
  onRemove: () => void
}) {
  const id = useId()
  return (
    <li
      data-testid='send-recipient'
      className='grid gap-2 rounded-lg border p-3 sm:grid-cols-2'
    >
      <div className='grid gap-1 sm:col-span-2'>
        <div className='flex items-center justify-between gap-2'>
          <Label htmlFor={`${id}-name`}>Nome</Label>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            onClick={onRemove}
            aria-label={`Remover ${row.name || 'destinatário'}`}
          >
            <SteelIcon icon={Delete02Icon} />
          </Button>
        </div>
        <Input
          id={`${id}-name`}
          value={row.name}
          maxLength={200}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-email`}>E-mail</Label>
        <Input
          id={`${id}-email`}
          type='email'
          value={row.email}
          maxLength={320}
          onChange={(event) => onChange({ email: event.target.value })}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-phone`}>WhatsApp</Label>
        <PhoneInput
          id={`${id}-phone`}
          value={row.phone}
          maxLength={20}
          placeholder='(11) 98888-7777'
          onValueChange={(phone) => onChange({ phone })}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-role`}>Papel</Label>
        <OptionSelect
          id={`${id}-role`}
          value={row.role}
          options={ROLE_OPTIONS}
          onChange={(value) => onChange({ role: value as Role })}
        />
      </div>
      <p className='text-muted-foreground text-xs sm:col-span-2'>
        {row.email && row.phone
          ? 'Será enviado por e-mail e por WhatsApp. No WhatsApp oficial (Meta), só vai se o contato tiver escrito nas últimas 24 horas.'
          : row.phone
            ? 'Será enviado por WhatsApp. No WhatsApp oficial (Meta), só vai se o contato tiver escrito nas últimas 24 horas.'
            : row.email
              ? 'Será enviado por e-mail.'
              : 'Preencha o e-mail e/ou o WhatsApp. Sem nenhum, fica só o link pessoal.'}
      </p>
    </li>
  )
}

function SentLinks({
  document,
  deliveries = [],
}: {
  document: DocumentDTO
  deliveries?: DocumentDeliveryDTO[]
}) {
  return (
    <div className='grid gap-3'>
      <div className='grid gap-1.5 rounded-lg border bg-muted/30 p-3'>
        <span className='font-medium text-sm'>Link geral</span>
        <span className='text-muted-foreground text-xs'>
          Para colar onde quiser. Cada leitura aparece como visitante.
        </span>
        <div className='flex min-w-0 items-center gap-2'>
          <code className='min-w-0 flex-1 truncate rounded bg-background px-2 py-1 text-xs'>
            {document.publicUrl}
          </code>
          <CopyLinkButton url={document.publicUrl} iconOnly />
        </div>
      </div>
      {document.recipients.length > 0 ? (
        <ul aria-label='Links pessoais' className='grid gap-2'>
          {document.recipients.map((recipient) => {
            // Why the document went as a link when e-mail/WhatsApp was asked
            // (e.g. the contact opted out of WhatsApp messages).
            const delivery = deliveries.find(
              (item) => item.recipientId === recipient.id,
            )
            const note = delivery?.message
            const attempts = delivery?.attempts ?? []
            return (
              <li
                key={recipient.id}
                className='flex min-w-0 items-center gap-2 rounded-lg border p-2.5'
              >
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium text-sm'>
                    {recipient.name}
                  </span>
                  <span className='block truncate text-muted-foreground text-xs'>
                    {RECIPIENT_ROLE_LABELS[recipient.role]} ·{' '}
                    {RECIPIENT_CHANNEL_LABELS[recipient.channel]}
                  </span>
                  {attempts.length > 1
                    ? attempts.map((attempt) => (
                        <span
                          key={attempt.channel}
                          className='block text-muted-foreground text-xs'
                        >
                          {RECIPIENT_CHANNEL_LABELS[attempt.channel]}:{' '}
                          {attempt.delivered ? 'enviado' : 'não enviado'}
                        </span>
                      ))
                    : null}
                  {note ? (
                    <span className='mt-0.5 block text-foreground text-xs'>
                      {note}
                    </span>
                  ) : null}
                </span>
                <CopyLinkButton
                  url={recipient.url}
                  label={`Copiar link de ${recipient.name}`}
                  iconOnly
                />
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}

/**
 * "Enviar" / "Atualizar versão": freezes the current draft as a new version
 * and delivers it — recipients picked from CRM people or typed (role
 * Aprovador/Leitor, channel link, e-mail or WhatsApp), a message and the
 * validity. Shows the generic and personal links after sending.
 */
export function SendDocumentDialog({
  workspaceId,
  document,
  open,
  onOpenChange,
  beforeSend,
  onSent,
  checks = [],
  onPickCheck,
}: {
  workspaceId: string
  document: DocumentDTO
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Runs before sending (the editor saves pending changes); false aborts. */
  beforeSend?: () => Promise<boolean>
  onSent?: (document: DocumentDTO) => void
  /** Pre-send checks of the content: errors block, warnings only warn. */
  checks?: PublishCheckItem[]
  /** Called when a check that points to a block is clicked. */
  onPickCheck?: (item: PublishCheckItem) => void
}) {
  const id = useId()
  const send = useSendDocument(workspaceId, document.id)
  const nextKey = useRef(1)
  const [rows, setRows] = useState<RecipientRow[]>([])
  const [message, setMessage] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [sent, setSent] = useState<DocumentSendResultDTO | null>(null)
  const update = Boolean(document.currentVersion)
  const blocked = checks.some((item) => item.level === 'error')

  // Fresh form each time it opens; a new document suggests its contact.
  useEffect(() => {
    if (!open) return
    setSent(null)
    setMessage('')
    setValidUntil(toDateInputValue(document.validUntil))
    const linked = document.person
    const alreadySent = document.recipients.some(
      (recipient) => recipient.name === linked?.name,
    )
    setRows(
      linked && !alreadySent
        ? [
            {
              key: nextKey.current++,
              name: linked.name,
              email: '',
              phone: '',
              personId: linked.id,
              role: 'APPROVER',
            },
          ]
        : [],
    )
  }, [open])

  const picked = useMemo(() => {
    const ids = new Set<string>()
    for (const row of rows) {
      if (row.personId) ids.add(row.personId)
    }
    return ids
  }, [rows])

  function patchRow(key: number, patch: Partial<RecipientRow>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }

  function addManual() {
    setRows((current) => [
      ...current,
      {
        key: nextKey.current++,
        name: '',
        email: '',
        phone: '',
        role: 'APPROVER',
      },
    ])
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (blocked) {
      notify.error('Corrija os itens que impedem o envio antes de enviar.')
      return
    }
    const body: SendDocumentBody = {
      recipients: rows.map(toBody),
      message: message.trim() || undefined,
      validUntil: validUntil ? fromDateInputValue(validUntil) : null,
    }
    const parsed = SendDocumentSchema.safeParse(body)
    if (!parsed.success) {
      notify.error(parsed.error.issues[0]?.message ?? 'Revise os dados')
      return
    }
    if (beforeSend && !(await beforeSend())) return
    try {
      const result = await send.mutateAsync(body)
      setSent(result)
      onSent?.(result)
      notify.success(update ? 'Nova versão enviada.' : 'Documento enviado.')
    } catch (error) {
      notify.error(error, 'Não foi possível enviar o documento')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>
            {sent
              ? 'Pronto, links gerados'
              : update
                ? 'Atualizar versão'
                : 'Enviar documento'}
          </DialogTitle>
          <DialogDescription>
            {sent
              ? 'Copie os links ou acompanhe as leituras na página do documento.'
              : update
                ? 'As alterações viram uma nova versão. Quem já recebeu passa a ver a versão nova no mesmo link.'
                : 'O documento é congelado nesta versão e ganha um link rastreado. Edições depois disso só chegam ao leitor quando você atualizar a versão.'}
          </DialogDescription>
        </DialogHeader>

        {sent ? (
          <div className='min-h-0 overflow-y-auto'>
            <SentLinks document={sent} deliveries={sent.deliveries} />
          </div>
        ) : (
          <form
            id={`${id}-form`}
            onSubmit={(event) => void submit(event)}
            className='grid min-h-0 gap-4 overflow-y-auto'
          >
            {checks.length > 0 ? (
              <section className='grid gap-1.5' aria-label='Antes de enviar'>
                <h3 className='font-medium text-sm'>Antes de enviar</h3>
                <div className='max-h-40 overflow-y-auto rounded-md border p-1'>
                  <PublishChecklist
                    items={checks}
                    onPick={onPickCheck}
                    errorHint='Impede o envio'
                  />
                </div>
                <p
                  className={
                    blocked
                      ? 'text-destructive text-xs'
                      : 'text-muted-foreground text-xs'
                  }
                >
                  {blocked
                    ? 'Corrija os itens que impedem o envio para continuar.'
                    : 'Os avisos não impedem o envio.'}
                </p>
              </section>
            ) : null}

            <fieldset className='grid gap-2'>
              <legend className='mb-2 font-medium text-sm'>
                {update ? 'Novos destinatários (opcional)' : 'Destinatários'}
              </legend>
              <PersonPicker
                workspaceId={workspaceId}
                exclude={picked}
                onPick={(contact) =>
                  setRows((current) => [
                    ...current,
                    rowFromContact(contact, nextKey.current++),
                  ])
                }
              />
              {rows.length > 0 ? (
                <ul className='grid gap-2'>
                  {rows.map((row) => (
                    <RecipientEditor
                      key={row.key}
                      row={row}
                      onChange={(patch) => patchRow(row.key, patch)}
                      onRemove={() =>
                        setRows((current) =>
                          current.filter((item) => item.key !== row.key),
                        )
                      }
                    />
                  ))}
                </ul>
              ) : (
                <p className='text-muted-foreground text-xs'>
                  Sem destinatários, o documento fica disponível só pelo link
                  geral.
                </p>
              )}
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='justify-self-start'
                onClick={addManual}
              >
                <SteelIcon icon={UserAdd01Icon} data-icon='inline-start' />
                Adicionar manualmente
              </Button>
            </fieldset>

            <div className='grid gap-1.5'>
              <Label htmlFor={`${id}-message`}>Mensagem (opcional)</Label>
              <Textarea
                id={`${id}-message`}
                value={message}
                maxLength={2000}
                rows={3}
                placeholder='Olá! Segue a proposta que conversamos.'
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>

            <div className='grid gap-1.5 sm:max-w-56'>
              <Label htmlFor={`${id}-valid`}>Válido até</Label>
              <Input
                id={`${id}-valid`}
                type='date'
                value={validUntil}
                onChange={(event) => setValidUntil(event.target.value)}
              />
            </div>
          </form>
        )}

        <DialogFooter>
          {sent ? (
            <Button type='button' onClick={() => onOpenChange(false)}>
              Concluir
            </Button>
          ) : (
            <>
              <Button
                type='button'
                variant='ghost'
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type='button'
                onClick={() => void submit()}
                disabled={send.isPending || blocked}
                title={
                  blocked ? 'Corrija os itens que impedem o envio' : undefined
                }
                data-testid='send-document-submit'
              >
                <SteelIcon icon={SentIcon} data-icon='inline-start' />
                {send.isPending
                  ? 'Enviando…'
                  : update
                    ? 'Enviar nova versão'
                    : 'Enviar'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
