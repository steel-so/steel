'use client'

import {
  ArrowExpand01Icon,
  ArrowShrink02Icon,
  SidebarRightIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { type ReactNode, useEffect, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export type CrmSidePanelTab = {
  id: string
  label: string
  icon: IconType
  content: ReactNode
}

const OPEN_WIDTH = 'md:w-[26rem]'
const WIDE_WIDTH = 'md:w-[min(56rem,60vw)]'

/**
 * Right-hand panel of a section page. Its tabs are switched in place (no
 * navigation), it can be hidden, and it can grow wide for forms that carry a
 * live preview. Below 768px the panel stacks under the page content instead
 * of sitting beside it. Open/wide state is remembered per `storageKey`.
 */
export function CrmSidePanel({
  tabs,
  storageKey,
  defaultTab,
  wideTabs = [],
  children,
}: {
  tabs: CrmSidePanelTab[]
  storageKey: string
  defaultTab?: string
  /** Tabs whose content may be expanded to the wide layout. */
  wideTabs?: string[]
  /** The page content that sits next to the panel. */
  children: ReactNode
}) {
  const [active, setActive] = useState(defaultTab ?? tabs[0]?.id)
  const [open, setOpen] = useState(true)
  const [wide, setWide] = useState(false)

  useEffect(() => {
    try {
      setOpen(window.localStorage.getItem(`${storageKey}:open`) !== '0')
    } catch {
      // Blocked storage: the panel just stays open.
    }
  }, [storageKey])

  function toggleOpen() {
    setOpen((value) => {
      try {
        window.localStorage.setItem(`${storageKey}:open`, value ? '0' : '1')
      } catch {
        // Not remembered.
      }
      return !value
    })
  }

  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]
  const canWiden = current ? wideTabs.includes(current.id) : false
  const isWide = open && wide && canWiden

  return (
    <div className='flex h-full min-h-0 w-full flex-col overflow-y-auto md:flex-row md:overflow-visible'>
      <div className='relative min-w-0 shrink-0 md:min-h-0 md:flex-1 md:shrink md:overflow-y-auto'>
        {children}
        {open ? null : (
          <Button
            variant='outline'
            size='icon-sm'
            aria-label='Mostrar painel lateral'
            className='absolute top-3 right-3 z-10 bg-background shadow-sm'
            onClick={toggleOpen}
          >
            <SteelIcon icon={SidebarRightIcon} strokeWidth={2} />
          </Button>
        )}
      </div>
      {open && current ? (
        <aside
          data-slot='crm-side-panel'
          className={cn(
            'flex min-h-0 w-full shrink-0 flex-col border-border/70 border-t bg-muted/20 transition-[width] duration-200 md:h-full md:border-t-0 md:border-l',
            isWide ? WIDE_WIDTH : OPEN_WIDTH,
          )}
        >
          <div className='flex items-center gap-2 border-b border-border/70 p-3'>
            <div
              role='tablist'
              className='flex flex-1 gap-0.5 rounded-lg bg-muted p-0.5'
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type='button'
                  role='tab'
                  aria-selected={tab.id === current.id}
                  onClick={() => setActive(tab.id)}
                  className={cn(
                    'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-2 font-medium text-xs transition-all',
                    tab.id === current.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <SteelIcon icon={tab.icon} size={14} strokeWidth={2} />
                  <span className='truncate'>{tab.label}</span>
                </button>
              ))}
            </div>
            {canWiden ? (
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={isWide ? 'Recolher painel' : 'Expandir painel'}
                onClick={() => setWide((value) => !value)}
              >
                <SteelIcon
                  icon={isWide ? ArrowShrink02Icon : ArrowExpand01Icon}
                  strokeWidth={2}
                />
              </Button>
            ) : null}
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='Ocultar painel lateral'
              onClick={toggleOpen}
            >
              <SteelIcon icon={SidebarRightIcon} strokeWidth={2} />
            </Button>
          </div>
          <div className='@container min-h-0 flex-1 p-4 md:overflow-y-auto'>
            {tabs.map((tab) => (
              <div
                key={tab.id}
                hidden={tab.id !== current.id}
                className='h-full'
              >
                {tab.content}
              </div>
            ))}
          </div>
        </aside>
      ) : null}
    </div>
  )
}
