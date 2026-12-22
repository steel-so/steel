import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

const BASE = '/product/steel-agents'

interface Size {
  width: number
  height: number
}

interface Props extends Size {
  /** File name inside `public/product/steel-agents`. */
  file: string
  alt: string
  /** Crop used below 640 px, when the wide image would be too small to read. */
  mobile?: Size & { file: string }
  /** Above the fold: loaded right away instead of lazily. */
  priority?: boolean
  className?: string
}

/**
 * A page illustration: already optimized WebP (2x), shown at fixed
 * dimensions so nothing jumps while it loads. The box keeps the aspect ratio
 * of the file shown at each breakpoint. Rounded corners are the caller's job
 * (`overflow-hidden rounded-*`).
 */
export function ProductImage({
  file,
  alt,
  width,
  height,
  mobile,
  priority = false,
  className,
}: Props) {
  const mobileSize = mobile ?? { width, height }
  return (
    <picture
      className={cn(
        'block w-full [aspect-ratio:var(--ratio-mobile)] sm:[aspect-ratio:var(--ratio)]',
        className,
      )}
      style={
        {
          '--ratio': `${width} / ${height}`,
          '--ratio-mobile': `${mobileSize.width} / ${mobileSize.height}`,
        } as CSSProperties
      }
    >
      {mobile && (
        <source
          media='(max-width: 639px)'
          srcSet={`${BASE}/${mobile.file}`}
          width={mobile.width}
          height={mobile.height}
        />
      )}
      <img
        src={`${BASE}/${file}`}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding='async'
        className='size-full object-cover'
      />
    </picture>
  )
}
