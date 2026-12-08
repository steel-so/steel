'use client'

import { Call02Icon, WhatsappIcon } from '@hugeicons-pro/core-stroke-rounded'
import type { MouseEvent } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ContactTarget } from '@/src/lib/contact-actions'
import { toDisplayPhone } from '@/src/lib/phone-br'
import {
  useContactAvailability,
  useStartCall,
  useStartWhatsAppConversation,
} from './use-contact-actions'

type IconType = Parameters<typeof SteelIcon>[0]['icon']

export interface ContactButtonProps {
  workspaceId: string
  slug: string
  target: ContactTarget
  /** A specific phone of the record; defaults to its first usable one. */
  phone?: string
  /** Pass `false` when the caller already knows the record has no number. */
  hasPhone?: boolean
  /** `icon` is the compact form for tables and record headers. */
  variant?: 'button' | 'icon'
  size?: 'sm' | 'xs'
  /** Accessible name; defaults to the action ("WhatsApp", "Ligar"). */
  label?: string
  className?: string
}

function Face({
  icon,
  label,
  variant,
}: {
  icon: IconType
  label: string
  variant: 'button' | 'icon'
}) {
  return variant === 'icon' ? (
    <SteelIcon
      icon={icon}
      strokeWidth={2}
      className='size-3.5 text-emerald-600'
    />
  ) : (
    <>
      <SteelIcon icon={icon} strokeWidth={2} className='size-3.5' />
      {label}
    </>
  )
}

const sizeFor = (
  variant: 'button' | 'icon',
  size: 'sm' | 'xs',
): 'sm' | 'xs' | 'icon-xs' | 'icon-sm' =>
  variant === 'icon' ? (size === 'xs' ? 'icon-xs' : 'icon-sm') : size

/**
 * "WhatsApp" for any record: opens (or creates) the conversation with the
 * contact in the workspace's own WhatsApp and goes to the platform inbox, so
 * nobody leaves the app. With several connected numbers it asks which one to
 * use; with none (or no module, or no permission) it is off and says why.
 */
export function WhatsAppButton({
  workspaceId,
  slug,
  target,
  phone,
  hasPhone = true,
  variant = 'button',
  size = 'sm',
  label = 'WhatsApp',
  className,
}: ContactButtonProps) {
  const { pending, availability, connections } = useContactAvailability(
    workspaceId,
    { hasPhone },
  )
  const chat = useStartWhatsAppConversation(workspaceId, slug)

  if (pending) return null

  const disabled = chat.pending || !availability.enabled
  const title =
    availability.hint ?? 'Abrir a conversa no WhatsApp da plataforma'
  const face = <Face icon={WhatsappIcon} label={label} variant={variant} />
  const buttonProps = {
    type: 'button' as const,
    variant: 'outline' as const,
    size: sizeFor(variant, size),
    disabled,
    title,
    'aria-label': variant === 'icon' ? label : undefined,
    className,
    onClick: (event: MouseEvent) => event.stopPropagation(),
  }

  if (availability.enabled && connections.length > 1) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button {...buttonProps} />}>
          {face}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='w-60'>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Conversar pelo número</DropdownMenuLabel>
            {connections.map((connection) => (
              <DropdownMenuItem
                key={connection.id}
                onClick={() =>
                  chat.start(target, { phone, connectionId: connection.id })
                }
              >
                <span className='truncate'>{connection.label}</span>
                <span className='ml-auto text-muted-foreground text-xs'>
                  {toDisplayPhone(connection.phoneNumber)}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <Button
      {...buttonProps}
      onClick={(event) => {
        event.stopPropagation()
        chat.start(target, { phone })
      }}
    >
      {face}
    </Button>
  )
}

/**
 * "Ligar" for any record: places the call through the platform's own phone
 * (browser phone or PABX extension) from the contact's conversation, so the
 * call is linked to the record, its history and the CRM timeline.
 */
export function CallButton({
  workspaceId,
  target,
  phone,
  hasPhone = true,
  variant = 'button',
  size = 'sm',
  label = 'Ligar',
  className,
}: ContactButtonProps) {
  const { pending, availability } = useContactAvailability(workspaceId, {
    hasPhone,
  })
  const startCall = useStartCall(workspaceId)

  if (pending) return null

  const disabled = startCall.pending || !availability.enabled
  const title =
    availability.hint ??
    startCall.setupHint ??
    'Ligar pelo telefone da plataforma'

  return (
    <Button
      type='button'
      variant='outline'
      size={sizeFor(variant, size)}
      disabled={disabled}
      title={title}
      aria-label={variant === 'icon' ? label : undefined}
      className={className}
      onClick={(event) => {
        event.stopPropagation()
        void startCall.call(target, { phone })
      }}
    >
      <Face icon={Call02Icon} label={label} variant={variant} />
    </Button>
  )
}
