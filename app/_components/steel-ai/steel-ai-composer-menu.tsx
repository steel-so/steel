'use client'

import {
  Attachment01Icon,
  PencilEdit02Icon,
  PlusSignIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/**
 * The "+" at the left of the composer: a menu that opens upward with the
 * actions that belong to the message box, "Anexar arquivos" and "Novo chat".
 * An action without a handler is left out; with none, nothing is rendered.
 */
export function SteelAiComposerMenu({
  onAttach,
  onNewChat,
  disabled = false,
  newChatDisabled = false,
}: {
  onAttach?: () => void
  onNewChat?: () => void
  disabled?: boolean
  newChatDisabled?: boolean
}) {
  if (!onAttach && !onNewChat) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label='Mais opções'
            data-tour='ai-attach'
            className='shrink-0 rounded-full text-muted-foreground'
            disabled={disabled}
          />
        }
      >
        <SteelIcon icon={PlusSignIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side='top' align='start' className='w-52'>
        {onAttach ? (
          <DropdownMenuItem onClick={onAttach}>
            <SteelIcon icon={Attachment01Icon} strokeWidth={2} />
            Anexar arquivos
          </DropdownMenuItem>
        ) : null}
        {onNewChat ? (
          <DropdownMenuItem onClick={onNewChat} disabled={newChatDisabled}>
            <SteelIcon icon={PencilEdit02Icon} strokeWidth={2} />
            Novo chat
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
