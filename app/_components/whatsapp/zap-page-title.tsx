import type { ReactNode } from 'react'

/** Title and subtitle every WhatsApp list screen opens with. */
export function ZapPageTitle({
  title,
  children,
  ...rest
}: {
  title: string
  children?: ReactNode
  'data-tour'?: string
}) {
  return (
    <div className='min-w-0' {...rest}>
      <h1 className='font-semibold text-xl'>{title}</h1>
      {children ? (
        <p className='max-w-2xl text-muted-foreground text-sm'>{children}</p>
      ) : null}
    </div>
  )
}
