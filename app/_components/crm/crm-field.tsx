import type { ReactNode } from 'react'

import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type CrmFieldProps = {
  label: string
  hint?: ReactNode
  required?: boolean
  htmlFor?: string
  className?: string
  children: ReactNode
}

export function CrmField({
  label,
  hint,
  required,
  htmlFor,
  className,
  children,
}: CrmFieldProps) {
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={htmlFor} className='text-foreground text-sm'>
        {label}
        {required ? (
          <span className='text-destructive' aria-hidden='true'>
            *
          </span>
        ) : (
          <span className='font-normal text-muted-foreground text-xs'>
            (opcional)
          </span>
        )}
      </Label>
      {hint ? <p className='text-muted-foreground text-xs'>{hint}</p> : null}
      {children}
    </div>
  )
}

export function CrmFormStep({
  step,
  title,
  description,
  children,
}: {
  step: number
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return (
    <section className='grid gap-2 rounded-lg border border-border p-3'>
      <header className='flex items-start gap-2.5'>
        <span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground text-xs'>
          {step}
        </span>
        <div className='grid gap-0.5'>
          <h3 className='font-medium text-sm leading-5'>{title}</h3>
          {description ? (
            <p className='text-muted-foreground text-xs'>{description}</p>
          ) : null}
        </div>
      </header>
      {children}
    </section>
  )
}
