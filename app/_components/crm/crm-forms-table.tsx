'use client'

import { PlusSignIcon } from '@hugeicons-pro/core-stroke-rounded'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CrmFormStatsPanel } from '@/app/_components/crm/crm-form-stats-panel'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { notify } from '@/lib/notify'
import {
  createCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmFormDTO } from '@/types/crm-form'

const LOOKUP_KINDS: LookupKind[] = ['users']

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-muted text-muted-foreground',
  PUBLISHED: 'bg-emerald-500/15 text-emerald-600',
}

const ACTION_STYLES: Record<string, string> = {
  COMPANY: 'bg-blue-500/15 text-blue-600',
  PERSON: 'bg-emerald-500/15 text-emerald-600',
  LEAD: 'bg-amber-500/15 text-amber-600',
}

const COLUMNS: GridColumn[] = [
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    primary: true,
    readonly: true,
    linkView: true,
    placeholder: 'Formulário de contato',
  },
  {
    key: 'action',
    header: 'Ação',
    kind: 'select',
    readonly: true,
    options: [
      { value: 'COMPANY', label: 'Empresa' },
      { value: 'PERSON', label: 'Pessoa' },
      { value: 'LEAD', label: 'Lead' },
    ],
    optionStyles: ACTION_STYLES,
  },
  {
    key: 'status',
    header: 'Status',
    kind: 'select',
    readonly: true,
    options: [
      { value: 'DRAFT', label: 'Offline' },
      { value: 'PUBLISHED', label: 'Online' },
    ],
    optionStyles: STATUS_STYLES,
  },
  {
    key: 'submissionCount',
    header: 'Submissões',
    kind: 'number',
    readonly: true,
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Criado em', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

export function CrmFormsTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const router = useRouter()
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmFormDTO>(workspaceId, 'forms')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const [creating, setCreating] = useState(false)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [statsForm, setStatsForm] = useState<CrmFormDTO | null>(null)

  async function onCreate() {
    const trimmed = name.trim()
    if (!trimmed) {
      notify.error('Informe o nome do formulário')
      return
    }
    setCreating(true)
    const res = await createCrmResource<CrmFormDTO>(workspaceId, 'forms', {
      name: trimmed,
    })
    setCreating(false)
    if (res.ok && res.data) {
      setNaming(false)
      router.push(`/${slug}/crm/forms/${res.data.id}`)
    } else {
      notify.error(res.message ?? 'Não foi possível criar o formulário.')
    }
  }

  return (
    <>
      <CrmResourceTable
        workspaceId={workspaceId}
        slug={slug}
        resource='forms'
        title='Formulários'
        noun={{ singular: 'formulário', plural: 'formulários' }}
        columns={COLUMNS}
        lookups={lookups}
        items={items}
        isLoading={isLoading}
        error={error}
        retrying={isRetrying}
        refetch={refetch}
        searchPlaceholder='Buscar formulários…'
        emptyLabel='Você ainda não tem formulários.'
        onOpen={setStatsForm}
        rowActions={(form) => [
          {
            key: 'builder',
            label: 'Editar no construtor',
            onSelect: () => router.push(`/${slug}/crm/forms/${form.id}`),
          },
        ]}
        primary={
          <Button
            size='sm'
            data-tour='crm-table-new'
            onClick={() => {
              setName('')
              setNaming(true)
            }}
          >
            <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
            Novo formulário
          </Button>
        }
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle>Novo formulário</DialogTitle>
          </DialogHeader>
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='crm-form-name'>Nome</Label>
            <Input
              id='crm-form-name'
              value={name}
              placeholder='Contato pelo site'
              maxLength={200}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !creating) onCreate()
              }}
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant='outline' />}>
              Cancelar
            </DialogClose>
            <Button onClick={onCreate} disabled={creating}>
              {creating ? 'Criando…' : 'Criar e abrir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {statsForm ? (
        <CrmFormStatsPanel
          open
          onOpenChange={(next) => {
            if (!next) setStatsForm(null)
          }}
          workspaceId={workspaceId}
          formId={statsForm.id}
          formName={statsForm.name}
          fields={statsForm.fields}
        />
      ) : null}
    </>
  )
}
