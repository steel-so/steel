'use client'

import { Download01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useCrmApolloMailingLists } from '@/src/hooks/use-crm-apollo'
import { useCreateCrmMailingList } from '@/src/hooks/use-crm-email-marketing'
import {
  type ApolloContactMode,
  MAX_IMPORT,
  pluralize,
  WHATSAPP_NOTE,
} from './apollo-labels'

const NO_LIST = '__none__'
const NEW_LIST = '__new__'
/** Mirrors the server limit (`CreateCrmMailingListSchema`: name 1 to 200). */
const LIST_NAME_MAX = 200
/** Apollo charges up to 8 extra credits per mobile number returned. */
const PHONE_CREDITS = 8

/** Selection summary, destination list and the "Importar" action. */
export function ApolloImportFooter({
  workspaceId,
  count,
  existingCount = 0,
  creditsPerPerson,
  revealPhones,
  onRevealPhonesChange,
  phoneRevealAvailable,
  mailingListId,
  onMailingListChange,
  pending,
  onImport,
  onClear,
}: {
  workspaceId: string
  count: number
  /** Selected people who already are leads: they cost no credit. */
  existingCount?: number
  /** 1 for searches (enrichment), 0 for saved Apollo lists. */
  creditsPerPerson: 0 | 1
  revealPhones: boolean
  onRevealPhonesChange: (value: boolean) => void
  /** false when the app is not on HTTPS: Apollo cannot call the webhook back. */
  phoneRevealAvailable: boolean
  mailingListId: string | null
  onMailingListChange: (id: string | null) => void
  pending: boolean
  onImport: (mode: ApolloContactMode) => void
  onClear: () => void
}) {
  const lists = useCrmApolloMailingLists(workspaceId)
  const createList = useCreateCrmMailingList(workspaceId)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const trimmedName = newName.trim()
  const nameInvalid =
    trimmedName.length === 0 || trimmedName.length > LIST_NAME_MAX
  const options = [
    { value: NO_LIST, label: 'Não adicionar a nenhuma lista' },
    ...(lists.data ?? []).map((list) => ({ value: list.id, label: list.name })),
    { value: NEW_LIST, label: 'Nova lista…' },
  ]

  function closeCreate() {
    setCreating(false)
    setNewName('')
    setCreateError(null)
  }

  async function handleCreate() {
    if (nameInvalid) return
    setCreateError(null)
    try {
      const list = await createList.mutateAsync({ name: trimmedName })
      onMailingListChange(list.id)
      closeCreate()
    } catch (error) {
      // The import still works without a list: the destination stays empty.
      setCreateError(
        error instanceof Error
          ? error.message
          : 'Erro ao criar lista de e-mail',
      )
    }
  }
  const credits =
    Math.max(0, count - existingCount) *
    (creditsPerPerson + (revealPhones ? PHONE_CREDITS : 0))

  return (
    <div className='sticky bottom-0 z-10 flex min-w-0 flex-col gap-3 rounded-lg border bg-background p-3 shadow-sm'>
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-3'>
        <p className='min-w-0 text-sm' aria-live='polite'>
          <strong>{pluralize(count, 'selecionado', 'selecionados')}</strong>
          {' · '}
          {credits === 0
            ? 'sem custo de créditos'
            : `até ${pluralize(credits, 'crédito', 'créditos')} da Apollo`}
          {count > MAX_IMPORT ? (
            <span className='text-destructive'>
              {' '}
              (máximo de {MAX_IMPORT.toLocaleString('pt-BR')} por importação)
            </span>
          ) : null}
        </p>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <div className='w-56 min-w-0 max-w-full'>
            <Select
              items={options}
              value={creating ? NEW_LIST : (mailingListId ?? NO_LIST)}
              onValueChange={(next) => {
                if (next === NEW_LIST) {
                  // Destination stays empty until the new list exists.
                  setCreating(true)
                  onMailingListChange(null)
                  return
                }
                closeCreate()
                onMailingListChange(
                  next == null || next === NO_LIST ? null : String(next),
                )
              }}
            >
              <SelectTrigger
                size='sm'
                className='w-full min-w-0'
                aria-label='Lista de e-mail de destino'
              >
                <SelectValue placeholder='Lista de destino' />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            disabled={count === 0 || pending}
            onClick={onClear}
          >
            Limpar seleção
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={count === 0 || count > MAX_IMPORT || pending}
            onClick={() => onImport('EMAIL')}
          >
            Importar só com e-mail
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={
              count === 0 ||
              count > MAX_IMPORT ||
              pending ||
              !phoneRevealAvailable
            }
            title={
              phoneRevealAvailable
                ? undefined
                : 'Indisponível: exige HTTPS público'
            }
            onClick={() => onImport('PHONE')}
          >
            Importar só com telefone
          </Button>
          <Button
            type='button'
            size='sm'
            disabled={count === 0 || count > MAX_IMPORT || pending}
            onClick={() => onImport('ALL')}
          >
            <SteelIcon icon={Download01Icon} strokeWidth={2} />
            {pending ? 'Enviando…' : 'Importar todos'}
          </Button>
        </div>
      </div>
      {creating ? (
        <div className='flex min-w-0 flex-wrap items-end gap-2'>
          <div className='flex min-w-0 flex-1 flex-col gap-1'>
            <Label htmlFor='apollo-new-list-name' className='text-xs'>
              Nome da nova lista
            </Label>
            <Input
              id='apollo-new-list-name'
              value={newName}
              maxLength={LIST_NAME_MAX}
              placeholder='Ex.: Leads Apollo dezembro'
              disabled={createList.isPending}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleCreate()
              }}
            />
          </div>
          <Button
            type='button'
            size='sm'
            disabled={nameInvalid || createList.isPending}
            onClick={handleCreate}
          >
            {createList.isPending ? 'Criando…' : 'Criar lista'}
          </Button>
          <Button
            type='button'
            size='sm'
            variant='ghost'
            disabled={createList.isPending}
            onClick={() => {
              closeCreate()
              onMailingListChange(null)
            }}
          >
            Cancelar
          </Button>
          {createError ? (
            <p role='alert' className='w-full text-destructive text-xs'>
              {createError}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className='flex min-w-0 flex-col gap-1'>
        <Label
          htmlFor='apollo-reveal-phones'
          className='flex w-fit max-w-full items-center gap-2 font-normal text-sm'
        >
          <Checkbox
            id='apollo-reveal-phones'
            checked={phoneRevealAvailable && revealPhones}
            disabled={!phoneRevealAvailable || pending}
            onCheckedChange={(next) => onRevealPhonesChange(next === true)}
          />
          Revelar telefones em “Importar todos” (até +8 créditos por pessoa)
        </Label>
        {phoneRevealAvailable ? (
          revealPhones ? (
            <p className='text-muted-foreground text-xs'>
              A Apollo entrega os telefones alguns minutos depois; eles entram
              nos leads sozinhos, para ligações e campanhas.
            </p>
          ) : null
        ) : (
          <p className='text-muted-foreground text-xs'>
            Indisponível: a Apollo só entrega telefones para um endereço HTTPS
            público, e este ambiente não usa HTTPS.
          </p>
        )}
      </div>
      {creditsPerPerson === 1 ? (
        <p className='text-muted-foreground text-xs'>
          A Apollo cobra o enriquecimento mesmo quando não encontra e-mail:
          pessoas marcadas como &quot;sem e-mail&quot; consomem crédito e só
          viram lead se o telefone for revelado.
        </p>
      ) : null}
      <p className='text-muted-foreground text-xs'>{WHATSAPP_NOTE}</p>
    </div>
  )
}
