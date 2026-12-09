'use client'

import { ArrowLeft01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export type CrmRecordAction = {
  label: string
  icon: IconType
  href?: string
  /** Runs instead of navigating (e.g. opens a dialog). */
  onClick?: () => void
  tone?: 'blue' | 'green' | 'neutral'
  /** A ready-made control (the platform call/WhatsApp buttons) in place of the link. */
  element?: ReactNode
}

export type CrmRecordTab = {
  id: string
  label: string
  count?: number
  content: ReactNode
}

const ACTION_TONE: Record<NonNullable<CrmRecordAction['tone']>, string> = {
  blue: 'bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 dark:text-blue-400',
  green:
    'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400',
  neutral: 'bg-muted text-muted-foreground hover:bg-muted/70',
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

/**
 * Detail layout of a CRM record: a fixed profile column (identity, quick
 * actions, Informações/Atividades) next to the record's linked items in
 * underlined tabs.
 */
export function CrmRecordShell({
  backHref,
  backLabel,
  name,
  subtitle,
  avatarUrl,
  badge,
  actions,
  lastActivity,
  info,
  activity,
  headline,
  meta,
  tabs,
}: {
  backHref: string
  backLabel: string
  name: string
  subtitle?: string | null
  avatarUrl?: string | null
  badge?: ReactNode
  actions: CrmRecordAction[]
  lastActivity?: string | null
  info: ReactNode
  activity: ReactNode
  /** Title of the main area; defaults to the record name. */
  headline?: string
  /** Line under the title (creation date, owner...). */
  meta?: ReactNode
  tabs: CrmRecordTab[]
}) {
  const [side, setSide] = useState<'info' | 'activity'>('info')
  const [activeTab, setActiveTab] = useState(tabs[0]?.id)
  const current = tabs.find((tab) => tab.id === activeTab) ?? tabs[0]

  return (
    <div className='flex h-full min-h-0 w-full flex-col overflow-y-auto md:flex-row md:overflow-visible'>
      <aside className='order-2 flex w-full shrink-0 flex-col border-border/70 border-t bg-muted/20 md:order-1 md:w-72 md:border-t-0 md:border-r'>
        <div className='flex flex-col items-center gap-3 px-5 pt-7 pb-5 text-center'>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={name}
              className='size-20 rounded-full border border-border/70 object-cover'
            />
          ) : (
            <span className='flex size-20 items-center justify-center rounded-full bg-primary/10 font-heading font-semibold text-2xl text-primary'>
              {initials(name)}
            </span>
          )}
          <div className='w-full min-w-0 space-y-1'>
            {headline ? (
              <h2 className='font-heading font-semibold text-lg leading-tight tracking-tight'>
                {name}
              </h2>
            ) : (
              <h1 className='font-heading font-semibold text-lg leading-tight tracking-tight'>
                {name}
              </h1>
            )}
            {subtitle ? (
              <p className='line-clamp-2 text-muted-foreground text-sm'>
                {subtitle}
              </p>
            ) : null}
            {badge ? <div className='pt-1'>{badge}</div> : null}
          </div>
          <div className='flex gap-3 pt-1'>
            {actions.map((action) => {
              if (action.element) {
                return (
                  <span
                    key={action.label}
                    className='flex flex-col items-center gap-1'
                  >
                    <span className='flex size-10 items-center justify-center'>
                      {action.element}
                    </span>
                    <span className='text-[11px] text-muted-foreground'>
                      {action.label}
                    </span>
                  </span>
                )
              }
              const body = (
                <>
                  <span
                    className={cn(
                      'flex size-10 items-center justify-center rounded-xl transition-colors',
                      ACTION_TONE[action.tone ?? 'neutral'],
                      !action.href &&
                        !action.onClick &&
                        'pointer-events-none opacity-40',
                    )}
                  >
                    <SteelIcon icon={action.icon} size={18} strokeWidth={2} />
                  </span>
                  <span className='text-[11px] text-muted-foreground'>
                    {action.label}
                  </span>
                </>
              )
              if (action.onClick) {
                return (
                  <button
                    key={action.label}
                    type='button'
                    onClick={action.onClick}
                    className='flex flex-col items-center gap-1'
                  >
                    {body}
                  </button>
                )
              }
              return action.href ? (
                <a
                  key={action.label}
                  href={action.href}
                  target={action.href.startsWith('http') ? '_blank' : undefined}
                  rel='noreferrer'
                  className='flex flex-col items-center gap-1'
                >
                  {body}
                </a>
              ) : (
                <span
                  key={action.label}
                  className='flex flex-col items-center gap-1'
                >
                  {body}
                </span>
              )
            })}
          </div>
          {lastActivity ? (
            <p className='text-muted-foreground text-xs'>
              <span className='mr-1.5 inline-block size-1.5 rounded-full bg-emerald-500' />
              Última atividade: {lastActivity}
            </p>
          ) : null}
        </div>

        <div className='grid grid-cols-2 border-border/70 border-y'>
          {(
            [
              ['info', 'Informações'],
              ['activity', 'Atividades'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type='button'
              aria-pressed={side === id}
              onClick={() => setSide(id)}
              className={cn(
                'relative h-10 font-medium text-sm transition-colors',
                side === id
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-0 bottom-0 h-0.5 bg-foreground',
                  side === id ? 'opacity-100' : 'opacity-0',
                )}
              />
            </button>
          ))}
        </div>
        <div className='p-5 md:min-h-0 md:flex-1 md:overflow-y-auto'>
          {side === 'info' ? info : activity}
        </div>
      </aside>

      <section className='order-1 flex min-w-0 shrink-0 flex-col md:order-2 md:flex-1 md:shrink md:overflow-y-auto'>
        <div className='space-y-3 px-4 pt-6 md:px-8'>
          <Link
            href={backHref}
            className='inline-flex items-center gap-1.5 text-muted-foreground text-sm transition-colors hover:text-foreground'
          >
            <SteelIcon icon={ArrowLeft01Icon} size={16} strokeWidth={2} />
            {backLabel}
          </Link>
          {headline ? (
            <h1 className='font-heading font-semibold text-3xl tracking-tight'>
              {headline}
            </h1>
          ) : null}
          {meta ? (
            <div className='text-muted-foreground text-sm'>{meta}</div>
          ) : null}
        </div>

        <div className='mt-4 flex gap-6 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-border/70 border-b px-4 md:px-8'>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type='button'
              aria-pressed={current?.id === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'relative flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap font-medium text-sm transition-colors',
                current?.id === tab.id
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
              {tab.count ? (
                <span className='rounded-full bg-foreground px-1.5 py-px font-semibold text-[10px] text-background'>
                  {tab.count}
                </span>
              ) : null}
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-0 bottom-0 h-0.5 bg-foreground',
                  current?.id === tab.id ? 'opacity-100' : 'opacity-0',
                )}
              />
            </button>
          ))}
          <span aria-hidden className='w-2 shrink-0' />
        </div>
        <div className='flex-1 space-y-5 px-4 py-6 md:px-8'>
          {current?.content}
        </div>
      </section>
    </div>
  )
}

