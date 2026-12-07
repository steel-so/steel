'use client'

import { Idea01Icon } from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'

export function CrmRecordAside({
  title,
  badge,
  children,
}: {
  title: string
  badge?: ReactNode
  children: ReactNode
}) {
  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex shrink-0 items-center justify-between border-b px-4 py-3'>
        <h3 className='font-medium text-sm'>{title}</h3>
        {badge}
      </div>
      <div className='min-h-0 flex-1 space-y-5 overflow-y-auto p-4'>
        {children}
      </div>
    </div>
  )
}

export function AsideGroup({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className='space-y-2'>
      <p className='font-mono text-[10px] text-muted-foreground uppercase tracking-wide'>
        {label}
      </p>
      <div className='space-y-2'>{children}</div>
    </div>
  )
}

export function AsideRow({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  if (children === null || children === undefined || children === '') {
    return null
  }
  return (
    <div className='flex items-start justify-between gap-4 text-sm'>
      <span className='shrink-0 text-muted-foreground'>{label}</span>
      <span className='min-w-0 break-words text-right'>{children}</span>
    </div>
  )
}

export function AsideCallout({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className='rounded-lg border border-amber-500/30 bg-amber-500/5 p-3'>
      <p className='mb-1 flex items-center gap-1.5 font-medium text-amber-700 text-xs dark:text-amber-400'>
        <SteelIcon icon={Idea01Icon} strokeWidth={2} className='size-3.5' />
        {title}
      </p>
      <p className='text-foreground/80 text-xs leading-relaxed'>{children}</p>
    </div>
  )
}
