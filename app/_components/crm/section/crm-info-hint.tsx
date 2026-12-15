import { InformationCircleIcon } from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

/**
 * Info button next to a label. A popover (not a tooltip), so the text opens
 * on click, tap and keyboard as well as on hover.
 */
export function CrmInfoHint({ text }: { text: string }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        render={
          <button
            type='button'
            aria-label={text}
            className='inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
          />
        }
      >
        <SteelIcon icon={InformationCircleIcon} size={14} />
      </PopoverTrigger>
      <PopoverContent side='top' className='w-64 gap-0 p-3 text-xs'>
        {text}
      </PopoverContent>
    </Popover>
  )
}
