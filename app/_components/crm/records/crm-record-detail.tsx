'use client'

import {
  ArrowExpandIcon,
  ArrowLeft01Icon,
  Link01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button, buttonVariants } from '@/components/ui/button'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { RecordAvatar } from './crm-record-list'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export type RecordQuickAction = {
  label: string
  icon: IconType
  href?: string
  tone?: 'green' | 'blue'
  /** A ready-made control (the platform call/WhatsApp buttons) in place of the link. */
  element?: ReactNode
}

/** Three columns on wide screens; list → detail on narrow ones. */
export function CrmRecordSplit({
  hasSelection,
  list,
  detail,
  aside,
}: {
  hasSelection: boolean
  list: ReactNode
  detail: ReactNode
  aside: ReactNode
}) {
  return (
    <div className='grid h-full min-h-0 w-full grid-cols-1 lg:grid-cols-[minmax(300px,360px)_minmax(0,1fr)] xl:grid-cols-[minmax(300px,360px)_minmax(0,1fr)_320px]'>
      <section
        className={cn(
          'min-h-0 border-r',
          hasSelection ? 'hidden lg:block' : 'block',
        )}
      >
        {list}
      </section>
      <section
        className={cn(
          'min-h-0 min-w-0',
          hasSelection ? 'block' : 'hidden lg:block',
        )}
      >
        {detail}
      </section>
      <aside className='hidden min-h-0 border-l xl:block'>{aside}</aside>
    </div>
  )
}

export function QuickAction({ action }: { action: RecordQuickAction }) {
  if (action.element) return action.element
  const icon = (
    <SteelIcon
      icon={action.icon}
      strokeWidth={2}
      className={cn(
        action.tone === 'green' && 'text-emerald-600',
        action.tone === 'blue' && 'text-blue-600',
      )}
    />
  )
  if (!action.href) {
    return (
      <Button
        variant='outline'
        size='icon-sm'
        disabled
        aria-label={action.label}
        title={action.label}
      >
        {icon}
      </Button>
    )
  }
  return (
    <a
      href={action.href}
      target={action.href.startsWith('http') ? '_blank' : undefined}
      rel='noreferrer'
      aria-label={action.label}
      title={action.label}
      className={buttonVariants({ variant: 'outline', size: 'icon-sm' })}
    >
      {icon}
    </a>
  )
}

export function CrmRecordDetail({
  name,
  subtitle,
  avatarUrl,
  badge,
  actions,
  primary,
  fullHref,
  copyPath,
  onBack,
  aside,
  children,
}: {
  name: string
  subtitle?: string | null
  avatarUrl?: string | null
  badge?: ReactNode
  actions: RecordQuickAction[]
  primary?: ReactNode
  fullHref: string
  copyPath: string
  onBack: () => void
  aside: ReactNode
  children: ReactNode
}) {
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <header className='flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-3'>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onBack}
          aria-label='Voltar para a lista'
          className='lg:hidden'
        >
          <SteelIcon icon={ArrowLeft01Icon} strokeWidth={2} />
        </Button>
        <RecordAvatar name={name} src={avatarUrl} />
        <div className='min-w-0 flex-1'>
          <div className='flex items-center gap-2'>
            <h2 className='truncate font-heading font-semibold text-base'>
              {name}
            </h2>
            {badge}
          </div>
          {subtitle ? (
            <p className='truncate text-muted-foreground text-xs'>{subtitle}</p>
          ) : null}
        </div>
        <div className='flex flex-wrap items-center gap-1.5'>
          {actions.map((action) => (
            <QuickAction key={action.label} action={action} />
          ))}
          <Button
            variant='outline'
            size='icon-sm'
            aria-label='Copiar link'
            title='Copiar link'
            onClick={() => {
              void navigator.clipboard
                .writeText(`${window.location.origin}${copyPath}`)
                .then(() => notify.success('Link copiado.'))
            }}
          >
            <SteelIcon icon={Link01Icon} strokeWidth={2} />
          </Button>
          <Button
            variant='outline'
            size='sm'
            nativeButton={false}
            render={<Link href={fullHref} />}
          >
            <SteelIcon icon={ArrowExpandIcon} strokeWidth={2} />
            Abrir ficha completa
          </Button>
          {primary}
        </div>
      </header>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto flex max-w-3xl flex-col gap-6 p-5'>
          {children}
        </div>
        <div className='border-t xl:hidden'>{aside}</div>
      </div>
    </div>
  )
}

export function CrmRecordSection({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: ReactNode
}) {
  return (
    <section className='flex flex-col gap-3'>
      <div className='flex items-center gap-2'>
        <h3 className='font-medium text-sm'>{title}</h3>
        {count !== undefined ? (
          <span className='rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground'>
            {count}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  )
}
