import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export function PanelEmpty({
  icon,
  title,
  description,
  action,
}: {
  icon: IconType
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className='flex flex-col items-center gap-3 rounded-xl border border-border/70 border-dashed px-5 py-10 text-center'>
      <span className='flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground'>
        <SteelIcon icon={icon} size={18} strokeWidth={1.75} />
      </span>
      <div className='space-y-1'>
        <p className='font-medium text-sm'>{title}</p>
        <p className='text-muted-foreground text-xs leading-relaxed'>
          {description}
        </p>
      </div>
      {action}
    </div>
  )
}

export function PanelError({ message }: { message: string }) {
  return (
    <p className='rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-xs'>
      {message}
    </p>
  )
}
