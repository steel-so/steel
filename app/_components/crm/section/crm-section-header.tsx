'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export type CrmSectionTab = {
  label: string
  href: string
  /** Path prefixes that keep this tab active besides its own `href`. */
  activePaths?: string[]
  icon?: IconType
}

function matchLength(pathname: string, tab: CrmSectionTab): number {
  return [tab.href, ...(tab.activePaths ?? [])].reduce((best, path) => {
    const hit = pathname === path || pathname.startsWith(`${path}/`)
    return hit ? Math.max(best, path.length) : best
  }, -1)
}

/** The tab owning the longest matching path wins, so `/x` never beats `/x/y`. */
function activeTab(pathname: string, tabs: CrmSectionTab[]) {
  let best: CrmSectionTab | undefined
  let bestLength = -1
  for (const tab of tabs) {
    const length = matchLength(pathname, tab)
    if (length > bestLength) {
      best = tab
      bestLength = length
    }
  }
  return best
}

/**
 * Section header: the section name followed by its sub-tabs, on one bar. The
 * first tab is the section's overview and only matches its exact route, so
 * the other tabs never light up two at once.
 */
export function CrmSectionHeader({
  title,
  icon,
  tabs,
}: {
  title: string
  icon: IconType
  tabs: CrmSectionTab[]
}) {
  const pathname = usePathname()
  const current = activeTab(pathname, tabs)

  return (
    <div className='sticky top-0 z-18 flex h-12 w-full shrink-0 items-end gap-5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-border/70 bg-primary-foreground px-5'>
      <div className='flex h-full shrink-0 items-center gap-2'>
        <span className='flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary'>
          <SteelIcon icon={icon} size={14} strokeWidth={2} />
        </span>
        <span className='font-heading font-semibold text-sm tracking-tight'>
          {title}
        </span>
      </div>
      <nav aria-label={title} className='flex h-full items-stretch gap-1'>
        {tabs.map((tab) => {
          const active = tab === current
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-1.5 whitespace-nowrap px-2.5 font-medium text-[13px] transition-colors',
                active
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.icon ? (
                <SteelIcon icon={tab.icon} size={14} strokeWidth={2} />
              ) : null}
              {tab.label}
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-foreground transition-opacity',
                  active ? 'opacity-100' : 'opacity-0',
                )}
              />
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
