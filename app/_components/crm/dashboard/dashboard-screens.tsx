'use client'

import { Add01Icon, Settings02Icon } from '@hugeicons-pro/core-stroke-rounded'
import * as React from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { ConfirmAction } from '@/components/ui/confirm-action'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  type CrmDashboardSettings,
  MAX_DASHBOARD_PAGES,
} from '@/src/schemas/crm-dashboard.schema'

/**
 * Abas das telas do painel (1 a 3) e ajustes: nome da tela e remover a tela
 * atual.
 */
export function DashboardScreens({
  settings,
  current,
  counts,
  onSelect,
  onChange,
  onRemove,
}: {
  settings: CrmDashboardSettings
  current: number
  /** Widgets por tela (para avisar o que some ao remover). */
  counts: number[]
  onSelect: (page: number) => void
  onChange: (settings: CrmDashboardSettings) => void
  onRemove: (page: number) => void
}) {
  const [title, setTitle] = React.useState(settings.pages[current] ?? '')
  const titleId = React.useId()
  // The confirmation lives outside the popover: the popover closes on outside
  // press and would unmount a dialog rendered inside it.
  const [popoverOpen, setPopoverOpen] = React.useState(false)
  const [confirmRemove, setConfirmRemove] = React.useState(false)

  React.useEffect(() => {
    setTitle(settings.pages[current] ?? '')
  }, [settings.pages, current])

  function rename() {
    const next = title.trim().slice(0, 60)
    if (!next || next === settings.pages[current]) return
    const pages = settings.pages.map((page, index) =>
      index === current ? next : page,
    )
    onChange({ ...settings, pages })
  }

  function addScreen() {
    if (settings.pages.length >= MAX_DASHBOARD_PAGES) return
    const pages = [...settings.pages, `Tela ${settings.pages.length + 1}`]
    onChange({ ...settings, pages })
    onSelect(pages.length - 1)
  }

  return (
    <div className='flex min-w-0 items-center gap-1'>
      <div
        role='tablist'
        aria-label='Telas do painel'
        className='flex min-w-0 items-center gap-1 overflow-x-auto'
      >
        {settings.pages.map((page, index) => (
          <button
            key={`${index}-${page}`}
            type='button'
            role='tab'
            aria-selected={index === current}
            onClick={() => onSelect(index)}
            className={cn(
              'shrink-0 rounded-md px-2.5 py-1 text-sm transition-colors',
              index === current
                ? 'bg-accent font-medium text-accent-foreground'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            {page}
            <span className='ml-1 text-muted-foreground text-xs tabular-nums'>
              {counts[index] ?? 0}
            </span>
          </button>
        ))}
      </div>
      {settings.pages.length < MAX_DASHBOARD_PAGES ? (
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='Adicionar tela'
          title='Adicionar tela'
          onClick={addScreen}
        >
          <SteelIcon icon={Add01Icon} strokeWidth={2} />
        </Button>
      ) : null}
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='Telas do painel'
              title='Telas do painel'
            >
              <SteelIcon icon={Settings02Icon} strokeWidth={2} />
            </Button>
          }
        />
        <PopoverContent align='start' className='w-80'>
          <div className='space-y-1.5'>
            <Label htmlFor={titleId}>Nome da tela</Label>
            <Input
              id={titleId}
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') rename()
              }}
            />
          </div>
          {settings.pages.length > 1 ? (
            <Button
              variant='outline'
              size='sm'
              className='text-destructive'
              onClick={() => {
                setPopoverOpen(false)
                setConfirmRemove(true)
              }}
            >
              Remover esta tela
              {counts[current] ? ` e ${counts[current]} widget(s)` : ''}
            </Button>
          ) : null}
        </PopoverContent>
      </Popover>
      <ConfirmAction
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`Remover a tela "${settings.pages[current]}"?`}
        description={
          counts[current]
            ? `Os ${counts[current]} widget(s) desta tela também serão removidos. Não é possível desfazer.`
            : 'Esta tela está vazia. Não é possível desfazer.'
        }
        confirmLabel='Remover tela'
        onConfirm={() => onRemove(current)}
      />
    </div>
  )
}
