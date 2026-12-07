'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ComponentProps } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export function NavItem({
  href,
  icon,
  activePaths,
  className,
  children,
  ...props
}: ComponentProps<typeof Button> & {
  href: string
  icon: IconType
  /** Extra path prefixes that keep this item active (a section's sub-tabs). */
  activePaths?: string[]
}) {
  const pathname = usePathname()
  const isActive =
    pathname === href ||
    (activePaths?.some((path) => pathname.startsWith(path)) ?? false)

  return (
    <Link href={href} className='block'>
      <Button
        variant={isActive ? 'secondary' : 'ghost'}
        size='sm'
        {...props}
        className={cn('w-full justify-start', className)}
      >
        <SteelIcon icon={icon} strokeWidth={2} />
        {children}
      </Button>
    </Link>
  )
}
