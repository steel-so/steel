'use client'

import {
  FileImportIcon,
  Search01Icon,
  UserAdd01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import {
  STAGE_LABELS,
  STAGE_STYLES,
} from '@/app/_components/crm/crm-lead-stage'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useImportCrmMailingListMembers } from '@/src/hooks/use-crm-email-marketing'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { parsePastedEmails } from '@/src/lib/crm-email-paste'
import {
  MAILING_LIST_CSV_HEADER,
  parseMailingListCsv,
} from '@/src/lib/crm-mailing-list-csv'
import { formatRelative } from '@/src/lib/format-relative'
import type { CrmMailingListMemberDTO } from '@/types/crm-email-marketing'
import type { CrmLeadDTO } from '@/types/crm-lead'

/** Máximo de contatos por chamada ao adicionar; acima disso, vai em lotes. */
export const MAILING_LIST_ADD_BATCH_SIZE = 100

export type NewMember = {
  email?: string
  phone?: string
  name?: string
  leadId?: string
}

/** Chave de unicidade de um contato na lista: e-mail ou, sem e-mail, telefone. */
function memberKey(
  email: string | null | undefined,
  phone: string | null | undefined,
): string | null {
  if (email) return email.toLowerCase()
  return phone ?? null
}

function LeadsTab({
  workspaceId,
  existingKeys,
  onAdd,
  isAdding,
}: {
  workspaceId: string
  existingKeys: Set<string>
  onAdd: (members: NewMember[]) => Promise<unknown>
  isAdding: boolean
}) {
  const { items: leads, isLoading } = useCrmResourceList<CrmLeadDTO>(
    workspaceId,
    'leads',
  )
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const eligible = useMemo(
    () =>
      leads.filter((l) => {
        const key = memberKey(l.emails[0], l.phones[0])
        return key !== null && !existingKeys.has(key)
      }),
    [leads, existingKeys],
  )
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return eligible
    return eligible.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        (l.company ?? '').toLowerCase().includes(q) ||
        l.emails.some((e) => e.toLowerCase().includes(q)) ||
        l.phones.some((phone) => phone.includes(q)),
    )
  }, [eligible, search])

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((l) => selected.has(l.id))

  function toggle(id: string) {
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllVisible() {
    setSelected((cur) => {
      const next = new Set(cur)
      for (const l of filtered) {
        if (allVisibleSelected) next.delete(l.id)
        else next.add(l.id)
      }
      return next
    })
  }

  async function handleAdd() {
    const chosen = eligible.filter((l) => selected.has(l.id))
    await onAdd(
      chosen.map((l) => ({
        leadId: l.id,
        name: l.name,
        ...(l.emails[0] ? { email: l.emails[0] } : { phone: l.phones[0] }),
      })),
    )
    setSelected(new Set())
  }

  return (
    <div className='flex flex-col gap-2.5'>
      <div className='relative'>
        <SteelIcon
          icon={Search01Icon}
          strokeWidth={2}
          className='-translate-y-1/2 pointer-events-none absolute top-1/2 left-2.5 size-4 text-muted-foreground'
        />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder='Buscar lead por nome, e-mail ou empresa…'
          className='h-8 pl-8 text-sm'
        />
      </div>

      <div className='max-h-64 overflow-auto rounded-lg border border-border'>
        {isLoading ? (
          <div className='p-4 text-muted-foreground text-sm'>Carregando…</div>
        ) : filtered.length === 0 ? (
          <div className='p-4 text-muted-foreground text-sm'>
            {eligible.length === 0
              ? 'Todos os leads com contato já estão nesta lista.'
              : 'Nenhum lead encontrado para essa busca.'}
          </div>
        ) : (
          <ul className='divide-y divide-border'>
            {filtered.map((l) => (
              <li key={l.id}>
                <label className='flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/40'>
                  <input
                    type='checkbox'
                    className='size-4 shrink-0 accent-primary'
                    checked={selected.has(l.id)}
                    onChange={() => toggle(l.id)}
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block truncate font-medium text-sm'>
                      {l.name}
                    </span>
                    <span className='block truncate text-muted-foreground text-xs'>
                      {l.emails[0] ?? l.phones[0]}
                      {l.company ? ` · ${l.company}` : ''}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 font-medium text-[10px]',
                      STAGE_STYLES[l.stage],
                    )}
                  >
                    {STAGE_LABELS[l.stage]}
                  </span>
                  <span className='w-16 shrink-0 text-right text-muted-foreground text-xs'>
                    {formatRelative(l.createdAt)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className='flex items-center justify-between gap-2'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='h-7 text-xs'
          disabled={filtered.length === 0}
          onClick={toggleAllVisible}
        >
          {allVisibleSelected ? 'Limpar seleção' : 'Selecionar todos'}
        </Button>
        {selected.size > MAILING_LIST_ADD_BATCH_SIZE && (
          <span className='text-muted-foreground text-xs'>
            Entram em lotes de {MAILING_LIST_ADD_BATCH_SIZE}
          </span>
        )}
        <Button
          type='button'
          size='sm'
          disabled={selected.size === 0 || isAdding}
          onClick={handleAdd}
        >
          <SteelIcon icon={UserAdd01Icon} strokeWidth={2} />
          {isAdding
            ? 'Adicionando…'
            : selected.size > 0
              ? `Adicionar ${selected.size}`
              : 'Adicionar'}
        </Button>
      </div>
    </div>
  )
}

function PasteTab({
  existingEmails,
  onAdd,
  isAdding,
}: {
  existingEmails: Set<string>
  onAdd: (members: NewMember[]) => Promise<string[]>
  isAdding: boolean
}) {
  const [text, setText] = useState('')
  const parsed = useMemo(
    () => parsePastedEmails(text, existingEmails),
    [text, existingEmails],
  )

  async function handleAdd() {
    const failed = await onAdd(parsed.members)
    setText(failed.join('\n'))
  }

  return (
    <div className='flex flex-col gap-2.5'>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          'Um e-mail por linha, ou separados por vírgula:\nmaria@empresa.com\njoao@empresa.com, ana@empresa.com'
        }
        rows={4}
      />
      <div className='flex items-center justify-between gap-2'>
        <p className='text-muted-foreground text-xs'>
          {text.trim()
            ? `${parsed.members.length} válido(s)${
                parsed.duplicates.length > 0
                  ? ` · ${parsed.duplicates.length} repetido(s) ou já na lista`
                  : ''
              }${
                parsed.invalid.length > 0
                  ? ` · ${parsed.invalid.length} ignorado(s)`
                  : ''
              }`
            : 'Aceita também "Nome <email@empresa.com>".'}
        </p>
        <Button
          type='button'
          size='sm'
          disabled={parsed.members.length === 0 || isAdding}
          onClick={handleAdd}
        >
          {isAdding
            ? 'Adicionando…'
            : parsed.members.length > 0
              ? `Adicionar ${parsed.members.length}`
              : 'Adicionar'}
        </Button>
      </div>
    </div>
  )
}

const TEMPLATE_CSV = `﻿${MAILING_LIST_CSV_HEADER.join(',')}\r\nMaria Silva,maria@empresa.com,+5511999990000,Empresa Ltda,São Paulo,SP,Indicação,Quente,Qualificado,\r\n`

function CsvTab({
  workspaceId,
  listId,
  onImported,
}: {
  workspaceId: string
  listId: string
  onImported: () => void
}) {
  const importMembers = useImportCrmMailingListMembers(workspaceId, listId)
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsed, setParsed] = useState<ReturnType<
    typeof parseMailingListCsv
  > | null>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    try {
      setParsed(parseMailingListCsv(await file.text()))
      setFileName(file.name)
    } catch (err) {
      notify.error(err, 'Não foi possível ler o arquivo. Tente outro CSV.')
    }
  }

  async function handleImport() {
    if (!parsed) return
    try {
      const result = await importMembers.mutateAsync(parsed.members)
      notify.success(
        `${result.added} contato(s) importado(s)` +
          (result.skipped > 0
            ? ` · ${result.skipped} já estavam na lista`
            : ''),
      )
      setParsed(null)
      setFileName(null)
      onImported()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-2.5'>
      <label className='flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-border border-dashed p-5 text-center transition-colors hover:bg-muted/40'>
        <SteelIcon
          icon={FileImportIcon}
          strokeWidth={1.5}
          className='size-6 text-muted-foreground'
        />
        <span className='font-medium text-sm'>
          {fileName ?? 'Escolher arquivo CSV'}
        </span>
        <span className='text-muted-foreground text-xs'>
          Colunas aceitas: nome, e-mail, telefone, empresa, cidade, estado,
          origem, temperatura e etapa.
        </span>
        <input
          type='file'
          accept='.csv,text/csv,text/plain'
          className='sr-only'
          onChange={(e) => {
            handleFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      <div className='flex items-center justify-between gap-2'>
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`}
          download='modelo-lista.csv'
          className='text-primary text-xs underline-offset-2 hover:underline'
        >
          Baixar modelo
        </a>
        <div className='flex items-center gap-3'>
          {parsed ? (
            <p className='text-muted-foreground text-xs'>
              {parsed.members.length} válido(s)
              {parsed.duplicates > 0
                ? ` · ${parsed.duplicates} repetido(s)`
                : ''}
              {parsed.invalid > 0 ? ` · ${parsed.invalid} ignorado(s)` : ''}
            </p>
          ) : null}
          <Button
            type='button'
            size='sm'
            disabled={
              !parsed || parsed.members.length === 0 || importMembers.isPending
            }
            onClick={handleImport}
          >
            {importMembers.isPending ? 'Importando…' : 'Importar'}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Three ways to add contacts: CRM leads, pasted e-mails or a CSV file. */
export function AddMembersCard({
  workspaceId,
  listId,
  members,
  isAdding,
  onAdd,
  onImported,
}: {
  workspaceId: string
  listId: string
  members: CrmMailingListMemberDTO[]
  isAdding: boolean
  onAdd: (members: NewMember[]) => Promise<string[]>
  onImported: () => void
}) {
  const existingEmails = useMemo(
    () =>
      new Set(members.flatMap((m) => (m.email ? [m.email.toLowerCase()] : []))),
    [members],
  )
  const existingKeys = useMemo(
    () =>
      new Set(
        members.flatMap((m) => {
          const key = memberKey(m.email, m.phone)
          return key ? [key] : []
        }),
      ),
    [members],
  )

  return (
    <section className='rounded-xl border border-border bg-card p-3'>
      <h3 className='mb-2 font-semibold text-sm'>Adicionar contatos</h3>
      <Tabs defaultValue='leads'>
        <TabsList variant='line' className='mb-3 w-full justify-start'>
          <TabsTrigger value='leads'>Leads do CRM</TabsTrigger>
          <TabsTrigger value='paste'>Colar e-mails</TabsTrigger>
          <TabsTrigger value='csv'>Arquivo CSV</TabsTrigger>
        </TabsList>
        <TabsContent value='leads'>
          <LeadsTab
            workspaceId={workspaceId}
            existingKeys={existingKeys}
            isAdding={isAdding}
            onAdd={onAdd}
          />
        </TabsContent>
        <TabsContent value='paste'>
          <PasteTab
            existingEmails={existingEmails}
            isAdding={isAdding}
            onAdd={onAdd}
          />
        </TabsContent>
        <TabsContent value='csv'>
          <CsvTab
            workspaceId={workspaceId}
            listId={listId}
            onImported={onImported}
          />
        </TabsContent>
      </Tabs>
    </section>
  )
}
