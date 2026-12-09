'use client'

import { Button } from '@/components/ui/button'

/** Falha ao carregar: diferente de "vazio", oferece repetir a busca. */
export function WidgetError({
  message,
  onRetry,
  className = 'h-full',
}: {
  message: string
  onRetry: () => void
  className?: string
}) {
  return (
    <div
      role='alert'
      className={`flex ${className} flex-col items-center justify-center gap-2 px-3 text-center`}
    >
      <p className='text-muted-foreground text-sm'>{message}</p>
      <Button variant='outline' size='sm' onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  )
}
