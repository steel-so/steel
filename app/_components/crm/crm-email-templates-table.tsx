'use client'

import { MailAdd01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { CRM_TABLE_TOUR_ANCHORS } from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import { isEmailCanvasDocument } from '@/src/lib/canvas-email/convert-v1'
import type { CrmEmailTemplateDTO } from '@/types/crm-email-marketing'

const LOOKUP_KINDS: LookupKind[] = ['users']

/** Display-only kind of BUILDER templates on the drag-and-drop editor (v2). */
export const CANVAS_KIND = 'CANVAS'

type TemplateRow = Omit<CrmEmailTemplateDTO, 'kind'> & {
  kind: CrmEmailTemplateDTO['kind'] | typeof CANVAS_KIND
}

/** Rows of the table: v2 builder templates get the "Novo editor" badge. */
export function toTemplateRows(items: CrmEmailTemplateDTO[]): TemplateRow[] {
  return items.map((item) =>
    item.kind === 'BUILDER' && isEmailCanvasDocument(item.builderDocument)
      ? { ...item, kind: CANVAS_KIND }
      : item,
  )
}

const COLUMNS: GridColumn[] = [
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    required: true,
    primary: true,
    placeholder: 'Boas-vindas',
  },
  {
    key: 'subject',
    header: 'Assunto',
    kind: 'text',
    required: true,
    placeholder: 'Seja bem-vindo ao nosso CRM',
  },
  {
    key: 'kind',
    header: 'Tipo',
    kind: 'select',
    readonly: true,
    options: [
      { value: CANVAS_KIND, label: 'Arrastar e soltar' },
      { value: 'BUILDER', label: 'Modelo antigo' },
      { value: 'LEGACY', label: 'Código HTML' },
    ],
    optionStyles: { [CANVAS_KIND]: 'bg-primary/10 text-primary' },
  },
  {
    key: 'contentHtml',
    header: 'Conteúdo',
    kind: 'emailhtml',
    required: true,
    placeholder: 'Escrever email…',
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  {
    key: 'updatedById',
    header: 'Atualizado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Criado em', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

export function CrmEmailTemplatesTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const { items, isLoading, error, isRetrying, refetch } =
    useCrmResourceList<CrmEmailTemplateDTO>(workspaceId, 'email-templates')
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const rows = useMemo(() => toTemplateRows(items), [items])
  const router = useRouter()

  return (
    <div className='h-full min-h-0' data-tour='email-templates-table'>
      <CrmResourceTable
        workspaceId={workspaceId}
        slug={slug}
        resource='email-templates'
        title='Templates'
        noun={{ singular: 'template', plural: 'templates' }}
        columns={COLUMNS}
        lookups={lookups}
        items={rows}
        isLoading={isLoading}
        error={error}
        retrying={isRetrying}
        refetch={refetch}
        searchPlaceholder='Buscar templates…'
        emptyLabel='Você ainda não tem templates.'
        primary={
          <Button
            size='sm'
            nativeButton={false}
            data-tour='email-templates-new'
            render={<Link href={`/${slug}/crm/email-templates/new`} />}
          >
            <SteelIcon icon={MailAdd01Icon} strokeWidth={2} />
            Novo template
          </Button>
        }
        panel={{}}
        onOpen={(record) => {
          if (record.kind !== 'BUILDER' && record.kind !== CANVAS_KIND) {
            return false
          }
          router.push(`/${slug}/crm/email-templates/${record.id}`)
        }}
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
      />
    </div>
  )
}
