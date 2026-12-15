'use client'

import {
  Cancel01Icon,
  InformationCircleIcon,
  MoreHorizontalIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { RecordDeleteDialog, type RecordNoun } from './crm-record-delete-dialog'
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
  /** Shown in place of the title when the note has none. */
  preview?: string | null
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
  deleteAction,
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
  progress?: {
    label: string
    value: number
    barClassName?: string
    /** Text beside the bar; defaults to the value as a percentage. */
    valueLabel?: string
    /** Tooltip explaining what the bar measures. */
    hint?: string
  }
  activities: RecordSheetActivity[]
  notes: RecordSheetNote[]
  noteTotal: number
  extra?: ReactNode
  /** Control beside the Notas heading (e.g. "Nova nota"). */
  noteAction?: ReactNode
  /** Control beside the Últimas atividades heading (e.g. "Nova tarefa"). */
  activityAction?: ReactNode
  /** Adds an "Excluir" item to the panel menu, behind a confirmation. */
  deleteAction?: {
    noun: RecordNoun
    /** Resolves true when the record was deleted. */
    run: () => Promise<boolean>
  }
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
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
          <div className='flex items-center gap-1.5'>
            {deleteAction ? (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label='Mais ações'
                      />
                    }
                  >
                    <SteelIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align='end'>
                    <DropdownMenuItem
                      variant='destructive'
                      onClick={() => setConfirmOpen(true)}
                    >
                      Excluir {deleteAction.noun.singular}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <RecordDeleteDialog
                  open={confirmOpen}
                  onOpenChange={setConfirmOpen}
                  count={1}
                  noun={deleteAction.noun}
                  pending={deleting}
                  onConfirm={() => {
                    setDeleting(true)
                    void deleteAction.run().then((done) => {
                      setDeleting(false)
                      if (!done) setConfirmOpen(false)
                    })
                  }}
                />
              </>
            ) : null}
            <Link href={fullHref} className={buttonVariants({ size: 'sm' })}>
              Ver detalhes
            </Link>
          </div>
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
              <span className='flex items-center gap-1 font-medium'>
                {progress.label}
                {progress.hint ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <button
                          type='button'
                          aria-label={progress.hint}
                          className='inline-flex size-4 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
                        />
                      }
                    >
                      <SteelIcon icon={InformationCircleIcon} size={14} />
                    </TooltipTrigger>
                    <TooltipContent className='max-w-64'>
                      {progress.hint}
                    </TooltipContent>
                  </Tooltip>
                ) : null}
              </span>
              <span className='text-muted-foreground'>
                {progress.valueLabel ?? `${progress.value}%`}
              </span>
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
                  <span className='truncate'>
                    {note.title ?? note.preview ?? 'Sem título'}
                  </span>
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
