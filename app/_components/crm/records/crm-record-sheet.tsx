'use client'

import { Cancel01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button, buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { QuickAction, type RecordQuickAction } from './crm-record-detail'
import { formatRecordDateTime } from './crm-record-format'
import { RecordAvatar } from './crm-record-list'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export type RecordSheetActivity = {
  id: string
  at: string
  icon: IconType
  title: string
  detail?: string | null
}

export type RecordSheetNote = {
  id: string
  title: string | null
  createdAt: string
}

function SheetBlock({
  title,
  count,
  action,
  children,
}: {
  title: string
  count: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className='space-y-3 border-b px-5 py-4'>
      <div className='flex items-center gap-2'>
        <h3 className='font-medium text-sm'>{title}</h3>
        <span className='rounded bg-amber-300 px-1.5 text-xs'>{count}</span>
      </div>
      {action}
      {children}
    </section>
  )
}

/** Quick-look side panel shared by Leads and Contatos. */
export function CrmRecordSheet({
  open,
  onOpenChange,
  title,
  fullHref,
  name,
  subtitle,
  avatarUrl,
  actions,
  facts,
  progress,
  activities,
  notes,
  noteTotal,
  extra,
  noteAction,
  activityAction,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  fullHref: string
  name: string
  subtitle?: string | null
  avatarUrl?: string | null
  actions: RecordQuickAction[]
  facts: { label: string; value?: string | null; editor?: ReactNode }[]
  progress?: { label: string; value: number; barClassName?: string }
  activities: RecordSheetActivity[]
  notes: RecordSheetNote[]
  noteTotal: number
  extra?: ReactNode
  /** Control beside the Notas heading (e.g. "Nova nota"). */
  noteAction?: ReactNode
  /** Control beside the Últimas atividades heading (e.g. "Nova tarefa"). */
  activityAction?: ReactNode
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className='w-full gap-0 overflow-y-auto p-0 sm:max-w-md'
      >
        <div className='flex items-center justify-between gap-3 border-b px-5 py-3'>
          <div className='flex items-center gap-2'>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='Fechar'
              onClick={() => onOpenChange(false)}
            >
              <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
            </Button>
            <SheetTitle className='font-heading text-base'>{title}</SheetTitle>
          </div>
          <Link href={fullHref} className={buttonVariants({ size: 'sm' })}>
            Ver detalhes
          </Link>
        </div>

        <div className='flex items-center gap-3 px-5 pt-4'>
          <RecordAvatar name={name} src={avatarUrl} className='size-12' />
          <div className='min-w-0 flex-1'>
            <p className='truncate font-heading font-semibold text-lg'>
              {name}
            </p>
            {subtitle ? (
              <p className='truncate text-muted-foreground text-xs'>
                {subtitle}
              </p>
            ) : null}
          </div>
          <div className='flex gap-1.5'>
            {actions.map((action) => (
              <QuickAction key={action.label} action={action} />
            ))}
          </div>
        </div>

        <div className='grid grid-cols-2 gap-px px-5 py-4'>
          {facts.map((fact) => (
            <div
              key={fact.label}
              className={cn(
                'min-w-0 border px-3 py-2',
                '-mt-px -ml-px first:rounded-tl-md',
              )}
            >
              <p className='text-[11px] text-muted-foreground'>{fact.label}</p>
              {fact.editor ?? (
                <p className='truncate font-medium text-sm'>
                  {fact.value || '—'}
                </p>
              )}
            </div>
          ))}
        </div>

        {progress ? (
          <div className='mx-5 mb-4 rounded-md border p-3'>
            <div className='mb-2 flex items-center justify-between text-sm'>
              <span className='font-medium'>{progress.label}</span>
              <span className='text-muted-foreground'>{progress.value}%</span>
            </div>
            <div className='h-2 overflow-hidden rounded-full bg-muted'>
              <div
                className={cn(
                  'h-full rounded-full bg-emerald-500',
                  progress.barClassName,
                )}
                style={{ width: `${progress.value}%` }}
              />
            </div>
          </div>
        ) : null}

        {extra}

        <SheetBlock
          title='Últimas atividades'
          count={activities.length}
          action={activityAction}
        >
          {activities.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              Nenhuma atividade registrada.
            </p>
          ) : (
            <ol className='space-y-4'>
              {activities.slice(0, 5).map((item) => (
                <li key={item.id} className='flex gap-3'>
                  <span className='mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted/50 text-muted-foreground'>
                    <SteelIcon
                      icon={item.icon}
                      strokeWidth={2}
                      className='size-4'
                    />
                  </span>
                  <div className='min-w-0'>
                    <p className='font-medium text-sm'>{item.title}</p>
                    {item.detail ? (
                      <p className='text-muted-foreground text-xs'>
                        {item.detail}
                      </p>
                    ) : null}
                    <p className='text-muted-foreground text-xs'>
                      {formatRecordDateTime(item.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </SheetBlock>

        <SheetBlock title='Notas' count={noteTotal} action={noteAction}>
          {notes.length === 0 ? (
            <p className='text-muted-foreground text-sm'>Nenhuma nota.</p>
          ) : (
            <ul className='space-y-2'>
              {notes.map((note) => (
                <li
                  key={note.id}
                  className='flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm'
                >
                  <span className='truncate'>{note.title ?? 'Sem título'}</span>
                  <span className='shrink-0 text-muted-foreground text-xs'>
                    {formatRecordDateTime(note.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SheetBlock>
      </SheetContent>
    </Sheet>
  )
}