/** Label/value rows for the Informações tab of the profile column. */
export function CrmRecordFields({
  fields,
}: {
  fields: { label: string; value: ReactNode }[]
}) {
  const filled = fields.filter(
    (field) =>
      field.value !== null && field.value !== '' && field.value !== undefined,
  )
  if (filled.length === 0) {
    return <p className='text-muted-foreground text-sm'>Nenhuma informação.</p>
  }
  return (
    <dl className='space-y-3.5'>
      {filled.map((field) => (
        <div key={field.label} className='space-y-0.5'>
          <dt className='text-muted-foreground text-xs'>{field.label}</dt>
          <dd className='break-words font-medium text-sm'>{field.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Empty state used inside record tabs. */
export function CrmRecordEmpty({ children }: { children: ReactNode }) {
  return (
    <div className='rounded-xl border border-border/70 border-dashed px-4 py-10 text-center text-muted-foreground text-sm'>
      {children}
    </div>
  )
}

/** One linked item (opportunity, task, note...) as a bordered row. */
export function CrmRecordRow({
  title,
  description,
  trailing,
  href,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  trailing?: ReactNode
  href?: string
  /** Control rendered beside the row (outside the link). */
  action?: ReactNode
}) {
  const body = (
    <div className='flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-card px-4 py-3 transition-colors hover:bg-muted/40'>
      <div className='min-w-0 space-y-0.5'>
        <p className='truncate font-medium text-sm'>{title}</p>
        {description ? (
          <p className='truncate text-muted-foreground text-xs'>
            {description}
          </p>
        ) : null}
      </div>
      {trailing ? (
        <div className='shrink-0 text-muted-foreground text-sm'>{trailing}</div>
      ) : null}
    </div>
  )
  const row = href ? (
    <Link href={href} className='block'>
      {body}
    </Link>
  ) : (
    body
  )
  if (!action) return row
  return (
    <div className='flex items-center gap-2'>
      <div className='min-w-0 flex-1'>{row}</div>
      {action}
    </div>
  )
}
